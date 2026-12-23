# Known behaviors

## Supported controller versions

| Auth mode                                                             | Minimum controller        |
| --------------------------------------------------------------------- | ------------------------- |
| OAuth2 Client Credentials (`OMADA_CLIENT_ID` / `OMADA_CLIENT_SECRET`) | Omada Controller **6.3+** |
| Static API Key (`OMADA_API_KEY=AK-...`)                               | Omada Controller **6.4+** |

Omada 6.3 predates Static API Key support. If an `AK-` key is used against a 6.3 controller, the API commonly returns error `-44112` (`The access token has expired...`). The server adds a hint that Static API Keys require 6.4+ and that the key should be verified.

## Version-dependent endpoints

- `GET /sites/{siteId}/wireless-network/ssids` is not available on every 6.3 controller. `omada_wifi` lists WLAN groups with `GET /sites/{siteId}/wireless-network/wlans`, then reads SSIDs from `GET /sites/{siteId}/wireless-network/wlans/{wlanId}/ssids`.
- Client events are read from `GET /sites/{siteId}/logs/events` with `filters.module=Client`, `filters.timeStart`, and `filters.timeEnd`. `/logs/clients` is not used.
- Gateway `speed-test-result` is unavailable on Omada 6.3. Optional sub-fetches that fail are omitted (`null`) and reported in the tool `warnings` array as `{ source, message }`. Raw HTML and raw controller error objects are never returned in successful tool results.

## Custom CA certificates

`OMADA_CA_CERT_PATH` loads a PEM file and **appends** it to Node's built-in `tls.rootCertificates`. Self-signed controller certificates can be trusted without replacing the public CA store, so the same process can still verify publicly issued TLS certificates.
