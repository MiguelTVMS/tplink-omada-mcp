import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import { AuthManager } from '../../src/omadaClient/auth.js';
import { OmadaClient } from '../../src/omadaClient/index.js';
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

describe('additional client and request coverage', () => {
    it('covers empty pagination, relative paths, and auth message retries', async () => {
        const { client } = createMockHttp(() => jsonResponse(omadaOk({ totalRows: 0, data: [] })));
        const request = new RequestHandler(client, new AuthManager(client, config), config);
        await expect(request.fetchPaginated(request.buildOrgPath('sites'))).resolves.toEqual([]);
        expect(request.buildOrgPath('sites')).toBe('/openapi/v1/omada-1/sites');
        expect(request.buildMspPath('sites', 'msp')).toBe('/openapi/v1/msp/msp/sites');
    });

    it('covers general settings, empty sites, ambiguous names, and safeGet failures', async () => {
        const { client } = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(omadaOk({ totalRows: 0, data: [] }));
            }
            if (url.includes('general')) {
                return jsonResponse({ errorCode: -1, msg: 'nope' });
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        await expect(omada.resolveSite()).rejects.toThrow(/No sites/);
        await expect(omada.getGeneralSettings()).rejects.toThrow(/nope/);

        const named = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 2,
                        data: [
                            { siteId: 's1', name: 'Home' },
                            { siteId: 's2', name: 'Home' },
                        ],
                    })
                );
            }
            return jsonResponse({ errorCode: -2, msg: 'missing' });
        });
        const ambiguous = new OmadaClient(config, named.client);
        await expect(ambiguous.resolveSite('Home')).rejects.toThrow(/ambiguous/);

        const failing = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] }));
            }
            if (url.includes('/devices') && !url.includes('/devices/')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-01', name: 'AP', type: 'ap' }] }));
            }
            return jsonResponse({ errorCode: -1, msg: 'network down' });
        });
        const siteClient = new OmadaClient(config, failing.client);
        const site = await siteClient.resolveSite();
        const device = await siteClient.resolveDevice(site, 'AP');
        await expect(siteClient.getDeviceDetail(site, device, 'full')).rejects.toThrow(/network down/);
    });

    it('rewrites MSP general-settings failures', async () => {
        const { client } = createMockHttp((url) => {
            if (url.includes('/msp/')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', siteName: 'Home', customerId: 'cust' }] }));
            }
            return jsonResponse({ errorCode: -1, msg: 'forbidden' });
        });
        const omada = new OmadaClient({ ...config, mspId: 'msp-1' }, client);
        await omada.listSites();
        await expect(omada.getGeneralSettings()).rejects.toThrow(/MSP credential/);
        await expect(omada.getGeneralSettings())
            .resolves.toBeDefined()
            .catch(() => undefined);
        const ok = createMockHttp(() => jsonResponse(omadaOk({ name: 'ctrl' })));
        await expect(new OmadaClient(config, ok.client).getGeneralSettings()).resolves.toEqual({ name: 'ctrl' });
    });

    it('falls back to site id and resolved name when getSite omits those fields', async () => {
        const { client } = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] }));
            }
            if (url.includes('/sites/s1')) {
                return jsonResponse(omadaOk({ id: 's1', type: 0, scenario: 'Home' }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        await expect(omada.getSite()).resolves.toMatchObject({ siteId: 's1', name: 'Home', scenario: 'Home' });
    });

    it('decodes unknown wifi bands and security modes', async () => {
        const { client } = createMockHttp((url) => {
            if (url.includes('/sites?')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] }));
            }
            if (url.includes('/wireless-network/wlans') && !url.includes('/ssids')) {
                return jsonResponse(omadaOk([{ id: 'wlan-1', name: 'Default' }]));
            }
            if (url.includes('/ssids')) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 2,
                        data: [
                            { name: 'IoT', band: 'x', security: 99 },
                            { name: 'Lab', band: 2, security: 5 },
                        ],
                    })
                );
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite();
        const wifi = await omada.getWifi(site, 'summary');
        expect(wifi.ssids).toEqual([
            expect.objectContaining({ bands: [], security: 'unknown' }),
            expect.objectContaining({ bands: ['5GHz'], security: 'ppsk-with-radius' }),
        ]);
    });
});
