import type { ToolsetDomain, ToolsetMaxTier } from './toolsets.js';

export type ToolTier = 1 | 2 | 3 | 4;

export const SERVER_INSTRUCTIONS =
    'TP-Link Omada Controller tools for home, homelab, and enterprise networks. Search keywords: SSID, WLAN, VLAN, DHCP, DNS, WAN, port forwarding, EAP, gateway, client, alerts, events, troubleshoot, firewall, ACL, VPN, IPSec, OpenVPN, switch ports, PoE, RF, firmware, audit, MSP, speed test, health, incidents, reports, pending devices, adopt, reboot, block, unblock, reservation. Start with omada_overview or omada_list_sites. Use omada_wifi for SSID and WLAN, omada_network for VLAN, DHCP, and DNS, omada_wan for WAN, gateway, and port forwarding, omada_events for alerts and events, and omada_troubleshoot for device or client diagnosis. Use omada_list_devices with view pending to list devices waiting to be adopted. Tier 2 tools cover fleet, switch ports, security policy, VPN, RF, firmware, audit, MSP customers, site and device health, incidents, report tabs, and starting a WAN speed test. Optional OMADA_TOOLSETS filters domains: sites, devices, clients, wifi, network, wan, events, troubleshoot, security, vpn, msp, health, reports. Presets: all (default), enterprise, and home (Tier 1 only unless writes are enabled). Tier 3 and Tier 4 write tools stay omitted from tools/list until OMADA_ENABLE_WRITES=true. home plus writes enabled may register home-domain writes. confirm defaults to false and means dry-run; confirm true sends the write. Passwords are tool arguments and must stay redacted.';

export interface ToolCatalogEntry {
    name: string;
    toolset: ToolsetDomain;
    description: string;
    capabilities: readonly string[];
    tier: ToolTier;
}

export interface ToolRegistrationFilter {
    domains: ReadonlySet<ToolsetDomain> | readonly ToolsetDomain[];
    maxTier: ToolsetMaxTier;
    enableWrites: boolean;
}

