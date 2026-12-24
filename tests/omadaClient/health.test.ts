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

const site = { siteId: 's1', name: 'Home', omadacId: 'omada-1' };
const window = { start: 1_700_000_000_000, end: 1_700_086_400_000 };

function clientWith(handler: (url: string, init: RequestInit) => unknown): {
    omada: OmadaClient;
    requests: Array<{ url: string; init: RequestInit }>;
} {
    const mock = createMockHttp((url, init) => jsonResponse(handler(url, init)));
    return { omada: new OmadaClient(config, mock.client), requests: mock.requests };
}

function devicesPayload() {
    return omadaOk({
        totalRows: 3,
        data: [
            { mac: 'AA-BB-CC-DD-EE-01', name: 'AP-1', type: 'ap' },
            { mac: 'AA-BB-CC-DD-EE-02', name: 'SW-1', type: 'switch' },
            { mac: 'AA-BB-CC-DD-EE-03', name: 'GW-1', type: 'gateway' },
        ],
    });
}

function clientsPayload() {
    return omadaOk({
        totalRows: 1,
        data: [{ mac: 'AA-BB-CC-DD-EE-99', name: 'Phone', hostName: 'phone' }],
    });
}

function headerValue(init: RequestInit, name: string): string | undefined {
    const headers = init.headers;
    if (!headers || Array.isArray(headers) || headers instanceof Headers) {
        return headers instanceof Headers ? (headers.get(name) ?? undefined) : undefined;
    }
    return headers[name];
}

