import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { detailField, READ_ONLY_ANNOTATIONS, siteField, toToolResult, wrapToolHandler } from '../server/common.js';

const warningSchema = z.object({
    source: z.string(),
    message: z.string(),
});

const overviewOutput = z.object({
    controller: z.record(z.string(), z.unknown()).optional(),
    sites: z.array(z.record(z.string(), z.unknown())),
    site: z.record(z.string(), z.unknown()).optional(),
    health: z.unknown().optional(),
    wan: z.unknown().optional(),
    warnings: z.array(warningSchema).optional(),
    mspMode: z.boolean(),
});

export function registerAllTools(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'omada_list_sites',
        {
            description:
                'List sites on the controller. Uses the MSP site list automatically when the controller is in MSP mode. Use this to discover site names and IDs before calling site-scoped tools.',
            inputSchema: z.object({
                query: z.string().optional().describe('Optional site name or ID filter.'),
                detail: detailField,
            }),
            outputSchema: z.object({
                mspMode: z.boolean(),
                sites: z.array(z.record(z.string(), z.unknown())),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_list_sites', async ({ query, detail }) => {
            const sites = await client.listSites();
            const filtered = query
                ? sites.filter(
                      (site) =>
                          site.siteId === query ||
                          site.name.toLowerCase() === query.toLowerCase() ||
                          site.name.toLowerCase().includes(query.toLowerCase())
                  )
                : sites;
            return toToolResult({
                mspMode: client.isMspMode(),
                sites:
                    detail === 'full'
                        ? filtered
                        : filtered.map((site) => ({
                              siteId: site.siteId,
                              name: site.name,
                              customerId: site.customerId,
                              customerName: site.customerName,
                              region: site.region,
                              timeZone: site.timeZone,
                          })),
            });
        })
    );

    server.registerTool(
        'omada_get_site',
        {
            description: 'Get one site by name or ID, including region, timezone, and scenario. Defaults to the only site or OMADA_SITE_ID.',
            inputSchema: z.object({
                site: siteField,
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_get_site', async ({ site, detail }) => {
            return toToolResult({ site: await client.getSite(site, detail ?? 'summary') });
        })
    );

    server.registerTool(
        'omada_overview',
        {
            description:
                'Read-only home/homelab overview: controller version, sites, device and client health counts, and WAN status. Resolves MSP controllers automatically.',
            inputSchema: z.object({
                site: siteField,
                detail: detailField,
            }),
            outputSchema: overviewOutput,
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_overview', async ({ site, detail }) => {
            const sites = await client.listSites();
            const resolved = await client.resolveSite(site);
            const controller = await safeController(client);
            const health = await client.getNetworkOverview(resolved);
            const wan = await client.getWan(resolved, detail ?? 'summary');
            const warnings = Array.isArray((wan as { warnings?: unknown }).warnings) ? (wan as { warnings: unknown[] }).warnings : [];
            return toToolResult({
                mspMode: client.isMspMode(),
                controller,
                sites: detail === 'full' ? sites : sites.map((item) => ({ siteId: item.siteId, name: item.name, customerName: item.customerName })),
                site: resolved,
                health,
                wan,
                warnings,
            });
        })
    );

    server.registerTool(
        'omada_list_devices',
        {
            description: 'List adopted APs, switches, and gateways with status, model, firmware, uptime, and resource usage.',
            inputSchema: z.object({
                site: siteField,
                query: z.string().optional().describe('Optional name, IP, or MAC filter.'),
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                devices: z.array(z.record(z.string(), z.unknown())),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_list_devices', async ({ site, query, detail }) => {
            const resolved = await client.resolveSite(site);
            const devices = await client.listDevices(resolved, query, detail ?? 'summary');
            return toToolResult({
                site: resolved,
                devices,
            });
        })
    );

    server.registerTool(
        'omada_get_device',
        {
            description: 'Get one AP, switch, or gateway by name, IP, or MAC, including radios, ports, and uplink when detail=full.',
            inputSchema: z.object({
                site: siteField,
                device: z.string().min(1).describe('Device name, IP, or MAC address.'),
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                device: z.record(z.string(), z.unknown()),
                warnings: z.array(warningSchema).optional(),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_get_device', async ({ site, device, detail }) => {
            const resolved = await client.resolveSite(site);
            const match = await client.resolveDevice(resolved, device);
            const info = await client.getDeviceDetail(resolved, match, detail ?? 'summary');
            const warnings = Array.isArray(info.warnings) ? info.warnings : [];
            return toToolResult({ site: resolved, device: info, warnings });
        })
    );

    server.registerTool(
        'omada_find_clients',
        {
            description: 'Search connected or known clients by name, IP, or MAC.',
            inputSchema: z.object({
                site: siteField,
                query: z.string().optional().describe('Optional name, IP, or MAC filter.'),
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                clients: z.array(z.record(z.string(), z.unknown())),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_find_clients', async ({ site, query, detail }) => {
            const resolved = await client.resolveSite(site);
            const clients = await client.listClients(resolved, query, detail ?? 'summary');
            return toToolResult({ site: resolved, clients });
        })
    );

    server.registerTool(
        'omada_get_client',
        {
            description: 'Get one client by name, IP, or MAC, including recent connections when detail=full.',
            inputSchema: z.object({
                site: siteField,
                client: z.string().min(1).describe('Client name, IP, or MAC address.'),
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                client: z.record(z.string(), z.unknown()),
                warnings: z.array(warningSchema).optional(),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_get_client', async ({ site, client: query, detail }) => {
            const resolved = await client.resolveSite(site);
            const match = await client.resolveClient(resolved, query);
            const info = await client.getClientDetail(resolved, match, detail ?? 'summary');
            const warnings = Array.isArray(info.warnings) ? info.warnings : [];
            return toToolResult({ site: resolved, client: info, warnings });
        })
    );

    server.registerTool(
        'omada_wifi',
        {
            description: 'Read SSIDs, bands, security mode, client counts, and channel usage.',
            inputSchema: z.object({
                site: siteField,
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                wifi: z.record(z.string(), z.unknown()),
                warnings: z.array(warningSchema).optional(),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_wifi', async ({ site, detail }) => {
            const resolved = await client.resolveSite(site);
            const wifi = await client.getWifi(resolved, detail ?? 'summary');
            const warnings = Array.isArray(wifi.warnings) ? wifi.warnings : [];
            return toToolResult({ site: resolved, wifi, warnings });
        })
    );

    server.registerTool(
        'omada_network',
        {
            description: 'Read LANs, VLANs, DHCP reservations, and DNS rules.',
            inputSchema: z.object({
                site: siteField,
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                network: z.record(z.string(), z.unknown()),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_network', async ({ site, detail }) => {
            const resolved = await client.resolveSite(site);
            const network = await client.getNetwork(resolved, detail ?? 'summary');
            return toToolResult({ site: resolved, network });
        })
    );

    server.registerTool(
        'omada_wan',
        {
            description: 'Read WAN link status, ISP load, recent speed-test results, and port forwards.',
            inputSchema: z.object({
                site: siteField,
                detail: detailField,
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                wan: z.record(z.string(), z.unknown()),
                warnings: z.array(warningSchema).optional(),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_wan', async ({ site, detail }) => {
            const resolved = await client.resolveSite(site);
            const wan = await client.getWan(resolved, detail ?? 'summary');
            const warnings = Array.isArray(wan.warnings) ? wan.warnings : [];
            return toToolResult({ site: resolved, wan, warnings });
        })
    );

    server.registerTool(
        'omada_events',
        {
            description:
                'Read recent site alerts and events. Uses filters.timeStart/filters.timeEnd and filters.module, including Client events via /logs/events.',
            inputSchema: z.object({
                site: siteField,
                kind: z.enum(['alerts', 'events', 'all']).optional().default('all'),
                module: z.enum(['System', 'Device', 'Client']).optional(),
                hours: z.number().int().min(1).max(168).optional().default(24),
                page: z.number().int().min(1).optional().default(1),
                pageSize: z.number().int().min(1).max(100).optional().default(20),
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                events: z.record(z.string(), z.unknown()),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_events', async ({ site, kind, module, hours, page, pageSize }) => {
            const resolved = await client.resolveSite(site);
            const events = await client.getEvents(resolved, { kind, module, hours, page, pageSize });
            return toToolResult({ site: resolved, events });
        })
    );

    server.registerTool(
        'omada_troubleshoot',
        {
            description: 'Read-only diagnosis for one device or client: status, signal, uplink, and recent events.',
            inputSchema: z.object({
                site: siteField,
                target: z.string().min(1).describe('Device or client name, IP, or MAC address.'),
            }),
            outputSchema: z.object({
                site: z.record(z.string(), z.unknown()),
                diagnosis: z.record(z.string(), z.unknown()),
                warnings: z.array(warningSchema).optional(),
            }),
            annotations: READ_ONLY_ANNOTATIONS,
        },
        wrapToolHandler('omada_troubleshoot', async ({ site, target }) => {
            const resolved = await client.resolveSite(site);
            const diagnosis = await client.troubleshoot(resolved, target);
            const warnings = Array.isArray(diagnosis.warnings) ? diagnosis.warnings : [];
            return toToolResult({ site: resolved, diagnosis, warnings });
        })
    );
}

async function safeController(client: OmadaClient): Promise<Record<string, unknown>> {
    try {
        return await client.getControllerStatus();
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}
