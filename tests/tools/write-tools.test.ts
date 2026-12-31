import { describe, expect, it, vi } from 'vitest';

import type { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer, DESTRUCTIVE_WRITE_ANNOTATIONS, WRITE_ANNOTATIONS } from '../../src/server/common.js';
import { registerAllTools } from '../../src/tools/index.js';
import { HOME_TOOLSET_DOMAINS } from '../../src/tools/toolsets.js';

function createClient(): OmadaClient {
    return {
        resolveSite: vi.fn(async () => ({ siteId: 's1', name: 'Home', omadacId: 'omada-1' })),
        listDevices: vi.fn(async () => [{ mac: 'AA', name: 'AP' }]),
        listPendingDevices: vi.fn(async () => []),
        createSite: vi.fn(async (args: unknown) => ({ called: 'createSite', args })),
        updateSite: vi.fn(async (args: unknown) => ({ called: 'updateSite', args })),
        rebootDevice: vi.fn(async (args: unknown) => ({ called: 'rebootDevice', args })),
        adoptDevice: vi.fn(async (args: unknown) => ({ called: 'adoptDevice', args })),
        blockClient: vi.fn(async (args: unknown) => ({ called: 'blockClient', args })),
        updateSsid: vi.fn(async (args: unknown) => ({ called: 'updateSsid', args })),
        createLan: vi.fn(async (args: unknown) => ({ called: 'createLan', args })),
        createPortForward: vi.fn(async (args: unknown) => ({ called: 'createPortForward', args })),
        unblockClient: vi.fn(async (args: unknown) => ({ called: 'unblockClient', args })),
        createDhcpReservation: vi.fn(async (args: unknown) => ({ called: 'createDhcpReservation', args })),
        deleteDhcpReservation: vi.fn(async (args: unknown) => ({ called: 'deleteDhcpReservation', args })),
        deleteLan: vi.fn(async (args: unknown) => ({ called: 'deleteLan', args })),
        deletePortForward: vi.fn(async (args: unknown) => ({ called: 'deletePortForward', args })),
    } as unknown as OmadaClient;
}

describe('write tools', () => {
    it('omits write tools until writes are enabled and lists pending devices without the write flag', async () => {
        const disabled = createServer();
        const client = createClient();
        registerAllTools(disabled, client);
        const disabledTools = (disabled as unknown as { _registeredTools: Record<string, { handler: Function }> })._registeredTools;
        expect(disabledTools.omada_create_site).toBeUndefined();
        expect(disabledTools.omada_unblock_client).toBeUndefined();
        const pending = await disabledTools.omada_list_devices!.handler({ view: 'pending' }, {});
        expect(pending.structuredContent).toMatchObject({ view: 'pending', devices: [] });
        expect(client.listPendingDevices).toHaveBeenCalled();
    });

    it('registers home-domain writes when writes are enabled', async () => {
        const server = createServer();
        const client = createClient();
        registerAllTools(server, client, HOME_TOOLSET_DOMAINS, 1, true);
        const registered = (server as unknown as { _registeredTools: Record<string, { handler: Function; annotations?: unknown }> })._registeredTools;
        expect(Object.keys(registered)).toEqual(
            expect.arrayContaining([
                'omada_create_site',
                'omada_update_site',
                'omada_reboot_device',
                'omada_adopt_device',
                'omada_block_client',
                'omada_update_ssid',
                'omada_create_lan',
                'omada_create_port_forward',
                'omada_unblock_client',
                'omada_create_dhcp_reservation',
                'omada_delete_dhcp_reservation',
                'omada_delete_lan',
                'omada_delete_port_forward',
            ])
        );
        expect(registered.omada_reboot_device.annotations).toEqual(DESTRUCTIVE_WRITE_ANNOTATIONS);
        expect(registered.omada_delete_lan.annotations).toEqual(DESTRUCTIVE_WRITE_ANNOTATIONS);
        expect(registered.omada_unblock_client.annotations).toEqual(WRITE_ANNOTATIONS);
        const result = await registered.omada_create_site!.handler(
            { name: 'Lab', deviceUsername: 'admin', devicePassword: 'Secret#Pass1', confirm: false },
            {}
        );
        expect(result.structuredContent).toMatchObject({ called: 'createSite' });
        const invocations: Array<[string, Record<string, unknown>]> = [
            ['omada_update_site', { site: 'Home', name: 'Office' }],
            ['omada_reboot_device', { device: 'AP' }],
            ['omada_adopt_device', { deviceMac: 'AA-BB-CC-DD-EE-10' }],
            ['omada_block_client', { client: 'Phone' }],
            ['omada_update_ssid', { ssid: 'MCP-Integration', name: 'Lab' }],
            ['omada_create_lan', { name: 'IoT', vlan: 20 }],
            ['omada_create_port_forward', { name: 'web', forwardIp: '192.168.1.10', dMZ: true }],
            ['omada_unblock_client', { client: 'Phone' }],
            ['omada_create_dhcp_reservation', { mac: 'AA-BB-CC-DD-EE-20', network: 'LAN' }],
            ['omada_delete_dhcp_reservation', { target: 'AA-BB-CC-DD-EE-20' }],
            ['omada_delete_lan', { target: 'IoT' }],
            ['omada_delete_port_forward', { target: 'web' }],
        ];
        for (const [name, args] of invocations) {
            const called = await registered[name]!.handler(args, {});
            expect(called.structuredContent).toMatchObject({ called: expect.any(String) });
        }
    });
});