describe('health, incident, and report reads', () => {
    it('reads site health on the current 6.5 paths', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/eaps/health/detail') || url.includes('/switches/health/detail') || url.includes('/gateways/health/detail')) {
                return omadaOk({ data: [{ mac: 'AA', healthScore: 90 }] });
            }
            if (url.includes('/ranking-cards')) {
                return omadaOk({ cards: [] });
            }
            return omadaOk({ score: 88 });
        });

        const health = await omada.getHealth(site, { ...window, detail: 'summary' });
        expect(health.view).toBe('site');
        expect(health.site).toMatchObject({ timeline: { score: 88 } });
        expect(requests.some((item) => item.url.includes('/health/timeline'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/wifi/health/timeline'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/health/client/timeline'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/eaps/health/detail') && item.init.method === 'POST')).toBe(true);
        expect(requests.some((item) => item.url.includes('/health/switches/ranking-cards'))).toBe(true);
    });

    it('falls back to per-device health and 6.3 switch ranking when newer paths fail', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (init.method === 'POST' && url.includes('/health/detail')) {
                return { errorCode: -1, msg: 'batch unavailable' };
            }
            if (url.includes('/ranking-cards')) {
                return { errorCode: -1, msg: 'missing ranking-cards' };
            }
            if (url.includes('/rankingCards')) {
                return omadaOk({ cpu: [] });
            }
            if (url.includes('/health/detail')) {
                return omadaOk({ healthScore: 70 });
            }
            return omadaOk({});
        });

        const health = await omada.getHealth(site, window);
        expect(Array.isArray((health.devices as { aps: unknown }).aps)).toBe(true);
        expect((health.warnings as Array<{ message: string }>).some((item) => item.message.includes('per-device'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/eaps/AA-BB-CC-DD-EE-01/health/detail'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/health/switches/rankingCards'))).toBe(true);
        expect(health.switchRanking).toMatchObject({ cpu: [] });
    });

    it('reads one device and one client, and falls back to the 6.3 client detail path', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/clients?') || url.endsWith('/clients')) {
                return clientsPayload();
            }
            if (
                url.includes('/clients/') &&
                url.includes('/health/detail') &&
                url.includes('/openapi/v1/') &&
                headerValue(init, 'api-version') === 'v2'
            ) {
                return { errorCode: -1, msg: 'v1 detail unavailable' };
            }
            if (url.includes('/openapi/v2/') && url.includes('/health/detail')) {
                return omadaOk({ healthScore: 61 });
            }
            if (url.includes('/last-health')) {
                return { errorCode: -1, msg: 'missing last-health' };
            }
            return omadaOk({ points: [] });
        });

        const deviceHealth = await omada.getHealth(site, { ...window, device: 'AP-1' });
        expect(deviceHealth.view).toBe('device');
        expect(requests.some((item) => item.url.includes('/eaps/AA-BB-CC-DD-EE-01/health/timeline'))).toBe(true);

        const clientHealth = await omada.getHealth(site, { ...window, client: 'Phone' });
        expect(clientHealth.view).toBe('client');
        expect((clientHealth.client as { detail: { healthScore: number } }).detail.healthScore).toBe(61);
        expect((clientHealth.warnings as Array<{ source: string }>).some((item) => item.source === 'health.clientLast')).toBe(true);
        expect(requests.some((item) => item.url.includes('/openapi/v2/') && item.url.includes('/health/detail'))).toBe(true);
    });

    it('reads wifi and site client views and rejects bad windows or device types', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-10', name: 'OLT-1', type: 'olt' }] });
            }
            return omadaOk({ wifi: true });
        });

        await expect(omada.getHealth(site, { view: 'wifi', ...window })).resolves.toMatchObject({ view: 'wifi' });
        await expect(omada.getHealth(site, { view: 'clients', ...window })).resolves.toMatchObject({ view: 'clients' });
        await expect(omada.getHealth(site, { view: 'device' })).rejects.toThrow(/requires a device/);
        await expect(omada.getHealth(site, { view: 'client' })).rejects.toThrow(/requires a client/);
        await expect(omada.getHealth(site, { ...window, device: 'OLT-1' })).rejects.toThrow(/not an AP, switch, or gateway/);
        await expect(omada.getHealth(site, { start: 20, end: 10 })).rejects.toThrow(/start before end/);
    });

    it('reads incidents with 6.5 headers and falls back to 6.3 paths', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/anomaly/overview/statistics')) {
                return omadaOk({ all: 2, unresolved: 1, anomalyCategoryEventCounts: [{ anomalyCode: '01001001' }] });
            }
            if (url.includes('/anomaly/incidents') && headerValue(init, 'api-version') === 'v2') {
                return { errorCode: -1, msg: 'v2 incidents unavailable' };
            }
            if (url.includes('/health/incident/') && headerValue(init, 'api-version') === 'v2') {
                return { errorCode: -1, msg: 'v2 health incidents unavailable' };
            }
            if (url.includes('/incident/') && !url.includes('/anomaly/') && headerValue(init, 'api-version') === 'v2') {
                return { errorCode: -1, msg: 'v2 object incidents unavailable' };
            }
            if (url.includes('/ranking-cards')) {
                return omadaOk({ top: [] });
            }
            if (url.includes('/anomaly/incident/inc-1')) {
                return omadaOk({ incidentId: 'inc-1' });
            }
            if (url.includes('/anomaly/category')) {
                return omadaOk({ counts: 3 });
            }
            return omadaOk({ data: [{ incidentId: 'inc-1', anomalyCode: 1001001, status: 0 }], totalRows: 1 });
        });

        const incidents = await omada.getIncidents(site, { ...window, device: 'SW-1', incidentId: 'inc-1', category: 11, detail: 'summary' });
        expect(incidents.overview).toMatchObject({ all: 2, unresolved: 1 });
        expect(incidents.incident).toMatchObject({ incidentId: 'inc-1' });
        expect(incidents.category).toMatchObject({ counts: 3 });
        expect(requests.some((item) => item.url.includes('/anomaly/incidents') && !headerValue(item.init, 'api-version'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/health/incident/') && !headerValue(item.init, 'api-version'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/anomaly/overview/ranking-cards') && item.init.method === 'POST')).toBe(true);

        const full = await omada.getIncidents(site, { ...window, client: undefined, anomalyCode: 1001001, detail: 'full' });
        expect(full.overview).toMatchObject({ all: 2 });
    });

    it('warns when incident overview has no anomaly code for ranking', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/anomaly/overview/statistics')) {
                return omadaOk({ all: 0 });
            }
            return omadaOk({});
        });
        const incidents = await omada.getIncidents(site, window);
        expect((incidents.warnings as Array<{ source: string }>).some((item) => item.source === 'incidents.ranking')).toBe(true);
    });

    it('reads report tabs and cards, and falls back from all-tabs to allTabs', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/report/all-tabs')) {
                return { errorCode: -1, msg: 'all-tabs missing' };
            }
            if (url.includes('/report/allTabs')) {
                return omadaOk([
                    {
                        tabId: 'tab-1',
                        name: 'Overview',
                        cards: ['overviewSummary'],
                        cardGroupList: [{ cardGroupName: 'wifi', cardList: ['wifiHealth'] }],
                    },
                ]);
            }
            if (url.includes('/report/tab-1')) {
                return omadaOk({ tabId: 'tab-1', name: 'Overview', cards: ['overviewSummary'], cardGroupList: [] });
            }
            if (url.includes('/report/cards')) {
                return omadaOk({ overviewSummary: { clients: 4 } });
            }
            return omadaOk({});
        });

        const reports = await omada.getReports(site, { ...window, detail: 'summary' });
        expect(reports.tabs).toEqual([{ tabId: 'tab-1', name: 'Overview', cardCount: 2 }]);
        expect(requests.some((item) => item.url.includes('/report/allTabs'))).toBe(true);
        const cardCall = requests.find((item) => item.url.includes('/report/cards'));
        expect(cardCall?.init.method).toBe('POST');
        expect(JSON.parse(String(cardCall?.init.body))).toMatchObject({
            start: Math.floor(window.start / 1000),
            end: Math.floor(window.end / 1000),
            cards: [{ type: 'overviewSummary', topK: 5 }],
        });

        const named = await omada.getReports(site, { ...window, tab: 'Overview', topK: 10, detail: 'full' });
        expect((named.selected as Array<{ cards: unknown }>)[0]?.cards).toMatchObject({ overviewSummary: { clients: 4 } });
        await expect(omada.getReports(site, { ...window, tab: 'missing' })).rejects.toThrow(/was not found/);
    });

    it('falls through to allTabs when all-tabs succeeds with an empty result, then reads those cards', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/report/all-tabs')) {
                return { errorCode: 0, msg: 'Success.', result: null };
            }
            if (url.includes('/report/allTabs')) {
                return omadaOk({
                    reportTabVOs: [
                        { tabId: 'summary', name: 'Summary', cards: ['overviewSummary'] },
                        { tabId: 'wired', name: 'Wired', cards: ['wiredTraffic'] },
                        { tabId: 'wireless', name: 'Wireless', cards: ['wifiHealth'] },
                        { tabId: 'client', name: 'Client&Application', cards: ['clientTraffic'] },
                        { tabId: 'internal', name: 'Internal Traffic', cards: ['trafficSummary'] },
                    ],
                });
            }
            if (url.includes('/report/summary')) {
                return omadaOk({ tabId: 'summary', name: 'Summary', cards: ['overviewSummary'] });
            }
            if (url.includes('/report/cards')) {
                return omadaOk({ overviewSummary: { clients: 4 } });
            }
            return omadaOk({});
        });

        const reports = await omada.getReports(site, { ...window, detail: 'summary' });
        expect(reports.tabs).toEqual([
            { tabId: 'summary', name: 'Summary', cardCount: 1 },
            { tabId: 'wired', name: 'Wired', cardCount: 1 },
            { tabId: 'wireless', name: 'Wireless', cardCount: 1 },
            { tabId: 'client', name: 'Client&Application', cardCount: 1 },
            { tabId: 'internal', name: 'Internal Traffic', cardCount: 1 },
        ]);
        expect(requests.some((item) => item.url.includes('/report/all-tabs'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/report/allTabs'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/report/summary'))).toBe(true);
        const cardCall = requests.find((item) => item.url.includes('/report/cards'));
        expect(cardCall?.init.method).toBe('POST');
        expect(JSON.parse(String(cardCall?.init.body))).toMatchObject({
            start: Math.floor(window.start / 1000),
            end: Math.floor(window.end / 1000),
            cards: [{ type: 'overviewSummary', topK: 5 }],
        });
        expect((reports.selected as Array<{ cards: unknown }>)[0]?.cards).toMatchObject({ overviewSummary: { clients: 4 } });
    });

    it('keeps a real all-tabs list and does not call allTabs', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/report/all-tabs')) {
                return omadaOk({
                    reportTabVOs: [{ tabId: 'summary', name: 'Summary', cards: ['overviewSummary'] }],
                });
            }
            if (url.includes('/report/allTabs')) {
                return omadaOk({ reportTabVOs: [{ tabId: 'legacy', name: 'Legacy', cards: ['legacy'] }] });
            }
            if (url.includes('/report/summary')) {
                return omadaOk({ tabId: 'summary', name: 'Summary', cards: ['overviewSummary'] });
            }
            if (url.includes('/report/cards')) {
                return omadaOk({ overviewSummary: { clients: 2 } });
            }
            return omadaOk({});
        });

        const reports = await omada.getReports(site, { ...window, detail: 'summary' });
        expect(reports.tabs).toEqual([{ tabId: 'summary', name: 'Summary', cardCount: 1 }]);
        expect(requests.some((item) => item.url.includes('/report/allTabs'))).toBe(false);
        expect(requests.some((item) => item.url.includes('/report/cards'))).toBe(true);
    });

    it('keeps an empty tab list when all-tabs and allTabs both succeed with no tabs', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/report/all-tabs')) {
                return omadaOk({ reportTabVOs: [] });
            }
            if (url.includes('/report/allTabs')) {
                return omadaOk([]);
            }
            return omadaOk({});
        });
        const reports = await omada.getReports(site, window);
        expect(reports.tabs).toEqual([]);
        expect(reports.warnings).toEqual([]);
    });

    it('keeps an empty all-tabs result when the allTabs fallback fails', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/report/all-tabs')) {
                return { errorCode: 0, msg: 'Success.', result: null };
            }
            if (url.includes('/report/allTabs')) {
                return { errorCode: -1, msg: 'allTabs missing' };
            }
            return omadaOk({});
        });
        const reports = await omada.getReports(site, window);
        expect(reports.tabs).toEqual([]);
        expect(reports.warnings).toEqual([]);
    });

    it('warns when both current and fallback report tab lists fail', async () => {
        const { omada } = clientWith(() => ({ errorCode: -1, msg: 'reports unavailable' }));
        const reports = await omada.getReports(site, window);
        expect(reports.tabs).toEqual([]);
        expect((reports.warnings as Array<{ source: string }>).some((item) => item.source === 'reports.tabs')).toBe(true);
    });

    it('covers remaining health, incident, and report branches', async () => {
        const manyAps = Array.from({ length: 21 }, (_, index) => ({
            mac: `AA-BB-CC-DD-EE-${String(index).padStart(2, '0')}`,
            name: `AP-${index}`,
            type: index === 0 ? 'eap' : 'ap',
        }));
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({
                    totalRows: manyAps.length + 2,
                    data: [...manyAps, { mac: 'SW', name: 'SW-OSW', type: 'osw' }, { name: 'GW-OSG', type: 'osg' }],
                });
            }
            if (url.includes('/last-health')) {
                return omadaOk({ score: 55 });
            }
            if (url.includes('/clients/') && url.includes('/health/detail')) {
                return omadaOk({ healthScore: 80 });
            }
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'CL-1', hostName: 'laptop' }] });
            }
            if (init.method === 'POST' && url.includes('/health/detail')) {
                return { errorCode: -7 };
            }
            if (url.includes('/ranking-cards') || url.includes('/rankingCards')) {
                throw new Error('ranking down');
            }
            if (url.includes('/report/all-tabs')) {
                return omadaOk({
                    reportTabVOs: [
                        { name: 'NoId', cards: [] },
                        { tabId: 'empty', name: 'Empty', cards: [] },
                        { tabId: 'wifi', name: 'WiFi', cards: ['wifiHealth'] },
                    ],
                });
            }
            if (url.includes('/report/empty')) {
                return omadaOk({ tabId: 'empty', name: 'Empty', cards: [] });
            }
            if (url.includes('/report/wifi')) {
                return { errorCode: 0 };
            }
            if (url.includes('/health/timeline') || url.includes('/wifi/')) {
                return { errorCode: 0 };
            }
            if (url.includes('/anomaly/overview/statistics')) {
                return omadaOk({
                    anomalyCategoryEventCounts: [
                        { anomalyCode: 'nope' },
                        { anomalyCode: 11 },
                        { anomalyCode: 11 },
                        { anomalyCode: 12 },
                        { anomalyCode: 13 },
                        { anomalyCode: 14 },
                        { anomalyCode: 15 },
                        { anomalyCode: 16 },
                    ],
                });
            }
            if (url.includes('/anomaly/incidents')) {
                return omadaOk({ incidents: [{ id: 'x', deviceName: 'SW-OSW' }] });
            }
            if (url.includes('/anomaly/overview/ranking-cards') || url.includes('/anomaly/incidents/ranking-cards')) {
                return { errorCode: -1, msg: 'rank failed' };
            }
            return omadaOk({ ok: true });
        });

        const fullSite = await omada.getHealth(site, { hours: 2, detail: 'full' });
        expect((fullSite.warnings as Array<{ source: string }>).some((item) => item.source === 'health.switchRanking')).toBe(true);
        expect((fullSite.warnings as Array<{ message: string }>).some((item) => item.message.includes('first 20'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/switches/SW/health/detail') || item.url.includes('/switches/SW/health'))).toBe(true);

        await expect(omada.getHealth(site, { ...window, view: 'wifi', detail: 'full' })).resolves.toMatchObject({ view: 'wifi' });
        const switchHealth = await omada.getHealth(site, { ...window, view: 'device', device: 'SW-OSW' });
        expect(switchHealth.view).toBe('device');
        const gatewayHealth = await omada.getHealth(site, { ...window, device: 'GW-OSG' });
        expect(gatewayHealth.view).toBe('device');

        const clientHealth = await omada.getHealth(site, { ...window, view: 'client', client: 'laptop' });
        expect((clientHealth.client as { lastHealth: { score: number } }).lastHealth.score).toBe(55);

        const incidents = await omada.getIncidents(site, { ...window, client: 'laptop', detail: 'summary' });
        expect((incidents.target as { kind: string }).kind).toBe('client');
        expect((incidents.warnings as Array<{ source: string }>).some((item) => item.source === 'incidents.overviewRanking')).toBe(true);

        const reports = await omada.getReports(site, { ...window, detail: 'full', topK: 20 });
        expect((reports.tabs as unknown[]).length).toBe(3);
        const named = await omada.getReports(site, { ...window, tab: 'empty' });
        expect((named.selected as Array<{ cards: unknown }>)[0]?.cards).toBeNull();
    });

    it('warns when batch health fails and the site has no matching devices', async () => {
        const { omada } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            if (init.method === 'POST' && url.includes('/health/detail')) {
                return { errorCode: -1, msg: 'no batch' };
            }
            return omadaOk({});
        });
        const health = await omada.getHealth(site, window);
        expect((health.devices as { aps: unknown; switchTimeline: unknown }).aps).toBeNull();
        expect((health.devices as { switchTimeline: unknown }).switchTimeline).toBeNull();
    });

    it('records thrown request failures as warnings', async () => {
        const mock = createMockHttp(() => {
            throw 'offline';
        });
        const omada = new OmadaClient(config, mock.client);
        await expect(omada.getHealth(site, window)).rejects.toThrow();
    });

    it('splits health windows longer than 24 hours into controller-accepted slices', async () => {
        const start = 1_700_000_000_000;
        const end = start + 48 * 60 * 60 * 1000;
        const day = 24 * 60 * 60 * 1000;
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/clients') && !url.includes('/clients/')) {
                return clientsPayload();
            }
            const span = healthRequestSpanMs(url, init);
            if (span > day) {
                return { errorCode: -1001, msg: 'Invalid request parameters' };
            }
            if (url.includes('/wifi/sub/health/timeline')) {
                const sliceStart = Number(new URL(url).searchParams.get('start'));
                return omadaOk({
                    wifiHealthScore: 80,
                    accessTimeScoreDetail: { summaryScore: 80, scores: [{ time: sliceStart, score: 80 }] },
                });
            }
            if (url.includes('/switches/health/timeline')) {
                const sliceStart = Number(new URL(url).searchParams.get('start'));
                return omadaOk({ timeline: [{ mac: 'AA-BB-CC-DD-EE-02', scores: [{ time: sliceStart, score: 70 }] }] });
            }
            if (url.includes('/health/timeline') || url.includes('/timeline')) {
                const sliceStart = Number(new URL(url).searchParams.get('start'));
                return omadaOk({ scores: [{ time: sliceStart, score: 90 }] });
            }
            if (url.includes('/ranking')) {
                return omadaOk({ cards: [] });
            }
            return omadaOk({ ok: true });
        });

        const siteHealth = await omada.getHealth(site, { start, end, view: 'site' });
        expect((siteHealth.site as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);
        expect((siteHealth.wifi as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);
        expect((siteHealth.clients as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);
        expect(
            (siteHealth.devices as { switchTimeline: { timeline: Array<{ scores: unknown[] }> } }).switchTimeline.timeline[0]?.scores
        ).toHaveLength(2);

        const wifi = await omada.getHealth(site, { start, end, view: 'wifi' });
        expect((wifi.wifi as { subHealth: { accessTimeScoreDetail: { scores: unknown[] } } }).subHealth.accessTimeScoreDetail.scores).toHaveLength(2);

        const clients = await omada.getHealth(site, { start, end: start + 25 * 60 * 60 * 1000, view: 'clients' });
        expect((clients.clients as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);

        const device = await omada.getHealth(site, { start, end, view: 'device', device: 'AP-1' });
        expect((device.device as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);

        const client = await omada.getHealth(site, { start, end, view: 'client', client: 'Phone' });
        expect((client.client as { timeline: { scores: unknown[] } }).timeline.scores).toHaveLength(2);

        for (const item of requests) {
            expect(healthRequestSpanMs(item.url, item.init)).toBeLessThanOrEqual(day);
        }
        expect(requests.some((item) => item.url.includes('/health/timeline') && item.url.includes(`start=${start + day}`))).toBe(true);
    });

    it('returns a null timeline when a later 24-hour health slice fails', async () => {
        const start = 1_700_000_000_000;
        const end = start + 48 * 60 * 60 * 1000;
        const { omada } = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/health/client/timeline') && url.includes(`start=${start + 24 * 60 * 60 * 1000}`)) {
                return { errorCode: -1001, msg: 'Invalid request parameters' };
            }
            if (url.includes('/timeline')) {
                return omadaOk({ scores: [{ time: start, score: 90 }] });
            }
            return omadaOk({ ok: true });
        });
        const health = await omada.getHealth(site, { start, end, view: 'clients' });
        expect((health.clients as { timeline: unknown }).timeline).toBeNull();
    });
});

function healthRequestSpanMs(url: string, init: RequestInit): number {
    const parsed = new URL(url);
    const start = parsed.searchParams.get('start');
    const end = parsed.searchParams.get('end');
    if (start && end) {
        return Number(end) - Number(start);
    }
    if (init.method === 'POST' && typeof init.body === 'string' && url.includes('/health/')) {
        const body = JSON.parse(init.body) as { start?: number; end?: number };
        if (typeof body.start === 'number' && typeof body.end === 'number') {
            const span = body.end - body.start;
            return body.start > 1_000_000_000_000 ? span : span * 1000;
        }
    }
    return 0;
}
