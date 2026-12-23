import type { ToolsetDomain } from './toolsets.js';

export const SERVER_INSTRUCTIONS =
    'Read-only TP-Link Omada Controller tools for home and homelab networks. Search keywords: SSID, WLAN, VLAN, DHCP, DNS, WAN, port forwarding, EAP, gateway, client, alerts, events, troubleshoot. Start with omada_overview or omada_list_sites. Use omada_wifi for SSID and WLAN, omada_network for VLAN, DHCP, and DNS, omada_wan for WAN, gateway, and port forwarding, omada_events for alerts and events, and omada_troubleshoot for device or client diagnosis. Optional OMADA_TOOLSETS filters domains: sites, devices, clients, wifi, network, wan, events, troubleshoot.';

export interface ToolCatalogEntry {
    name: string;
    toolset: ToolsetDomain;
    description: string;
    capabilities: readonly string[];
}

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = [
    {
        name: 'omada_list_sites',
        toolset: 'sites',
        description:
            'Sites and MSP site discovery. List controller sites, names, and IDs before calling site-scoped tools. Uses the MSP site list automatically when the controller is in MSP mode.',
        capabilities: ['sites/list'],
    },
    {
        name: 'omada_get_site',
        toolset: 'sites',
        description: 'Sites: get one site by name or ID, including region, timezone, and scenario. Defaults to the only site or OMADA_SITE_ID.',
        capabilities: ['sites/get'],
    },
    {
        name: 'omada_overview',
        toolset: 'sites',
        description:
            'Overview of controller version, sites, device and client health counts, EAP/gateway inventory, and WAN status. Resolves MSP controllers automatically.',
        capabilities: [
            'sites/list',
            'sites/controller-status',
            'sites/overview',
            'devices/list',
            'wan/status',
            'wan/speed-test',
            'wan/isp-load',
            'wan/port-forwards',
        ],
    },
    {
        name: 'omada_list_devices',
        toolset: 'devices',
        description: 'Devices: list adopted EAP access points, switches, and gateways with status, model, firmware, uptime, and resource usage.',
        capabilities: ['devices/list'],
    },
    {
        name: 'omada_get_device',
        toolset: 'devices',
        description: 'Devices: get one EAP, switch, or gateway by name, IP, or MAC, including radios, ports, and uplink when detail=full.',
        capabilities: ['devices/list', 'devices/ap', 'devices/switch', 'devices/gateway', 'devices/ap-radios', 'devices/ap-uplink'],
    },
    {
        name: 'omada_find_clients',
        toolset: 'clients',
        description: 'Client search: find connected or known clients by name, IP, MAC, SSID, or signal.',
        capabilities: ['clients/list'],
    },
    {
        name: 'omada_get_client',
        toolset: 'clients',
        description: 'Client detail: get one client by name, IP, or MAC, including SSID, signal, and recent connections when detail=full.',
        capabilities: ['clients/list', 'clients/get', 'clients/history', 'clients/connections'],
    },
    {
        name: 'omada_wifi',
        toolset: 'wifi',
        description: 'SSID, WLAN, Wi-Fi bands, security mode, client counts, EAP channel usage, and guest networks.',
        capabilities: ['wifi/wlans', 'wifi/ssids', 'wifi/summary', 'wifi/channels'],
    },
    {
        name: 'omada_network',
        toolset: 'network',
        description: 'LAN, VLAN, DHCP reservations, and DNS rules for the selected site.',
        capabilities: ['network/lans', 'network/dhcp', 'network/dns'],
    },
    {
        name: 'omada_wan',
        toolset: 'wan',
        description: 'WAN link status, gateway ISP load, recent speed-test results, and port forwarding rules.',
        capabilities: ['devices/list', 'wan/status', 'wan/speed-test', 'wan/isp-load', 'wan/port-forwards'],
    },
    {
        name: 'omada_events',
        toolset: 'events',
        description: 'Alerts and events: read recent site alerts and System, Device, or Client events via /logs/events.',
        capabilities: ['events/alerts', 'events/logs'],
    },
    {
        name: 'omada_troubleshoot',
        toolset: 'troubleshoot',
        description: 'troubleshoot one device or client: EAP/gateway/switch status, signal, uplink, timeline, and recent alerts or events.',
        capabilities: [
            'troubleshoot/device',
            'troubleshoot/client',
            'devices/list',
            'devices/ap',
            'devices/switch',
            'devices/gateway',
            'devices/ap-radios',
            'devices/ap-uplink',
            'devices/timeline',
            'clients/list',
            'clients/get',
            'clients/history',
            'clients/connections',
            'clients/timeline',
            'events/alerts',
            'events/logs',
        ],
    },
];

export function getToolCatalogEntry(name: string): ToolCatalogEntry {
    const entry = TOOL_CATALOG.find((item) => item.name === name);
    if (!entry) {
        throw new Error(`Unknown tool catalog entry: ${name}`);
    }
    return entry;
}
