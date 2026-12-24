import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import { OmadaClient } from '../../src/omadaClient/index.js';
import { createMockHttp, jsonResponse, omadaOk } from '../helpers/mock-http.js';

const config: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
};

function clientWith(handler: (url: string) => unknown): OmadaClient {
    const { client } = createMockHttp((url) => jsonResponse(handler(url)));
    return new OmadaClient(config, client);
}

describe('OmadaClient', () => {
    it('lists global sites and resolves a single site automatically', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/sites?') || url.endsWith('/sites')) {
                return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] });
            }
            return omadaOk({});
        });
        await expect(omada.resolveSite()).resolves.toMatchObject({ siteId: 's1', name: 'Home', omadacId: 'omada-1' });
    });

    it('falls back to MSP site listing when global listing is forbidden', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/openapi/v1/msp/')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ siteId: 's1', siteName: 'Home', customerId: 'cust-1', customerName: 'Tenant' }],
                });
            }
            if (url.includes('/sites')) {
                return { errorCode: -1005, msg: 'Operation forbidden' };
            }
            return omadaOk({});
        });
        const sites = await omada.listSites();
        expect(omada.isMspMode()).toBe(true);
        expect(sites[0]).toMatchObject({ name: 'Home', customerId: 'cust-1' });
        await expect(omada.resolveSite('Home')).resolves.toMatchObject({ omadacId: 'cust-1' });
    });

    it('lists MSP sites when OMADA_MSP_ID is set and errors when customerId is missing', async () => {
        const { client } = createMockHttp(() => jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', siteName: 'Home' }] })));
        const omada = new OmadaClient({ ...config, mspId: 'msp-1' }, client);
        await omada.listSites();
        await expect(omada.resolveSite('s1')).rejects.toThrow(/customerId/);
    });

    it('resolves devices and clients and builds overview payloads', async () => {
        const omada = clientWith((url) => {
            if (/\/openapi\/v1\/[^/]+\/sites\?/.test(url) || url.endsWith('/sites')) {
                return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] });
            }
            if (url.includes('/devices') && !url.includes('/devices/')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { mac: 'AA-BB-CC-DD-EE-01', name: 'Living AP', type: 'ap', ip: '192.168.1.2', model: 'EAP' },
                        { mac: 'AA-BB-CC-DD-EE-02', name: 'Gateway', type: 'gateway', ip: '192.168.1.1' },
                        { mac: 'AA-BB-CC-DD-EE-03', name: 'Core Switch', type: 'switch', ip: '192.168.1.4' },
                    ],
                });
            }
            if (url.includes('/clients') && !url.includes('/clients/')) {
                return omadaOk({ totalRows: 1, data: [{ mac: '11-22-33-44-55-66', name: 'Phone', ip: '192.168.1.20', rssi: -50 }] });
            }
            if (url.includes('/aps/') && url.includes('/radios')) {
                return omadaOk({ radio2g: true });
            }
            if (url.includes('/wired-uplink')) {
                return omadaOk({ uplink: true });
            }
            if (url.includes('/aps/')) {
                return omadaOk({ name: 'Living AP', mac: 'AA-BB-CC-DD-EE-01', cpuUtil: 10 });
            }
            if (url.includes('/gateways/') && url.includes('wan-status')) {
                return omadaOk([{ name: 'WAN', internetState: 1 }]);
            }
            if (url.includes('/gateways/')) {
                return omadaOk({ name: 'Gateway', mac: 'AA-BB-CC-DD-EE-02' });
            }
            if (url.includes('/switches/')) {
                return omadaOk({ name: 'Switch', mac: 'AA-BB-CC-DD-EE-03' });
            }
            if (url.includes('speed-test-result')) {
                return omadaOk({ down: 100 });
            }
            if (url.includes('/clients/')) {
                return omadaOk({ name: 'Phone', mac: '11-22-33-44-55-66', rssi: -50, active: true });
            }
            if (url.includes('wifi-summary') || url.includes('/channels') || url.includes('isp/load')) {
                return omadaOk({ ok: true });
            }
            if (url.includes('/wireless-network/wlans') && !url.includes('/ssids')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/wireless-network/wlans/') && url.includes('/ssids')) {
                return omadaOk({ totalRows: 1, data: [{ id: 'ssid1', name: 'HomeWiFi', ssidEnable: true, band: 3, security: 3 }] });
            }
            if (url.includes('lan-networks')) {
                return omadaOk({ totalRows: 1, data: [{ id: 'lan1', name: 'LAN', vlan: 1 }] });
            }
            if (url.includes('/dhcp')) {
                return omadaOk({ totalRows: 1, data: [{ mac: '11-22-33-44-55-66', ip: '192.168.1.20' }] });
            }
            if (url.includes('/dns')) {
                return omadaOk({ totalRows: 1, data: [{ name: 'nas', domain: 'nas.local', type: 0, enable: true }] });
            }
            if (url.includes('port-forwardings')) {
                return omadaOk({ totalRows: 1, data: [{ name: 'https', forwardIp: '192.168.1.20' }] });
            }
            if (url.includes('/logs/alerts')) {
                return omadaOk({ data: [{ content: 'alert' }] });
            }
            if (url.includes('/logs/events')) {
                return omadaOk({ data: [{ content: 'event' }] });
            }
            if (url.includes('controller-status')) {
                return omadaOk({ controllerVersion: '6.5.0' });
            }
            if (url.includes('/dashboard/card/overview')) {
                return omadaOk([{ type: 'ap', total: 1 }]);
            }
            if (/\/sites\/s1(\?|$)/.test(url)) {
                return omadaOk({ siteId: 's1', name: 'Home', region: 'Portugal', timeZone: 'UTC', scenario: 'Home' });
            }
            if (url.includes('/timeline') || url.includes('client-timeline') || url.includes('client-history') || url.includes('client-connection')) {
                return omadaOk({ data: [] });
            }
            return omadaOk({});
        });

        const site = await omada.resolveSite('Home');
        expect(await omada.getControllerStatus()).toMatchObject({ controllerVersion: '6.5.0' });
        expect(await omada.getSite('Home', 'summary')).toMatchObject({ name: 'Home', region: 'Portugal' });
        expect(await omada.getSite('Home', 'full')).toHaveProperty('resolved');
        expect(await omada.getNetworkOverview(site)).toEqual([{ type: 'ap', total: 1 }]);
        const device = await omada.resolveDevice(site, 'Living AP');
        expect(await omada.getDeviceDetail(site, device, 'summary')).toMatchObject({ name: 'Living AP' });
        expect(await omada.getDeviceDetail(site, device, 'full')).toMatchObject({ radios: { radio2g: true } });
        const gw = await omada.resolveDevice(site, 'Gateway');
        expect(await omada.getDeviceDetail(site, gw, 'full')).toMatchObject({ name: 'Gateway' });
        const sw = await omada.resolveDevice(site, 'Core Switch');
        expect(await omada.getDeviceDetail(site, sw, 'summary')).toMatchObject({ name: 'Switch' });
        const unknown = { mac: 'AA-BB-CC-DD-EE-99', type: 'olt' };
        expect(await omada.getDeviceDetail(site, unknown, 'summary')).toMatchObject({ type: 'olt' });
        const client = await omada.resolveClient(site, 'Phone');
        expect(await omada.getClientDetail(site, client, 'summary')).toMatchObject({ name: 'Phone' });
        expect(await omada.getClientDetail(site, client, 'full')).toHaveProperty('history');
        expect(await omada.getWifi(site, 'summary')).toHaveProperty('ssids');
        expect(await omada.getWifi(site, 'full')).toHaveProperty('ssids');
        expect(await omada.getNetwork(site, 'summary')).toHaveProperty('lans');
        expect(await omada.getNetwork(site, 'full')).toHaveProperty('dhcpReservations');
        expect(await omada.getWan(site, 'summary')).toHaveProperty('portForwards');
        expect(await omada.getWan(site, 'full')).toHaveProperty('gateways');
        const events = await omada.getEvents(site, { kind: 'all' });
        expect(events).toHaveProperty('alerts');
        expect(await omada.getEvents(site, { kind: 'events', module: 'Client' })).toHaveProperty('events');
        expect(await omada.troubleshoot(site, 'Living AP')).toMatchObject({ kind: 'device' });
        expect(await omada.troubleshoot(site, 'Phone')).toMatchObject({ kind: 'client' });
    });

    it('throws clear errors for missing or ambiguous sites and devices', async () => {
        const omada = clientWith((url) => {
            if (/\/openapi\/v1\/[^/]+\/sites\?/.test(url)) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { siteId: 's1', name: 'Home' },
                        { siteId: 's2', name: 'Office' },
                    ],
                });
            }
            if (url.includes('/devices')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { mac: 'AA-BB-CC-DD-EE-01', name: 'Living AP', type: 'ap' },
                        { mac: 'AA-BB-CC-DD-EE-02', name: 'Office AP', type: 'ap' },
                    ],
                });
            }
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return omadaOk({});
        });
        await expect(omada.resolveSite()).rejects.toThrow(/Multiple sites/);
        await expect(omada.resolveSite('missing')).rejects.toThrow(/was not found/);
        const site = await omada.resolveSite('s1');
        await expect(omada.resolveDevice(site, 'AP')).rejects.toThrow(/ambiguous/);
        await expect(omada.resolveDevice(site, 'nope')).rejects.toThrow(/not found/);
        await expect(omada.resolveClient(site, 'nope')).rejects.toThrow(/not found/);
        await expect(omada.troubleshoot(site, 'nope')).rejects.toThrow(/not found/);
    });

    it('covers remaining site, event, wifi, and client resolution branches', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/sites?')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { siteId: 's1', name: 'Home' },
                        { siteId: 's2', name: 'Office' },
                    ],
                });
            }
            if (url.includes('/clients') && !url.includes('/clients/')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { mac: '11-22-33-44-55-01', name: 'Phone A' },
                        { mac: '11-22-33-44-55-02', hostName: 'Phone B' },
                    ],
                });
            }
            if (url.includes('/wireless-network/wlans') && !url.includes('/ssids')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/ssids')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ name: 'Guest', band: 4, security: 4, vlanEnable: false }],
                });
            }
            if (url.includes('/logs/alerts') || url.includes('/logs/events')) {
                return omadaOk({ data: [] });
            }
            if (url.includes('wifi-summary') || url.includes('/channels')) {
                return omadaOk({ ok: true });
            }
            return omadaOk({});
        });

        await expect(omada.resolveSite('Home')).resolves.toMatchObject({ siteId: 's1' });
        const site = await omada.resolveSite('s1');
        await expect(omada.resolveClient(site, 'Phone')).rejects.toThrow(/ambiguous/);
        expect(await omada.getWifi(site, 'summary')).toMatchObject({
            ssids: [expect.objectContaining({ security: 'ppsk-without-radius', bands: ['6GHz'] })],
        });
        expect(await omada.getEvents(site, { kind: 'alerts', module: 'System' })).toHaveProperty('alerts');
        expect(await omada.getEvents(site, { kind: 'events', module: 'System' })).toHaveProperty('events');
        expect(await omada.getEvents(site, { kind: 'all' })).toHaveProperty('events');
    });

    it('reads the 6.3 speedTestResult path for omada_wan when speed-test-result is missing', async () => {
        const { client, requests } = createMockHttp((url) => {
            if (/\/openapi\/v1\/[^/]+\/sites\?/.test(url) || url.endsWith('/sites')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] }));
            }
            if (url.includes('/devices')) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 1,
                        data: [{ mac: 'AA-BB-CC-DD-EE-02', name: 'Gateway', type: 'gateway', ip: '192.168.1.1' }],
                    })
                );
            }
            if (url.includes('speed-test-result')) {
                return jsonResponse({ errorCode: -1, msg: 'not found' }, 404);
            }
            if (url.includes('speedTestResult')) {
                return jsonResponse(omadaOk({ status: 1, portSpeedResults: [{ down: 940, up: 910 }] }));
            }
            if (url.includes('wan-status')) {
                return jsonResponse(omadaOk([{ name: 'WAN' }]));
            }
            if (url.includes('isp/load')) {
                return jsonResponse(omadaOk({ ok: true }));
            }
            if (url.includes('port-forwardings')) {
                return jsonResponse(omadaOk({ totalRows: 0, data: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite('Home');
        const wan = await omada.getWan(site, 'summary');
        expect(wan.gateways).toEqual([
            expect.objectContaining({
                speedTest: { status: 1, portSpeedResults: [{ down: 940, up: 910 }] },
            }),
        ]);
        expect(wan.warnings).toEqual([]);
        expect(requests.some((item) => item.url.includes('speedTestResult'))).toBe(true);
    });

    it('falls back to speed-test-result and warns only when both speed-test result paths fail', async () => {
        const site = { siteId: 's1', name: 'Home', omadacId: 'omada-1' };
        const camelThenKebab = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-02', name: 'Gateway', type: 'gateway' }] });
            }
            if (url.includes('speedTestResult')) {
                throw new Error('camel offline');
            }
            if (url.includes('speed-test-result')) {
                return omadaOk({ status: 0, portSpeedResults: [] });
            }
            return omadaOk({});
        });
        const fallback = await camelThenKebab.getWan(site, 'summary');
        expect(fallback.gateways).toEqual([expect.objectContaining({ speedTest: { status: 0, portSpeedResults: [] } })]);

        const bothFail = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-02', name: 'Gateway', type: 'gateway' }] });
            }
            if (url.includes('speedTestResult') || url.includes('speed-test-result')) {
                return { errorCode: -1, msg: 'result missing' };
            }
            return omadaOk({});
        });
        const failed = await bothFail.getWan(site, 'summary');
        expect(failed.gateways).toEqual([expect.objectContaining({ speedTest: null })]);
        expect(failed.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'wan.speedTest' })]));
    });
});
