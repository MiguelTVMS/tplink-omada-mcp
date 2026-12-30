# TP-Link Omada MCP server (Docker)

Unofficial Model Context Protocol (MCP) server for TP-Link Omada Controller. The published images run a compact home, homelab, and enterprise tool set over authenticated Streamable HTTP.

> **Unofficial / not affiliated with TP-Link.** This project is not endorsed by, sponsored by, or affiliated with TP-Link or Omada.

The container image is **HTTP-only**. It defaults to `MCP_TRANSPORT=http` and `MCP_REQUIRE_HTTP=true`, binds `0.0.0.0:3000`, and rejects stdio. `MCP_HTTP_AUTH_TOKEN` is required.

Images:

- GitHub Container Registry: `ghcr.io/migueltvms/tplink-omada-mcp`
- Docker Hub: `jmtvms/tplink-omada-mcp`

## Run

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

You can also pass `--env-file .env`. Keep `MCP_TRANSPORT=http` in that file.

Send `Authorization: Bearer <MCP_HTTP_AUTH_TOKEN>` to `http://localhost:3000/mcp`. The unauthenticated health endpoint is `http://localhost:3000/health`. `/healthz` remains accepted.

Local desktop clients should use `npx -y tplink-omada-mcp` over stdio instead of this image.

## Compatibility

- **Omada Controller 6.3+** is required for OAuth2 Client Credentials (`OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET`).
- **Omada Controller 6.4+** is required for Static API Keys (`OMADA_API_KEY=AK-...`).

TLS verification is on by default. For a self-signed controller, mount the CA PEM and set `OMADA_CA_CERT_PATH`. The certificate is appended to Node's built-in `tls.rootCertificates`.

```bash
docker run --rm -p 3000:3000 \
  -v /path/to/omada-ca.pem:/certs/omada-ca.pem:ro \
  -e OMADA_CA_CERT_PATH=/certs/omada-ca.pem \
  -e OMADA_BASE_URL=https://omada-controller.local:8043 \
  -e OMADA_OMADAC_ID=your-omadac-id \
  -e OMADA_API_KEY=AK-your-api-key \
  -e MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
  jmtvms/tplink-omada-mcp:latest
```

## Tools

The image registers these tools unless `OMADA_TOOLSETS` filters them. `home` keeps the Tier 1 set, including the pending-device view on `omada_list_devices`. `all` and `enterprise` also register the Tier 2 tools. Tier 3 and Tier 4 write tools stay omitted until `OMADA_ENABLE_WRITES=true`. When writes are enabled, a write tool registers only if its domain is already enabled, including home-domain writes with `OMADA_TOOLSETS=home`. Write tools take `confirm` default `false` for a dry-run. Live write tests run only against the isolated Docker harness, never against a home controller:

| Tool                            | Purpose                                                     |
| ------------------------------- | ----------------------------------------------------------- |
| `omada_list_sites`              | List sites, including MSP site discovery                    |
| `omada_get_site`                | Site detail by name or ID                                   |
| `omada_overview`                | Controller version, sites, device/client health, WAN status |
| `omada_list_devices`            | List EAPs, switches, and gateways, or pending devices       |
| `omada_get_device`              | Device detail by name, IP, or MAC                           |
| `omada_find_clients`            | Search clients by name, IP, MAC, SSID, or signal            |
| `omada_get_client`              | Client detail and recent connections                        |
| `omada_wifi`                    | SSIDs, WLAN groups, bands, security, channels               |
| `omada_network`                 | LANs, VLANs, DHCP reservations, DNS rules                   |
| `omada_wan`                     | WAN links, ISP load, speed tests, port forwards             |
| `omada_events`                  | Recent alerts and events                                    |
| `omada_troubleshoot`            | Read-only diagnosis for one device or client                |
| `omada_fleet`                   | Multi-site inventory and MSP customers                      |
| `omada_switch_ports`            | Switch ports, PoE, and counters                             |
| `omada_security_policy`         | Firewall, ACL, attack defense, and IDS/IPS                  |
| `omada_vpn`                     | IPSec and OpenVPN status                                    |
| `omada_rf`                      | RF, roaming, channels, and interference                     |
| `omada_firmware`                | Firmware inventory, tasks, and logs                         |
| `omada_audit`                   | Site or global audit logs                                   |
| `omada_msp`                     | MSP customers                                               |
| `omada_wan_speed_test`          | Start a WAN speed test; read results with `omada_wan`       |
| `omada_health`                  | Site, Wi-Fi, device, and client health over time            |
| `omada_incidents`               | Read-only health incidents, overview, and ranking cards     |
| `omada_reports`                 | Report tabs and card data                                   |
| `omada_create_site`             | Create a site                                               |
| `omada_update_site`             | Update a site                                               |
| `omada_reboot_device`           | Reboot one adopted device                                   |
| `omada_adopt_device`            | Adopt one pending device                                    |
| `omada_block_client`            | Block one client                                            |
| `omada_update_ssid`             | Update SSID name, broadcast, guest, or password             |
| `omada_create_lan`              | Create a LAN or VLAN                                        |
| `omada_create_port_forward`     | Create a port forwarding rule                               |
| `omada_unblock_client`          | Unblock one client                                          |
| `omada_create_dhcp_reservation` | Create a DHCP reservation                                   |
| `omada_delete_dhcp_reservation` | Delete a DHCP reservation                                   |
| `omada_delete_lan`              | Delete a LAN. Refuses the default LAN                       |
| `omada_delete_port_forward`     | Delete a port forwarding rule                               |

