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
- Tier 2 reads prefer Omada Software Controller 6.5 Open API paths. When a 6.3 path exists, health, incident, and report tools fall back to that path. When a newer path is absent and no 6.3 equivalent exists, the tool returns a structured warning. That is an unsupported-version condition, not a product bug.
- `omada_health` reads site, Wi-Fi, and client health timelines with required `start` and `end` millisecond timestamps. The default window is the last 24 hours. Client health detail prefers `GET /openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail` with `api-version: v2`, then falls back to the 6.3 path `GET /openapi/v2/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail`. Batch AP, switch, and gateway health detail POSTs and client `last-health` exist on 6.5. On 6.3, site device health falls back to the per-device health detail GETs, and a missing `last-health` path is a warning. Switch ranking prefers `POST .../health/switches/ranking-cards` and falls back to 6.3 `POST .../health/switches/rankingCards`.
- `omada_incidents` is read-only. Incident list, device/client incident list, and health incidents prefer the 6.5 calls that send `api-version: v2`, then fall back to the same paths without that header for 6.3. Ranking cards require an `anomalyCode` from the caller or from overview statistics. Incident status changes and deletes are out of scope.
- `omada_reports` reads report tabs and card data only. Tab listing prefers `GET .../report/all-tabs`. Omada 6.3 does not list that path; a home 6.3 controller can still answer it with HTTP 200, `errorCode` 0, and `result` null. A successful empty or otherwise unusable tab listing falls through to 6.3 `GET .../report/allTabs`. A real tab list from `all-tabs` is used as-is. Card queries use `POST .../report/cards` with `start` and `end` in seconds. Millisecond timestamps are rejected with error `-1001`. Report generation, PDF export, email, and tab create/update/delete are out of scope.
- VPN list endpoints require the documented `api-version: v2` header. Deprecated `/openapi/v2/` VPN paths are not used.
- `omada_wan_speed_test` starts a gateway WAN speed test with `POST /openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTest`, which is the path documented for Omada Software Controller 6.3. If that start fails, the tool falls back to the 6.5 path `POST .../gateways/{gatewayMac}/speed-test`. `POST .../speed-test` is not listed on the 6.3 network index. The start call needs WAN port UUIDs from `GET .../gateways/{gatewayMac}/internet` (`portUuids` and related documented port ID fields) and virtual WAN IDs from `GET .../setting/available-virtual-wans` when virtual WAN is supported. The latest result is read with `GET .../speedTestResult`, then `GET .../speed-test-result` if the 6.3 result path fails. Status `2` means the test is in progress. The tool defaults `wait` to true and polls that result inside the start call.
- A started speed test uses WAN bandwidth while it runs. It does not change controller configuration.
- Omada hardware speed tests typically report about **1 Gbit/s**, even on a faster internet line such as a 10 Gbit/s symmetric service. That hardware limit is expected and is not treated as a failed or incorrect measurement.
- Live controller access, including an approved WAN speed-test start, is limited to development on the development machine. CI, GitHub Actions, and automated tests stay offline with mocked HTTP and never contact `omada.miguel.ms` or any live Omada controller.

## Custom CA certificates

`OMADA_CA_CERT_PATH` loads a PEM file and **appends** it to Node's built-in `tls.rootCertificates`. Self-signed controller certificates can be trusted without replacing the public CA store, so the same process can still verify publicly issued TLS certificates.
