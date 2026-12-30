import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../src/config.js';
import { AuthManager } from '../src/omadaClient/auth.js';
import { OmadaClient } from '../src/omadaClient/index.js';
import { describeDocumentedPermission, lookupDocumentedPermission } from '../src/omadaClient/operation-permissions.js';
import { RequestHandler } from '../src/omadaClient/request.js';
import { wrapToolHandler } from '../src/server/common.js';
import { isExpectedUserError } from '../src/utils/http-errors.js';
import { clarifyPermissionMessage, formatPermissionRefusal, isPermissionMessage, preferFallbackFailure } from '../src/utils/permission-errors.js';
import { currentToolName, runWithToolName } from '../src/utils/tool-context.js';
import { createMockHttp, jsonResponse, omadaOk } from './helpers/mock-http.js';

const config: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
};

const site = { siteId: 's1', name: 'Home', omadacId: 'omada-1' };
const PERMISSION_MSG = 'The current user does not have permissions to access this page.';
const START_PATH = '/openapi/v1/omada-1/sites/s1/gateways/AA-BB-CC-DD-EE-03/speedTest';

function devicesPayload() {
    return omadaOk({
        totalRows: 1,
        data: [{ mac: 'AA-BB-CC-DD-EE-03', name: 'GW-1', type: 'gateway' }],
    });
}

