---

name: tplink-omada
description: Use the unofficial TP-Link Omada MCP server safely to inspect sites, devices, clients, Wi-Fi, WAN, and health. Use when the user asks about an Omada network, controller status, or connected clients.
---

# TP-Link Omada MCP

Unofficial helper for the Omada MCP server. This project is not affiliated with TP-Link or Omada.

## Setup

The plugin starts `npx -y tplink-omada-mcp` over stdio. Configure plugin variables; never paste live secrets into chat or commit them.

Required:

- `OMADA_BASE_URL`
- `OMADA_OMADAC_ID`
- One auth mode: `OMADA_API_KEY` (`AK-...`, Controller 6.4+) or both `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET` (6.3+)

Optional: `OMADA_MSP_ID`, `OMADA_SITE_ID`, `OMADA_STRICT_SSL`, `OMADA_CA_CERT_PATH`, `OMADA_TIMEOUT`, `OMADA_TOOLSETS`, `OMADA_ENABLE_WRITES`. Leave `OMADA_ENABLE_WRITES=false` unless the user explicitly wants Tier 3 write tools. No write tools ship in the current release.

Prefer `OMADA_CA_CERT_PATH` for self-signed controllers. Leave `OMADA_STRICT_SSL=true` unless the user is testing locally.

## Safe use

1. Start with `omada_overview` or `omada_list_sites`.
2. Use the matching intent tool: `omada_wifi`, `omada_network`, `omada_wan`, `omada_events`, `omada_troubleshoot`, and the Tier 2 reads when enabled.
3. Most tools are read-only. Do not attempt controller configuration changes.
4. `omada_wan_speed_test` is the only approved action. It uses WAN bandwidth while running and does not change configuration. Read results with `omada_wan`.
5. Treat client names, MACs, and IPs as private network data. Summarize; do not dump full inventories unless asked.
6. If a call fails for permission or TLS, report the structured error and the documented next step. Do not retry against a different controller.

`OMADA_TOOLSETS=home` keeps Tier 1 tools only. `all` and `enterprise` include Tier 2.
