import { describe, expect, it, vi } from 'vitest';

import type { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer } from '../../src/server/common.js';
import { registerAllTools } from '../../src/tools/index.js';

function createClient(): OmadaClient {
    return {
        listSites: vi.fn(async () => [
            { siteId: 's1', name: 'Home', region: 'PT', timeZone: 'UTC' },
            { siteId: 's2', name: 'Office', customerId: 'cust-1', customerName: 'Tenant' },
        ]),
        getSite: vi.fn(async () => ({ siteId: 's1', name: 'Home', region: 'Portugal' })),
        resolveSite: vi.fn(async () => ({ siteId: 's1', name: 'Home', omadacId: 'omada-1' })),
        isMspMode: vi.fn(() => false),
        getControllerStatus: vi.fn(async () => ({ controllerVersion: '6.5.0' })),
        getNetworkOverview: vi.fn(async () => [{ type: 'ap', total: 1 }]),
        getWan: vi.fn(async () => ({ gateways: [] })),
        listDevices: vi.fn(async (_site: unknown, _query: unknown, detail?: string) =>
            detail === 'full' ? [{ mac: 'AA', name: 'AP', firmwareVersion: '1.0', cpuUtil: 12 }] : [{ mac: 'AA', name: 'AP', type: 'ap' }]
        ),
        resolveDevice: vi.fn(async () => ({ mac: 'AA', name: 'AP', type: 'ap' })),
        getDeviceDetail: vi.fn(async () => ({ name: 'AP' })),
        listClients: vi.fn(async (_site: unknown, _query: unknown, detail?: string) =>
            detail === 'full' ? [{ mac: 'BB', name: 'Phone', vlanId: 10, trafficDown: 99 }] : [{ mac: 'BB', name: 'Phone', ssid: 'Home' }]
        ),
        resolveClient: vi.fn(async () => ({ mac: 'BB', name: 'Phone' })),
        getClientDetail: vi.fn(async () => ({ name: 'Phone' })),
        getWifi: vi.fn(async () => ({ ssids: [] })),
        getNetwork: vi.fn(async () => ({ lans: [] })),
        getEvents: vi.fn(async () => ({ alerts: [] })),
        troubleshoot: vi.fn(async () => ({ kind: 'device' })),
        getFleet: vi.fn(async () => ({ sites: [], warnings: [] })),
        getSwitchPorts: vi.fn(async () => ({ overview: [], warnings: [] })),
        getSecurityPolicy: vi.fn(async () => ({ firewall: {}, warnings: [] })),
        getVpn: vi.fn(async () => ({ siteToSite: [], warnings: [] })),
        getRf: vi.fn(async () => ({ channels: {}, warnings: [] })),
        getFirmware: vi.fn(async () => ({ models: [], warnings: [] })),
        getAudit: vi.fn(async () => ({ scope: 'site', logs: [] })),
        getMspCustomers: vi.fn(async () => ({ customers: [], warnings: [] })),
        startWanSpeedTest: vi.fn(async () => ({ started: true })),
        getHealth: vi.fn(async () => ({ view: 'site', warnings: [] })),
        getIncidents: vi.fn(async () => ({ overview: {}, warnings: [] })),
        getReports: vi.fn(async () => ({ tabs: [], warnings: [] })),
    } as unknown as OmadaClient;
}