export function isToolRegistered(entry: ToolCatalogEntry, filter: ToolRegistrationFilter): boolean {
    const enabled = new Set(filter.domains);
    if (!enabled.has(entry.toolset)) {
        return false;
    }
    if (entry.tier === 3 || entry.tier === 4) {
        return filter.enableWrites;
    }
    if (entry.tier === 2) {
        return filter.maxTier >= 2;
    }
    return entry.tier === 1;
}

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = [
    {
        name: 'omada_list_sites',
        toolset: 'sites',
        tier: 1,
        description:
            'Sites and MSP site discovery. List controller sites, names, and IDs before calling site-scoped tools. Uses the MSP site list automatically when the controller is in MSP mode.',
        capabilities: ['sites/list'],
    },
    {
        name: 'omada_get_site',
        toolset: 'sites',
        tier: 1,
        description: 'Sites: get one site by name or ID, including region, timezone, and scenario. Defaults to the only site or OMADA_SITE_ID.',
        capabilities: ['sites/get'],
    },
    {
        name: 'omada_overview',
        toolset: 'sites',
        tier: 1,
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
        tier: 1,
        description:
            'Devices: list adopted EAP access points, switches, and gateways with status, model, firmware, uptime, and resource usage. Pass view pending to list devices waiting to be adopted.',
        capabilities: ['devices/list', 'devices/pending'],
    },
    {
        name: 'omada_get_device',
        toolset: 'devices',
        tier: 1,
        description: 'Devices: get one EAP, switch, or gateway by name, IP, or MAC, including radios, ports, and uplink when detail=full.',
        capabilities: ['devices/list', 'devices/ap', 'devices/switch', 'devices/gateway', 'devices/ap-radios', 'devices/ap-uplink'],
    },
    {
        name: 'omada_find_clients',
        toolset: 'clients',
        tier: 1,
        description: 'Client search: find connected or known clients by name, IP, MAC, SSID, or signal.',
        capabilities: ['clients/list'],
    },
    {
        name: 'omada_get_client',
        toolset: 'clients',
        tier: 1,
        description: 'Client detail: get one client by name, IP, or MAC, including SSID, signal, and recent connections when detail=full.',
        capabilities: ['clients/list', 'clients/get', 'clients/history', 'clients/connections'],
    },
    {
        name: 'omada_wifi',
        toolset: 'wifi',
        tier: 1,
        description: 'SSID, WLAN, Wi-Fi bands, security mode, client counts, EAP channel usage, and guest networks.',
        capabilities: ['wifi/wlans', 'wifi/ssids', 'wifi/summary', 'wifi/channels'],
    },
    {
        name: 'omada_network',
        toolset: 'network',
        tier: 1,
        description: 'LAN, VLAN, DHCP reservations, and DNS rules for the selected site.',
        capabilities: ['network/lans', 'network/dhcp', 'network/dns'],
    },
    {
        name: 'omada_wan',
        toolset: 'wan',
        tier: 1,
        description: 'WAN link status, gateway ISP load, recent speed-test results, and port forwarding rules.',
        capabilities: ['devices/list', 'wan/status', 'wan/speed-test', 'wan/isp-load', 'wan/port-forwards'],
    },
    {
        name: 'omada_events',
        toolset: 'events',
        tier: 1,
        description: 'Alerts and events: read recent site alerts and System, Device, or Client events via /logs/events.',
        capabilities: ['events/alerts', 'events/logs'],
    },
    {
        name: 'omada_troubleshoot',
        toolset: 'troubleshoot',
        tier: 1,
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
    {
        name: 'omada_fleet',
        toolset: 'sites',
        tier: 2,
        description: 'Multi-site fleet inventory: sites, per-site device counts, and MSP customers when the controller is in MSP mode.',
        capabilities: ['sites/list', 'sites/fleet', 'devices/list', 'msp/customers'],
    },
    {
        name: 'omada_switch_ports',
        toolset: 'devices',
        tier: 2,
        description: 'Switch ports, PoE, counters, and port overview for one switch or the whole site.',
        capabilities: ['devices/list', 'devices/switch', 'devices/switch-ports'],
    },
    {
        name: 'omada_security_policy',
        toolset: 'security',
        tier: 2,
        description: 'Firewall, ACL, attack defense, and IDS/IPS policy for the selected site.',
        capabilities: ['security/firewall', 'security/acl'],
    },
    {
        name: 'omada_vpn',
        toolset: 'vpn',
        tier: 2,
        description: 'IPSec and OpenVPN site-to-site and client-to-site VPN configuration and tunnel status.',
        capabilities: ['vpn/ipsec', 'vpn/openvpn'],
    },
    {
        name: 'omada_rf',
        toolset: 'wifi',
        tier: 2,
        description: 'RF, roaming, channel usage, interference, radio config, RF scan results, and RF planning for APs.',
        capabilities: ['devices/list', 'wifi/channels', 'wifi/rf'],
    },
    {
        name: 'omada_firmware',
        toolset: 'devices',
        tier: 2,
        description: 'Firmware inventory, upgrade tasks, logs, critical firmware tips, and auto-upgrade settings. Does not start upgrades.',
        capabilities: ['devices/firmware'],
    },
    {
        name: 'omada_audit',
        toolset: 'events',
        tier: 2,
        description: 'Audit logs for the selected site or the global controller view.',
        capabilities: ['events/audit'],
    },
    {
        name: 'omada_msp',
        toolset: 'msp',
        tier: 2,
        description: 'MSP customers: list customers and get one customer by name or ID. MSP site listing remains on omada_list_sites.',
        capabilities: ['msp/customers'],
    },
    {
        name: 'omada_wan_speed_test',
        toolset: 'wan',
        tier: 2,
        description:
            'Start a WAN gateway speed test. Uses WAN bandwidth while the test runs. Read the latest result with omada_wan. Hardware speed tests typically report about 1 Gbit/s even on faster lines.',
        capabilities: ['devices/list', 'wan/speed-test-start', 'wan/speed-test'],
    },
    {
        name: 'omada_health',
        toolset: 'health',
        tier: 2,
        description:
            'Site health over time, Wi-Fi health, site client health, and health detail or timeline for one AP, switch, gateway, or client. Defaults to the last 24 hours.',
        capabilities: ['health/site', 'health/wifi', 'health/clients', 'health/device', 'health/client', 'devices/list', 'clients/list'],
    },
    {
        name: 'omada_incidents',
        toolset: 'health',
        tier: 2,
        description:
            'Read-only health incidents for a site, device, or client, plus incident overview, distribution, ranking cards, and optional incident detail. Does not change incident status.',
        capabilities: ['health/incidents', 'devices/list', 'clients/list'],
    },
    {
        name: 'omada_reports',
        toolset: 'reports',
        tier: 2,
        description: 'Report screen tabs and the cards in those tabs. Does not generate, export, email, or edit reports.',
        capabilities: ['reports/tabs', 'reports/cards'],
    },
    {
        name: 'omada_create_site',
        toolset: 'sites',
        tier: 3,
        description:
            'Create a site. Requires name, deviceUsername, and devicePassword. Copies region, scenario, and timeZone from an existing site when omitted. confirm false is a dry-run.',
        capabilities: ['sites/create', 'sites/list', 'sites/get'],
    },
    {
        name: 'omada_update_site',
        toolset: 'sites',
        tier: 3,
        description:
            'Update a site name, region, scenario, or timeZone. Reads the current site and sends the required snapshot. confirm false is a dry-run.',
        capabilities: ['sites/update', 'sites/get'],
    },
    {
        name: 'omada_reboot_device',
        toolset: 'devices',
        tier: 3,
        description: 'Reboot one adopted EAP, switch, or gateway by name or MAC. confirm false is a dry-run.',
        capabilities: ['devices/reboot', 'devices/list'],
    },
    {
        name: 'omada_adopt_device',
        toolset: 'devices',
        tier: 3,
        description:
            'Adopt one pending device by MAC. Lists pending devices first. Optional username and password. wait defaults to true and polls adopt result. confirm false is a dry-run.',
        capabilities: ['devices/adopt', 'devices/pending'],
    },
    {
        name: 'omada_block_client',
        toolset: 'clients',
        tier: 3,
        description: 'Block one client by name or MAC. confirm false is a dry-run.',
        capabilities: ['clients/block', 'clients/list'],
    },
    {
        name: 'omada_update_ssid',
        toolset: 'wifi',
        tier: 3,
        description:
            'Update SSID name, broadcast, guest, or WPA-Personal password. Reads current basic config and patches the required snapshot. confirm false is a dry-run.',
        capabilities: ['wifi/ssid-update', 'wifi/ssids'],
    },
    {
        name: 'omada_create_lan',
        toolset: 'network',
        tier: 3,
        description:
            'Create a LAN or VLAN on the verified check-then-confirm path. deviceType defaults to 3 on an empty site or 1 when a gateway exists. confirm false is a dry-run.',
        capabilities: ['network/lan-create', 'network/lans', 'devices/list'],
    },
    {
        name: 'omada_create_port_forward',
        toolset: 'wan',
        tier: 3,
        description:
            'Create a port forwarding rule. Resolves WAN port IDs from internet basic-info. dMZ defaults to false. confirm false is a dry-run.',
        capabilities: ['wan/port-forward-create', 'wan/port-forwards'],
    },
    {
        name: 'omada_unblock_client',
        toolset: 'clients',
        tier: 4,
        description: 'Unblock one client by exact name or MAC. confirm false is a dry-run.',
        capabilities: ['clients/unblock', 'clients/list', 'clients/known'],
    },
    {
        name: 'omada_create_dhcp_reservation',
        toolset: 'network',
        tier: 4,
        description:
            'Create a DHCP reservation. Requires mac and a LAN name or ID. Optional ip and description. status defaults to true. confirm false is a dry-run.',
        capabilities: ['network/dhcp-reservation-create', 'network/lans', 'network/dhcp'],
    },
    {
        name: 'omada_delete_dhcp_reservation',
        toolset: 'network',
        tier: 4,
        description: 'Delete a DHCP reservation by MAC. confirm false is a dry-run.',
        capabilities: ['network/dhcp-reservation-delete', 'network/dhcp'],
    },
    {
        name: 'omada_delete_lan',
        toolset: 'network',
        tier: 4,
        description: 'Delete a LAN by name or ID. Refuses the default LAN before sending DELETE. confirm false is a dry-run.',
        capabilities: ['network/lan-delete', 'network/lans'],
    },
    {
        name: 'omada_delete_port_forward',
        toolset: 'wan',
        tier: 4,
        description: 'Delete a port forwarding rule by name or ID. confirm false is a dry-run.',
        capabilities: ['wan/port-forward-delete', 'wan/port-forwards'],
    },
];

export function getToolCatalogEntry(name: string): ToolCatalogEntry {
    const entry = TOOL_CATALOG.find((item) => item.name === name);
    if (!entry) {
        throw new Error(`Unknown tool catalog entry: ${name}`);
    }
    return entry;
}
