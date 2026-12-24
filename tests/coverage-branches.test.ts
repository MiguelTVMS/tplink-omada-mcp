import type { IncomingMessage, ServerResponse } from 'node:http';

import { describe, expect, it, vi } from 'vitest';

import type { EnvironmentConfig, OmadaConnectionConfig } from '../src/config.js';
import { AuthManager } from '../src/omadaClient/auth.js';
import { OmadaClient } from '../src/omadaClient/index.js';
import { RequestHandler } from '../src/omadaClient/request.js';
import { createServer } from '../src/server/common.js';
import { SessionManager } from '../src/server/sessions.js';
import { handleStreamRequest, isAuthorized, type StreamTransportState } from '../src/server/stream.js';
import { registerAllTools } from '../src/tools/index.js';
import { formatMac, pickBestMatch } from '../src/utils/identifiers.js';
import { createMockHttp, jsonResponse, omadaOk } from './helpers/mock-http.js';

const apiConfig: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
};

const oauthConfig: OmadaConnectionConfig = {
    ...apiConfig,
    authMode: 'client-credentials',
    apiKey: undefined,
    clientId: 'id',
    clientSecret: 'secret',
};

describe('branch coverage for smoke-test follow-up', () => {
    it('covers auth refresh, expiry, and HTTP failure branches', async () => {
        const expired = createMockHttp(() => jsonResponse({ errorCode: -1 }, 500));
        const auth = new AuthManager(expired.client, oauthConfig);
        await expect(auth.getAccessToken()).rejects.toThrow(/authentication failed/);

        const noRefresh = createMockHttp(() => jsonResponse(omadaOk({ accessToken: 'AT', tokenType: 'bearer', expiresIn: Number.NaN })));
        const refreshAuth = new AuthManager(noRefresh.client, oauthConfig);
        await refreshAuth.getAccessToken();
        refreshAuth.clearToken();
        await expect(refreshAuth.getAccessToken()).resolves.toBe('AT');

        const throwing = new AuthManager(expired.client, oauthConfig);
        (throwing as unknown as { refreshToken?: string }).refreshToken = undefined;
        await expect(
            (throwing as unknown as { authenticate: (grant: 'refresh_token') => Promise<void> }).authenticate('refresh_token')
        ).rejects.toThrow(/No refresh token/);
    });

    it('covers request sanitization, auth codes, and omitted query params', async () => {
        const htmlJson = createMockHttp(() => jsonResponse({ errorCode: -1, msg: '<html><body>bad</body></html>' }, 400));
        const htmlRequest = new RequestHandler(htmlJson.client, new AuthManager(htmlJson.client, apiConfig), apiConfig);
        const htmlPayload = await htmlRequest.get<{ errorCode: number; msg?: string }>(htmlRequest.buildOrgPath('/sites'));
        expect(htmlPayload.msg).toContain('HTTP 400');
        expect(htmlPayload.msg).not.toMatch(/<html/i);

        const expected = new RequestHandler(htmlJson.client, new AuthManager(htmlJson.client, apiConfig), apiConfig);
        expect(() => expected.ensureSuccess({ errorCode: -1, msg: 'Device was not found' })).toThrow(/not found/);
        expect(() => expected.ensureSuccess({ errorCode: -1 })).toThrow(/Omada API request failed/);

        const noCode = createMockHttp(() => ({
            status: 503,
            ok: false,
            headers: new Headers(),
            json: async () => ({ msg: 'unavailable' }),
            text: async () => 'unavailable',
        }));
        const bare = new RequestHandler(noCode.client, new AuthManager(noCode.client, apiConfig), apiConfig);
        await expect(bare.get('/x')).rejects.toThrow(/HTTP 503/);

        const params = createMockHttp(() => jsonResponse(omadaOk({ ok: true })));
        const paramRequest = new RequestHandler(params.client, new AuthManager(params.client, apiConfig), apiConfig);
        await paramRequest.get(paramRequest.buildOrgPath('/sites'), { params: { page: 1, skip: undefined } });
        expect(params.requests[0]?.url).toContain('page=1');
        expect(params.requests[0]?.url).not.toContain('skip=');

        let calls = 0;
        const forbidden = createMockHttp((url) => {
            if (url.includes('/openapi/authorize/token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 7200 }));
            }
            calls += 1;
            if (calls === 1) {
                return jsonResponse({ errorCode: -44116, msg: 'denied' }, 403);
            }
            return jsonResponse(omadaOk({ ok: true }));
        });
        const retrying = new RequestHandler(forbidden.client, new AuthManager(forbidden.client, oauthConfig), oauthConfig);
        await expect(retrying.get(retrying.buildOrgPath('/sites'))).resolves.toEqual(omadaOk({ ok: true }));
    });

    it('covers wifi group shapes, optional failures, and list defaults', async () => {
        const { client } = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] }));
            }
            if (url.includes('/wireless-network/wlans') && !url.includes('/ssids')) {
                return jsonResponse(omadaOk({ data: [{ name: 'missing-id' }, { wlanId: 'wlan-1', name: 'Default' }] }));
            }
            if (url.includes('/ssids')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ name: 'Home', band: 7, security: 2, vlanEnable: true, vlanId: 20 }] }));
            }
            if (url.includes('wifi-summary') || url.includes('/channels')) {
                return jsonResponse({ errorCode: -1, msg: 'optional down' });
            }
            if (url.includes('/devices') && !url.includes('/devices/')) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 1,
                        data: [{ mac: 'AA-BB-CC-DD-EE-01', name: 'AP', type: 'ap', modelName: 'EAP', uptime: '1h' }],
                    })
                );
            }
            if (url.includes('/clients') && !url.includes('/clients/')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ mac: '11-22-33-44-55-66', hostName: 'phone' }] }));
            }
            if (url.includes('/aps/') && url.includes('/radios')) {
                throw new Error('<html>radio fail</html>');
            }
            if (url.includes('/wired-uplink')) {
                return jsonResponse({ errorCode: -2 });
            }
            if (url.includes('/aps/')) {
                return jsonResponse(omadaOk({ name: 'AP', mac: 'AA-BB-CC-DD-EE-01' }));
            }
            if (url.includes('client-history') || url.includes('client-connection') || url.includes('client-timeline')) {
                return jsonResponse({ errorCode: -1001, msg: 'missing window' });
            }
            if (url.includes('/clients/')) {
                return jsonResponse(omadaOk({ name: 'phone', mac: '11-22-33-44-55-66' }));
            }
            if (url.includes('/timeline')) {
                throw 'timeline boom';
            }
            if (url.includes('/logs/')) {
                return jsonResponse(omadaOk({ data: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(apiConfig, client);
        const site = await omada.resolveSite();
        const wifi = await omada.getWifi(site, 'full');
        expect(wifi.ssids).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Home' })]));
        expect(wifi.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'wifi.summary' })]));

        expect(await omada.listDevices(site)).toEqual([expect.objectContaining({ name: 'AP', model: 'EAP' })]);
        expect(await omada.listClients(site)).toEqual([expect.objectContaining({ name: 'phone' })]);

        const device = await omada.resolveDevice(site, 'AP');
        const detail = await omada.getDeviceDetail(site, device, 'full');
        expect(detail.radios).toBeNull();
        expect(detail.uplink).toBeNull();

        const clientMatch = await omada.resolveClient(site, 'phone');
        const clientDetail = await omada.getClientDetail(site, clientMatch, 'full');
        expect(clientDetail.history).toBeNull();

        const deviceDiagnosis = await omada.troubleshoot(site, 'AP');
        expect(deviceDiagnosis.timeline).toBeNull();
        const clientDiagnosis = await omada.troubleshoot(site, 'phone');
        expect(clientDiagnosis.kind).toBe('client');
    });

    it('covers tool detail defaults, warning extraction, and non-error throws', async () => {
        const server = createServer();
        const client = {
            listSites: vi.fn(async () => [{ siteId: 's1', name: 'Home' }]),
            getSite: vi.fn(async () => ({ siteId: 's1' })),
            resolveSite: vi.fn(async () => ({ siteId: 's1', name: 'Home', omadacId: 'omada-1' })),
            isMspMode: vi.fn(() => true),
            getControllerStatus: vi.fn(() => Promise.reject('offline')),
            getNetworkOverview: vi.fn(async () => []),
            getWan: vi.fn(async () => ({ gateways: [], warnings: [{ source: 'wan.speedTest', message: 'missing' }] })),
            listDevices: vi.fn(async () => []),
            resolveDevice: vi.fn(async () => ({ mac: 'AA', name: 'AP' })),
            getDeviceDetail: vi.fn(async () => ({ name: 'AP', warnings: [{ source: 'device.radios', message: 'nope' }] })),
            listClients: vi.fn(async () => []),
            resolveClient: vi.fn(async () => ({ mac: 'BB', name: 'Phone' })),
            getClientDetail: vi.fn(async () => ({ name: 'Phone', warnings: [{ source: 'client.history', message: 'nope' }] })),
            getWifi: vi.fn(async () => ({ ssids: [], warnings: [{ source: 'wifi.channels', message: 'nope' }] })),
            getNetwork: vi.fn(async () => ({ lans: [] })),
            getEvents: vi.fn(async () => ({ alerts: [] })),
            troubleshoot: vi.fn(async () => ({ kind: 'device', warnings: [{ source: 'device.timeline', message: 'nope' }] })),
            getFleet: vi.fn(async () => ({ sites: [], warnings: [{ source: 'msp.customers', message: 'nope' }] })),
            getSwitchPorts: vi.fn(async () => ({ overview: [], warnings: [{ source: 'switch.overview', message: 'nope' }] })),
            getSecurityPolicy: vi.fn(async () => ({ firewall: {}, warnings: [{ source: 'security.firewall', message: 'nope' }] })),
            getVpn: vi.fn(async () => ({ siteToSite: [], warnings: [{ source: 'vpn.s2s', message: 'nope' }] })),
            getRf: vi.fn(async () => ({ channels: {}, warnings: [{ source: 'rf.channels', message: 'nope' }] })),
            getFirmware: vi.fn(async () => ({ models: [], warnings: [{ source: 'firmware.models', message: 'nope' }] })),
            getAudit: vi.fn(async () => ({ scope: 'site', logs: [] })),
            getMspCustomers: vi.fn(async () => ({ customers: [], warnings: [{ source: 'msp.customers', message: 'nope' }] })),
            startWanSpeedTest: vi.fn(async () => ({ started: true })),
            getHealth: vi.fn(async () => ({ view: 'site', warnings: [{ source: 'health.site', message: 'nope' }] })),
            getIncidents: vi.fn(async () => ({ overview: {}, warnings: [{ source: 'incidents.overview', message: 'nope' }] })),
            getReports: vi.fn(async () => ({ tabs: [], warnings: [{ source: 'reports.tabs', message: 'nope' }] })),
        };
        registerAllTools(server, client as never);
        const registered = (
            server as unknown as {
                _registeredTools: Record<
                    string,
                    { handler: (args: unknown, extra: unknown) => Promise<{ structuredContent: Record<string, unknown> }> }
                >;
            }
        )._registeredTools;
        const invoke = async (name: string, args: Record<string, unknown>) => registered[name]!.handler(args, {});

        expect((await invoke('omada_overview', { detail: 'full' })).structuredContent.warnings).toEqual([
            { source: 'wan.speedTest', message: 'missing' },
        ]);
        expect((await invoke('omada_overview', {})).structuredContent.controller).toEqual({ error: 'offline' });
        await invoke('omada_list_devices', { detail: 'full' });
        await invoke('omada_get_device', { device: 'AP', detail: 'full' });
        await invoke('omada_find_clients', { detail: 'full' });
        await invoke('omada_get_client', { client: 'Phone', detail: 'full' });
        await invoke('omada_wifi', { detail: 'full' });
        await invoke('omada_network', { detail: 'full' });
        expect((await invoke('omada_wan', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        await invoke('omada_events', {});
        expect((await invoke('omada_troubleshoot', { target: 'AP' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_fleet', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_switch_ports', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_security_policy', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_vpn', {})).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_rf', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_firmware', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_msp', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        await invoke('omada_audit', { scope: 'global' });
        await invoke('omada_wan_speed_test', {});
        expect((await invoke('omada_health', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_incidents', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        expect((await invoke('omada_reports', { detail: 'full' })).structuredContent.warnings).toHaveLength(1);
        await invoke('omada_get_site', {});
        await invoke('omada_list_sites', { detail: 'full' });
    });

    it('covers identifier hostName matching and stream auth/session branches', async () => {
        expect(pickBestMatch('laptop', [{ hostName: 'laptop', mac: 'AA-BB-CC-DD-EE-01' }]).match?.hostName).toBe('laptop');
        expect(
            pickBestMatch('lap', [
                { hostName: 'laptop', mac: 'AA-BB-CC-DD-EE-01' },
                { hostName: 'laptop-2', mac: 'AA-BB-CC-DD-EE-02' },
            ]).match?.hostName
        ).toBeUndefined();
        expect(formatMac('AABBCCDDEEFF')).toBe('AA-BB-CC-DD-EE-FF');

        expect(isAuthorized({ headers: { authorization: 'Bearer token' } } as IncomingMessage, undefined)).toBe(false);
        expect(isAuthorized({ headers: { authorization: ['Bearer token'] } } as unknown as IncomingMessage, 'token')).toBe(false);

        const config = {
            httpAuthToken: 'token',
            httpAllowedOrigins: ['*'],
            httpMaxSessions: 2,
            httpSessionIdleTimeoutMs: 1000,
            baseUrl: 'https://controller.example',
            omadacId: 'omada-1',
            authMode: 'api-key',
            apiKey: 'AK-abc',
            strictSsl: true,
            requestTimeout: 1000,
        } as EnvironmentConfig;

        const sessions = new SessionManager<StreamTransportState>(4, 1000);
        const res = {
            statusCode: 200,
            writeHead: vi.fn(),
            end: vi.fn(),
            headersSent: false,
        } as unknown as ServerResponse;
        const req = {
            headers: { authorization: 'Bearer token', 'mcp-session-id': ['sess-1'] },
            on: vi.fn((_event: string, handler: () => void) => handler()),
        } as unknown as IncomingMessage;

        await handleStreamRequest(
            config,
            { headers: { authorization: 'Bearer token' }, on: vi.fn() } as unknown as IncomingMessage,
            res,
            {},
            sessions
        );
        await handleStreamRequest(config, req, res, {}, sessions);
        const state = sessions.get('sess-1');
        await state?.close();
        await sessions.closeAll();
    });
});
