# Capability map

Paired ASCII trees for the Omada MCP surface. Section 1 (`omada-mcp/`) is the access tree. Section 2 (`tools/`) maps every registered MCP tool to the same `domain/capability` identifiers and the Omada Open API endpoints those tools call.

Keep this file in sync whenever a tool, capability, or Omada endpoint is added, changed, or removed. The Vitest drift check in `tests/capability-map.test.ts` fails CI if the trees and the live tool catalog diverge.

Legend: `[read]` / `[write]` access mode, `[tier-1]` / `[tier-2]` / `[tier-3]` rollout tier, `[6.3+]` / `[6.4+]` / `[6.5+]` minimum controller version, `✅` implemented, `⏳` planned.

## Section 1 — Access Tree (`omada-mcp/`)

```
omada-mcp/
├── sites/
│   ├── sites/list                      [read]  [tier-1] [6.3+] ✅
│   ├── sites/get                       [read]  [tier-1] [6.3+] ✅
│   ├── sites/controller-status         [read]  [tier-1] [6.3+] ✅
│   ├── sites/overview                  [read]  [tier-1] [6.3+] ✅
│   ├── sites/create                    [write] [tier-3] [6.3+] ⏳
│   └── sites/update                    [write] [tier-3] [6.3+] ⏳
├── devices/
│   ├── devices/list                    [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap                      [read]  [tier-1] [6.3+] ✅
│   ├── devices/switch                  [read]  [tier-1] [6.3+] ✅
│   ├── devices/gateway                 [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap-radios               [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap-uplink               [read]  [tier-1] [6.3+] ✅
│   ├── devices/timeline                [read]  [tier-1] [6.3+] ✅
│   ├── devices/reboot                  [write] [tier-3] [6.3+] ⏳
│   └── devices/adopt                   [write] [tier-3] [6.3+] ⏳
├── clients/
│   ├── clients/list                    [read]  [tier-1] [6.3+] ✅
│   ├── clients/get                     [read]  [tier-1] [6.3+] ✅
│   ├── clients/history                 [read]  [tier-1] [6.3+] ✅
│   ├── clients/connections             [read]  [tier-1] [6.3+] ✅
│   ├── clients/timeline                [read]  [tier-1] [6.3+] ✅
│   └── clients/block                   [write] [tier-3] [6.3+] ⏳
├── wifi/
│   ├── wifi/wlans                      [read]  [tier-1] [6.3+] ✅
│   ├── wifi/ssids                      [read]  [tier-1] [6.3+] ✅
│   ├── wifi/summary                    [read]  [tier-1] [6.3+] ✅
│   ├── wifi/channels                   [read]  [tier-1] [6.3+] ✅
│   └── wifi/ssid-update                [write] [tier-3] [6.3+] ⏳
├── network/
│   ├── network/lans                    [read]  [tier-1] [6.3+] ✅
│   ├── network/dhcp                    [read]  [tier-1] [6.3+] ✅
│   ├── network/dns                     [read]  [tier-1] [6.3+] ✅
│   └── network/lan-create              [write] [tier-3] [6.3+] ⏳
├── wan/
│   ├── wan/status                      [read]  [tier-1] [6.3+] ✅
│   ├── wan/speed-test                  [read]  [tier-1] [6.3+] ✅
│   ├── wan/isp-load                    [read]  [tier-1] [6.3+] ✅
│   ├── wan/port-forwards               [read]  [tier-1] [6.3+] ✅
│   └── wan/port-forward-create         [write] [tier-3] [6.3+] ⏳
├── events/
│   ├── events/alerts                   [read]  [tier-1] [6.3+] ✅
│   └── events/logs                     [read]  [tier-1] [6.3+] ✅
├── troubleshoot/
│   ├── troubleshoot/device             [read]  [tier-1] [6.3+] ✅
│   └── troubleshoot/client             [read]  [tier-1] [6.3+] ✅
├── security/
│   ├── security/firewall               [read]  [tier-2] [6.5+] ⏳
│   └── security/acl                    [read]  [tier-2] [6.5+] ⏳
├── vpn/
│   ├── vpn/ipsec                       [read]  [tier-2] [6.5+] ⏳
│   └── vpn/openvpn                     [read]  [tier-2] [6.5+] ⏳
└── msp/
    ├── msp/customers                   [read]  [tier-2] [6.5+] ⏳
    └── msp/sites                       [read]  [tier-2] [6.5+] ⏳
```

`sites/list` already covers MSP site listing (`GET /openapi/v1/msp/{mspId}/sites`). The planned `msp/` leaves are reserved for later MSP administration capabilities.

## Section 2 — Tool-to-API Tree (`tools/`)

```
tools/
├── omada_list_sites
│   └── sites/list
│       ├── GET /openapi/v1/{omadacId}/sites
│       └── GET /openapi/v1/msp/{mspId}/sites
├── omada_get_site
│   └── sites/get
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}
├── omada_overview
│   ├── sites/list
│   │   ├── GET /openapi/v1/{omadacId}/sites
│   │   └── GET /openapi/v1/msp/{mspId}/sites
│   ├── sites/controller-status
│   │   └── GET /openapi/v1/{omadacId}/system/setting/controller-status
│   ├── sites/overview
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/card/overview
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── wan/status
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/wan-status
│   ├── wan/speed-test
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result
│   ├── wan/isp-load
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/gateway/isp/load
│   └── wan/port-forwards
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
├── omada_list_devices
│   └── devices/list
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
├── omada_get_device
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── devices/ap
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}
│   ├── devices/switch
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}
│   ├── devices/gateway
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}
│   ├── devices/ap-radios
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radios
│   └── devices/ap-uplink
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/wired-uplink
├── omada_find_clients
│   └── clients/list
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
├── omada_get_client
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   ├── clients/get
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}
│   ├── clients/history
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-history
│   └── clients/connections
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-connection
├── omada_wifi
│   ├── wifi/wlans
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/wireless-network/wlans
│   ├── wifi/ssids
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/wireless-network/wlans/{wlanId}/ssids
│   ├── wifi/summary
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/wifi-summary
│   └── wifi/channels
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/channels
├── omada_network
│   ├── network/lans
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/lan-networks
│   ├── network/dhcp
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp
│   └── network/dns
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/lan/dns
├── omada_wan
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── wan/status
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/wan-status
│   ├── wan/speed-test
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result
│   ├── wan/isp-load
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/gateway/isp/load
│   └── wan/port-forwards
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
├── omada_events
│   ├── events/alerts
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/alerts
│   └── events/logs
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/events
└── omada_troubleshoot
    ├── troubleshoot/device
    ├── troubleshoot/client
    ├── devices/list
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
    ├── devices/ap
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}
    ├── devices/switch
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}
    ├── devices/gateway
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}
    ├── devices/ap-radios
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radios
    ├── devices/ap-uplink
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/wired-uplink
    ├── devices/timeline
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/timeline
    ├── clients/list
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
    ├── clients/get
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}
    ├── clients/history
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-history
    ├── clients/connections
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-connection
    ├── clients/timeline
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-timeline
    ├── events/alerts
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/alerts
    └── events/logs
        └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/events
```

`omada_overview` and `omada_wan` also call `GET /openapi/v1/{omadacId}/sites/{siteId}/devices` while resolving gateways for WAN status. That inventory call is listed under `devices/list` for `omada_wan`.