See the capability map and known controller behaviors in the GitHub repository:

- https://github.com/MiguelTVMS/tplink-omada-mcp/blob/develop/docs/capability-map.md
- https://github.com/MiguelTVMS/tplink-omada-mcp/blob/develop/docs/known-behaviors.md

## Configuration

Required:

- `OMADA_BASE_URL`
- `OMADA_OMADAC_ID`
- `OMADA_API_KEY` **or** `OMADA_CLIENT_ID` + `OMADA_CLIENT_SECRET`
- `MCP_HTTP_AUTH_TOKEN`

Common optional values:

| Variable                               | Default in this image | Notes                                                                                                                                                                                      |
| -------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `OMADA_MSP_ID`                         | —                     | MSP ID for MSP-mode controllers                                                                                                                                                            |
| `OMADA_SITE_ID`                        | —                     | Default site name or ID                                                                                                                                                                    |
| `OMADA_STRICT_SSL`                     | `true`                | Set `false` only for local testing                                                                                                                                                         |
| `OMADA_CA_CERT_PATH`                   | —                     | Path to a mounted custom CA PEM                                                                                                                                                            |
| `OMADA_TIMEOUT`                        | `30000`               | Request timeout in milliseconds                                                                                                                                                            |
| `OMADA_TOOLSETS`                       | `all`                 | `all`, `enterprise`, `home`, or a comma-separated list of `sites`, `devices`, `clients`, `wifi`, `network`, `wan`, `events`, `troubleshoot`, `security`, `vpn`, `msp`, `health`, `reports` |
| `OMADA_ENABLE_WRITES`                  | `false`               | Set `true` to register Tier 3 and Tier 4 write tools for enabled domains. Default installs stay on the current Tier 1 and Tier 2 surface plus the pending-device read                      |
| `MCP_HTTP_PORT`                        | `3000`                | Listen port                                                                                                                                                                                |
| `MCP_HTTP_HOST` / `MCP_HTTP_BIND_ADDR` | `0.0.0.0`             | Image bind address                                                                                                                                                                         |
| `MCP_HTTP_PATH`                        | `/mcp`                | Streamable HTTP endpoint                                                                                                                                                                   |
| `MCP_HTTP_HEALTHCHECK_PATH`            | `/health`             | Health endpoint                                                                                                                                                                            |
| `MCP_HTTP_ALLOW_CORS`                  | `false`               | CORS is off by default                                                                                                                                                                     |
| `MCP_HTTP_ALLOWED_ORIGINS`             | `127.0.0.1,localhost` | Used when CORS is enabled                                                                                                                                                                  |
| `MCP_HTTP_MAX_SESSIONS`                | `32`                  | Concurrent session cap                                                                                                                                                                     |
| `MCP_HTTP_SESSION_IDLE_TIMEOUT_MS`     | `1800000`             | Idle session eviction                                                                                                                                                                      |

`MCP_TRANSPORT=stdio` is rejected by this image.

## Contributing

https://github.com/MiguelTVMS/tplink-omada-mcp
