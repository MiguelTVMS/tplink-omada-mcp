import { describe, expect, it, vi } from 'vitest';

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

function clientWith(handler: (url: string, init: RequestInit) => unknown, override: Partial<OmadaConnectionConfig> = {}): OmadaClient {
    const { client } = createMockHttp((url, init) => jsonResponse(handler(url, init)));
    return new OmadaClient({ ...config, ...override }, client);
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

function isSpeedTestStart(url: string, init: RequestInit): boolean {
    return init.method === 'POST' && (url.includes('/speedTest') || (url.includes('/speed-test') && !url.includes('/speed-test-result')));
}

function isSpeedTestHistory(url: string, init: RequestInit): boolean {
    return init.method === 'POST' && (url.includes('/speedTestResult/dateList') || url.includes('/speed-test-result/date-list'));
}

function isSpeedTestResult(url: string): boolean {
    return (url.includes('/speedTestResult') || url.includes('/speed-test-result')) && !url.includes('dateList') && !url.includes('date-list');
}

describe('Tier 2 client methods', () => {
    it('builds a fleet summary and skips MSP customers outside MSP mode', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/sites?') || url.endsWith('/sites')) {
                return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home', region: 'PT' }] });
            }
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            return omadaOk({});
        });
        const fleet = await omada.getFleet('summary');
        expect(fleet).toMatchObject({
            mspMode: false,
            customers: [],
            sites: [{ site: { name: 'Home' }, counts: { total: 3, ap: 1, switch: 1, gateway: 1 } }],
        });
    });

    it('lists MSP customers in fleet full detail and reports customer failures', async () => {
        const omada = clientWith(
            (url) => {
                if (url.includes('/msp/') && url.includes('/sites')) {
                    return omadaOk({
                        totalRows: 1,
                        data: [{ siteId: 's1', siteName: 'Home', customerId: 'cust-1', customerName: 'Tenant' }],
                    });
                }
                if (url.includes('/customers')) {
                    return { errorCode: -1, msg: 'no customers' };
                }
                if (url.includes('/devices')) {
                    return devicesPayload();
                }
                return omadaOk({});
            },
            { mspId: 'msp-1' }
        );
        const fleet = await omada.getFleet('full');
        expect(fleet.mspMode).toBe(true);
        expect(Array.isArray(fleet.warnings)).toBe(true);
        expect((fleet.warnings as Array<{ source: string }>)[0]?.source).toBe('msp.customers');
    });

    it('reads switch ports and rejects a non-switch device', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/switches/ports/overview')) {
                return omadaOk({ totalRows: 1, data: [{ name: 'SW-1', port: 1, status: 1 }] });
            }
            if (url.includes('/switches/ports/poe-info')) {
                return [{ name: 'SW-1', port: 1, poeStatus: 1 }];
            }
            if (url.includes('/switches/AA-BB-CC-DD-EE-02')) {
                return omadaOk({ name: 'SW-1', portList: [] });
            }
            return omadaOk({ ok: true });
        });
        const summary = await omada.getSwitchPorts(site, undefined, 'summary');
        expect(summary.overview).toEqual([{ name: 'SW-1', port: 1, status: 1 }]);
        const full = await omada.getSwitchPorts(site, 'SW-1', 'full');
        expect(full.switch).toMatchObject({ device: { name: 'SW-1' } });
        await expect(omada.getSwitchPorts(site, 'AP-1', 'summary')).rejects.toThrow(/not a switch/);
    });

    it('reads security policy and records optional failures', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/firewalls')) {
                return omadaOk({ enable: true });
            }
            if (url.includes('/acls/osg-acls') && url.includes('page=2')) {
                return omadaOk({ totalRows: 2, data: [{ name: 'b' }] });
            }
            if (url.includes('/acls/osg-acls')) {
                return omadaOk({ totalRows: 2, data: [{ name: 'a' }] });
            }
            if (url.includes('/network-security/ips')) {
                return { errorCode: 1, msg: 'unsupported' };
            }
            if (url.includes('/attack-defenses')) {
                throw new Error('offline');
            }
            return omadaOk([]);
        });
        const policy = await omada.getSecurityPolicy(site, 'summary');
        expect(policy.firewall).toMatchObject({ enable: true });
        expect(policy.acls).toMatchObject({ gateway: 2 });
        expect((policy.warnings as unknown[]).length).toBeGreaterThan(0);
        const full = await omada.getSecurityPolicy(site, 'full');
        expect(full.gatewayAcls).toHaveLength(2);
    });

    it('reads VPN lists with the v2 header', async () => {
        const { client, requests } = createMockHttp((url) => {
            if (url.includes('/vpn/site-to-site-vpns')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ id: 'vpn-1', name: 'HQ', vpnType: 2 }] }));
            }
            return jsonResponse(omadaOk({ totalRows: 0, data: [] }));
        });
        const omada = new OmadaClient(config, client);
        const vpn = await omada.getVpn(site, 'summary');
        expect(vpn.siteToSite).toEqual([{ id: 'vpn-1', name: 'HQ', vpnType: 2 }]);
        expect(
            requests.some(
                (item) => item.url.includes('/vpn/site-to-site-vpns') && (item.init.headers as Record<string, string>)['api-version'] === 'v2'
            )
        ).toBe(true);
        const full = await omada.getVpn(site, 'full');
        expect(full).toHaveProperty('openVpnServers');
    });

    it('reads RF data and rejects a non-AP device', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/roaming')) {
                return omadaOk({ enable: true });
            }
            return omadaOk({ ok: true });
        });
        const summary = await omada.getRf(site, undefined, 'summary');
        expect(summary.roaming).toMatchObject({ enable: true });
        const full = await omada.getRf(site, 'AP-1', 'full');
        expect(full.accessPoint).toMatchObject({ device: { name: 'AP-1' } });
        await expect(omada.getRf(site, 'SW-1', 'summary')).rejects.toThrow(/not an access point/);
    });

    it('reads firmware inventory with an optional site filter', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/firmware/tasks')) {
                return omadaOk({ totalRows: 1, data: [{ taskName: 'nightly', status: 1 }] });
            }
            if (url.includes('/firmware/firmwares') && url.includes('filters.siteId=s1')) {
                return omadaOk([{ model: 'EAP' }]);
            }
            return omadaOk({ ok: true });
        });
        const summary = await omada.getFirmware(undefined, 'summary');
        expect(summary.tasks).toEqual([{ taskName: 'nightly', status: 1 }]);
        const full = await omada.getFirmware('s1', 'full');
        expect(full.pool).toEqual([{ model: 'EAP' }]);
    });

    it('reads site and global audit logs', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/audit-logs')) {
                return omadaOk({ totalRows: 1, data: [{ content: 'login' }] });
            }
            return omadaOk({});
        });
        await expect(omada.getAudit(site, { scope: 'site' })).resolves.toMatchObject({ scope: 'site', site: 'Home' });
        await expect(omada.getAudit(undefined, { scope: 'global', searchKey: 'login' })).resolves.toMatchObject({ scope: 'global' });
    });

    it('lists MSP customers and loads one customer in full detail', async () => {
        const omada = clientWith(
            (url) => {
                if (url.includes('/customers/cust-1')) {
                    return omadaOk({ customerId: 'cust-1', name: 'Tenant', description: 'full' });
                }
                if (url.includes('/customers')) {
                    return omadaOk({ totalRows: 1, data: [{ customerId: 'cust-1', name: 'Tenant' }] });
                }
                return omadaOk({});
            },
            { mspId: 'msp-1' }
        );
        const listed = await omada.getMspCustomers('ten', 'summary');
        expect(listed.customers).toEqual([{ customerId: 'cust-1', name: 'Tenant' }]);
        const full = await omada.getMspCustomers('Tenant', 'full');
        expect(full.customer).toMatchObject({ description: 'full' });
        const standard = clientWith((url) => {
            if (url.includes('/openapi/v1/omada-1/sites?') || url.endsWith('/openapi/v1/omada-1/sites')) {
                return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] });
            }
            return omadaOk({});
        });
        await expect(standard.getMspCustomers(undefined, 'summary')).rejects.toThrow(/MSP customer listing requires/);
    });

    it('covers remaining Tier 2 fallbacks and optional-list failures', async () => {
        const fleet = clientWith((url) => {
            if (url.includes('/msp/') && url.includes('/sites')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ siteId: 's1', siteName: 'Home', customerId: 'cust-1', customerName: 'Tenant' }],
                });
            }
            if (url.includes('/openapi/v1/omada-1/sites?') || url.endsWith('/openapi/v1/omada-1/sites')) {
                return { errorCode: -1005, msg: 'forbidden' };
            }
            if (url.includes('/customers')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { id: 'cust-1', customerName: 'Tenant' },
                        { customerId: 'cust-2', name: 'Other' },
                    ],
                });
            }
            if (url.includes('/devices')) {
                return omadaOk({
                    totalRows: 4,
                    data: [{ type: 'eap' }, { type: 'osw' }, { type: 'osg' }, { mac: 'ZZ' }],
                });
            }
            return omadaOk({});
        });
        const inventory = await fleet.getFleet('summary');
        expect(inventory.customers).toHaveLength(2);
        expect((inventory.sites as Array<{ counts: Record<string, number> }>)[0]?.counts).toMatchObject({
            ap: 1,
            switch: 1,
            gateway: 1,
            other: 1,
        });

        const customers = await fleet.getMspCustomers('cust-2', 'full');
        expect(customers.customers).toEqual([{ customerId: 'cust-2', name: 'Other' }]);
        const missingId = clientWith(
            (url) => {
                if (url.includes('/customers')) {
                    return omadaOk({ totalRows: 1, data: [{ name: 'Tenant' }] });
                }
                return omadaOk({});
            },
            { mspId: 'msp-1' }
        );
        await expect(missingId.getMspCustomers('Tenant', 'full')).resolves.toMatchObject({ customer: { name: 'Tenant' } });
        const byName = clientWith(
            (url) => {
                if (url.includes('/customers')) {
                    return omadaOk({ totalRows: 1, data: [{ id: 'cust-9', customerName: 'Tenant Co' }] });
                }
                if (url.includes('/customers/cust-9')) {
                    return omadaOk({ id: 'cust-9' });
                }
                return omadaOk({});
            },
            { mspId: 'msp-1' }
        );
        await expect(byName.getMspCustomers('cust-9', 'summary')).resolves.toMatchObject({
            customers: [{ customerId: 'cust-9', name: 'Tenant Co' }],
        });

        const lists = clientWith((url) => {
            if (url.includes('/switches/ports/overview') && url.includes('page=2')) {
                return omadaOk({ totalRows: 2, data: [] });
            }
            if (url.includes('/switches/ports/overview')) {
                return omadaOk({ totalRows: 2, data: [{ name: 'SW-1' }] });
            }
            if (url.includes('/switches/ports/poe-info')) {
                return { errorCode: 7, msg: 'poe failed' };
            }
            if (url.includes('/switches/ports/counters') && url.includes('page=2')) {
                return { errorCode: 8 };
            }
            if (url.includes('/switches/ports/counters')) {
                return omadaOk({ totalRows: 3, data: [{ port: 1 }] });
            }
            if (url.includes('/acls/osw-acls')) {
                throw new Error('acl down');
            }
            if (url.includes('/firewalls')) {
                return omadaOk('plain');
            }
            if (url.includes('/dashboard/poe-usage')) {
                return omadaOk(undefined);
            }
            if (url.includes('/firmware/tasks')) {
                return omadaOk({ ok: true });
            }
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            return omadaOk({});
        });
        const ports = await lists.getSwitchPorts(site, undefined, 'summary');
        expect((ports.warnings as unknown[]).length).toBeGreaterThan(0);
        expect(ports.poeUsage).toBeNull();
        const policy = await lists.getSecurityPolicy(site, 'summary');
        expect(policy.firewall).toBeNull();
        const firmware = await lists.getFirmware(undefined, 'summary');
        expect(firmware.tasks).toEqual([]);
        await expect(lists.getAudit(site, { page: 2, pageSize: 5 })).resolves.toMatchObject({ scope: 'site' });
        await expect(lists.getAudit(undefined, {})).resolves.toMatchObject({ scope: 'global' });

        const eap = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-01', name: 'AP-1', type: 'eap' }] });
            }
            return omadaOk({ enable: true });
        });
        await expect(eap.getRf(site, 'AP-1', 'summary')).resolves.toHaveProperty('accessPoint');

        const speed = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { mac: 'AA-BB-CC-DD-EE-03', type: 'gateway' },
                        { name: 12, type: 4 },
                    ],
                });
            }
            if (url.includes('/internet')) {
                return omadaOk({
                    supportVirtualWan: false,
                    portOnlineStatus: { virtualWanOnlineStatus: [{ virtualWanId: 'vw-legacy' }] },
                });
            }
            if (url.includes('/available-virtual-wans')) {
                return omadaOk({ wanPorts: [{ virtualWanId: 'vw-2' }] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({});
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 1, portSpeedResults: [{ down: 900 }] });
            }
            return omadaOk({});
        });
        const started = await speed.startWanSpeedTest(site, {});
        expect(started.deviceMac).toBe('AA-BB-CC-DD-EE-03');
        expect(started.virtualWanIdList).toEqual(expect.arrayContaining(['vw-legacy', 'vw-2']));

        const osg = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-04', name: 'GW-OSG', type: 'osg' }] });
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-9'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-04' });
            }
            return omadaOk({ status: 1 });
        });
        await expect(osg.startWanSpeedTest(site, { gateway: 'GW-OSG', wait: false })).resolves.toMatchObject({ started: true });
    });

    it('starts a speed test from gateway internet UUIDs and polls the latest result', async () => {
        vi.useFakeTimers();
        let polls = 0;
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet') && !url.includes('speed-test')) {
                return jsonResponse(
                    omadaOk({
                        portUuids: ['wan-1'],
                        supportVirtualWan: true,
                        portOnlineStatus: { virtualWanOnlineStatus: [{ id: 'vw-1' }] },
                    })
                );
            }
            if (url.includes('/available-virtual-wans')) {
                return jsonResponse(omadaOk({ wanPorts: [{ id: 'vw-1', virtualWanId: 'legacy' }] }));
            }
            if (isSpeedTestStart(url, init)) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (isSpeedTestResult(url)) {
                polls += 1;
                return jsonResponse(omadaOk({ status: polls === 1 ? 2 : 1, portSpeedResults: [{ down: 940, up: 910, time: 10 }] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const pending = omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 10, maxPolls: 3 });
        await vi.runAllTimersAsync();
        const result = await pending;
        expect(result).toMatchObject({ started: true, deviceMac: 'AA-BB-CC-DD-EE-03', portUuidList: ['wan-1'] });
        expect(result.latest).toMatchObject({ status: 1 });
        const start = requests.find((item) => isSpeedTestStart(item.url, item.init));
        expect(start?.url).toContain('/speedTest');
        expect(start?.init.body).toBe(JSON.stringify({ portUuidList: ['wan-1'], virtualWanIdList: ['vw-1', 'legacy'] }));
        vi.useRealTimers();
    });

    it('returns immediately when wait is false and rejects missing gateways or ports', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({
                    wanPortSettings: [{ id: 'wan-2' }],
                    lteWanSettings: [{ portId: 'lte-1' }],
                    osgPortInfo: { wanLanPortSettings: [{ portUuid: 'lan-wan' }] },
                    portOnlineStatus: { wanOnlineStatus: [{ portUuid: 'wan-2' }] },
                });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 0 });
            }
            return omadaOk({});
        });
        const result = await omada.startWanSpeedTest(site, { gateway: 'GW-1', wait: false });
        expect(result.latest).toMatchObject({ status: 0 });
        expect(result.portUuidList).toEqual(expect.arrayContaining(['wan-2', 'lte-1', 'lan-wan']));

        const noPorts = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({});
            }
            return omadaOk({});
        });
        await expect(noPorts.startWanSpeedTest(site, { wait: false })).rejects.toThrow(/No WAN port UUIDs/);

        const noGateway = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA', name: 'AP', type: 'ap' }] });
            }
            return omadaOk({});
        });
        await expect(noGateway.startWanSpeedTest(site)).rejects.toThrow(/No gateway/);

        const twoGateways = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { mac: 'AA-BB-CC-DD-EE-03', name: 'GW-1', type: 'gateway' },
                        { mac: 'AA-BB-CC-DD-EE-04', name: 'GW-2', type: 'osg' },
                    ],
                });
            }
            return omadaOk({});
        });
        await expect(twoGateways.startWanSpeedTest(site)).rejects.toThrow(/Multiple gateways/);
        await expect(omada.startWanSpeedTest(site, { gateway: 'SW-1', wait: false })).rejects.toThrow(/not a gateway/);
    });

    it('returns the in-progress result after the poll budget is exhausted', async () => {
        vi.useFakeTimers();
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 2 });
            }
            return omadaOk({});
        });
        const pending = omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 5, maxPolls: 2 });
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toMatchObject({ latest: { status: 2 } });
        vi.useRealTimers();
    });

    it('starts and reads a WAN speed test on the Omada 6.3 camelCase paths', async () => {
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(omadaOk({ portUuids: ['wan-1'] }));
            }
            if (init.method === 'POST' && url.includes('/speedTest')) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (url.includes('/speedTestResult') && !url.includes('/dateList')) {
                return jsonResponse(omadaOk({ status: 1, portSpeedResults: [{ down: 880, up: 860 }] }));
            }
            if (url.includes('/speed-test')) {
                return jsonResponse({ errorCode: -1, msg: 'speed-test missing' }, 404);
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const result = await omada.startWanSpeedTest(site, { wait: false });
        expect(result).toMatchObject({ started: true, deviceMac: 'AA-BB-CC-DD-EE-03', latest: { status: 1 } });
        expect(requests.some((item) => item.init.method === 'POST' && item.url.includes('/speedTest'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/speedTestResult'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/speed-test'))).toBe(false);
    });

    it('falls back to the 6.5 speed-test paths when the 6.3 paths are absent', async () => {
        const { client, requests } = createMockHttp((url, init) => {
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
        await expect(omada.startWanSpeedTest(site, { wait: false })).resolves.toMatchObject({ started: true, latest: { status: 1 } });
        expect(requests.some((item) => item.init.method === 'POST' && item.url.includes('/speed-test'))).toBe(true);
        expect(requests.some((item) => item.url.includes('/speed-test-result'))).toBe(true);
    });

    it('throws a clean error when both speed-test start paths fail', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (init.method === 'POST' && (url.includes('/speedTest') || url.includes('/speed-test'))) {
                return { errorCode: -1, msg: 'start failed' };
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: false })).rejects.toThrow(/speedTest.*speed-test|could not be started/);
    });

    it('returns a null latest result when both result paths fail and wait is false', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                return { errorCode: -1, msg: 'result missing' };
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: false })).resolves.toMatchObject({ started: true, latest: null });
    });

    it('throws when wait is true and both speed-test result paths fail', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                return { errorCode: -1, msg: 'result missing' };
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).rejects.toThrow(/result missing/);
    });

    it('keeps polling while the controller reports status 4', async () => {
        vi.useFakeTimers();
        let polls = 0;
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                polls += 1;
                if (polls === 1) {
                    return omadaOk({ status: 4, portSpeedResults: [] });
                }
                if (polls === 2) {
                    return omadaOk({ status: 2, portSpeedResults: [] });
                }
                return omadaOk({ status: 1, portSpeedResults: [{ down: 940, up: 910, latency: 12 }] });
            }
            return omadaOk({});
        });
        const pending = omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 10, maxPolls: 5 });
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toMatchObject({
            latest: { status: 1, portSpeedResults: [{ down: 940, up: 910, latency: 12 }] },
        });
        expect(polls).toBe(3);
        vi.useRealTimers();
    });

    it('fills an empty live result from speed-test history after the test finishes', async () => {
        vi.useFakeTimers();
        let polls = 0;
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(omadaOk({ portUuids: ['wan-1'] }));
            }
            if (isSpeedTestStart(url, init)) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (isSpeedTestHistory(url, init)) {
                return jsonResponse(
                    omadaOk({
                        totalRows: 2,
                        currentPage: 1,
                        currentSize: 20,
                        data: [
                            { time: Date.now() - 86_400_000, status: 1, down: 100, up: 90, latency: 40 },
                            { time: Date.now(), status: 1, down: 812, up: 640, latency: 18, isp: 'Example ISP' },
                        ],
                    })
                );
            }
            if (isSpeedTestResult(url)) {
                polls += 1;
                return jsonResponse(omadaOk(polls === 1 ? { status: 4, portSpeedResults: [] } : { status: 0, portSpeedResults: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const pending = omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 10, maxPolls: 4 });
        await vi.runAllTimersAsync();
        const result = await pending;
        expect(result.latest).toMatchObject({
            status: 0,
            portSpeedResults: [{ down: 812, up: 640, latency: 18, isp: 'Example ISP' }],
        });
        const history = requests.find((item) => isSpeedTestHistory(item.url, item.init));
        expect(history?.url).toContain('/speedTestResult/dateList');
        expect(history?.init.body).toBe(JSON.stringify({ currentPage: 1, currentPageSize: 20, portUuid: 'wan-1' }));
        vi.useRealTimers();
    });

    it('falls back to the 6.5 history path and virtual WAN history when the live result is empty', async () => {
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                return jsonResponse(
                    omadaOk({
                        supportVirtualWan: true,
                        portOnlineStatus: { virtualWanOnlineStatus: [{ virtualWanId: 'vw-1' }] },
                    })
                );
            }
            if (url.includes('/available-virtual-wans')) {
                return jsonResponse(omadaOk({ wanPorts: [] }));
            }
            if (isSpeedTestStart(url, init)) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (init.method === 'POST' && url.includes('/speedTestResult/dateList')) {
                return jsonResponse({ errorCode: -1, msg: 'dateList missing' }, 404);
            }
            if (init.method === 'POST' && url.includes('/speed-test-result/date-list')) {
                return jsonResponse(omadaOk([{ time: 1_700_000_000, down: 700, up: 500, latency: 22 }]));
            }
            if (isSpeedTestResult(url)) {
                return jsonResponse(omadaOk({ status: 1, portSpeedResults: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const result = await omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 });
        expect(result.latest).toMatchObject({
            status: 1,
            portSpeedResults: [{ down: 700, up: 500, latency: 22 }],
        });
        expect(requests.some((item) => item.url.includes('/speed-test-result/date-list'))).toBe(true);
        const history = requests.find((item) => item.init.method === 'POST' && item.url.includes('/speed-test-result/date-list'));
        expect(history?.init.body).toBe(JSON.stringify({ currentPage: 1, currentPageSize: 20, virtualWanId: 'vw-1' }));
    });

    it('returns the in-progress status 4 result after the poll budget is exhausted', async () => {
        vi.useFakeTimers();
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 4, portSpeedResults: [] });
            }
            if (isSpeedTestHistory(url, init)) {
                throw new Error('history should not run while status 4 is still in progress');
            }
            return omadaOk({});
        });
        const pending = omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 5, maxPolls: 2 });
        await vi.runAllTimersAsync();
        await expect(pending).resolves.toMatchObject({ latest: { status: 4 } });
        vi.useRealTimers();
    });

    it('treats upload or latency live rows as complete and skips history', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestHistory(url, init)) {
                throw new Error('history should not run when live measurements exist');
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 1, portSpeedResults: [{ up: 640 }, { latency: 18 }] });
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).resolves.toMatchObject({
            latest: { status: 1, portSpeedResults: [{ up: 640 }, { latency: 18 }] },
        });
    });

    it('fills missing live status from history and ignores unmatched virtual WAN rows', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({
                    portUuids: ['wan-1'],
                    supportVirtualWan: true,
                    portOnlineStatus: { virtualWanOnlineStatus: [{ id: 'vw-1' }] },
                });
            }
            if (url.includes('/available-virtual-wans')) {
                return omadaOk({ wanPorts: [] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestHistory(url, init)) {
                const body = JSON.parse(String(init.body ?? '{}')) as { portUuid?: string };
                if (body.portUuid === 'wan-1') {
                    return omadaOk({
                        data: [
                            { down: 100, up: 90, latency: 40 },
                            { time: Date.now(), down: 812, up: 640, latency: 18 },
                        ],
                    });
                }
                return omadaOk({ data: [] });
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ portSpeedResults: [] });
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).resolves.toMatchObject({
            latest: { status: 1, portSpeedResults: [{ down: 812, up: 640, latency: 18 }] },
        });
    });

    it('keeps the empty live result when history has no completed row', async () => {
        const omada = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return omadaOk({ portUuids: ['wan-1'] });
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            if (isSpeedTestHistory(url, init)) {
                return omadaOk({ data: [{ status: 2, down: 'n/a' }] });
            }
            if (isSpeedTestResult(url)) {
                return omadaOk({ status: 1, portSpeedResults: [] });
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: true, pollIntervalMs: 1, maxPolls: 1 })).resolves.toMatchObject({
            latest: { status: 1, portSpeedResults: [] },
        });
    });

    it('starts a speed test from site internet when gateway internet fails on 6.3', async () => {
        const { client, requests } = createMockHttp((url, init) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/gateways/') && url.includes('/internet')) {
                return jsonResponse({ errorCode: -1, msg: 'Something went wrong. Please try again later or contact support.' });
            }
            if (/\/sites\/s1\/internet(?:\?|$)/.test(url)) {
                return jsonResponse(
                    omadaOk({
                        portUuids: ['1_23209b54a0cd47dd8ec9f1b328a35f2b'],
                        wanPortSettings: [{ portId: '1_23209b54a0cd47dd8ec9f1b328a35f2b', portName: 'SFP+ WAN1' }],
                        lteWanSettings: [{ portUuId: 'lte-63' }],
                    })
                );
            }
            if (isSpeedTestStart(url, init)) {
                return jsonResponse(omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' }));
            }
            if (isSpeedTestResult(url)) {
                return jsonResponse(omadaOk({ status: 0, portSpeedResults: [] }));
            }
            return jsonResponse(omadaOk({}));
        });
        const omada = new OmadaClient(config, client);
        const result = await omada.startWanSpeedTest(site, { wait: false });
        expect(result).toMatchObject({
            started: true,
            portUuidList: expect.arrayContaining(['1_23209b54a0cd47dd8ec9f1b328a35f2b', 'lte-63']),
        });
        const start = requests.find((item) => isSpeedTestStart(item.url, item.init));
        expect(start).toBeDefined();
        expect(start?.init.body).toContain('1_23209b54a0cd47dd8ec9f1b328a35f2b');
        expect(requests.some((item) => /\/sites\/s1\/internet(?:\?|$)/.test(item.url))).toBe(true);
    });

    it('throws when both gateway and site internet lookups fail', async () => {
        const omada = clientWith((url) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/internet')) {
                return { errorCode: -1, msg: 'Something went wrong.' };
            }
            return omadaOk({});
        });
        await expect(omada.startWanSpeedTest(site, { wait: false })).rejects.toThrow(/WAN port lookup failed/);

        const gatewayEmpty = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return devicesPayload();
            }
            if (url.includes('/gateways/') && url.includes('/internet')) {
                return omadaOk({});
            }
            if (url.includes('/internet')) {
                return { errorCode: -1, msg: 'site internet missing' };
            }
            if (isSpeedTestStart(url, init)) {
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-03' });
            }
            return omadaOk({});
        });
        await expect(gatewayEmpty.startWanSpeedTest(site, { wait: false })).rejects.toThrow(/No WAN port UUIDs/);

        const thrown = createMockHttp((url) => {
            if (url.includes('/devices')) {
                return jsonResponse(devicesPayload());
            }
            if (url.includes('/internet')) {
                throw new Error('internet offline');
            }
            return jsonResponse(omadaOk({}));
        });
        await expect(new OmadaClient(config, thrown.client).startWanSpeedTest(site, { wait: false })).rejects.toThrow(/internet offline/);
    });

    it('caps VPN stats pageSize at 100 and reads 6.3 OpenVPN stats paths', async () => {
        const { client, requests } = createMockHttp((url) => {
            const parsed = new URL(url);
            const pageSize = Number(parsed.searchParams.get('pageSize') ?? '0');
            if (url.includes('/setting/vpn/stats/') && pageSize > 100) {
                return jsonResponse({ errorCode: -1, msg: 'pageSize should between 1 and 100.' });
            }
            if (url.includes('/setting/vpn/stats/servers') || url.includes('/setting/vpn/stats/clients')) {
                return jsonResponse({ errorCode: -1, msg: 'not found' }, 404);
            }
            if (url.includes('/setting/vpn/stats/s2s')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ name: 'HQ', vpnType: 2 }] }));
            }
            if (url.includes('/setting/vpn/stats/server') && !url.includes('/servers')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ name: 'OpenVPN', vpnType: 3 }] }));
            }
            if (url.includes('/setting/vpn/stats/client') && !url.includes('/clients')) {
                return jsonResponse(omadaOk({ totalRows: 1, data: [{ name: 'phone', vpnType: 3 }] }));
            }
            return jsonResponse(omadaOk({ totalRows: 0, data: [] }));
        });
        const omada = new OmadaClient(config, client);
        const vpn = await omada.getVpn(site, 'full');
        expect(vpn.s2sIpsec).toEqual([{ name: 'HQ', vpnType: 2 }]);
        expect(vpn.serverOpenVpn).toEqual([{ name: 'OpenVPN', vpnType: 3 }]);
        expect(vpn.clientOpenVpn).toEqual([{ name: 'phone', vpnType: 3 }]);
        const stats = requests.filter((item) => item.url.includes('/setting/vpn/stats/'));
        expect(stats.length).toBeGreaterThan(0);
        for (const item of stats) {
            expect(Number(new URL(item.url).searchParams.get('pageSize'))).toBeLessThanOrEqual(100);
        }
        expect(stats.some((item) => item.url.includes('/setting/vpn/stats/s2s'))).toBe(true);
    });
});
