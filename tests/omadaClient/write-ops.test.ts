import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import { OmadaClient } from '../../src/omadaClient/index.js';
import { REDACTED_SECRET } from '../../src/tools/writes.js';
import { createMockHttp, jsonResponse, omadaOk } from '../helpers/mock-http.js';

const config: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
};

const site = { siteId: 's1', name: 'Home' };
const ssidDetail = {
    id: 'ssid-1',
    name: 'MCP-Integration',
    band: 7,
    guestNetEnable: false,
    security: 3,
    broadcast: true,
    vlanEnable: false,
    mloEnable: false,
    pmfMode: 3,
    enable11r: false,
    pskSetting: { versionPsk: 2, encryptionPsk: 3, gikRekeyPskEnable: false, securityKey: 'old-secret' },
};

function clientWith(handler: (url: string, init: RequestInit) => unknown): {
    omada: OmadaClient;
    requests: Array<{ url: string; init: RequestInit }>;
} {
    const mock = createMockHttp((url, init) => jsonResponse(handler(url, init)));
    return { omada: new OmadaClient(config, mock.client), requests: mock.requests };
}

function siteList(url: string): unknown | undefined {
    if (url.includes('/sites?') || /\/sites$/.test(url.split('?')[0] ?? '')) {
        return omadaOk({ totalRows: 1, data: [site] });
    }
    if (url.includes('/sites/s1') && !url.includes('/sites/s1/')) {
        return omadaOk({ ...site, region: 'Portugal', scenario: 'Office', timeZone: 'Europe/Lisbon' });
    }
    if (url.endsWith('/scenarios') || url.includes('/scenarios?')) {
        return omadaOk(['Office', 'Home']);
    }
    return undefined;
}

function methods(requests: Array<{ url: string; init: RequestInit }>, method: string): Array<{ url: string; init: RequestInit }> {
    return requests.filter((item) => item.init.method === method);
}

