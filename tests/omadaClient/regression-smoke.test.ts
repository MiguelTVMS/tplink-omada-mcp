import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import type { HttpResponse } from '../../src/omadaClient/http.js';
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

const HTML_404 = '<!doctype html><html><head><title>404</title></head><body>Not Found</body></html>';

function htmlResponse(status: number, body: string): HttpResponse {
    return {
        status,
        ok: status >= 200 && status < 300,
        headers: new Headers(),
        json: () => Promise.reject(new Error('not json')),
        text: async () => body,
    };
}

function siteAndInventory(url: string): unknown | undefined {
    if (url.includes('/sites?') || url.endsWith('/sites')) {
        return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] });
    }
    if (url.includes('/devices') && !url.includes('/devices/')) {
        return omadaOk({
            totalRows: 2,
            data: [
                {
                    mac: 'AA-BB-CC-DD-EE-01',
                    name: 'Living AP',
                    type: 'ap',
                    model: 'EAP650',
                    ip: '192.168.1.2',
                    status: 1,
                    uptime: 3600,
                    firmwareVersion: '1.2.3',
                    cpuUtil: 11,
                    memUtil: 22,
                    extraField: 'keep-me',
                },
                {
                    mac: 'AA-BB-CC-DD-EE-02',
                    name: 'Gateway',
                    type: 'gateway',
                    ip: '192.168.1.1',
                    status: 1,
                },
            ],
        });
    }
    if (url.includes('/clients') && !url.includes('/clients/')) {
        return omadaOk({
            totalRows: 1,
            data: [
                {
                    mac: '11-22-33-44-55-66',
                    name: 'Phone',
                    ip: '192.168.1.20',
                    wireless: true,
                    ssid: 'HomeWiFi',
                    rssi: -48,
                    vlanId: 10,
                    trafficDown: 12345,
                },
            ],
        });
    }
    return undefined;
}

