import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { detailField, READ_ONLY_ANNOTATIONS, SPEED_TEST_ANNOTATIONS, siteField, toToolResult, wrapToolHandler } from '../server/common.js';

import { getToolCatalogEntry, isToolRegistered } from './catalog.js';
import { TOOLSET_DOMAINS, type ToolsetDomain, type ToolsetMaxTier } from './toolsets.js';
import { registerWriteTools } from './write-tools.js';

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

export function registerAllTools(
    server: McpServer,
    client: OmadaClient,
    enabledToolsets: readonly ToolsetDomain[] = TOOLSET_DOMAINS,
    maxTier: ToolsetMaxTier = 2,
    enableWrites = false
): void {
    const enabled = new Set(enabledToolsets);
    const shouldRegister = (name: string): boolean => {
        return isToolRegistered(getToolCatalogEntry(name), { domains: enabled, maxTier, enableWrites });
    };

    if (shouldRegister('omada_list_sites')) {
        server.registerTool(
            'omada_list_sites',
            {
                description: getToolCatalogEntry('omada_list_sites').description,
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
    }

    if (shouldRegister('omada_get_site')) {
        server.registerTool(
            'omada_get_site',
            {
                description: getToolCatalogEntry('omada_get_site').description,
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
    }

    if (shouldRegister('omada_overview')) {
        server.registerTool(
            'omada_overview',
            {
                description: getToolCatalogEntry('omada_overview').description,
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
                    sites:
                        detail === 'full' ? sites : sites.map((item) => ({ siteId: item.siteId, name: item.name, customerName: item.customerName })),
                    site: resolved,
                    health,
                    wan,
                    warnings,
                });
            })
        );
    }

    if (shouldRegister('omada_list_devices')) {
        server.registerTool(
            'omada_list_devices',
            {
                description: getToolCatalogEntry('omada_list_devices').description,
                inputSchema: z.object({
                    site: siteField,
                    query: z.string().optional().describe('Optional name, IP, or MAC filter.'),
                    view: z
                        .enum(['adopted', 'pending'])
                        .optional()
                        .default('adopted')
                        .describe('adopted lists managed devices. pending lists devices waiting to be adopted.'),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    view: z.enum(['adopted', 'pending']).optional(),
                    devices: z.array(z.record(z.string(), z.unknown())),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_list_devices', async ({ site, query, view, detail }) => {
                const resolved = await client.resolveSite(site);
                const selectedView = view ?? 'adopted';
                const devices =
                    selectedView === 'pending'
                        ? await client.listPendingDevices(resolved, query, detail ?? 'summary')
                        : await client.listDevices(resolved, query, detail ?? 'summary');
                return toToolResult({
                    site: resolved,
                    view: selectedView,
                    devices,
                });
            })
        );
    }

    if (shouldRegister('omada_get_device')) {
        server.registerTool(
            'omada_get_device',
            {
                description: getToolCatalogEntry('omada_get_device').description,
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
    }

    if (shouldRegister('omada_find_clients')) {
        server.registerTool(
            'omada_find_clients',
            {
                description: getToolCatalogEntry('omada_find_clients').description,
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
    }

    if (shouldRegister('omada_get_client')) {
        server.registerTool(
            'omada_get_client',
            {
                description: getToolCatalogEntry('omada_get_client').description,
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
    }

    if (shouldRegister('omada_wifi')) {
        server.registerTool(
            'omada_wifi',
            {
                description: getToolCatalogEntry('omada_wifi').description,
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
    }

    if (shouldRegister('omada_network')) {
        server.registerTool(
            'omada_network',
            {
                description: getToolCatalogEntry('omada_network').description,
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
    }

    if (shouldRegister('omada_wan')) {
        server.registerTool(
            'omada_wan',
            {
                description: getToolCatalogEntry('omada_wan').description,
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
    }

    if (shouldRegister('omada_events')) {
        server.registerTool(
            'omada_events',
            {
                description: getToolCatalogEntry('omada_events').description,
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
    }

    if (shouldRegister('omada_troubleshoot')) {
        server.registerTool(
            'omada_troubleshoot',
            {
                description: getToolCatalogEntry('omada_troubleshoot').description,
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

    if (shouldRegister('omada_fleet')) {
        server.registerTool(
            'omada_fleet',
            {
                description: getToolCatalogEntry('omada_fleet').description,
                inputSchema: z.object({ detail: detailField }),
                outputSchema: z.object({
                    fleet: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_fleet', async ({ detail }) => {
                const fleet = await client.getFleet(detail ?? 'summary');
                const warnings = Array.isArray(fleet.warnings) ? fleet.warnings : [];
                return toToolResult({ fleet, warnings });
            })
        );
    }

    if (shouldRegister('omada_switch_ports')) {
        server.registerTool(
            'omada_switch_ports',
            {
                description: getToolCatalogEntry('omada_switch_ports').description,
                inputSchema: z.object({
                    site: siteField,
                    switch: z.string().min(1).optional().describe('Optional switch name, IP, or MAC.'),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    ports: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_switch_ports', async ({ site, switch: query, detail }) => {
                const resolved = await client.resolveSite(site);
                const ports = await client.getSwitchPorts(resolved, query, detail ?? 'summary');
                const warnings = Array.isArray(ports.warnings) ? ports.warnings : [];
                return toToolResult({ site: resolved, ports, warnings });
            })
        );
    }

    if (shouldRegister('omada_security_policy')) {
        server.registerTool(
            'omada_security_policy',
            {
                description: getToolCatalogEntry('omada_security_policy').description,
                inputSchema: z.object({ site: siteField, detail: detailField }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    policy: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_security_policy', async ({ site, detail }) => {
                const resolved = await client.resolveSite(site);
                const policy = await client.getSecurityPolicy(resolved, detail ?? 'summary');
                const warnings = Array.isArray(policy.warnings) ? policy.warnings : [];
                return toToolResult({ site: resolved, policy, warnings });
            })
        );
    }

    if (shouldRegister('omada_vpn')) {
        server.registerTool(
            'omada_vpn',
            {
                description: getToolCatalogEntry('omada_vpn').description,
                inputSchema: z.object({ site: siteField, detail: detailField }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    vpn: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_vpn', async ({ site, detail }) => {
                const resolved = await client.resolveSite(site);
                const vpn = await client.getVpn(resolved, detail ?? 'summary');
                const warnings = Array.isArray(vpn.warnings) ? vpn.warnings : [];
                return toToolResult({ site: resolved, vpn, warnings });
            })
        );
    }

    if (shouldRegister('omada_rf')) {
        server.registerTool(
            'omada_rf',
            {
                description: getToolCatalogEntry('omada_rf').description,
                inputSchema: z.object({
                    site: siteField,
                    ap: z.string().min(1).optional().describe('Optional AP name, IP, or MAC for radio and scan detail.'),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    rf: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_rf', async ({ site, ap, detail }) => {
                const resolved = await client.resolveSite(site);
                const rf = await client.getRf(resolved, ap, detail ?? 'summary');
                const warnings = Array.isArray(rf.warnings) ? rf.warnings : [];
                return toToolResult({ site: resolved, rf, warnings });
            })
        );
    }

    if (shouldRegister('omada_firmware')) {
        server.registerTool(
            'omada_firmware',
            {
                description: getToolCatalogEntry('omada_firmware').description,
                inputSchema: z.object({
                    site: siteField,
                    detail: detailField,
                }),
                outputSchema: z.object({
                    firmware: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_firmware', async ({ site, detail }) => {
                const resolved = site ? await client.resolveSite(site) : undefined;
                const firmware = await client.getFirmware(resolved?.siteId, detail ?? 'summary');
                const warnings = Array.isArray(firmware.warnings) ? firmware.warnings : [];
                return toToolResult({ firmware, warnings });
            })
        );
    }

    if (shouldRegister('omada_audit')) {
        server.registerTool(
            'omada_audit',
            {
                description: getToolCatalogEntry('omada_audit').description,
                inputSchema: z.object({
                    site: siteField,
                    scope: z.enum(['site', 'global']).optional(),
                    searchKey: z.string().optional(),
                    page: z.number().int().min(1).optional().default(1),
                    pageSize: z.number().int().min(1).max(100).optional().default(20),
                }),
                outputSchema: z.object({
                    audit: z.record(z.string(), z.unknown()),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_audit', async ({ site, scope, searchKey, page, pageSize }) => {
                const resolved = scope === 'global' ? undefined : await client.resolveSite(site);
                const audit = await client.getAudit(resolved, { scope, searchKey, page, pageSize });
                return toToolResult({ audit });
            })
        );
    }

    if (shouldRegister('omada_msp')) {
        server.registerTool(
            'omada_msp',
            {
                description: getToolCatalogEntry('omada_msp').description,
                inputSchema: z.object({
                    query: z.string().optional().describe('Optional customer name or ID filter.'),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    msp: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_msp', async ({ query, detail }) => {
                const msp = await client.getMspCustomers(query, detail ?? 'summary');
                const warnings = Array.isArray(msp.warnings) ? msp.warnings : [];
                return toToolResult({ msp, warnings });
            })
        );
    }

    if (shouldRegister('omada_wan_speed_test')) {
        server.registerTool(
            'omada_wan_speed_test',
            {
                description: getToolCatalogEntry('omada_wan_speed_test').description,
                inputSchema: z.object({
                    site: siteField,
                    gateway: z.string().min(1).optional().describe('Gateway name, IP, or MAC. Defaults to the only gateway on the site.'),
                    wait: z
                        .boolean()
                        .optional()
                        .default(true)
                        .describe('When true, poll the latest speed-test result until it finishes or times out.'),
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    speedTest: z.record(z.string(), z.unknown()),
                }),
                annotations: SPEED_TEST_ANNOTATIONS,
            },
            wrapToolHandler('omada_wan_speed_test', async ({ site, gateway, wait }) => {
                const resolved = await client.resolveSite(site);
                const speedTest = await client.startWanSpeedTest(resolved, { gateway, wait });
                return toToolResult({ site: resolved, speedTest });
            })
        );
    }

    if (shouldRegister('omada_health')) {
        server.registerTool(
            'omada_health',
            {
                description: getToolCatalogEntry('omada_health').description,
                inputSchema: z.object({
                    site: siteField,
                    view: z
                        .enum(['site', 'wifi', 'clients', 'device', 'client'])
                        .optional()
                        .describe('Health view. Defaults to site, or to device/client when those identifiers are set.'),
                    device: z.string().min(1).optional().describe('AP, switch, or gateway name, IP, or MAC.'),
                    client: z.string().min(1).optional().describe('Client name, IP, or MAC.'),
                    hours: z.number().int().min(1).max(168).optional().describe('Lookback window in hours. Defaults to 24.'),
                    start: z.number().int().optional().describe('Start timestamp in milliseconds. Overrides hours.'),
                    end: z.number().int().optional().describe('End timestamp in milliseconds. Defaults to now.'),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    health: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_health', async ({ site, view, device, client: clientQuery, hours, start, end, detail }) => {
                const resolved = await client.resolveSite(site);
                const health = await client.getHealth(resolved, { view, device, client: clientQuery, hours, start, end, detail });
                const warnings = Array.isArray(health.warnings) ? health.warnings : [];
                return toToolResult({ site: resolved, health, warnings });
            })
        );
    }

    if (shouldRegister('omada_incidents')) {
        server.registerTool(
            'omada_incidents',
            {
                description: getToolCatalogEntry('omada_incidents').description,
                inputSchema: z.object({
                    site: siteField,
                    device: z.string().min(1).optional().describe('Optional device name, IP, or MAC.'),
                    client: z.string().min(1).optional().describe('Optional client name, IP, or MAC.'),
                    incidentId: z.string().min(1).optional().describe('Optional incident ID for detail.'),
                    anomalyCode: z.number().int().optional().describe('Optional anomaly code for ranking cards.'),
                    category: z.number().int().min(11).max(19).optional().describe('Optional incident category 11-19.'),
                    hours: z.number().int().min(1).max(168).optional(),
                    start: z.number().int().optional(),
                    end: z.number().int().optional(),
                    page: z.number().int().min(1).optional().default(1),
                    pageSize: z.number().int().min(1).max(100).optional().default(20),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    incidents: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler(
                'omada_incidents',
                async ({ site, device, client: clientQuery, incidentId, anomalyCode, category, hours, start, end, page, pageSize, detail }) => {
                    const resolved = await client.resolveSite(site);
                    const incidents = await client.getIncidents(resolved, {
                        device,
                        client: clientQuery,
                        incidentId,
                        anomalyCode,
                        category,
                        hours,
                        start,
                        end,
                        page,
                        pageSize,
                        detail,
                    });
                    const warnings = Array.isArray(incidents.warnings) ? incidents.warnings : [];
                    return toToolResult({ site: resolved, incidents, warnings });
                }
            )
        );
    }

    if (shouldRegister('omada_reports')) {
        server.registerTool(
            'omada_reports',
            {
                description: getToolCatalogEntry('omada_reports').description,
                inputSchema: z.object({
                    site: siteField,
                    tab: z.string().min(1).optional().describe('Optional report tab name or ID.'),
                    hours: z.number().int().min(1).max(168).optional(),
                    start: z.number().int().optional().describe('Start timestamp in milliseconds.'),
                    end: z.number().int().optional().describe('End timestamp in milliseconds.'),
                    topK: z.union([z.literal(5), z.literal(10), z.literal(20)]).optional(),
                    detail: detailField,
                }),
                outputSchema: z.object({
                    site: z.record(z.string(), z.unknown()),
                    reports: z.record(z.string(), z.unknown()),
                    warnings: z.array(warningSchema).optional(),
                }),
                annotations: READ_ONLY_ANNOTATIONS,
            },
            wrapToolHandler('omada_reports', async ({ site, tab, hours, start, end, topK, detail }) => {
                const resolved = await client.resolveSite(site);
                const reports = await client.getReports(resolved, { tab, hours, start, end, topK, detail });
                const warnings = Array.isArray(reports.warnings) ? reports.warnings : [];
                return toToolResult({ site: resolved, reports, warnings });
            })
        );
    }

    registerWriteTools(server, client, shouldRegister);
}

async function safeController(client: OmadaClient): Promise<Record<string, unknown>> {
    try {
        return await client.getControllerStatus();
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}
