import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { confirmField, DESTRUCTIVE_WRITE_ANNOTATIONS, siteField, toToolResult, WRITE_ANNOTATIONS, wrapToolHandler } from '../server/common.js';

import { getToolCatalogEntry } from './catalog.js';

const writeOutput = z
    .object({
        dryRun: z.boolean().optional(),
        confirm: z.boolean().optional(),
        planned: z
            .object({
                method: z.string(),
                path: z.string(),
                body: z.unknown().optional(),
            })
            .optional(),
    })
    .passthrough();

export function registerWriteTools(server: McpServer, client: OmadaClient, shouldRegister: (name: string) => boolean): void {
    if (shouldRegister('omada_create_site')) {
        server.registerTool(
            'omada_create_site',
            {
                description: getToolCatalogEntry('omada_create_site').description,
                inputSchema: z.object({
                    name: z.string().min(1).max(64).describe('Site name.'),
                    deviceUsername: z.string().min(1).max(64).describe('Device account username.'),
                    devicePassword: z.string().min(10).max(64).describe('Device account password. Redacted from results.'),
                    region: z.string().min(1).optional().describe('Country/region. Copied from an existing site when omitted.'),
                    scenario: z.string().min(1).optional().describe('Scenario from GET /scenarios. Copied from an existing site when omitted.'),
                    timeZone: z.string().min(1).optional().describe('Site time zone. Copied from an existing site when omitted.'),
                    type: z.number().int().optional().describe('0 basic site, 1 pro site.'),
                    address: z.string().optional(),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_create_site', async (args) => toToolResult(await client.createSite(args)))
        );
    }

    if (shouldRegister('omada_update_site')) {
        server.registerTool(
            'omada_update_site',
            {
                description: getToolCatalogEntry('omada_update_site').description,
                inputSchema: z.object({
                    site: siteField,
                    name: z.string().min(1).max(64).optional(),
                    region: z.string().min(1).optional(),
                    scenario: z.string().min(1).optional(),
                    timeZone: z.string().min(1).optional(),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_update_site', async (args) => toToolResult(await client.updateSite(args)))
        );
    }

    if (shouldRegister('omada_reboot_device')) {
        server.registerTool(
            'omada_reboot_device',
            {
                description: getToolCatalogEntry('omada_reboot_device').description,
                inputSchema: z.object({
                    site: siteField,
                    device: z.string().min(1).describe('Device name or MAC address.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_reboot_device', async (args) => toToolResult(await client.rebootDevice(args)))
        );
    }

    if (shouldRegister('omada_adopt_device')) {
        server.registerTool(
            'omada_adopt_device',
            {
                description: getToolCatalogEntry('omada_adopt_device').description,
                inputSchema: z.object({
                    site: siteField,
                    deviceMac: z.string().min(1).describe('Pending device MAC address.'),
                    username: z.string().min(1).max(64).optional().describe('Optional adopt username.'),
                    password: z.string().min(1).max(64).optional().describe('Optional adopt password. Redacted from results.'),
                    wait: z.boolean().optional().default(true).describe('Poll adopt result until it finishes. Default true.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_adopt_device', async (args) => toToolResult(await client.adoptDevice(args)))
        );
    }

    if (shouldRegister('omada_block_client')) {
        server.registerTool(
            'omada_block_client',
            {
                description: getToolCatalogEntry('omada_block_client').description,
                inputSchema: z.object({
                    site: siteField,
                    client: z.string().min(1).describe('Client name or MAC address.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_block_client', async (args) => toToolResult(await client.blockClient(args)))
        );
    }

    if (shouldRegister('omada_update_ssid')) {
        server.registerTool(
            'omada_update_ssid',
            {
                description: getToolCatalogEntry('omada_update_ssid').description,
                inputSchema: z.object({
                    site: siteField,
                    ssid: z.string().min(1).describe('SSID name or ID.'),
                    name: z.string().min(1).max(32).optional(),
                    broadcast: z.boolean().optional(),
                    guest: z.boolean().optional(),
                    password: z.string().min(8).max(63).optional().describe('WPA-Personal password. Redacted from results.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_update_ssid', async (args) => toToolResult(await client.updateSsid(args)))
        );
    }

    if (shouldRegister('omada_create_lan')) {
        server.registerTool(
            'omada_create_lan',
            {
                description: getToolCatalogEntry('omada_create_lan').description,
                inputSchema: z.object({
                    site: siteField,
                    name: z.string().min(1).max(128),
                    vlan: z.number().int().min(1).max(4094),
                    deviceType: z.number().int().min(0).max(3).optional().describe('0 external, 1 gateway, 2 switch, 3 none.'),
                    gatewaySubnet: z.string().optional().describe('Required when deviceType is 1. Format: IP/Mask.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_create_lan', async (args) => toToolResult(await client.createLan(args)))
        );
    }

    if (shouldRegister('omada_create_port_forward')) {
        server.registerTool(
            'omada_create_port_forward',
            {
                description: getToolCatalogEntry('omada_create_port_forward').description,
                inputSchema: z.object({
                    site: siteField,
                    name: z.string().min(1),
                    forwardIp: z.string().min(1),
                    dMZ: z.boolean().optional().default(false),
                    externalPort: z.string().optional(),
                    forwardPort: z.string().optional(),
                    protocol: z.union([z.number().int(), z.string()]).optional().describe('0/ALL, 1/TCP, or 2/UDP. Required when dMZ is false.'),
                    wan: z.string().optional().describe('WAN port ID or name from internet basic-info.'),
                    status: z.boolean().optional().default(true),
                    from: z.number().int().optional().default(0),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_create_port_forward', async (args) => toToolResult(await client.createPortForward(args)))
        );
    }

    if (shouldRegister('omada_unblock_client')) {
        server.registerTool(
            'omada_unblock_client',
            {
                description: getToolCatalogEntry('omada_unblock_client').description,
                inputSchema: z.object({
                    site: siteField,
                    client: z.string().trim().min(1).describe('Client name or MAC address.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_unblock_client', async (args) => toToolResult(await client.unblockClient(args)))
        );
    }

    if (shouldRegister('omada_create_dhcp_reservation')) {
        server.registerTool(
            'omada_create_dhcp_reservation',
            {
                description: getToolCatalogEntry('omada_create_dhcp_reservation').description,
                inputSchema: z.object({
                    site: siteField,
                    mac: z.string().min(1).describe('Client or device MAC address.'),
                    network: z.string().min(1).describe('LAN name or ID.'),
                    ip: z.string().optional(),
                    description: z.string().optional(),
                    status: z.boolean().optional().default(true),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_create_dhcp_reservation', async (args) => toToolResult(await client.createDhcpReservation(args)))
        );
    }

    if (shouldRegister('omada_delete_dhcp_reservation')) {
        server.registerTool(
            'omada_delete_dhcp_reservation',
            {
                description: getToolCatalogEntry('omada_delete_dhcp_reservation').description,
                inputSchema: z.object({
                    site: siteField,
                    target: z.string().min(1).describe('DHCP reservation MAC address.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_delete_dhcp_reservation', async (args) => toToolResult(await client.deleteDhcpReservation(args)))
        );
    }

    if (shouldRegister('omada_delete_lan')) {
        server.registerTool(
            'omada_delete_lan',
            {
                description: getToolCatalogEntry('omada_delete_lan').description,
                inputSchema: z.object({
                    site: siteField,
                    target: z.string().min(1).describe('LAN name or ID. The default LAN is refused.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_delete_lan', async (args) => toToolResult(await client.deleteLan(args)))
        );
    }

    if (shouldRegister('omada_delete_port_forward')) {
        server.registerTool(
            'omada_delete_port_forward',
            {
                description: getToolCatalogEntry('omada_delete_port_forward').description,
                inputSchema: z.object({
                    site: siteField,
                    target: z.string().min(1).describe('Port forwarding name or ID.'),
                    confirm: confirmField,
                }),
                outputSchema: writeOutput,
                annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
            },
            wrapToolHandler('omada_delete_port_forward', async (args) => toToolResult(await client.deletePortForward(args)))
        );
    }
}
