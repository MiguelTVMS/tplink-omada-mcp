import { describe, expect, it, vi } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import { AuthManager } from '../../src/omadaClient/auth.js';
import { RequestHandler } from '../../src/omadaClient/request.js';
import { createMockHttp, jsonResponse, omadaOk } from '../helpers/mock-http.js';

const config: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
};

describe('RequestHandler', () => {
    it('sends api-version and paginates', async () => {
        const { client, requests } = createMockHttp((url) => {
            if (url.includes('page=1')) {
                return jsonResponse(omadaOk({ totalRows: 2, data: [{ id: 1 }] }));
            }
            return jsonResponse(omadaOk({ totalRows: 2, data: [{ id: 2 }] }));
        });
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        const rows = await request.fetchPaginated<{ id: number }>(request.buildOrgPath('/sites/s1/devices'), { apiVersion: 'v2' }, 1);
        expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
        expect(requests[0]?.init.headers).toMatchObject({ 'api-version': 'v2', Authorization: 'Bearer AK-abc' });
        expect(request.buildMspPath('/sites', 'msp-1')).toBe('/openapi/v1/msp/msp-1/sites');
    });

    it('retries rate-limit error -7132 with backoff', async () => {
        vi.useFakeTimers();
        let calls = 0;
        const { client } = createMockHttp(() => {
            calls += 1;
            if (calls === 1) {
                return jsonResponse({ errorCode: -7132, msg: 'too many requests' });
            }
            return jsonResponse(omadaOk({ ok: true }));
        });
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        const pending = request.get(request.buildOrgPath('/sites'));
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toEqual(omadaOk({ ok: true }));
        vi.useRealTimers();
    });

    it('retries once after an auth error in client-credentials mode', async () => {
        let calls = 0;
        const oauth: OmadaConnectionConfig = {
            ...config,
            authMode: 'client-credentials',
            apiKey: undefined,
            clientId: 'id',
            clientSecret: 'secret',
        };
        const { client } = createMockHttp((url) => {
            if (url.includes('/openapi/authorize/token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: bearerType(), expiresIn: 7200, refreshToken: 'RT' }));
            }
            calls += 1;
            if (calls === 1) {
                return jsonResponse({ errorCode: -44112, msg: 'The access token has expired' }, 401);
            }
            return jsonResponse(omadaOk({ ok: true }));
        });
        const request = new RequestHandler(client, new AuthManager(client, oauth), oauth);
        await expect(request.get(request.buildOrgPath('/sites'))).resolves.toEqual(omadaOk({ ok: true }));

        const messageAuth = createMockHttp((url) => {
            if (url.includes('/openapi/authorize/token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 7200 }));
            }
            return jsonResponse({ errorCode: 1, msg: 'token expired' }, 200);
        });
        const messageOauth: OmadaConnectionConfig = {
            ...config,
            authMode: 'client-credentials',
            apiKey: undefined,
            clientId: 'id',
            clientSecret: 'secret',
        };
        const retrying = new RequestHandler(messageAuth.client, new AuthManager(messageAuth.client, messageOauth), messageOauth);
        await retrying.get(retrying.buildOrgPath('/sites'));
    });

    it('throws on API and HTTP failures', async () => {
        const { client } = createMockHttp(() => jsonResponse({ errorCode: -1, msg: 'nope' }));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        expect(() => request.ensureSuccess({ errorCode: -1, msg: 'nope' })).toThrow(/nope/);

        const httpFail = createMockHttp(() => ({
            status: 500,
            ok: false,
            headers: new Headers(),
            json: () => {
                throw new Error('not json');
            },
            text: async () => 'boom',
        }));
        const failing = new RequestHandler(httpFail.client, new AuthManager(httpFail.client, config), config);
        await expect(failing.get('/x')).resolves.toEqual({ errorCode: -1, msg: 'Omada HTTP 500 for /x: boom' });

        const noCode = createMockHttp(() => ({
            status: 502,
            ok: false,
            headers: new Headers(),
            json: async () => ({ msg: 'bad gateway' }),
            text: async () => 'bad gateway',
        }));
        const bare = new RequestHandler(noCode.client, new AuthManager(noCode.client, config), config);
        await expect(bare.get('/x')).rejects.toThrow(/HTTP 502/);
    });

    it('strips HTML from HTTP 4xx/5xx bodies and names the status and path', async () => {
        const html = '<!doctype html><html><body>Whitelabel Error Page</body></html>';
        const { client } = createMockHttp(() => ({
            status: 400,
            ok: false,
            headers: new Headers(),
            json: () => Promise.reject(new Error('not json')),
            text: async () => html,
        }));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        const payload = await request.get<{ errorCode: number; msg?: string }>('/openapi/v1/omada-1/sites/s1/wireless-network/ssids');
        expect(payload.errorCode).toBe(-1);
        expect(payload.msg).toContain('HTTP 400');
        expect(payload.msg).toContain('/wireless-network/ssids');
        expect(payload.msg).not.toMatch(/<html/i);
        expect(payload.msg).not.toMatch(/<!doctype/i);
        expect(() => request.ensureSuccess(payload)).toThrow(/HTTP 400/);
        expect(() => request.ensureSuccess(payload)).not.toThrow(/<html/i);
    });

    it('posts a JSON body with content type', async () => {
        const { client, requests } = createMockHttp(() => jsonResponse(omadaOk({ deviceMac: 'AA' })));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        await expect(
            request.post(request.buildOrgPath('/sites/s1/gateways/AA/speed-test'), { body: { portUuidList: ['wan-1'], virtualWanIdList: [] } })
        ).resolves.toEqual(omadaOk({ deviceMac: 'AA' }));
        expect(requests[0]?.init.method).toBe('POST');
        expect(requests[0]?.init.headers).toMatchObject({ 'Content-Type': 'application/json' });
        expect(requests[0]?.init.body).toBe(JSON.stringify({ portUuidList: ['wan-1'], virtualWanIdList: [] }));
    });

    it('puts and patches a JSON body with the same auth and api-version headers', async () => {
        const { client, requests } = createMockHttp(() => jsonResponse(omadaOk({})));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        await expect(request.put(request.buildOrgPath('/sites/s1'), { body: { name: 'Home', region: 'PT' }, apiVersion: 'v1' })).resolves.toEqual(
            omadaOk({})
        );
        await expect(
            request.patch(request.buildOrgPath('/sites/s1/wireless-network/ssids/ssid-1/basic-config'), {
                body: { name: 'MCP-Integration', broadcast: true },
            })
        ).resolves.toEqual(omadaOk({}));
        expect(requests[0]?.init.method).toBe('PUT');
        expect(requests[0]?.init.headers).toMatchObject({
            Authorization: 'Bearer AK-abc',
            'Content-Type': 'application/json',
            'api-version': 'v1',
        });
        expect(requests[0]?.init.body).toBe(JSON.stringify({ name: 'Home', region: 'PT' }));
        expect(requests[1]?.init.method).toBe('PATCH');
        expect(requests[1]?.init.body).toBe(JSON.stringify({ name: 'MCP-Integration', broadcast: true }));
    });

    it('retries PUT and PATCH after rate-limit and client-credentials auth errors', async () => {
        vi.useFakeTimers();
        let putCalls = 0;
        const rateLimited = createMockHttp(() => {
            putCalls += 1;
            if (putCalls === 1) {
                return jsonResponse({ errorCode: -7132, msg: 'too many requests' });
            }
            return jsonResponse(omadaOk({ updated: true }));
        });
        const putRequest = new RequestHandler(rateLimited.client, new AuthManager(rateLimited.client, config), config);
        const pending = putRequest.put(putRequest.buildOrgPath('/sites/s1'), { body: { name: 'Home' } });
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toEqual(omadaOk({ updated: true }));
        vi.useRealTimers();

        let patchCalls = 0;
        const oauth: OmadaConnectionConfig = {
            ...config,
            authMode: 'client-credentials',
            apiKey: undefined,
            clientId: 'id',
            clientSecret: 'secret',
        };
        const authRetry = createMockHttp((url) => {
            if (url.includes('/openapi/authorize/token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 7200, refreshToken: 'RT' }));
            }
            patchCalls += 1;
            if (patchCalls === 1) {
                return jsonResponse({ errorCode: -44112, msg: 'The access token has expired' }, 401);
            }
            return jsonResponse(omadaOk({ patched: true }));
        });
        const patchRequest = new RequestHandler(authRetry.client, new AuthManager(authRetry.client, oauth), oauth);
        await expect(
            patchRequest.patch(patchRequest.buildOrgPath('/sites/s1/wireless-network/ssids/ssid-1/basic-config'), { body: {} })
        ).resolves.toEqual(omadaOk({ patched: true }));
    });

    it('deletes with the same auth, retry, and permission path as the other methods', async () => {
        const { client, requests } = createMockHttp(() => jsonResponse(omadaOk({})));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        await expect(request.delete(request.buildOrgPath('/sites/s1/lan-networks/lan-1'))).resolves.toEqual(omadaOk({}));
        expect(requests[0]?.init.method).toBe('DELETE');
        expect(requests[0]?.init.headers).toMatchObject({ Authorization: 'Bearer AK-abc' });

        vi.useFakeTimers();
        let calls = 0;
        const rateLimited = createMockHttp(() => {
            calls += 1;
            if (calls === 1) {
                return jsonResponse({ errorCode: -7132, msg: 'too many requests' });
            }
            return jsonResponse(omadaOk({ deleted: true }));
        });
        const deleteRequest = new RequestHandler(rateLimited.client, new AuthManager(rateLimited.client, config), config);
        const pending = deleteRequest.delete(deleteRequest.buildOrgPath('/sites/s1/setting/service/dhcp/AA-BB-CC-DD-EE-FF'));
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toEqual(omadaOk({ deleted: true }));
        vi.useRealTimers();

        let deleteCalls = 0;
        const oauth: OmadaConnectionConfig = {
            ...config,
            authMode: 'client-credentials',
            apiKey: undefined,
            clientId: 'id',
            clientSecret: 'secret',
        };
        const authRetry = createMockHttp((url) => {
            if (url.includes('/openapi/authorize/token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 7200, refreshToken: 'RT' }));
            }
            deleteCalls += 1;
            if (deleteCalls === 1) {
                return jsonResponse({ errorCode: -44112, msg: 'The access token has expired' }, 401);
            }
            return jsonResponse(omadaOk({ deleted: true }));
        });
        const authDelete = new RequestHandler(authRetry.client, new AuthManager(authRetry.client, oauth), oauth);
        await expect(authDelete.delete(authDelete.buildOrgPath('/sites/s1/nat/port-forwardings/pf-1'))).resolves.toEqual(omadaOk({ deleted: true }));
    });

    it('adds a 6.4+ hint when an API key receives -44112', async () => {
        const { client } = createMockHttp(() => jsonResponse({ errorCode: -44112, msg: 'The access token has expired' }, 200));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        const payload = await request.get<{ errorCode: number; msg?: string }>(request.buildOrgPath('/sites'));
        expect(() => request.ensureSuccess(payload)).toThrow(/Static API Keys require Omada Controller 6.4\+/);
        expect(() => request.ensureSuccess(payload)).toThrow(/Verify the key is valid/);
        try {
            request.ensureSuccess(payload);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            expect(message.startsWith('Static API Keys require Omada Controller 6.4+')).toBe(true);
            expect(message).not.toMatch(/access token has expired/i);
            expect(message).not.toContain('..');
        }
    });
});

function bearerType(): string {
    return 'bearer';
}
