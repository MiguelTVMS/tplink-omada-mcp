# TP-Link Omada MCP server

[![npm version](https://img.shields.io/npm/v/tplink-omada-mcp)](https://www.npmjs.com/package/tplink-omada-mcp)
[![CI](https://github.com/MiguelTVMS/tplink-omada-mcp/actions/workflows/pull-requests.yml/badge.svg)](https://github.com/MiguelTVMS/tplink-omada-mcp/actions/workflows/pull-requests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/node/v/tplink-omada-mcp)](https://www.npmjs.com/package/tplink-omada-mcp)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.MiguelTVMS%2Ftplink--omada--mcp-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.MiguelTVMS/tplink-omada-mcp)
[![MiguelTVMS/tplink-omada-mcp MCP server](https://glama.ai/mcp/servers/MiguelTVMS/tplink-omada-mcp/badges/score.svg)](https://glama.ai/mcp/servers/MiguelTVMS/tplink-omada-mcp)
[![Docker](https://img.shields.io/docker/v/jmtvms/tplink-omada-mcp?sort=semver&label=docker)](https://hub.docker.com/r/jmtvms/tplink-omada-mcp)

[![TP-Link Omada MCP server](https://mcprush.com/badge/tplink-omada-mcp/card.svg)](https://mcprush.com/to/tplink-omada-mcp?ref=badge)

Unofficial Model Context Protocol (MCP) server for TP-Link Omada Controller. It gives AI clients a compact view of a home, homelab, or enterprise network: sites, overview, devices, clients, Wi-Fi, LAN, WAN, events, troubleshooting, fleet, switch ports, security policy, VPN, RF, firmware, audit, MSP customers, health, incidents, reports, and WAN speed tests. Optional Tier 3 and Tier 4 writes stay off until `OMADA_ENABLE_WRITES=true`.

> **Unofficial / not affiliated with TP-Link.** This project is not endorsed by, sponsored by, or affiliated with TP-Link or Omada.

## What changed in v1.0.0

v1.0.0 is a clean break from the v0.15.0 1:1 REST tool surface. The server exposes compact intent-driven tools instead of hundreds of endpoint wrappers. Tier 1 tools are read-only. Tier 2 adds enterprise reads plus one approved action, `omada_wan_speed_test`, which starts a WAN speed test and does not change controller configuration.

See [docs/capability-map.md](docs/capability-map.md) for the paired access tree and tool-to-API tree, and [docs/known-behaviors.md](docs/known-behaviors.md) for controller-version notes.

## Tools

| Tool                            | Toolset        | Purpose                                                                                           |
| ------------------------------- | -------------- | ------------------------------------------------------------------------------------------------- |
| `omada_list_sites`              | `sites`        | List controller sites, names, and IDs, including MSP site discovery                               |
| `omada_get_site`                | `sites`        | Get one site by name or ID, including region, timezone, and scenario                              |
| `omada_overview`                | `sites`        | Controller version, sites, device/client health counts, EAP/gateway inventory, and WAN status     |
| `omada_list_devices`            | `devices`      | List adopted EAPs, switches, and gateways. Pass `view: pending` for devices waiting to be adopted |
| `omada_get_device`              | `devices`      | Get one EAP, switch, or gateway by name, IP, or MAC                                               |
| `omada_find_clients`            | `clients`      | Find connected or known clients by name, IP, MAC, SSID, or signal                                 |
| `omada_get_client`              | `clients`      | Get one client by name, IP, or MAC, including SSID, signal, and recent connections                |
| `omada_wifi`                    | `wifi`         | SSIDs, WLAN groups, bands, security mode, client counts, channels, and guest networks             |
| `omada_network`                 | `network`      | LAN, VLAN, DHCP reservations, and DNS rules                                                       |
| `omada_wan`                     | `wan`          | WAN link status, gateway ISP load, recent speed tests, and port forwarding rules                  |
| `omada_events`                  | `events`       | Recent site alerts and System, Device, or Client events                                           |
| `omada_troubleshoot`            | `troubleshoot` | Read-only diagnosis for one device or client                                                      |
| `omada_fleet`                   | `sites`        | Multi-site inventory, device counts, and MSP customers when available                             |
| `omada_switch_ports`            | `devices`      | Switch port overview, PoE, counters, and optional per-switch detail                               |
| `omada_security_policy`         | `security`     | Firewall, ACL, attack defense, and IDS/IPS policy                                                 |
| `omada_vpn`                     | `vpn`          | IPSec and OpenVPN configuration and tunnel status                                                 |
| `omada_rf`                      | `wifi`         | RF, roaming, channels, interference, radio config, scan results, and RF planning                  |
| `omada_firmware`                | `devices`      | Firmware inventory, tasks, logs, and upgrade settings. Does not start upgrades                    |
| `omada_audit`                   | `events`       | Site or global audit logs                                                                         |
| `omada_msp`                     | `msp`          | MSP customer list and customer detail. Site listing stays on `omada_list_sites`                   |
| `omada_wan_speed_test`          | `wan`          | Start a WAN gateway speed test. Uses WAN bandwidth while running. Read results with `omada_wan`   |
| `omada_health`                  | `health`       | Site, Wi-Fi, and client health over time, plus AP, switch, gateway, and client health detail      |
| `omada_incidents`               | `health`       | Read-only device, client, and site health incidents, overview, and ranking cards                  |
| `omada_reports`                 | `reports`      | Report tabs and the cards in those tabs. Does not export or edit reports                          |
| `omada_create_site`             | `sites`        | Create a site. Dry-run unless `confirm` is true                                                   |
| `omada_update_site`             | `sites`        | Update site name, region, scenario, or time zone                                                  |
| `omada_reboot_device`           | `devices`      | Reboot one adopted device                                                                         |
| `omada_adopt_device`            | `devices`      | Adopt one pending device by MAC                                                                   |
| `omada_block_client`            | `clients`      | Block one client                                                                                  |
| `omada_update_ssid`             | `wifi`         | Update SSID name, broadcast, guest, or WPA-Personal password                                      |
| `omada_create_lan`              | `network`      | Create a LAN or VLAN on the check-then-confirm path                                               |
| `omada_create_port_forward`     | `wan`          | Create a port forwarding rule from internet basic-info WAN IDs                                    |
| `omada_unblock_client`          | `clients`      | Unblock one client                                                                                |
| `omada_create_dhcp_reservation` | `network`      | Create a DHCP reservation                                                                         |
| `omada_delete_dhcp_reservation` | `network`      | Delete a DHCP reservation by MAC                                                                  |
| `omada_delete_lan`              | `network`      | Delete a LAN. Refuses the default LAN                                                             |
| `omada_delete_port_forward`     | `wan`          | Delete a port forwarding rule                                                                     |

Most tools accept optional `site` (name or ID) and `detail` (`summary` or `full`). If the controller has a single site, or `OMADA_SITE_ID` is set, `site` can be omitted. `omada_list_sites` accepts an optional `query`. `omada_list_devices` accepts `view` (`adopted` or `pending`). `omada_get_device` and `omada_get_client` require a device or client identifier. `omada_events` also accepts `kind`, `module`, `hours`, `page`, and `pageSize`. `omada_troubleshoot` requires `target`. `omada_wan_speed_test` accepts optional `gateway` and `wait`. `omada_health` accepts `view`, `device`, `client`, `hours`, `start`, and `end`. `omada_incidents` accepts optional `device`, `client`, `incidentId`, `anomalyCode`, and `category`. `omada_reports` accepts optional `tab` and `topK`. Write tools take `confirm` (default `false`).

Limit the registered tools with `OMADA_TOOLSETS` or `--toolsets`. Valid values are the domain names above plus presets `all` (default), `enterprise`, and `home`. `all` and `enterprise` enable every domain, including Tier 2. `home` enables the Tier 1 domains and registers only Tier 1 tools.

Tier 3 and Tier 4 write tools stay omitted from `tools/list` until `OMADA_ENABLE_WRITES=true`. When writes are enabled, a write tool registers only if its domain is already enabled. `home` plus writes enabled may register home-domain writes. The pending-device view on `omada_list_devices` registers on `home` without the write flag. Write tools take `confirm` (default `false`), which is a dry-run that returns the planned method, path, and redacted body. `confirm: true` sends the write. Passwords are tool arguments and are redacted. Live write tests run only against the isolated Docker controller.

## Compatibility

- **Omada Controller 6.3+** is required for OAuth2 Client Credentials (`OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET`).
- **Omada Controller 6.4+** is required for Static API Keys (`OMADA_API_KEY=AK-...`). On 6.3 controllers an API key typically fails with error `-44112`.
- Some endpoints are version-dependent. On 6.3, the latest WAN speed-test result is read from gateway `speedTestResult`. The 6.5 path `speed-test-result` is used only if that 6.3 path fails. A missing result on both paths is reported as a structured warning instead of a raw error payload.

See [docs/known-behaviors.md](docs/known-behaviors.md) for controller-version notes.

## Authentication

Two Omada Open API modes are supported:

1. **Static API Key** (recommended on Omada Controller 6.4+): set `OMADA_API_KEY=AK-...`
2. **OAuth2 Client Credentials**: set `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET` (supported on 6.3+)

TLS verification is on by default (`OMADA_STRICT_SSL=true`). For a self-signed home controller, set `OMADA_CA_CERT_PATH` instead of disabling verification. The custom CA PEM is appended to Node's built-in `tls.rootCertificates`, so public TLS certificates continue to verify. If verification fails, the server reports the TLS error code and suggests `OMADA_CA_CERT_PATH` or `OMADA_STRICT_SSL=false` for local testing.

### MSP-mode controllers

On MSP-mode Software Controller / CBC deployments:

- Set `OMADA_MSP_ID` to the MSP ID
- Site listing uses `GET /openapi/v1/msp/{mspId}/sites`
- Site-scoped calls use the site `customerId` as `omadacId`

If a global site list is forbidden, the server retries MSP site listing automatically.

## Quick start (`npx`, stdio)

Local desktop MCP clients should use stdio, which is the default:

```bash
npx -y tplink-omada-mcp
```

Example Claude Desktop, Cursor, and Claude Code config:

```json
{
    "mcpServers": {
        "omada": {
            "command": "npx",
            "args": ["-y", "tplink-omada-mcp"],
            "env": {
                "OMADA_BASE_URL": "https://omada-controller.local:8043",
                "OMADA_OMADAC_ID": "your-omadac-id",
                "OMADA_API_KEY": "AK-your-api-key",
                "OMADA_CA_CERT_PATH": "/path/to/omada-ca.pem"
            }
        }
    }
}
```

Typical config locations:

- Claude Desktop: `claude_desktop_config.json`
- Cursor: `.cursor/mcp.json` or the Cursor MCP settings UI
- Claude Code: `.mcp.json` in the project, or the user-level Claude Code MCP config

On Omada Controller 6.3, replace `OMADA_API_KEY` with `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET`.

## Cursor and Grok Build plugin

This repository is also a Grok Build / Cursor marketplace plugin. The manifest is [`.cursor-plugin/plugin.json`](.cursor-plugin/plugin.json). Root [`mcp.json`](mcp.json) starts `npx -y tplink-omada-mcp` and maps Omada Open API settings to plugin variables such as `${OMADA_BASE_URL}`. Set those values in the plugin dashboard. Do not commit secrets.

Required variables are `OMADA_BASE_URL` and `OMADA_OMADAC_ID`, plus either `OMADA_API_KEY` or both `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET`. Optional variables include `OMADA_MSP_ID`, `OMADA_SITE_ID`, `OMADA_STRICT_SSL`, `OMADA_CA_CERT_PATH`, `OMADA_TIMEOUT`, `OMADA_TOOLSETS`, and `OMADA_ENABLE_WRITES`.

Optional flags:

```bash
npx -y tplink-omada-mcp --toolsets wifi,wan,events
npx -y tplink-omada-mcp --help
```

## Authenticated Streamable HTTP

HTTP mode requires `MCP_HTTP_AUTH_TOKEN`. CORS is off by default. Enable HTTP with `MCP_TRANSPORT=http`, `MCP_SERVER_USE_HTTP=true`, or `--http`.

```bash
MCP_TRANSPORT=http \
MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
OMADA_BASE_URL=https://omada-controller.local:8043 \
OMADA_OMADAC_ID=your-omadac-id \
OMADA_API_KEY=AK-your-api-key \
npx -y tplink-omada-mcp
```

Send `Authorization: Bearer <MCP_HTTP_AUTH_TOKEN>` to `/mcp`. Sessions are capped (`MCP_HTTP_MAX_SESSIONS`, default `32`) and idle sessions are evicted (`MCP_HTTP_SESSION_IDLE_TIMEOUT_MS`, default `1800000`). The unauthenticated health endpoint is `/health`. `/healthz` remains accepted.

Default HTTP bind address is `127.0.0.1`. `MCP_HTTP_HOST` is accepted as an alias for `MCP_HTTP_BIND_ADDR`.

## Docker (HTTP only)

The container image always runs Streamable HTTP. It rejects `MCP_TRANSPORT=stdio`, binds `0.0.0.0:3000`, and requires `MCP_HTTP_AUTH_TOKEN`.

```bash
docker pull ghcr.io/migueltvms/tplink-omada-mcp:latest
# or: docker pull jmtvms/tplink-omada-mcp:latest

docker run --rm -p 3000:3000 \
  -e OMADA_BASE_URL=https://omada-controller.local:8043 \
  -e OMADA_OMADAC_ID=your-omadac-id \
  -e OMADA_API_KEY=AK-your-api-key \
  -e MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
  ghcr.io/migueltvms/tplink-omada-mcp:latest
```

Health checks use Node's built-in `fetch` against `/health`. See [README.Docker.md](README.Docker.md).

## Configuration

See [`.env.example`](.env.example) for a copy-paste template. Values below match `src/config.ts`.

### Omada client

| Variable              | Required      | Default | Notes                                                                                                                                                                                             |
| --------------------- | ------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OMADA_BASE_URL`      | yes           | —       | Controller base URL, for example `https://omada-controller.local:8043`                                                                                                                            |
| `OMADA_OMADAC_ID`     | yes           | —       | Controller or customer Omada ID                                                                                                                                                                   |
| `OMADA_MSP_ID`        | no            | —       | MSP ID for MSP-mode controllers                                                                                                                                                                   |
| `OMADA_API_KEY`       | one auth mode | —       | Static API key starting with `AK-`. Recommended on 6.4+                                                                                                                                           |
| `OMADA_CLIENT_ID`     | one auth mode | —       | OAuth2 client ID. Required with `OMADA_CLIENT_SECRET` when no API key is set                                                                                                                      |
| `OMADA_CLIENT_SECRET` | one auth mode | —       | OAuth2 client secret                                                                                                                                                                              |
| `OMADA_SITE_ID`       | no            | —       | Default site name or ID                                                                                                                                                                           |
| `OMADA_STRICT_SSL`    | no            | `true`  | Set `false` only for local testing                                                                                                                                                                |
| `OMADA_CA_CERT_PATH`  | no            | —       | PEM path for a custom CA. Appended to Node `tls.rootCertificates`                                                                                                                                 |
| `OMADA_TIMEOUT`       | no            | `30000` | HTTP request timeout in milliseconds                                                                                                                                                              |
| `OMADA_TOOLSETS`      | no            | `all`   | Comma-separated domains or presets: `all`, `enterprise`, `home`, `sites`, `devices`, `clients`, `wifi`, `network`, `wan`, `events`, `troubleshoot`, `security`, `vpn`, `msp`, `health`, `reports` |
| `OMADA_ENABLE_WRITES` | no            | `false` | Set `true` to register Tier 3 and Tier 4 write tools for enabled domains. Default installs stay on the current Tier 1 and Tier 2 surface plus the pending-device read                             |

Provide `OMADA_API_KEY`, or both `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET`.

### MCP server

| Variable                           | Required             | Default               | Notes                                                             |
| ---------------------------------- | -------------------- | --------------------- | ----------------------------------------------------------------- |
| `MCP_TRANSPORT`                    | no                   | `stdio`               | `stdio` or `http`                                                 |
| `MCP_SERVER_USE_HTTP`              | no                   | `false`               | Legacy alias for HTTP mode                                        |
| `MCP_REQUIRE_HTTP`                 | no                   | `false`               | Container images set this so stdio is rejected                    |
| `MCP_SERVER_LOG_LEVEL`             | no                   | `info`                | `debug`, `info`, `warn`, `error`, or `silent`                     |
| `MCP_SERVER_LOG_FORMAT`            | no                   | `plain`               | `plain`, `json`, or `gcp-json`                                    |
| `MCP_HTTP_AUTH_TOKEN`              | when HTTP is enabled | —                     | Bearer token for `/mcp`                                           |
| `MCP_HTTP_PORT`                    | no                   | `3000`                | HTTP listen port                                                  |
| `MCP_HTTP_BIND_ADDR`               | no                   | `127.0.0.1`           | IPv4 or IPv6 bind address                                         |
| `MCP_HTTP_HOST`                    | no                   | —                     | Alias for `MCP_HTTP_BIND_ADDR`                                    |
| `MCP_HTTP_PATH`                    | no                   | `/mcp`                | Streamable HTTP endpoint                                          |
| `MCP_HTTP_ENABLE_HEALTHCHECK`      | no                   | `true`                | Enables the health endpoint                                       |
| `MCP_HTTP_HEALTHCHECK_PATH`        | no                   | `/health`             | `/healthz` is also accepted                                       |
| `MCP_HTTP_ALLOW_CORS`              | no                   | `false`               | Enable CORS for browser clients                                   |
| `MCP_HTTP_ALLOWED_ORIGINS`         | no                   | `127.0.0.1,localhost` | Comma-separated origins. Do not use `*` outside local development |
| `MCP_HTTP_MAX_SESSIONS`            | no                   | `32`                  | Maximum concurrent Streamable HTTP sessions                       |
| `MCP_HTTP_SESSION_IDLE_TIMEOUT_MS` | no                   | `1800000`             | Idle session TTL in milliseconds (30 minutes)                     |

## Migration from v0.15.0

- Tool names changed from 1:1 operation IDs (`listSites`, `getDevice`, ...) to the intent tools above
- `customHeaders` was removed
- ngrok support was removed
- HTTP mode now requires a bearer token
- Category filters (`OMADA_TOOL_CATEGORIES`) were replaced by `OMADA_TOOLSETS`
- Legacy names such as `OMADA_URL` and `OMADA_ID` are not accepted; use `OMADA_BASE_URL` and `OMADA_OMADAC_ID`

## Development

```bash
npm install
npm run check
npm run build
npm run test:coverage
```

Never point tests at a live controller. `npm test` and `npm run test:coverage` use mocked HTTP only.

### Integration testing with a Docker controller

An opt-in harness runs the MCP tools against a throwaway Omada Software Controller in Docker. Use it to try write tools without touching your own network. Integration tests stay local-only: they are out of `npm test`, `npm run test:coverage`, and the per-PR CI job. The harness needs Docker with Compose and a CPU that supports AVX on amd64 or armv8.2-a on arm64.

```bash
npm run test:integration   # start a fresh controller, seed it, run the tests, remove it
npm run integration:up     # start and seed a controller and leave it running
npm run integration:down   # remove the controller and its data
```

The harness lives in `tests/integration/`. The image is pinned in `tests/integration/VERSION`, and a scheduled workflow opens a pull request when a newer stable `mbentley/omada-controller` release appears.

The seed script completes first-run setup without the web UI. It turns Cloud Access off, creates a local admin, sets up one site named `MCP Integration` with the `MCP-Integration` SSID, and creates a Full Access Open API key. All passwords are generated for each run. The credentials are written to the git-ignored `tests/integration/.env.integration`. The harness never reads your `.env`.

Only port 8043 is published, on `127.0.0.1`. The controller has no devices or clients, so tools that need them can only be checked against empty results. The seed script relies on the controller's internal setup API, so rerun `npm run test:integration` before merging a version bump.

Canonical contributor instructions live in [AGENTS.md](AGENTS.md).

## License

MIT
