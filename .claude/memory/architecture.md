# Architecture

## Entry Points

- `src/index.ts` — startup; picks stdio or HTTP based on env vars
- `src/config.ts` — all env var loading + Zod 4 validation
- `src/env.ts` — dotenv loading

## Source Tree

```
src/
  config.ts
  env.ts
  index.ts
  types.ts
  omadaClient/
    index.ts      # intent-level client
    auth.ts       # API key + OAuth2 client credentials
    http.ts       # fetch + TLS/custom CA
    request.ts    # api-version, auth retry, -7132 backoff
  server/
    common.ts
    stdio.ts
    http.ts
    stream.ts
    sessions.ts   # max sessions + idle TTL eviction
  tools/index.ts  # 12 read-only intent tools
  tools/catalog.ts
  tools/toolsets.ts
  utils/
    config-validations.ts
    identifiers.ts
    logger.ts
```

## Auth

- Static API Key: `Authorization: Bearer AK-...`
- Client credentials: `/openapi/authorize/token`, then `Authorization: AccessToken=...`

## MSP

- Site listing: `GET /openapi/v1/msp/{mspId}/sites` (`getSiteList_1`)
- Site-scoped calls use the site `customerId` as `omadacId`
