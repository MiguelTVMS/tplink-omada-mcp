# Capability map

Paired ASCII trees for the Omada MCP surface. Section 1 (`omada-mcp/`) is the access tree. Section 2 (`tools/`) maps every registered MCP tool to the same `domain/capability` identifiers and the Omada Open API endpoints those tools call.

Keep this file in sync whenever a tool, capability, or Omada endpoint is added, changed, or removed. The Vitest drift check in `tests/capability-map.test.ts` fails CI if the trees and the live tool catalog diverge.

Legend: `[read]` / `[write]` / `[action]` access mode, `[tier-1]` / `[tier-2]` / `[tier-3]` / `[tier-4]` rollout tier, `[6.3+]` / `[6.4+]` / `[6.5+]` minimum controller version, `✅` implemented, `⏳` planned.

## Section 1 — Access Tree (`omada-mcp/`)

```
omada-mcp/
├── sites/
│   ├── sites/list                      [read]  [tier-1] [6.3+] ✅
│   ├── sites/get                       [read]  [tier-1] [6.3+] ✅
│   ├── sites/controller-status         [read]  [tier-1] [6.3+] ✅
│   ├── sites/overview                  [read]  [tier-1] [6.3+] ✅
│   ├── sites/fleet                     [read]  [tier-2] [6.5+] ✅
│   ├── sites/create                    [write] [tier-3] [6.3+] ✅
│   └── sites/update                    [write] [tier-3] [6.3+] ✅
├── devices/
│   ├── devices/list                    [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap                      [read]  [tier-1] [6.3+] ✅
│   ├── devices/switch                  [read]  [tier-1] [6.3+] ✅
│   ├── devices/gateway                 [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap-radios               [read]  [tier-1] [6.3+] ✅
│   ├── devices/ap-uplink               [read]  [tier-1] [6.3+] ✅
│   ├── devices/timeline                [read]  [tier-1] [6.3+] ✅
│   ├── devices/switch-ports            [read]  [tier-2] [6.5+] ✅
│   ├── devices/firmware                [read]  [tier-2] [6.5+] ✅
│   ├── devices/pending                 [read]  [tier-4] [6.3+] ✅
│   ├── devices/reboot                  [write] [tier-3] [6.3+] ✅
│   └── devices/adopt                   [write] [tier-3] [6.3+] ✅
├── clients/
│   ├── clients/list                    [read]  [tier-1] [6.3+] ✅
│   ├── clients/get                     [read]  [tier-1] [6.3+] ✅
│   ├── clients/history                 [read]  [tier-1] [6.3+] ✅
│   ├── clients/connections             [read]  [tier-1] [6.3+] ✅
│   ├── clients/timeline                [read]  [tier-1] [6.3+] ✅
│   ├── clients/known                   [read]  [tier-4] [6.3+] ✅
│   ├── clients/block                   [write] [tier-3] [6.3+] ✅
│   └── clients/unblock                 [write] [tier-4] [6.3+] ✅
├── wifi/
│   ├── wifi/wlans                      [read]  [tier-1] [6.3+] ✅
│   ├── wifi/ssids                      [read]  [tier-1] [6.3+] ✅
│   ├── wifi/summary                    [read]  [tier-1] [6.3+] ✅
│   ├── wifi/channels                   [read]  [tier-1] [6.3+] ✅
│   ├── wifi/rf                         [read]  [tier-2] [6.5+] ✅
│   └── wifi/ssid-update                [write] [tier-3] [6.3+] ✅
├── network/
│   ├── network/lans                    [read]  [tier-1] [6.3+] ✅
│   ├── network/dhcp                    [read]  [tier-1] [6.3+] ✅
│   ├── network/dns                     [read]  [tier-1] [6.3+] ✅
│   ├── network/lan-create              [write] [tier-3] [6.3+] ✅
│   ├── network/dhcp-reservation-create [write] [tier-4] [6.3+] ✅
│   ├── network/dhcp-reservation-delete [write] [tier-4] [6.3+] ✅
│   └── network/lan-delete              [write] [tier-4] [6.3+] ✅
├── wan/
│   ├── wan/status                      [read]  [tier-1] [6.3+] ✅
│   ├── wan/speed-test                  [read]  [tier-1] [6.3+] ✅
│   ├── wan/isp-load                    [read]  [tier-1] [6.3+] ✅
│   ├── wan/port-forwards               [read]  [tier-1] [6.3+] ✅
│   ├── wan/speed-test-start            [action] [tier-2] [6.3+] ✅
│   ├── wan/port-forward-create         [write] [tier-3] [6.3+] ✅
│   └── wan/port-forward-delete         [write] [tier-4] [6.3+] ✅
├── events/
│   ├── events/alerts                   [read]  [tier-1] [6.3+] ✅
│   ├── events/logs                     [read]  [tier-1] [6.3+] ✅
│   └── events/audit                    [read]  [tier-2] [6.5+] ✅
├── troubleshoot/
│   ├── troubleshoot/device             [read]  [tier-1] [6.3+] ✅
│   └── troubleshoot/client             [read]  [tier-1] [6.3+] ✅
├── security/
│   ├── security/firewall               [read]  [tier-2] [6.5+] ✅
│   └── security/acl                    [read]  [tier-2] [6.5+] ✅
├── vpn/
│   ├── vpn/ipsec                       [read]  [tier-2] [6.5+] ✅
│   └── vpn/openvpn                     [read]  [tier-2] [6.5+] ✅
├── msp/
│   ├── msp/customers                   [read]  [tier-2] [6.5+] ✅
│   └── msp/sites                       [read]  [tier-2] [6.5+] ⏳
├── health/
│   ├── health/site                     [read]  [tier-2] [6.3+] ✅
│   ├── health/wifi                     [read]  [tier-2] [6.3+] ✅
│   ├── health/clients                  [read]  [tier-2] [6.3+] ✅
│   ├── health/device                   [read]  [tier-2] [6.3+] ✅
│   ├── health/client                   [read]  [tier-2] [6.3+] ✅
│   └── health/incidents                [read]  [tier-2] [6.3+] ✅
└── reports/
    ├── reports/tabs                    [read]  [tier-2] [6.3+] ✅
    └── reports/cards                   [read]  [tier-2] [6.3+] ✅
```

