import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadConfigFromEnv, toConnectionConfig } from '../../src/config.js';
import { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer } from '../../src/server/common.js';
import { registerAllTools } from '../../src/tools/index.js';

import { controllerEnv, readCredentials, type SeededController, SITE_NAME, SSID_NAME } from './seed.js';

const THROWAY_SITE = 'MCP Throwaway';
const THROWAY_SSID = 'MCP-Throwaway';
const DEVICE_PASSWORD = 'Mcp#Throwaway1!';

describe('Docker Omada write tools', () => {
    let seeded: SeededController;
    let client: Client;
    let throwawaySiteId: string | undefined;
    let createdLanName: string | undefined;
    let createdDhcpMac: string | undefined;
    let createdPortForwardName: string | undefined;
    let seededSsidId: string | undefined;

    async function callTool(
        name: string,
        args: Record<string, unknown> = {}
    ): Promise<{ error: boolean; text: string; data: Record<string, unknown> }> {
        const result = await client.callTool({ name, arguments: args });
        const text = Array.isArray(result.content) ? result.content.map((item) => ('text' in item ? item.text : '')).join('\n') : '';
        return {
            error: result.isError === true,
            text,
            data: (result.structuredContent ?? {}) as Record<string, unknown>,
        };
    }

    beforeAll(async () => {
        const credentials = readCredentials();
        if (!credentials) {
            throw new Error('No seeded controller found. Run `npm run test:integration`.');
        }
        seeded = credentials;
        const config = loadConfigFromEnv({
            ...controllerEnv(seeded),
            OMADA_ENABLE_WRITES: 'true',
        });
        const server = createServer();
        registerAllTools(server, new OmadaClient(toConnectionConfig(config)), undefined, config.toolsetMaxTier, config.enableWrites);
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        client = new Client({ name: 'integration-write-tests', version: '0.0.0' });
        await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
        const wifi = await callTool('omada_wifi', { detail: 'full' });
        const wifiPayload = wifi.data.wifi as { ssids?: unknown } | undefined;
        const ssids = Array.isArray(wifiPayload?.ssids) ? (wifiPayload.ssids as Array<Record<string, unknown>>) : [];
        const seededSsid = ssids.find((item) => item.name === SSID_NAME || item.name === THROWAY_SSID);
        const id = seededSsid?.id ?? seededSsid?.ssidId;
        seededSsidId = typeof id === 'string' && id.length > 0 ? id : undefined;
    });

    afterAll(async () => {
        if (createdDhcpMac) {
            await callTool('omada_delete_dhcp_reservation', { target: createdDhcpMac, confirm: true });
        }
        if (createdLanName) {
            await callTool('omada_delete_lan', { target: createdLanName, confirm: true });
        }
        if (createdPortForwardName) {
            await callTool('omada_delete_port_forward', { target: createdPortForwardName, confirm: true });
        }
        await restoreSeededSsid();
        await client.close();
    });

    async function restoreSeededSsid(): Promise<void> {
        if (seededSsidId) {
            await callTool('omada_update_ssid', { ssid: seededSsidId, name: SSID_NAME, confirm: true }).catch(() => undefined);
            return;
        }
        for (const name of [SSID_NAME, THROWAY_SSID]) {
            const restored = await callTool('omada_update_ssid', { ssid: name, name: SSID_NAME, confirm: true }).catch(() => undefined);
            if (restored && !restored.error) {
                return;
            }
        }
    }

    it('lists an empty pending-device view on home without deleting fixtures', async () => {
        const result = await callTool('omada_list_devices', { view: 'pending' });
        expect(result.error).toBe(false);
        expect(result.data.devices).toEqual([]);
    });

    it('creates and updates a throwaway site and leaves the seeded site in place', async () => {
        const created = await callTool('omada_create_site', {
            name: THROWAY_SITE,
            deviceUsername: 'mcp-device',
            devicePassword: DEVICE_PASSWORD,
            confirm: true,
        });
        expect(created.error, created.text).toBe(false);
        throwawaySiteId = String(created.data.siteId ?? '');
        expect(throwawaySiteId.length).toBeGreaterThan(0);

        const updated = await callTool('omada_update_site', { site: throwawaySiteId, name: 'MCP Throwaway Renamed', confirm: true });
        expect(updated.error, updated.text).toBe(false);

        const sites = await callTool('omada_list_sites');
        expect(JSON.stringify(sites.data)).toContain(SITE_NAME);
        expect(JSON.stringify(sites.data)).toContain('MCP Throwaway Renamed');
    });

    it('renames the seeded SSID and restores it', async () => {
        const renamed = await callTool('omada_update_ssid', { ssid: SSID_NAME, name: THROWAY_SSID, confirm: true });
        expect(renamed.error, renamed.text).toBe(false);
        const restored = await callTool('omada_update_ssid', { ssid: THROWAY_SSID, name: SSID_NAME, confirm: true });
        expect(restored.error, restored.text).toBe(false);
        const wifi = await callTool('omada_wifi');
        expect(JSON.stringify(wifi.data)).toContain(SSID_NAME);
    });

    it('probes LAN create and deletes only a throwaway LAN', async () => {
        const created = await callTool('omada_create_lan', { name: 'MCP-LAN', vlan: 20, confirm: true });
        if (created.error) {
            expect(created.text.length).toBeGreaterThan(0);
            const missing = await callTool('omada_delete_lan', { target: 'MCP-LAN', confirm: true });
            expect(missing.error).toBe(true);
            return;
        }
        createdLanName = 'MCP-LAN';
        const deleted = await callTool('omada_delete_lan', { target: 'MCP-LAN', confirm: true });
        expect(deleted.error, deleted.text).toBe(false);
        createdLanName = undefined;
        const network = await callTool('omada_network', { detail: 'full' });
        const lans = Array.isArray((network.data.network as { lans?: unknown } | undefined)?.lans)
            ? (network.data.network as { lans: Array<Record<string, unknown>> }).lans
            : [];
        const defaultLan = lans.find((item) => item.primary === true);
        if (defaultLan) {
            const refused = await callTool('omada_delete_lan', { target: String(defaultLan.name ?? defaultLan.id), confirm: true });
            expect(refused.error).toBe(true);
        }
    });

    it('probes DHCP reservation create and delete on the seeded LAN', async () => {
        const network = await callTool('omada_network', { detail: 'full' });
        const lans = Array.isArray((network.data.network as { lans?: unknown } | undefined)?.lans)
            ? (network.data.network as { lans: Array<Record<string, unknown>> }).lans
            : [];
        const defaultLan = lans.find((item) => item.primary === true) ?? lans[0];
        const defaultName = String(defaultLan?.name ?? defaultLan?.id ?? 'LAN');
        const created = await callTool('omada_create_dhcp_reservation', {
            mac: 'AA-BB-CC-DD-EE-20',
            network: defaultName,
            confirm: true,
        });
        if (created.error) {
            expect(created.text.length).toBeGreaterThan(0);
            const missing = await callTool('omada_delete_dhcp_reservation', { target: 'AA-BB-CC-DD-EE-20', confirm: true });
            expect(missing.error).toBe(true);
            return;
        }
        createdDhcpMac = 'AA-BB-CC-DD-EE-20';
        const deleted = await callTool('omada_delete_dhcp_reservation', { target: createdDhcpMac, confirm: true });
        expect(deleted.error, deleted.text).toBe(false);
        createdDhcpMac = undefined;
    });

    it.each([
        ['omada_reboot_device', { device: 'AA-BB-CC-DD-EE-99', confirm: true }],
        ['omada_adopt_device', { deviceMac: 'AA-BB-CC-DD-EE-99', wait: false, confirm: true }],
        ['omada_block_client', { client: 'AA-BB-CC-DD-EE-99', confirm: true }],
        ['omada_unblock_client', { client: 'missing-client', confirm: true }],
    ] as const)('returns a structured error for %s on the empty controller', async (name, args) => {
        const result = await callTool(name, args);
        expect(result.error).toBe(true);
        expect(result.text.length).toBeGreaterThan(0);
    });

    it('probes port-forward create and deletes only a throwaway rule', async () => {
        const created = await callTool('omada_create_port_forward', {
            name: 'mcp',
            forwardIp: '192.168.0.10',
            externalPort: '8080',
            forwardPort: '80',
            protocol: 'tcp',
            confirm: true,
        });
        if (created.error) {
            expect(created.text.length).toBeGreaterThan(0);
            const missing = await callTool('omada_delete_port_forward', { target: 'mcp', confirm: true });
            expect(missing.error).toBe(true);
            return;
        }
        createdPortForwardName = 'mcp';
        const deleted = await callTool('omada_delete_port_forward', { target: 'mcp', confirm: true });
        expect(deleted.error, deleted.text).toBe(false);
        createdPortForwardName = undefined;
        const missing = await callTool('omada_delete_port_forward', { target: 'mcp-missing', confirm: true });
        expect(missing.error).toBe(true);
    });
});
