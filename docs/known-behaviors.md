# Known behaviors

## Supported controller versions

| Auth mode                                                             | Minimum controller        |
| --------------------------------------------------------------------- | ------------------------- |
| OAuth2 Client Credentials (`OMADA_CLIENT_ID` / `OMADA_CLIENT_SECRET`) | Omada Controller **6.3+** |
| Static API Key (`OMADA_API_KEY=AK-...`)                               | Omada Controller **6.4+** |

Omada 6.3 predates Static API Key support. If an `AK-` key is used against a 6.3 controller, the API commonly returns error `-44112`. The server replaces the misleading controller token-expiry text with a 6.4+ Static API Key hint.

## Version-dependent endpoints

- `GET /sites/{siteId}/wireless-network/ssids` is not available on every 6.3 controller. `omada_wifi` lists WLAN groups with `GET /sites/{siteId}/wireless-network/wlans`, then reads SSIDs from `GET /sites/{siteId}/wireless-network/wlans/{wlanId}/ssids`.
- Client events are read from `GET /sites/{siteId}/logs/events` with `filters.module=Client`, `filters.timeStart`, and `filters.timeEnd`. `/logs/clients` is not used.
- Gateway `speed-test-result` is unavailable on Omada 6.3. Optional sub-fetches that fail are omitted (`null`) and reported in the tool `warnings` array as `{ source, message }`. Raw HTML and raw controller error objects are never returned in successful tool results.
- Tier 2 reads target Omada Software Controller 6.5 Open API paths. Controllers older than an endpoint's minimum version return a structured warning or tool error. That is an unsupported-version condition, not a product bug.
- VPN list endpoints require the documented `api-version: v2` header. Deprecated `/openapi/v2/` VPN paths are not used.
- `omada_wan_speed_test` starts a gateway WAN speed test with `POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test`. The start call needs WAN port UUIDs from `GET .../gateways/{gatewayMac}/internet` (`portUuids` and related documented port ID fields) and virtual WAN IDs from `GET .../setting/available-virtual-wans` when virtual WAN is supported. The latest result is read with `GET .../speed-test-result`. Status `2` means the test is in progress.
- A started speed test uses WAN bandwidth while it runs. It does not change controller configuration.
- Omada hardware speed tests typically report about **1 Gbit/s**, even on a faster internet line such as a 10 Gbit/s symmetric service. That hardware limit is expected and is not treated as a failed or incorrect measurement.
- Live controller access, including an approved WAN speed-test start, is limited to development on the development machine. CI, GitHub Actions, and automated tests stay offline with mocked HTTP and never contact `omada.miguel.ms` or any live Omada controller.

## Custom CA certificates

`OMADA_CA_CERT_PATH` loads a PEM file and **appends** it to Node's built-in `tls.rootCertificates`. Self-signed controller certificates can be trusted without replacing the public CA store, so the same process can still verify publicly issued TLS certificates.