`sites/list` already covers MSP site listing (`GET /openapi/v1/msp/{mspId}/sites`). The planned `msp/sites` leaf is reserved for later MSP administration capabilities and is not a second site-list tool.

Write tools stay omitted from `tools/list` until `OMADA_ENABLE_WRITES=true`. `confirm` defaults to false and is a dry-run. `devices/pending` is a read on `omada_list_devices` and registers on `home` without the write flag. `omada_delete_lan` refuses the default LAN. Site delete, SSID create/delete, LAN and port-forward modify, firmware start, topology, `msp/sites`, and the three rate-limit writes stay out of this release.

`wan/speed-test-start` starts a gateway WAN speed test. It uses the 6.3 path `POST .../gateways/{gatewayMac}/speedTest` and falls back to the 6.5 path `POST .../gateways/{gatewayMac}/speed-test`. WAN port UUIDs come from `GET .../gateways/{gatewayMac}/internet`, then site `GET .../internet` when the gateway read fails or returns no ports. The latest result is read with `GET .../speedTestResult`, then `GET .../speed-test-result`. Status `4` is treated as still running. When the live result is empty after the test finishes, history is read with `POST .../speedTestResult/dateList`, then `POST .../speed-test-result/date-list`. It does not change controller configuration. The existing `wan/speed-test` leaf remains the read of the latest result. `omada_wan` and `omada_overview` use the same result-path order.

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
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result
│   ├── wan/isp-load
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/gateway/isp/load
│   └── wan/port-forwards
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
├── omada_list_devices
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   └── devices/pending
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/grid/devices/pending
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
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult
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
├── omada_troubleshoot
│   ├── troubleshoot/device
│   ├── troubleshoot/client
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
│   ├── devices/ap-uplink
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/wired-uplink
│   ├── devices/timeline
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/timeline
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   ├── clients/get
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}
│   ├── clients/history
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-history
│   ├── clients/connections
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-connection
│   ├── clients/timeline
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-timeline
│   ├── events/alerts
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/alerts
│   └── events/logs
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/logs/events
├── omada_fleet
│   ├── sites/list
│   │   ├── GET /openapi/v1/{omadacId}/sites
│   │   └── GET /openapi/v1/msp/{mspId}/sites
│   ├── sites/fleet
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   └── msp/customers
│       └── GET /openapi/v1/msp/{mspId}/customers
├── omada_switch_ports
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── devices/switch
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}
│   └── devices/switch-ports
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/ports/overview
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/ports/poe-info
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/ports/counters
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/ports/switch-detail
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/poe-usage
├── omada_security_policy
│   ├── security/firewall
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/firewalls
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/attack-defenses
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/network-security/ips
│   └── security/acl
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/acls/osg-config-mode
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/acls/osg-acls
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/acls/osw-acls
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/acls/eap-acls
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/acls/osg-custom-acls
├── omada_vpn
│   ├── vpn/ipsec
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/vpn/site-to-site-vpns
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/vpn/client-to-site-vpn-servers
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/ipsec
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/s2s
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/lpset-tunnel-stats
│   └── vpn/openvpn
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/vpn/client-to-site-vpn-servers
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/vpn/client-to-site-vpn-clients
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/servers
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/server
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/clients
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/client
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/open-vpn-tunnel-stats
├── omada_rf
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── wifi/channels
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/channels
│   └── wifi/rf
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/dashboard/top-interference
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/roaming
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/rf-planning
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/rf-planning/result
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radios
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radio-config
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/available-channel
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/rf-scan-result
├── omada_firmware
│   └── devices/firmware
│       ├── GET /openapi/v1/{omadacId}/firmware/model/all
│       ├── GET /openapi/v1/{omadacId}/firmware/tasks
│       ├── GET /openapi/v1/{omadacId}/firmware/logs
│       ├── GET /openapi/v1/{omadacId}/firmware/firmwares
│       ├── GET /openapi/v1/{omadacId}/firmware/firmwares/bad/tips
│       ├── GET /openapi/v1/{omadacId}/firmware/upgrade-settings/simple
│       └── GET /openapi/v1/{omadacId}/upgrade/overview/critical
├── omada_audit
│   └── events/audit
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/audit-logs
│       └── GET /openapi/v1/{omadacId}/audit-logs
├── omada_msp
│   └── msp/customers
│       ├── GET /openapi/v1/msp/{mspId}/customers
│       └── GET /openapi/v1/msp/{mspId}/customers/{customerId}
├── omada_wan_speed_test
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── wan/speed-test-start
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/internet
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/internet
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/available-virtual-wans
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTest
│   │   └── POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test
│   └── wan/speed-test
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result
│       ├── POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult/dateList
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result/date-list
├── omada_health
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   ├── health/site
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/health/timeline
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/eaps/health/detail
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/switches/health/detail
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/health/detail
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/health/timeline
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/health/switches/ranking-cards
│   │   ├── POST /openapi/v1/{omadacId}/sites/{siteId}/health/switches/rankingCards
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/eaps/{apMac}/health/detail
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}/health/detail
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/health/detail
│   ├── health/wifi
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/wifi/health/timeline
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/wifi/sub/health/timeline
│   │   └── POST /openapi/v1/{omadacId}/sites/{siteId}/wifi/health/client/list
│   ├── health/clients
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/health/client/timeline
│   ├── health/device
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/eaps/{apMac}/health/detail
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/eaps/{apMac}/health/timeline
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}/health/detail
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}/health/timeline
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/health/detail
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/health/timeline
│   └── health/client
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail
│       ├── GET /openapi/v2/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/timeline
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/last-health
├── omada_incidents
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   └── health/incidents
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/statistics
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/incident-distribution
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/unresolved-incidents
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/incidents
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/incident/{incidentId}
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/anomaly/category
│       ├── POST /openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/ranking-cards
│       ├── POST /openapi/v1/{omadacId}/sites/{siteId}/anomaly/incidents/ranking-cards
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/health/incident/{mac}
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/incident/{mac}
├── omada_reports
│   ├── reports/tabs
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/report/all-tabs
│   │   ├── GET /openapi/v1/{omadacId}/sites/{siteId}/report/allTabs
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/report/{tabId}
│   └── reports/cards
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/report/cards
├── omada_create_site
│   ├── sites/list
│   │   └── GET /openapi/v1/{omadacId}/sites
│   ├── sites/get
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}
│   └── sites/create
│       ├── GET /openapi/v1/{omadacId}/scenarios
│       └── POST /openapi/v1/{omadacId}/sites
├── omada_update_site
│   ├── sites/get
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}
│   └── sites/update
│       ├── GET /openapi/v1/{omadacId}/scenarios
│       └── PUT /openapi/v1/{omadacId}/sites/{siteId}
├── omada_reboot_device
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   └── devices/reboot
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/reboot
├── omada_adopt_device
│   ├── devices/pending
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/grid/devices/pending
│   └── devices/adopt
│       ├── POST /openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/start-adopt
│       └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/adopt-result
├── omada_block_client
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   └── clients/block
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/block
├── omada_update_ssid
│   ├── wifi/ssids
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/wireless-network/wlans/{wlanId}/ssids
│   └── wifi/ssid-update
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/wireless-network/ssids/{ssidId}
│       └── PATCH /openapi/v1/{omadacId}/sites/{siteId}/wireless-network/ssids/{ssidId}/basic-config
├── omada_create_lan
│   ├── devices/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/devices
│   ├── network/lans
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/lan-networks
│   └── network/lan-create
│       ├── POST /openapi/v1/{omadacId}/sites/{siteId}/networks/check
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/networks/confirm
├── omada_create_port_forward
│   ├── wan/port-forwards
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
│   └── wan/port-forward-create
│       ├── GET /openapi/v1/{omadacId}/sites/{siteId}/internet/basic-info
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
├── omada_unblock_client
│   ├── clients/list
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/clients
│   ├── clients/known
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/insight/clients
│   └── clients/unblock
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/unblock
├── omada_create_dhcp_reservation
│   ├── network/lans
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/lan-networks
│   ├── network/dhcp
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp
│   └── network/dhcp-reservation-create
│       └── POST /openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp
├── omada_delete_dhcp_reservation
│   ├── network/dhcp
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp
│   └── network/dhcp-reservation-delete
│       └── DELETE /openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp/{mac}
├── omada_delete_lan
│   ├── network/lans
│   │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/lan-networks
│   └── network/lan-delete
│       └── DELETE /openapi/v1/{omadacId}/sites/{siteId}/lan-networks/{networkId}
└── omada_delete_port_forward
    ├── wan/port-forwards
    │   └── GET /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings
    └── wan/port-forward-delete
        └── DELETE /openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings/{portForwardingId}
```

`omada_overview` and `omada_wan` also call `GET /openapi/v1/{omadacId}/sites/{siteId}/devices` while resolving gateways for WAN status. That inventory call is listed under `devices/list` for `omada_wan`.

VPN list endpoints require the documented `api-version: v2` header. RF scan results require the same header.

Health and incident reads prefer the current 6.5 paths. On a 6.3 controller the same tools fall back to the documented 6.3 paths: client health detail uses `GET /openapi/v2/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail`, incident lists omit the `api-version` header, report tabs fall through to `GET .../report/allTabs` when `GET .../report/all-tabs` fails or returns an empty result, batch device health falls back to per-device `GET` detail, and switch ranking uses `POST .../health/switches/rankingCards`. `GET .../clients/{clientMac}/health/last-health` and the batch health POSTs exist on 6.5 only; a missing newer path is returned as a structured warning. Client health detail on 6.5 uses `GET /openapi/v1/.../health/detail` with `api-version: v2`. Incident list V2 also requires that header.