describe('tools', () => {
    it('registers the intent tools and executes them', async () => {
        const server = createServer();
        const client = createClient();
        registerAllTools(server, client);

        const registered = (server as unknown as { _registeredTools: Record<string, { handler: Function; annotations?: unknown }> })._registeredTools;
        expect(Object.keys(registered).sort()).toEqual(
            [
                'omada_audit',
                'omada_events',
                'omada_find_clients',
                'omada_firmware',
                'omada_fleet',
                'omada_get_client',
                'omada_get_device',
                'omada_get_site',
                'omada_list_devices',
                'omada_list_sites',
                'omada_msp',
                'omada_network',
                'omada_overview',
                'omada_rf',
                'omada_security_policy',
                'omada_switch_ports',
                'omada_troubleshoot',
                'omada_vpn',
                'omada_wan',
                'omada_wan_speed_test',
                'omada_health',
                'omada_incidents',
                'omada_reports',
                'omada_wifi',
            ].sort()
        );

        for (const [name, tool] of Object.entries(registered)) {
            if (name === 'omada_wan_speed_test') {
                expect(tool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false });
                continue;
            }
            expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
        }

        const invoke = async (name: string, args: Record<string, unknown>) => registered[name]!.handler(args, {});
        expect((await invoke('omada_list_sites', { query: 'Home' })).structuredContent).toMatchObject({
            sites: [{ siteId: 's1', name: 'Home' }],
        });
        expect((await invoke('omada_list_sites', { query: 's2', detail: 'full' })).structuredContent).toMatchObject({
            sites: [{ siteId: 's2', name: 'Office' }],
        });
        expect((await invoke('omada_list_sites', { query: 'off' })).structuredContent).toMatchObject({
            sites: [{ siteId: 's2', name: 'Office' }],
        });
        expect((await invoke('omada_list_sites', { query: 'missing' })).structuredContent).toMatchObject({ sites: [] });
        expect((await invoke('omada_list_sites', {})).structuredContent).toHaveProperty('sites');
        expect((await invoke('omada_get_site', { site: 'Home', detail: 'full' })).structuredContent).toHaveProperty('site');
        expect((await invoke('omada_overview', { detail: 'summary' })).structuredContent).toMatchObject({ mspMode: false });
        expect((await invoke('omada_list_devices', { detail: 'summary' })).structuredContent).toMatchObject({
            devices: [{ mac: 'AA', name: 'AP', type: 'ap' }],
        });
        expect((await invoke('omada_list_devices', { detail: 'full' })).structuredContent).toMatchObject({
            devices: [{ mac: 'AA', name: 'AP', firmwareVersion: '1.0', cpuUtil: 12 }],
        });
        expect((await invoke('omada_get_device', { device: 'AP' })).structuredContent).toHaveProperty('device');
        expect((await invoke('omada_find_clients', { query: 'Phone', detail: 'summary' })).structuredContent).toMatchObject({
            clients: [{ mac: 'BB', name: 'Phone', ssid: 'Home' }],
        });
        expect((await invoke('omada_find_clients', { query: 'Phone', detail: 'full' })).structuredContent).toMatchObject({
            clients: [{ mac: 'BB', name: 'Phone', vlanId: 10, trafficDown: 99 }],
        });
        expect((await invoke('omada_get_client', { client: 'Phone' })).structuredContent).toHaveProperty('client');
        expect((await invoke('omada_wifi', {})).structuredContent).toHaveProperty('wifi');
        expect((await invoke('omada_network', {})).structuredContent).toHaveProperty('network');
        expect((await invoke('omada_wan', {})).structuredContent).toHaveProperty('wan');
        expect((await invoke('omada_events', { kind: 'alerts' })).structuredContent).toHaveProperty('events');
        expect((await invoke('omada_troubleshoot', { target: 'AP' })).structuredContent).toHaveProperty('diagnosis');
        expect((await invoke('omada_fleet', {})).structuredContent).toHaveProperty('fleet');
        expect((await invoke('omada_switch_ports', { switch: 'SW' })).structuredContent).toHaveProperty('ports');
        expect((await invoke('omada_security_policy', {})).structuredContent).toHaveProperty('policy');
        expect((await invoke('omada_vpn', { detail: 'full' })).structuredContent).toHaveProperty('vpn');
        expect((await invoke('omada_rf', { ap: 'AP' })).structuredContent).toHaveProperty('rf');
        expect((await invoke('omada_firmware', { site: 'Home' })).structuredContent).toHaveProperty('firmware');
        expect((await invoke('omada_firmware', {})).structuredContent).toHaveProperty('firmware');
        expect((await invoke('omada_audit', { scope: 'global' })).structuredContent).toHaveProperty('audit');
        expect((await invoke('omada_audit', {})).structuredContent).toHaveProperty('audit');
        expect((await invoke('omada_msp', { query: 'Tenant' })).structuredContent).toHaveProperty('msp');
        expect((await invoke('omada_wan_speed_test', { wait: false })).structuredContent).toHaveProperty('speedTest');
        expect((await invoke('omada_health', {})).structuredContent).toHaveProperty('health');
        expect((await invoke('omada_incidents', { device: 'AP' })).structuredContent).toHaveProperty('incidents');
        expect((await invoke('omada_reports', { tab: 'Overview' })).structuredContent).toHaveProperty('reports');
    });

    it('returns tool errors without throwing', async () => {
        const server = createServer();
        const client = createClient();
        (client.resolveSite as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('no site'));
        registerAllTools(server, client);
        const registered = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })._registeredTools;
        const result = await registered.omada_overview!.handler({}, {});
        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain('no site');
    });

    it('records controller status failures in overview', async () => {
        const server = createServer();
        const client = createClient();
        (client.getControllerStatus as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));
        registerAllTools(server, client);
        const registered = (server as unknown as { _registeredTools: Record<string, { handler: Function }> })._registeredTools;
        const result = await registered.omada_overview!.handler({ detail: 'full' }, {});
        expect(result.structuredContent.controller).toEqual({ error: 'offline' });
    });
});