describe('live smoke-test regressions', () => {
    it('omada_wifi lists WLAN groups then SSIDs and never calls /wireless-network/ssids', async () => {
        const { client, requests } = createMockHttp((url) => {
            const shared = siteAndInventory(url);
            if (shared) {
                return jsonResponse(shared);
            }
            if (url.includes('/wireless-network/wlans') && !url.includes('/ssids')) {
                return jsonResponse(
                    omadaOk([
                        { wlanId: 'wlan-1', name: 'Default' },
                        { id: 'wlan-2', name: 'IoT' },
                    ])
                );
            }
            if (url.includes('/wireless-network/wlans/wlan-1/ssids')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ id: 'ssid1', name: 'HomeWiFi', ssidEnable: true, band: 3, security: 3 }] }));
            }
            if (url.includes('/wireless-network/wlans/wlan-2/ssids')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ id: 'ssid2', name: 'IoT', description: true, band: 1, security: 0 }] }));
            }
            if (url.includes('wifi-summary') || url.includes('/channels')) {
                return jsonResponse(omadaOk({ ok: true }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite('Home');
        const wifi = await omada.getWifi(site, 'summary');

        const urls = requests.map((item) => item.url);
        expect(urls.some((url) => url.includes('/wireless-network/wlans') && !url.includes('/ssids'))).toBe(true);
        expect(urls.some((url) => url.includes('/wireless-network/wlans/wlan-1/ssids'))).toBe(true);
        expect(urls.some((url) => url.includes('/wireless-network/wlans/wlan-2/ssids'))).toBe(true);
        expect(urls.some((url) => /\/wireless-network\/ssids(\?|$)/.test(url))).toBe(false);
        expect(wifi.ssids).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ name: 'HomeWiFi', wlanId: 'wlan-1' }),
                expect.objectContaining({ name: 'IoT', wlanId: 'wlan-2' }),
            ])
        );
    });

    it('omada_events with module=Client calls /logs/events and never /logs/clients', async () => {
        const { client, requests } = createMockHttp((url) => {
            const shared = siteAndInventory(url);
            if (shared) {
                return jsonResponse(shared);
            }
            if (url.includes('/logs/events')) {
                return jsonResponse(omadaOk({ data: [{ content: 'client-event', module: 'Client' }] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite('Home');
        const events = await omada.getEvents(site, { kind: 'events', module: 'Client', hours: 24, page: 1, pageSize: 20 });

        const eventRequests = requests.filter((item) => item.url.includes('/logs/'));
        expect(eventRequests.some((item) => item.url.includes('/logs/clients'))).toBe(false);
        const clientEvents = eventRequests.find((item) => item.url.includes('/logs/events'));
        expect(clientEvents).toBeDefined();
        const parsed = new URL(clientEvents!.url);
        expect(parsed.searchParams.get('filters.module')).toBe('Client');
        expect(parsed.searchParams.get('filters.timeStart')).toMatch(/^\d+$/);
        expect(parsed.searchParams.get('filters.timeEnd')).toMatch(/^\d+$/);
        expect(events).toHaveProperty('events');
    });

    it('omada_troubleshoot device timeline includes start and end query params', async () => {
        const { client, requests } = createMockHttp((url) => {
            const shared = siteAndInventory(url);
            if (shared) {
                return jsonResponse(shared);
            }
            if (url.includes('/aps/')) {
                return jsonResponse(omadaOk({ name: 'Living AP', mac: 'AA-BB-CC-DD-EE-01' }));
            }
            if (url.includes('/timeline')) {
                return jsonResponse(omadaOk({ connections: [] }));
            }
            if (url.includes('/logs/')) {
                return jsonResponse(omadaOk({ data: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite('Home');
        await omada.troubleshoot(site, 'Living AP');

        const timeline = requests.find((item) => item.url.includes('/devices/') && item.url.includes('/timeline'));
        expect(timeline).toBeDefined();
        const parsed = new URL(timeline!.url);
        expect(parsed.searchParams.get('start')).toMatch(/^\d+$/);
        expect(parsed.searchParams.get('end')).toMatch(/^\d+$/);
        expect(Number(parsed.searchParams.get('end'))).toBeGreaterThan(Number(parsed.searchParams.get('start')));
    });

    it('omits optional 404 HTML and -1001 payloads and records clean warnings', async () => {
        const { client } = createMockHttp((url) => {
            const shared = siteAndInventory(url);
            if (shared) {
                return jsonResponse(shared);
            }
            if (url.includes('speed-test-result') || url.includes('speedTestResult')) {
                return htmlResponse(404, HTML_404);
            }
            if (url.includes('/wan-status')) {
                return jsonResponse(omadaOk([{ name: 'WAN' }]));
            }
            if (url.includes('/timeline')) {
                return jsonResponse({ errorCode: -1001, msg: 'startTime should not be null / endTime should not be null' });
            }
            if (url.includes('/aps/')) {
                return jsonResponse(omadaOk({ name: 'Living AP', mac: 'AA-BB-CC-DD-EE-01' }));
            }
            if (url.includes('/logs/')) {
                return jsonResponse(omadaOk({ data: [] }));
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
        const wan = await omada.getWan(site, 'full');
        const serializedWan = JSON.stringify(wan);
        expect(serializedWan).not.toMatch(/<!doctype html/i);
        expect(serializedWan).not.toMatch(/<html/i);
        expect(wan.gateways).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    speedTest: null,
                }),
            ])
        );
        expect(wan.warnings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    source: 'wan.speedTest',
                    message: expect.stringMatching(/404|not found|speed-test-result|speedTestResult/i),
                }),
            ])
        );

        const diagnosis = await omada.troubleshoot(site, 'Living AP');
        expect(diagnosis.timeline).toBeNull();
        expect(JSON.stringify(diagnosis)).not.toMatch(/<!doctype html/i);
        expect(diagnosis.warnings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    source: 'device.timeline',
                    message: expect.stringContaining('startTime should not be null'),
                }),
            ])
        );
    });

    it('returns distinct summary and full payloads for devices and clients', async () => {
        const { client } = createMockHttp((url) => {
            const shared = siteAndInventory(url);
            if (shared) {
                return jsonResponse(shared);
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const site = await omada.resolveSite('Home');

        const summaryDevices = await omada.listDevices(site, undefined, 'summary');
        const fullDevices = await omada.listDevices(site, undefined, 'full');
        expect(JSON.stringify(summaryDevices)).not.toBe(JSON.stringify(fullDevices));
        expect(summaryDevices[0]).toEqual({
            name: 'Living AP',
            mac: 'AA-BB-CC-DD-EE-01',
            type: 'ap',
            model: 'EAP650',
            status: 1,
            ip: '192.168.1.2',
            uptime: 3600,
        });
        expect(fullDevices[0]).toMatchObject({ extraField: 'keep-me', firmwareVersion: '1.2.3', cpuUtil: 11 });

        const summaryClients = await omada.listClients(site, undefined, 'summary');
        const fullClients = await omada.listClients(site, undefined, 'full');
        expect(JSON.stringify(summaryClients)).not.toBe(JSON.stringify(fullClients));
        expect(summaryClients[0]).toMatchObject({ name: 'Phone', mac: '11-22-33-44-55-66', ssid: 'HomeWiFi', rssi: -48 });
        expect(summaryClients[0]).not.toHaveProperty('vlanId');
        expect(fullClients[0]).toMatchObject({ vlanId: 10, trafficDown: 12345 });
    });
});