describe('permission refusals', () => {
    it('formats a clear permission error with the tool, operation, documented permission, and controller text', async () => {
        const formatted = await runWithToolName('omada_wan_speed_test', async () => formatPermissionRefusal('POST', START_PATH, PERMISSION_MSG));
        expect(formatted).toBe(
            'The Omada controller denied omada_wan_speed_test (POST /openapi/v1/omada-1/sites/s1/gateways/AA-BB-CC-DD-EE-03/speedTest) for lack of permission. Required permission: Site Dashboard Manager Modify (Omada 6.3) or Site Dashboard Page Modify (Omada 6.5). Controller message: The current user does not have permissions to access this page.'
        );
        expect(isPermissionMessage(formatted)).toBe(true);
        expect(isExpectedUserError(formatted)).toBe(true);
        expect(isPermissionMessage('Operation forbidden')).toBe(false);
        expect(isPermissionMessage('Omada HTTP 404 for /speed-test: endpoint was not found on this controller.')).toBe(false);
        expect(clarifyPermissionMessage('GET', '/sites', 'missing')).toBe('missing');
        expect(clarifyPermissionMessage('GET', '/sites', undefined)).toBeUndefined();
        expect(clarifyPermissionMessage('GET', '/sites', '<html><body>bad</body></html>')).toBe('<html><body>bad</body></html>');
        expect(describeDocumentedPermission('GET', '/openapi/v1/omada-1/sites/s1/gateways/AA/speed-test-result')).toBe(
            'Site Dashboard Page View Only (Omada 6.5)'
        );
        expect(lookupDocumentedPermission('GET', '/openapi/v1/omada-1/sites?page=1')?.path).toBe('/openapi/v1/{omadacId}/sites');
        expect(clarifyPermissionMessage('POST', START_PATH, formatted)).toBe(formatted);
        expect(preferFallbackFailure(formatted, 'Omada HTTP 404 for /speed-test: endpoint was not found on this controller.')).toBe(formatted);
        expect(preferFallbackFailure('first', 'second')).toBe('second');
        expect(currentToolName()).toBeUndefined();
        expect(formatPermissionRefusal('GET', '/openapi/v1/omada-1/unknown', PERMISSION_MSG)).toContain('Omada request');
        expect(formatPermissionRefusal('GET', '/openapi/v1/omada-1/unknown', PERMISSION_MSG)).not.toContain('Required permission');
        expect(describeDocumentedPermission('GET', '/openapi/v1/omada-1/sites')).toBe('Global Dashboard Page View Only (Omada 6.5)');
        expect(describeDocumentedPermission('GET', '/openapi/v1/omada-1/upgrade/overview/critical')).toBe('Site Manual Firmware Upgrade View Only');
        expect(describeDocumentedPermission('GET', '/openapi/v1/omada-1/sites/s1/devices')).toContain('Site Device Manager View Only');
        expect(lookupDocumentedPermission('GET', '/openapi/v1/omada-1/sites/s1/report/all-tabs')?.path).toBe(
            '/openapi/v1/{omadacId}/sites/{siteId}/report/all-tabs'
        );
        expect(lookupDocumentedPermission('DELETE', START_PATH)).toBeUndefined();
        expect(describeDocumentedPermission('POST', '/openapi/v1/omada-1/sites/s1/gateways/AA/speed-test')).toBe(
            'Site Dashboard Page Modify (Omada 6.5)'
        );
        expect(lookupDocumentedPermission('PUT', '/openapi/v1/omada-1/sites/s1')?.path).toBe('/openapi/v1/{omadacId}/sites/{siteId}');
        expect(describeDocumentedPermission('PUT', '/openapi/v1/omada-1/sites/s1')).toBe(
            'Global Dashboard Manager Modify (Omada 6.3) or Global Dashboard Page Modify (Omada 6.4/6.5)'
        );
        expect(describeDocumentedPermission('PATCH', '/openapi/v1/omada-1/sites/s1/wireless-network/ssids/ssid-1/basic-config')).toBe(
            'Site Settings Manager Modify or Network Config Page Modify (Omada 6.3) or Site Network Config Page Modify or Network Config Page Modify (Omada 6.4/6.5)'
        );
        expect(describeDocumentedPermission('POST', '/openapi/v1/omada-1/sites')).toContain('Global Dashboard Page Modify (Omada 6.4/6.5)');
        expect(describeDocumentedPermission('POST', '/openapi/v1/omada-1/sites/s1/devices/AA/reboot')).toContain('Site Reboot Device Access');
        expect(describeDocumentedPermission('GET', '/openapi/v1/omada-1/scenarios')).toBe('Site Network Config Page View Only (Omada 6.4/6.5)');
    });

    it('rewrites a permission refusal on the request path and leaves a missing endpoint alone', async () => {
        const denied = createMockHttp(() => jsonResponse({ errorCode: -1, msg: PERMISSION_MSG }));
        const request = new RequestHandler(denied.client, new AuthManager(denied.client, config), config);
        const payload = await runWithToolName('omada_get_site', () =>
            request.get<{ errorCode: number; msg?: string }>(request.buildOrgPath('/sites/s1'))
        );
        expect(payload.msg).toContain('denied omada_get_site');
        expect(payload.msg).toContain('lack of permission');
        expect(payload.msg).toContain('Global Dashboard Manager View Only (Omada 6.3) or Global Dashboard Page View Only (Omada 6.5)');
        expect(payload.msg).toContain(PERMISSION_MSG);
        expect(() => request.ensureSuccess(payload)).toThrow(/lack of permission/);

        const missing = createMockHttp(() => jsonResponse({ msg: 'gone' }, 404));
        const missingRequest = new RequestHandler(missing.client, new AuthManager(missing.client, config), config);
        await expect(missingRequest.get('/openapi/v1/omada-1/sites/s1/gateways/AA/speed-test')).rejects.toThrow(/HTTP 404/);
        await expect(missingRequest.get('/openapi/v1/omada-1/sites/s1/gateways/AA/speed-test')).rejects.not.toThrow(/lack of permission/);

        const forbidden = createMockHttp(() => jsonResponse({ errorCode: -1005, msg: 'Operation forbidden' }));
        const forbiddenRequest = new RequestHandler(forbidden.client, new AuthManager(forbidden.client, config), config);
        const forbiddenPayload = await forbiddenRequest.get<{ msg?: string }>(forbiddenRequest.buildOrgPath('/sites'));
        expect(forbiddenPayload.msg).toBe('Operation forbidden');

        const httpDenied = createMockHttp(() => jsonResponse({ msg: PERMISSION_MSG }, 403));
        const httpRequest = new RequestHandler(httpDenied.client, new AuthManager(httpDenied.client, config), config);
        await expect(httpRequest.post(START_PATH, { body: {} })).rejects.toThrow(/lack of permission/);

        const putDenied = createMockHttp(() => jsonResponse({ errorCode: -1, msg: PERMISSION_MSG }));
        const putRequest = new RequestHandler(putDenied.client, new AuthManager(putDenied.client, config), config);
        const putPayload = await runWithToolName('omada_update_site', () =>
            putRequest.put<{ errorCode: number; msg?: string }>(putRequest.buildOrgPath('/sites/s1'), { body: { region: 'PT' } })
        );
        expect(putPayload.msg).toContain('denied omada_update_site');
        expect(putPayload.msg).toContain('PUT /openapi/v1/omada-1/sites/s1');
        expect(putPayload.msg).toContain('Global Dashboard Page Modify (Omada 6.4/6.5)');
        expect(putPayload.msg).toContain(PERMISSION_MSG);
    });

    it('does not hide a speed-test permission refusal behind the fallback 404', async () => {
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(omadaOk({ portUuids: ['wan-1'] }));
            }
            if (init.method === 'POST' && url.includes('/speedTest')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            if (init.method === 'POST' && url.includes('/speed-test')) {
                return jsonResponse({ errorCode: -1, msg: 'speed-test missing' }, 404);
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const handler = wrapToolHandler('omada_wan_speed_test', async () => {
            await omada.startWanSpeedTest(site, { wait: false });
            return { content: [{ type: 'text', text: 'started' }] };
        });
        const result = await handler({});
        expect(result.isError).toBe(true);
        const text = result.content[0] && 'text' in result.content[0] ? result.content[0].text : '';
        expect(text).toBe(
            'The Omada controller denied omada_wan_speed_test (POST /openapi/v1/omada-1/sites/s1/gateways/AA-BB-CC-DD-EE-03/speedTest) for lack of permission. Required permission: Site Dashboard Manager Modify (Omada 6.3) or Site Dashboard Page Modify (Omada 6.5). Controller message: The current user does not have permissions to access this page.'
        );
        expect(text).not.toMatch(/endpoint was not found/);
        expect(text).not.toMatch(/could not be started/);
        expect(
            requests.some((item) => item.init.method === 'POST' && item.url.includes('/speed-test') && !item.url.includes('speed-test-result'))
        ).toBe(true);
    });

    it('still falls back from a missing 6.3 speed-test path to the 6.5 path', async () => {
        const { client } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(omadaOk({ portUuids: ['wan-1'] }));
            }
            if (url.includes('/speedTest')) {
                return jsonResponse({ errorCode: -1, msg: 'speedTest missing' }, 404);
            }
            if (init.method === 'POST' && url.includes('/speed-test') && !url.includes('/speed-test-result')) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (url.includes('/speed-test-result')) {
                return jsonResponse(omadaOk({ status: 1 }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        await expect(omada.startWanSpeedTest(site, { wait: false })).resolves.toMatchObject({ started: true });
    });

    it('keeps a permission refusal on an optional WAN speed-test read and on a later result fallback', async () => {
        const wanClient = createMockHttp((url) => {
            if (url.includes('/devices')) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 1,
                        data: [{ mac: 'AA-BB-CC-DD-EE-03', name: 'GW-1', type: 'gateway' }],
                    })
                );
            }
            if (url.includes('speedTestResult')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            if (url.includes('speed-test-result')) {
                return jsonResponse({ errorCode: -1, msg: 'missing' }, 404);
            }
            if (url.includes('port-forwardings')) {
                return jsonResponse(omadaOk({ totalRows: 0, data: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, wanClient.client);
        const wan = await runWithToolName('omada_wan', () => omada.getWan(site, 'summary'));
        expect(wan.gateways).toEqual([expect.objectContaining({ speedTest: null })]);
        const warning = (wan.warnings as Array<{ source: string; message: string }>).find((item) => item.source === 'wan.speedTest');
        expect(warning?.message).toContain('denied omada_wan');
        expect(warning?.message).toContain('lack of permission');
        expect(warning?.message).toContain('Site Dashboard Manager View Only');
        expect(warning?.message).toContain(PERMISSION_MSG);
        expect(warning?.message).not.toMatch(/endpoint was not found/);

        const startThenDenied = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(omadaOk({ portUuids: ['wan-1'] }));
            }
            if (init.method === 'POST' && (url.includes('/speedTest') || url.includes('/speed-test'))) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (url.includes('speedTestResult')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            if (url.includes('speed-test-result')) {
                return jsonResponse({ errorCode: -1, msg: 'missing' }, 404);
            }
            return jsonResponse(omadaOk({}));
        });
        const starter = new OmadaClient(config, startThenDenied.client);
        await expect(starter.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).rejects.toThrow(/lack of permission/);
        await expect(starter.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).rejects.not.toThrow(/endpoint was not found/);
    });

    it('surfaces permission refusals on optional client last-health and report tab reads', async () => {
        const healthHttp = createMockHttp((url) => {
            if (url.includes('/clients?') || url.endsWith('/clients')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'Phone' }] }));
            }
            if (url.includes('/last-health')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            return jsonResponse(omadaOk({ points: [] }));
        });
        const healthClient = new OmadaClient(config, healthHttp.client);
        const health = await runWithToolName('omada_health', () => healthClient.getHealth(site, { view: 'client', client: 'Phone', hours: 1 }));
        const lastHealth = (health.warnings as Array<{ source: string; message: string }>).find((item) => item.source === 'health.clientLast');
        expect(lastHealth?.message).toContain('denied omada_health');
        expect(lastHealth?.message).toContain('lack of permission');
        expect(lastHealth?.message).toContain(PERMISSION_MSG);
        expect(lastHealth?.message).not.toBe('Client last-health is unavailable on this controller.');

        const reportHttp = createMockHttp((url) => {
            if (url.includes('/report/all-tabs')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            if (url.includes('/report/allTabs')) {
                return jsonResponse({ errorCode: -1, msg: 'missing' }, 404);
            }
            return jsonResponse(omadaOk({}));
        });
        const reports = await runWithToolName('omada_reports', () => new OmadaClient(config, reportHttp.client).getReports(site, {}));
        const tabs = (reports.warnings as Array<{ source: string; message: string }>).find((item) => item.source === 'reports.tabs');
        expect(tabs?.message).toContain('denied omada_reports');
        expect(tabs?.message).toContain('lack of permission');
        expect(tabs?.message).not.toMatch(/endpoint was not found/);

        const internetHttp = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/gateways/') && url.includes('/internet')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            if (url.includes('/internet')) {
                return jsonResponse({ errorCode: -1, msg: 'missing' }, 404);
            }
            if (init.method === 'POST') {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            return jsonResponse(omadaOk({}));
        });
        await expect(new OmadaClient(config, internetHttp.client).startWanSpeedTest(site, { wait: false })).rejects.toThrow(/lack of permission/);

        const siteInternetHttp = createMockHttp((url) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/gateways/') && url.includes('/internet')) {
                return jsonResponse({ errorCode: -1, msg: 'gateway internet failed' });
            }
            if (url.includes('/sites/s1/internet')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            return jsonResponse(omadaOk({}));
        });
        await expect(new OmadaClient(config, siteInternetHttp.client).startWanSpeedTest(site, { wait: false })).rejects.toThrow(/lack of permission/);

        const clientHealthHttp = createMockHttp((url) => {
            if (url.includes('/clients?') || url.endsWith('/clients')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'Phone' }] }));
            }
            if (url.includes('/health/detail')) {
                return jsonResponse({ errorCode: -1, msg: PERMISSION_MSG });
            }
            return jsonResponse(omadaOk({ points: [] }));
        });
        const clientHealth = await runWithToolName('omada_health', () =>
            new OmadaClient(config, clientHealthHttp.client).getHealth(site, { view: 'client', client: 'Phone', hours: 1 })
        );
        const detailWarning = (clientHealth.warnings as Array<{ source: string; message: string }>).find((item) => item.source === 'health.client');
        expect(detailWarning?.message).toContain('lack of permission');
        expect(detailWarning?.message).toContain(PERMISSION_MSG);
    });
});