describe('write operations', () => {
    it('dry-runs site create without POST and redacts the device password', async () => {
        const { omada, requests } = clientWith((url) => siteList(url) ?? omadaOk({}));
        const result = await omada.createSite({
            name: 'Lab',
            deviceUsername: 'admin',
            devicePassword: 'Secret#Pass1',
        });
        expect(result).toMatchObject({
            dryRun: true,
            confirm: false,
            planned: {
                method: 'POST',
                path: '/openapi/v1/omada-1/sites',
                body: {
                    name: 'Lab',
                    region: 'Portugal',
                    scenario: 'Office',
                    timeZone: 'Europe/Lisbon',
                    deviceAccountSetting: { username: 'admin', password: REDACTED_SECRET },
                },
            },
        });
        expect(methods(requests, 'POST')).toHaveLength(0);
        expect(JSON.stringify(result)).not.toContain('Secret#Pass1');
    });

    it('creates a site when confirm is true', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (init.method === 'POST' && url.endsWith('/sites')) {
                return omadaOk({ id: 's2', siteId: 's2' });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(
            omada.createSite({
                name: 'Lab',
                deviceUsername: 'admin',
                devicePassword: 'Secret#Pass1',
                region: 'Portugal',
                scenario: 'Office',
                timeZone: 'Europe/Lisbon',
                confirm: true,
            })
        ).resolves.toMatchObject({ created: true, siteId: 's2', name: 'Lab' });
        expect(methods(requests, 'POST')[0]?.url).toContain('/openapi/v1/omada-1/sites');
    });

    it('updates a site with the required snapshot', async () => {
        const { omada, requests } = clientWith((url) => siteList(url) ?? omadaOk({}));
        const dry = await omada.updateSite({ site: 'Home', name: 'Office' });
        expect(dry).toMatchObject({
            dryRun: true,
            planned: { method: 'PUT', body: { region: 'Portugal', scenario: 'Office', timeZone: 'Europe/Lisbon', name: 'Office' } },
        });
        expect(methods(requests, 'PUT')).toHaveLength(0);

        const live = clientWith((url, init) => {
            if (init.method === 'PUT') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(live.omada.updateSite({ site: 's1', name: 'Office', confirm: true })).resolves.toMatchObject({ updated: true, name: 'Office' });
        expect(methods(live.requests, 'PUT')).toHaveLength(1);
    });

    it('reboots an adopted device and rejects a missing device', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/devices?') || url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-01', name: 'AP', type: 'ap' }] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.rebootDevice({ device: 'AP' })).resolves.toMatchObject({
            dryRun: true,
            planned: { method: 'POST', path: '/openapi/v1/omada-1/sites/s1/devices/AA-BB-CC-DD-EE-01/reboot' },
        });
        expect(methods(requests, 'POST')).toHaveLength(0);

        const empty = clientWith((url) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(empty.omada.rebootDevice({ device: 'AA-BB-CC-DD-EE-99', confirm: true })).rejects.toThrow(/was not found/);
    });

    it('adopts a pending device and polls the adopt result', async () => {
        let polls = 0;
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-10', name: 'New AP', status: 2 }] });
            }
            if (url.includes('/adopt-result')) {
                polls += 1;
                return omadaOk({ deviceMac: 'AA-BB-CC-DD-EE-10', adoptErrorCode: polls < 2 ? 1 : 0 });
            }
            if (init.method === 'POST' && url.includes('/start-adopt')) {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.adoptDevice({ deviceMac: 'aa:bb:cc:dd:ee:10', wait: false })).resolves.toMatchObject({
            dryRun: true,
            planned: { method: 'POST', body: {} },
        });
        expect(methods(requests, 'POST')).toHaveLength(0);

        await expect(
            omada.adoptDevice({
                deviceMac: 'AA-BB-CC-DD-EE-10',
                username: 'admin',
                password: 'Secret#Pass1',
                wait: true,
                pollIntervalMs: 0,
                maxPolls: 3,
                confirm: true,
            })
        ).resolves.toMatchObject({ started: true, result: { adoptErrorCode: 0 } });
        const adopt = methods(requests, 'POST').find((item) => item.url.includes('/start-adopt'));
        expect(JSON.parse(String(adopt?.init.body))).toEqual({ username: 'admin', password: 'Secret#Pass1' });
    });

    it('returns a structured error when the pending device is missing', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.adoptDevice({ deviceMac: 'AA-BB-CC-DD-EE-10', confirm: true })).rejects.toThrow(/Pending device/);
        await expect(omada.adoptDevice({ deviceMac: 'not-a-mac' })).rejects.toThrow(/not a valid MAC/);
    });

    it('blocks a known client and unblocks by MAC even when the client list is empty', async () => {
        const { omada } = clientWith((url, init) => {
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'Phone' }] });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.blockClient({ client: 'Phone' })).resolves.toMatchObject({
            dryRun: true,
            planned: { path: '/openapi/v1/omada-1/sites/s1/clients/BB-BB-CC-DD-EE-01/block' },
        });
        await expect(omada.blockClient({ client: 'Phone', confirm: true })).resolves.toMatchObject({ blocked: true });

        const empty = clientWith((url) => {
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(empty.omada.blockClient({ client: 'BB-BB-CC-DD-EE-01', confirm: true })).rejects.toThrow(/was not found/);
        await expect(empty.omada.unblockClient({ client: 'BB-BB-CC-DD-EE-01' })).resolves.toMatchObject({
            dryRun: true,
            planned: { path: '/openapi/v1/omada-1/sites/s1/clients/BB-BB-CC-DD-EE-01/unblock' },
        });
    });

    it('unblocks a blocked client by exact name from the known-client list', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-02', name: 'BlockedPhone', block: true }],
                });
            }
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.unblockClient({ client: 'BlockedPhone' })).resolves.toMatchObject({
            dryRun: true,
            planned: { path: '/openapi/v1/omada-1/sites/s1/clients/BB-BB-CC-DD-EE-02/unblock' },
        });
        expect(requests.some((item) => item.url.includes('/insight/clients'))).toBe(true);
    });

    it('does not unblock a different online client when the query is only a partial name', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            if (url.includes('/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'Phone' }],
                });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.unblockClient({ client: 'Pho', confirm: true })).rejects.toThrow(/was not found/);
        expect(methods(requests, 'POST')).toHaveLength(0);
    });

    it('does not fall through from a missing blocked name to a different active client', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-02', name: 'BlockedPhone', block: true }],
                });
            }
            if (url.includes('/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'BlockedPhone Laptop' }],
                });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.unblockClient({ client: 'BlockedPhone', confirm: true })).resolves.toMatchObject({
            unblocked: true,
            clientMac: 'BB-BB-CC-DD-EE-02',
        });
        expect(methods(requests, 'POST')[0]?.url).toContain('/clients/BB-BB-CC-DD-EE-02/unblock');
        expect(methods(requests, 'POST')[0]?.url).not.toContain('BB-BB-CC-DD-EE-01');
    });

    it('unblocks by exact host name and rejects an ambiguous exact name', async () => {
        const host = clientWith((url) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            if (url.includes('/clients')) {
                return omadaOk({
                    totalRows: 2,
                    data: [{ mac: 'BB-BB-CC-DD-EE-03', hostName: 'tablet-host', name: 'Other' }, { name: 'tablet-host' }],
                });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(host.omada.unblockClient({ client: 'tablet-host' })).resolves.toMatchObject({
            dryRun: true,
            planned: { path: '/openapi/v1/omada-1/sites/s1/clients/BB-BB-CC-DD-EE-03/unblock' },
        });

        const ambiguous = clientWith((url) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-04', name: 'Shared' }],
                });
            }
            if (url.includes('/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-05', name: 'Shared' }],
                });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(ambiguous.omada.unblockClient({ client: 'Shared' })).rejects.toThrow(/ambiguous/);
    });

    it('rejects a blank unblock name instead of matching an unnamed client', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/insight/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-06', block: true }],
                });
            }
            if (url.includes('/clients')) {
                return omadaOk({
                    totalRows: 1,
                    data: [{ mac: 'BB-BB-CC-DD-EE-07' }],
                });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(omada.unblockClient({ client: '   ', confirm: true })).rejects.toThrow(/was not found/);
        expect(methods(requests, 'POST')).toHaveLength(0);
    });

    it('updates an SSID from the required basic-config snapshot and redacts the password', async () => {
        const { omada, requests } = clientWith((url) => {
            if (url.includes('/wireless-network/wlans?') || url.endsWith('/wireless-network/wlans')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/wlans/wlan-1/ssids')) {
                return omadaOk({ totalRows: 1, data: [{ id: 'ssid-1', name: 'MCP-Integration' }] });
            }
            if (url.includes('/ssids/ssid-1') && !url.includes('basic-config')) {
                return omadaOk(ssidDetail);
            }
            return siteList(url) ?? omadaOk({});
        });
        const dry = await omada.updateSsid({ ssid: 'MCP-Integration', name: 'Lab', password: 'NewSecret1' });
        expect(dry).toMatchObject({
            dryRun: true,
            planned: {
                method: 'PATCH',
                path: '/openapi/v1/omada-1/sites/s1/wireless-network/ssids/ssid-1/basic-config',
                body: {
                    name: 'Lab',
                    band: 7,
                    guestNetEnable: false,
                    security: 3,
                    broadcast: true,
                    vlanEnable: false,
                    mloEnable: false,
                    pmfMode: 3,
                    enable11r: false,
                    pskSetting: { securityKey: REDACTED_SECRET },
                },
            },
        });
        expect(methods(requests, 'PATCH')).toHaveLength(0);
        expect(JSON.stringify(dry)).not.toContain('NewSecret1');

        const live = clientWith((url, init) => {
            if (url.includes('/wireless-network/wlans?') || url.endsWith('/wireless-network/wlans')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/wlans/wlan-1/ssids')) {
                return omadaOk({ totalRows: 1, data: [{ id: 'ssid-1', name: 'MCP-Integration' }] });
            }
            if (url.includes('/ssids/ssid-1') && !url.includes('basic-config')) {
                return omadaOk(ssidDetail);
            }
            if (init.method === 'PATCH') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(live.omada.updateSsid({ ssid: 'ssid-1', broadcast: false, guest: true, confirm: true })).resolves.toMatchObject({
            updated: true,
        });
        expect(methods(live.requests, 'PATCH')).toHaveLength(1);
    });

    it('creates a LAN on the check-then-confirm path and never posts to deprecated lan-networks', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            if (init.method === 'POST' && url.includes('/networks/check')) {
                return omadaOk({ lanNetwork: { name: 'IoT', vlan: 20, deviceType: 3, igmpSnoopEnable: false }, deviceConfig: { deviceList: [] } });
            }
            return siteList(url) ?? omadaOk({});
        });
        const dry = await omada.createLan({ name: 'IoT', vlan: 20 });
        expect(dry).toMatchObject({
            dryRun: true,
            planned: { method: 'POST', path: '/openapi/v1/omada-1/sites/s1/networks/confirm' },
        });
        expect(methods(requests, 'POST').some((item) => item.url.includes('/lan-networks'))).toBe(false);
        expect(methods(requests, 'POST').some((item) => item.url.includes('/networks/confirm'))).toBe(false);
        expect(methods(requests, 'POST').some((item) => item.url.includes('/networks/check'))).toBe(true);

        const live = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            if (init.method === 'POST' && url.includes('/networks/check')) {
                return omadaOk({ lanNetwork: { name: 'IoT', vlan: 20 }, deviceConfig: {} });
            }
            if (init.method === 'POST' && url.includes('/networks/confirm')) {
                return omadaOk({ networkIdList: ['lan-2'] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(live.omada.createLan({ name: 'IoT', vlan: 20, confirm: true })).resolves.toMatchObject({
            created: true,
            networkIdList: ['lan-2'],
        });
    });

    it('creates a port forward from internet basic-info WAN IDs and errors when none exist', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/internet/basic-info')) {
                return omadaOk({ preConfiguration: true, portList: [{ portId: 'wan-1', portName: 'WAN1', portMode: 0 }] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(
            omada.createPortForward({ name: 'web', forwardIp: '192.168.1.10', externalPort: '80', forwardPort: '80', protocol: 'tcp' })
        ).resolves.toMatchObject({
            dryRun: true,
            planned: { method: 'POST', body: { interfaceWanPortId: ['wan-1'], protocol: 1, dMZ: false } },
        });

        const empty = clientWith((url) => {
            if (url.includes('/internet/basic-info')) {
                return omadaOk({ preConfiguration: false, portList: [] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(empty.omada.createPortForward({ name: 'web', forwardIp: '192.168.1.10', dMZ: true, confirm: true })).rejects.toThrow(
            /No WAN ports/
        );
    });

    it('creates and deletes DHCP reservations, refuses the default LAN, and deletes a port forward', async () => {
        const { omada, requests } = clientWith((url, init) => {
            if (url.includes('/lan-networks')) {
                return omadaOk({
                    totalRows: 2,
                    data: [
                        { id: 'lan-1', name: 'LAN', primary: true, vlan: 1 },
                        { id: 'lan-2', name: 'IoT', primary: false, vlan: 20 },
                    ],
                });
            }
            if (url.includes('/setting/service/dhcp')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-20', netId: 'lan-2', ip: '10.0.20.10' }] });
            }
            if (url.includes('/nat/port-forwardings')) {
                return omadaOk({ totalRows: 1, data: [{ id: 'pf-1', name: 'web' }] });
            }
            if (init.method === 'POST' || init.method === 'DELETE') {
                return omadaOk({ id: 'res-1' });
            }
            return siteList(url) ?? omadaOk({});
        });

        await expect(omada.createDhcpReservation({ mac: 'aa-bb-cc-dd-ee-20', network: 'IoT', ip: '10.0.20.10' })).resolves.toMatchObject({
            dryRun: true,
            planned: { method: 'POST', body: { mac: 'AA-BB-CC-DD-EE-20', netId: 'lan-2', status: true } },
        });
        await expect(omada.deleteDhcpReservation({ target: 'AA-BB-CC-DD-EE-20' })).resolves.toMatchObject({
            planned: { method: 'DELETE', path: '/openapi/v1/omada-1/sites/s1/setting/service/dhcp/AA-BB-CC-DD-EE-20' },
        });
        await expect(omada.deleteLan({ target: 'LAN', confirm: true })).rejects.toThrow(/default LAN/);
        await expect(omada.deleteLan({ target: 'IoT' })).resolves.toMatchObject({
            planned: { method: 'DELETE', path: '/openapi/v1/omada-1/sites/s1/lan-networks/lan-2' },
        });
        await expect(omada.deletePortForward({ target: 'web', confirm: true })).resolves.toMatchObject({ deleted: true, portForwardingId: 'pf-1' });
        expect(methods(requests, 'DELETE')).toHaveLength(1);
    });

    it('lists pending devices for the pending view', async () => {
        const { omada } = clientWith((url) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-10', name: 'New AP', type: 'ap', status: 2 }] });
            }
            return siteList(url) ?? omadaOk({});
        });
        const resolved = await omada.resolveSite('Home');
        await expect(omada.listPendingDevices(resolved, undefined, 'summary')).resolves.toEqual([
            expect.objectContaining({ mac: 'AA-BB-CC-DD-EE-10', name: 'New AP' }),
        ]);
        await expect(omada.listPendingDevices(resolved, 'New AP', 'full')).resolves.toHaveLength(1);
        await expect(omada.listPendingDevices(resolved, 'missing-device', 'summary')).resolves.toEqual([]);
    });

    it('covers remaining write branches, structured errors, and confirm-true paths', async () => {
        const emptySites = clientWith((url) => {
            if (url.includes('/sites?') || /\/sites$/.test(url.split('?')[0] ?? '')) {
                return omadaOk({ totalRows: 0, data: [] });
            }
            return omadaOk({});
        });
        await expect(emptySites.omada.createSite({ name: 'Lab', deviceUsername: 'admin', devicePassword: 'Secret#Pass1' })).rejects.toThrow(
            /no existing site/
        );

        const incomplete = clientWith((url) => {
            if (url.includes('/sites?') || /\/sites$/.test(url.split('?')[0] ?? '')) {
                return omadaOk({ totalRows: 1, data: [{ siteId: 's1', name: 'Home' }] });
            }
            if (url.includes('/sites/s1') && !url.includes('/sites/s1/')) {
                return omadaOk({ siteId: 's1', name: 'Home' });
            }
            return omadaOk({});
        });
        await expect(incomplete.omada.createSite({ name: 'Lab', deviceUsername: 'admin', devicePassword: 'Secret#Pass1' })).rejects.toThrow(
            /region, scenario, and timeZone are required/
        );

        const badScenario = clientWith((url) => siteList(url) ?? omadaOk({}));
        await expect(
            badScenario.omada.createSite({
                name: 'Lab',
                deviceUsername: 'admin',
                devicePassword: 'Secret#Pass1',
                region: 'Portugal',
                scenario: 'Unknown',
                timeZone: 'Europe/Lisbon',
            })
        ).rejects.toThrow(/Scenario "Unknown"/);

        const optionals = clientWith((url, init) => {
            if (init.method === 'POST' && url.endsWith('/sites')) {
                return omadaOk({ siteId: 's3' });
            }
            if (url.endsWith('/scenarios') || url.includes('/scenarios?')) {
                return omadaOk({ not: 'an-array' });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(
            optionals.omada.createSite({
                name: 'Lab',
                deviceUsername: 'admin',
                devicePassword: 'Secret#Pass1',
                type: 0,
                address: 'Lisbon',
                tagIds: ['t1'],
                longitude: 1,
                latitude: 2,
                supportES: true,
                supportL2: false,
                confirm: true,
            })
        ).resolves.toMatchObject({ created: true, siteId: 's3' });

        const missingSnapshot = clientWith((url) => {
            if (url.includes('/sites/s1') && !url.includes('/sites/s1/')) {
                return omadaOk({ siteId: 's1', name: 'Home' });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(missingSnapshot.omada.updateSite({ site: 'Home', name: 'Office' })).rejects.toThrow(/required region, scenario, and timeZone/);

        const updateLive = clientWith((url, init) => {
            if (init.method === 'PUT') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(updateLive.omada.updateSite({ site: 's1', region: 'Portugal', confirm: true })).resolves.toMatchObject({
            updated: true,
            name: 'Home',
        });

        const rebootLive = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-01', name: 'AP', type: 'ap' }] });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(rebootLive.omada.rebootDevice({ device: 'AP', confirm: true })).resolves.toMatchObject({ rebooted: true });

        const adoptNoWait = clientWith((url, init) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-10', name: 'New AP' }] });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(adoptNoWait.omada.adoptDevice({ deviceMac: 'AA-BB-CC-DD-EE-10', wait: false, confirm: true })).resolves.toMatchObject({
            started: true,
        });
        await expect(adoptNoWait.omada.adoptDevice({ deviceMac: 'AA-BB-CC-DD-EE-10', username: 'admin' })).resolves.toMatchObject({
            dryRun: true,
            planned: { body: { username: 'admin' } },
        });

        const adoptFail = clientWith((url, init) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 2, data: [{ name: 'no-mac' }, { mac: 'AA-BB-CC-DD-EE-10' }] });
            }
            if (url.includes('/adopt-result')) {
                return omadaOk({ adoptErrorCode: -39004 });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(adoptFail.omada.adoptDevice({ deviceMac: 'AA-BB-CC-DD-EE-10', confirm: true, pollIntervalMs: 0 })).rejects.toThrow(
            /adoptErrorCode -39004/
        );

        const adoptTimeout = clientWith((url, init) => {
            if (url.includes('/grid/devices/pending')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-10' }] });
            }
            if (url.includes('/adopt-result')) {
                return omadaOk({ adoptErrorCode: 1 });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(
            adoptTimeout.omada.adoptDevice({ deviceMac: 'AA-BB-CC-DD-EE-10', confirm: true, pollIntervalMs: 0, maxPolls: 1 })
        ).rejects.toThrow(/did not finish/);

        const namedClient = clientWith((url, init) => {
            if (url.includes('/clients')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'BB-BB-CC-DD-EE-01', name: 'Phone' }] });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(namedClient.omada.blockClient({ client: 'BB-BB-CC-DD-EE-01', confirm: true })).resolves.toMatchObject({ blocked: true });
        await expect(namedClient.omada.unblockClient({ client: 'Phone', confirm: true })).resolves.toMatchObject({ unblocked: true });
        await expect(namedClient.omada.blockClient({ client: 'missing-phone', confirm: true })).rejects.toThrow(/was not found/);

        const ssidHandler = (detail: Record<string, unknown>, extra?: Array<Record<string, unknown>>) => (url: string, init: RequestInit) => {
            if (url.includes('/wireless-network/wlans?') || url.endsWith('/wireless-network/wlans')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/wlans/wlan-1/ssids')) {
                return omadaOk({
                    totalRows: 1 + (extra?.length ?? 0),
                    data: [{ id: 'ssid-1', name: 'MCP-Integration' }, ...(extra ?? [])],
                });
            }
            if (url.includes('/ssids/ssid-1') && !url.includes('basic-config')) {
                return omadaOk(detail);
            }
            if (init.method === 'PATCH') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        };

        const missingSsid = clientWith(ssidHandler(ssidDetail));
        await expect(missingSsid.omada.updateSsid({ ssid: 'absent' })).rejects.toThrow(/was not found/);
        const ambiguous = clientWith(
            ssidHandler(ssidDetail, [
                { id: 'ssid-2', name: 'Dup' },
                { id: 'ssid-3', name: 'Dup' },
            ])
        );
        await expect(ambiguous.omada.updateSsid({ ssid: 'Dup' })).rejects.toThrow(/ambiguous/);

        const missingField = clientWith(ssidHandler({ ...ssidDetail, band: undefined }));
        await expect(missingField.omada.updateSsid({ ssid: 'ssid-1' })).rejects.toThrow(/required band snapshot/);

        const omittedMlo = clientWith(ssidHandler({ ...ssidDetail, mloEnable: undefined }));
        await expect(omittedMlo.omada.updateSsid({ ssid: 'ssid-1', name: 'Lab' })).resolves.toMatchObject({
            dryRun: true,
            planned: { body: { name: 'Lab', mloEnable: false } },
        });

        const noId = clientWith((url) => {
            if (url.includes('/wireless-network/wlans?') || url.endsWith('/wireless-network/wlans')) {
                return omadaOk([{ wlanId: 'wlan-1', name: 'Default' }]);
            }
            if (url.includes('/wlans/wlan-1/ssids')) {
                return omadaOk({ totalRows: 1, data: [{ name: 'NoId' }] });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(noId.omada.updateSsid({ ssid: 'NoId' })).rejects.toThrow(/was not found/);

        const vlanSsid = clientWith(ssidHandler({ ...ssidDetail, vlanEnable: true, vlanId: 20 }));
        await expect(vlanSsid.omada.updateSsid({ ssid: 'ssid-1', name: 'Lab' })).resolves.toMatchObject({
            planned: { body: { vlanId: 20 } },
        });

        const openSsid = clientWith(ssidHandler({ ...ssidDetail, security: 0, pskSetting: undefined }));
        await expect(openSsid.omada.updateSsid({ ssid: 'ssid-1', password: 'NewSecret1' })).rejects.toThrow(/WPA-Personal/);

        const missingPsk = clientWith(ssidHandler({ ...ssidDetail, pskSetting: undefined }));
        await expect(missingPsk.omada.updateSsid({ ssid: 'ssid-1' })).rejects.toThrow(/pskSetting snapshot/);

        const enterprise = clientWith(
            ssidHandler({
                ...ssidDetail,
                security: 2,
                pskSetting: undefined,
                entSetting: { radiusProfileId: 'r1', versionEnt: 2, encryptionEnt: 3, gikRekeyEntEnable: false },
            })
        );
        await expect(enterprise.omada.updateSsid({ ssid: 'ssid-1' })).resolves.toMatchObject({
            planned: { body: { entSetting: { radiusProfileId: 'r1' } } },
        });

        const ppsk = clientWith(
            ssidHandler({
                ...ssidDetail,
                security: 4,
                ppskSetting: { ppskProfileId: 'p1' },
            })
        );
        await expect(ppsk.omada.updateSsid({ ssid: 'ssid-1' })).resolves.toMatchObject({
            planned: { body: { ppskSetting: { ppskProfileId: 'p1' } } },
        });

        const pskPasswordMissing = clientWith(ssidHandler({ ...ssidDetail, security: 3, pskSetting: 'bad' }));
        await expect(pskPasswordMissing.omada.updateSsid({ ssid: 'ssid-1', password: 'NewSecret1' })).rejects.toThrow(/pskSetting snapshot/);

        const gatewayLan = clientWith((url, init) => {
            if (url.includes('/devices')) {
                return omadaOk({ totalRows: 1, data: [{ mac: 'AA-BB-CC-DD-EE-02', name: 'GW', type: 'osg' }] });
            }
            if (init.method === 'POST' && url.includes('/networks/check')) {
                return omadaOk({ lanNetwork: 'nope', deviceConfig: 'nope' });
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(gatewayLan.omada.createLan({ name: 'IoT', vlan: 20 })).rejects.toThrow(/gatewaySubnet is required/);
        await expect(gatewayLan.omada.createLan({ name: 'IoT', vlan: 20, gatewaySubnet: '10.0.20.1/24' })).resolves.toMatchObject({
            planned: { body: { lanNetwork: { deviceType: 1, gatewaySubnet: '10.0.20.1/24' } } },
        });
        await expect(gatewayLan.omada.createLan({ name: 'IoT', vlan: 20, deviceType: 2 })).resolves.toMatchObject({
            planned: { body: { lanNetwork: { deviceType: 2 } } },
        });

        const wan = clientWith((url, init) => {
            if (url.includes('/internet/basic-info')) {
                return omadaOk({
                    portList: [
                        { portId: 'lan-1', portName: 'LAN1', portMode: 1 },
                        { portId: 'wan-1', portMode: 0 },
                        { portId: 'wan-2', portName: 'WAN2', portMode: 0 },
                    ],
                });
            }
            if (init.method === 'POST') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(wan.omada.createPortForward({ name: 'web', forwardIp: '192.168.1.10', dMZ: false })).rejects.toThrow(
            /externalPort, forwardPort, and protocol/
        );
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: 2,
                wan: 'WAN2',
            })
        ).resolves.toMatchObject({ planned: { body: { protocol: 2, interfaceWanPortId: ['wan-2'] } } });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: 'udp',
                confirm: true,
            })
        ).resolves.toMatchObject({ created: true, wanPortId: 'wan-1' });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: 'all',
            })
        ).resolves.toMatchObject({ planned: { body: { protocol: 0 } } });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: '0',
            })
        ).resolves.toMatchObject({ planned: { body: { protocol: 0 } } });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: '1',
            })
        ).resolves.toMatchObject({ planned: { body: { protocol: 1 } } });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: '2',
            })
        ).resolves.toMatchObject({ planned: { body: { protocol: 2 } } });
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: 9,
            })
        ).rejects.toThrow(/protocol must be 0/);
        await expect(
            wan.omada.createPortForward({
                name: 'web',
                forwardIp: '192.168.1.10',
                externalPort: '80',
                forwardPort: '80',
                protocol: 'icmp',
            })
        ).rejects.toThrow(/protocol must be ALL/);
        await expect(wan.omada.createPortForward({ name: 'web', forwardIp: '192.168.1.10', dMZ: true, wan: 'WAN9' })).rejects.toThrow(
            /WAN port "WAN9" was not found/
        );
        await expect(wan.omada.createPortForward({ name: 'web', forwardIp: '192.168.1.10', dMZ: true, confirm: true })).resolves.toMatchObject({
            created: true,
        });

        const lans = clientWith((url, init) => {
            if (url.includes('/lan-networks')) {
                return omadaOk({
                    totalRows: 4,
                    data: [
                        { id: 'lan-1', name: 'LAN', primary: true },
                        { name: 'NoId', primary: false },
                        { id: 'lan-2', name: 'Dup', primary: false },
                        { id: 'lan-3', name: 'Dup', primary: false },
                        { networkId: 'lan-4', name: 'IoT', primary: false },
                    ],
                });
            }
            if (url.includes('/setting/service/dhcp')) {
                return omadaOk({
                    totalRows: 2,
                    data: [{ mac: 'AA-BB-CC-DD-EE-20', netId: 'lan-4' }, { netId: 'lan-4' }],
                });
            }
            if (url.includes('/nat/port-forwardings')) {
                return omadaOk({
                    totalRows: 4,
                    data: [{ id: 'pf-1', name: 'web' }, { name: 'no-id' }, { id: 'pf-2', name: 'dup' }, { id: 'pf-3', name: 'dup' }],
                });
            }
            if (init.method === 'POST' || init.method === 'DELETE') {
                return omadaOk({});
            }
            return siteList(url) ?? omadaOk({});
        });
        await expect(lans.omada.createDhcpReservation({ mac: 'bad', network: 'IoT' })).rejects.toThrow(/not a valid MAC/);
        await expect(lans.omada.createDhcpReservation({ mac: 'AA-BB-CC-DD-EE-21', network: 'missing' })).rejects.toThrow(/was not found/);
        await expect(
            lans.omada.createDhcpReservation({
                mac: 'AA-BB-CC-DD-EE-21',
                network: 'lan-4',
                description: 'printer',
                status: false,
                confirm: true,
            })
        ).resolves.toMatchObject({ created: true, netId: 'lan-4' });
        await expect(lans.omada.deleteDhcpReservation({ target: 'not-a-mac' })).rejects.toThrow(/Pass the reservation MAC/);
        await expect(lans.omada.deleteDhcpReservation({ target: 'AA-BB-CC-DD-EE-99' })).rejects.toThrow(/was not found/);
        await expect(lans.omada.deleteDhcpReservation({ target: 'AA-BB-CC-DD-EE-20', confirm: true })).resolves.toMatchObject({ deleted: true });
        await expect(lans.omada.deleteLan({ target: 'Dup' })).rejects.toThrow(/ambiguous/);
        await expect(lans.omada.deleteLan({ target: 'NoId' })).rejects.toThrow(/did not return a network ID/);
        await expect(lans.omada.deleteLan({ target: 'missing' })).rejects.toThrow(/was not found/);
        await expect(lans.omada.deleteLan({ target: 'lan-4', confirm: true })).resolves.toMatchObject({ deleted: true, networkId: 'lan-4' });
        await expect(lans.omada.deletePortForward({ target: 'pf-1' })).resolves.toMatchObject({ planned: { method: 'DELETE' } });
        await expect(lans.omada.deletePortForward({ target: 'no-id' })).rejects.toThrow(/did not return an ID/);
        await expect(lans.omada.deletePortForward({ target: 'dup' })).rejects.toThrow(/ambiguous/);
        await expect(lans.omada.deletePortForward({ target: 'missing' })).rejects.toThrow(/was not found/);
    });
});
