# TP-Link Omada MCP server

Unofficial Model Context Protocol (MCP) server for TP-Link Omada Controller. It gives AI clients a compact, read-only view of a home or homelab network: sites, overview, devices, clients, Wi-Fi, LAN, WAN, events, and troubleshooting.

> **Unofficial / not affiliated with TP-Link.** This project is not endorsed by, sponsored by, or affiliated with TP-Link or Omada.

## What changed in v1.0.0

v1.0.0 is a clean break from the v0.15.0 1:1 REST tool surface. The server now exposes a compact set of intent-driven read-only tools instead of 328 endpoint wrappers. Write operations are deferred.

## Tools

| Tool                 | Purpose                                                     |
| -------------------- | ----------------------------------------------------------- |
| `omada_list_sites`   | List sites, including MSP site discovery                    |
| `omada_get_site`     | Site detail by name or ID                                   |
| `omada_overview`     | Controller version, sites, device/client health, WAN status |
| `omada_list_devices` | List APs, switches, and gateways                            |
| `omada_get_device`   | Device detail by name, IP, or MAC                           |
| `omada_find_clients` | Search clients by name, IP, or MAC                          |
| `omada_get_client`   | Client detail and recent connections                        |
| `omada_wifi`         | SSIDs, bands, security, channels                            |
| `omada_network`      | LANs, VLANs, DHCP reservations, DNS rules                   |
| `omada_wan`          | WAN links, ISP load, speed tests, port forwards             |
| `omada_events`       | Recent alerts and events                                    |
| `omada_troubleshoot` | Read-only diagnosis for one device or client                |

Every tool accepts optional `site` (name or ID) and, where useful, `detail: "summary" \| "full"`. If the controller has a single site, or `OMADA_SITE_ID` is set, `site` can be omitted.

## Compatibility

- **Omada Controller 6.3+** is required for OAuth2 Client Credentials.
- **Omada Controller 6.4+** is required for Static API Keys (`OMADA_API_KEY=AK-...`). On 6.3 controllers an API key typically fails with error `-44112`.
- Some endpoints are version-dependent. For example, gateway `speed-test-result` is unavailable on 6.3 and is reported as a structured warning instead of a raw error payload.

See [docs/known-behaviors.md](docs/known-behaviors.md) for controller-version notes.

## Authentication

Two Omada Open API modes are supported:

1. **Static API Key** (recommended on Omada Controller 6.4+): set `OMADA_API_KEY=AK-...`
2. **OAuth2 Client Credentials**: set `OMADA_CLIENT_ID` and `OMADA_CLIENT_SECRET` (supported on 6.3+)

TLS verification is on by default. For a self-signed home controller, set `OMADA_CA_CERT_PATH` instead of disabling verification. The custom CA PEM is appended to Node's built-in `tls.rootCertificates`, so public TLS certificates continue to verify.

### MSP-mode controllers

On MSP-mode Software Controller / CBC deployments:

- Set `OMADA_MSP_ID` to the MSP ID
- Site listing uses `GET /openapi/v1/msp/{mspId}/sites`
- Site-scoped calls use the site `customerId` as `omadacId`

If a global site list is forbidden, the server retries MSP site listing automatically.

## Quick start (stdio)

```bash
npx -y tplink-omada-mcp
```

Example Claude Desktop / Cursor config:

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

## Authenticated Streamable HTTP

HTTP mode requires `MCP_HTTP_AUTH_TOKEN`. CORS is off by default.

```bash
MCP_SERVER_USE_HTTP=true \
MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
OMADA_BASE_URL=https://omada-controller.local:8043 \
OMADA_OMADAC_ID=your-omadac-id \
OMADA_API_KEY=AK-your-api-key \
npx -y tplink-omada-mcp
```

Send `Authorization: Bearer <MCP_HTTP_AUTH_TOKEN>` to `/mcp`. Sessions are capped and idle sessions are evicted.

## Docker

```bash
docker run --rm -it --env-file .env ghcr.io/migueltvms/tplink-omada-mcp:latest
```

## Configuration

See [`.env.example`](.env.example) for the full list. Required values:

- `OMADA_BASE_URL`
- `OMADA_OMADAC_ID`
- `OMADA_API_KEY` **or** `OMADA_CLIENT_ID` + `OMADA_CLIENT_SECRET`

## Migration from v0.15.0

- Tool names changed from 1:1 operation IDs (`listSites`, `getDevice`, ...) to the intent tools above
- `customHeaders` was removed
- ngrok support was removed
- HTTP mode now requires a bearer token
- Category filters (`OMADA_TOOL_CATEGORIES`) were removed

## Development

```bash
npm install
npm run check
npm run build
npm run test:coverage
```

Never point tests or local experiments at a live controller. The test suite uses mocked HTTP only.

## License

MIT
