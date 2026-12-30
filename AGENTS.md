# TP-Link Omada MCP Server - Developer Instructions

## Repository Purpose

This project implements an unofficial Model Context Protocol (MCP) server for TP-Link Omada Controller. It exposes a compact, intent-driven home, homelab, and enterprise tool set over stdio and authenticated Streamable HTTP. Tier 1 tools are read-only. Tier 2 adds enterprise reads, health and report-screen reads, and the approved WAN speed-test start action. Tier 3 and Tier 4 write tools stay omitted from `tools/list` until `OMADA_ENABLE_WRITES=true`. `omada_list_devices` can list pending devices without that flag. The write foundation shipped in 1.2.0. The package version stays 1.2.0 until a later release.

This project is not affiliated with TP-Link.

## Tooling and Runtime

- Node.js 24 LTS
- TypeScript 5.9 with `module`/`moduleResolution` set to `NodeNext`
- Zod 4 for configuration and tool schemas
- Biome 2.x for linting and formatting
- Vitest for offline unit tests

## Environment Variables

Reference `.env.example`. Primary variables:

### Omada Client Configuration

- `OMADA_BASE_URL` (required)
- `OMADA_OMADAC_ID` (required) — controller/customer Omada ID
- `OMADA_MSP_ID` (optional) — MSP ID for MSP-mode controllers
- `OMADA_API_KEY` (optional) — static API key (`AK-...`), recommended on 6.4+
- `OMADA_CLIENT_ID` / `OMADA_CLIENT_SECRET` — required when no API key is set
- `OMADA_SITE_ID` (optional)
- `OMADA_STRICT_SSL` (default: `true`)
- `OMADA_CA_CERT_PATH` (optional) — custom CA for self-signed controllers; appended to Node `tls.rootCertificates`
- `OMADA_TIMEOUT` (default: `30000`)
- `OMADA_TOOLSETS` (optional) — comma-separated domains aligned with `docs/capability-map.md`: `sites`, `devices`, `clients`, `wifi`, `network`, `wan`, `events`, `troubleshoot`, `security`, `vpn`, `msp`, `health`, `reports`, plus presets `all` (default), `enterprise`, and `home` (Tier 1 only unless writes are enabled)
- `OMADA_ENABLE_WRITES` (default: `false`) — when false, Tier 3 and Tier 4 write tools are omitted from `tools/list`. When true, a write tool registers only if its domain is already enabled. `home` plus writes enabled may register home-domain writes. The pending-device view on `omada_list_devices` is a read and does not require this flag. `omada_wan_speed_test` stays a Tier 2 action and does not require this flag

### MCP Server Configuration

- `MCP_SERVER_LOG_LEVEL` (default: `info`)
- `MCP_SERVER_LOG_FORMAT` (default: `plain`)
- `MCP_TRANSPORT` (`stdio` default, or `http`)
- `MCP_SERVER_USE_HTTP` (default: `false`; legacy alias for HTTP mode)
- `MCP_REQUIRE_HTTP` (default: `false`; container images set this so stdio is rejected)
- `MCP_HTTP_AUTH_TOKEN` (required when HTTP is enabled)
- `MCP_HTTP_PORT` (default: `3000`)
- `MCP_HTTP_BIND_ADDR` / `MCP_HTTP_HOST` (default: `127.0.0.1`)
- `MCP_HTTP_PATH` (default: `/mcp`)
- `MCP_HTTP_ENABLE_HEALTHCHECK` (default: `true`)
- `MCP_HTTP_HEALTHCHECK_PATH` (default: `/health`; `/healthz` remains accepted)
- `MCP_HTTP_ALLOW_CORS` (default: `false`)
- `MCP_HTTP_ALLOWED_ORIGINS` (default: `127.0.0.1,localhost`)
- `MCP_HTTP_MAX_SESSIONS` (default: `32`)
- `MCP_HTTP_SESSION_IDLE_TIMEOUT_MS` (default: `1800000`)

## Code Structure

- `src/index.ts` — startup
- `src/env.ts` — dotenv loading
- `src/config.ts` — Zod-validated configuration
- `src/omadaClient/` — HTTP, auth, request, and intent-level client methods
- `src/server/` — stdio and authenticated Streamable HTTP
- `src/tools/index.ts` — Tier 1 and Tier 2 intent tools
- `src/tools/write-tools.ts` — Tier 3 and Tier 4 write tools
- `src/tools/writes.ts` — confirm/dry-run helper and secret redaction for write tools
- `src/tools/catalog.ts` — tool names, descriptions, capability paths, and MCP instructions
- `src/tools/toolsets.ts` — `OMADA_TOOLSETS` parsing and presets
- `docs/capability-map.md` — paired ASCII access tree and tool-to-API tree
- `docs/known-behaviors.md` — controller-version and endpoint notes
- `src/utils/logger.ts` — central logger
- `tests/` — offline tests with mocked HTTP
- `tests/integration/` — opt-in Docker Omada controller harness

## Testing

- Use Vitest. All unit tests (`npm test`, `npm run test:coverage`) must be 100% offline with mocked HTTP.
- **Never contact `omada.miguel.ms` or any live Omada controller or home network device.**
- The only exception is the opt-in integration harness in `tests/integration/` (`npm run test:integration`), which runs against an isolated, throwaway Docker Omada Software Controller. Integration tests use the `*.integration.ts` suffix and must never be picked up by the unit suite or added to the per-PR CI job.
- The harness may only talk to `https://127.0.0.1:8043` on a bridge network, with Cloud Access off. Never use host networking, and never load `.env` or home controller credentials or data into it. Seed it with `tests/integration/seed.ts` using generated throwaway credentials. Do not commit controller databases, backups, keystores, or API keys.
- Pin the harness image to a full stable `mbentley/omada-controller` version in `tests/integration/VERSION`. Never use `latest`. `.github/workflows/omada-controller-update.yml` proposes bumps as pull requests; do not auto-merge them.
- Run `npm run test:coverage`. Thresholds are 90% lines/statements/functions/branches, including HTTP transport, auth, and request layers.
- Keep `docs/capability-map.md` aligned with the registered tools. `tests/capability-map.test.ts` fails if a tool or implemented capability drifts.
- Coverage exclusions for `omadaClient/index.ts`, `server/http.ts`, `server/stream.ts`, and `omadaClient/request.ts` are not allowed.

## API Validation Before Implementation (MANDATORY)

Before implementing any Omada call:

1. Verify the endpoint in the official docs:
    - https://omada-northbound-docs.tplinkcloud.com/llms.txt
    - https://omada-northbound-docs.tplinkcloud.com/models/software/6.5.0/network/llms.txt
    - Per-endpoint JSON: `https://omada-northbound-docs.tplinkcloud.com/api/documents/by-doc/doc_oc_software_network_6.5.0/operations/{operationId}.json`
2. Prefer `/openapi/v1/...` plus the documented `api-version` header over legacy `/openapi/v2/` paths.
3. Never guess routes or parameter names.
4. Update `docs/capability-map.md` whenever any tool, capability, or Omada endpoint is added, changed, or removed. The drift-check test compares that file with the live registered MCP tool catalog.

## AI Instruction Files

`AGENTS.md` is the canonical source of truth. These files must remain intact:

- `AGENTS.md` — regular file with the full instructions
- `CLAUDE.md` — symlink to `AGENTS.md`
- `.github/copilot-instructions.md` — symlink to `../AGENTS.md`
- `.github/AGENTS.md` — symlink to `../AGENTS.md`

If they are lost, run `npm run symlinks:fix`. Verify with `npm run symlinks:check`.

## Development Workflow

- `npm install`
- `npm run check`
- `npm run build`
- `npm run test:coverage`
- `npm audit` and `npm audit --omit=dev` must both report 0 vulnerabilities
- `npm run inspector` launches `@modelcontextprotocol/inspector@latest` through `npx`; do not add the inspector as a project dependency

## GitFlow

- `main` — production only. Never commit directly.
- `develop` — integration branch. Never commit directly.
- Feature/fix PRs target `develop`.

## Additional Guidelines

- Keep secrets out of the repo; only commit `.env.example`.
- Load env only in `src/env.ts` and `src/config.ts`. Do not read `process.env` elsewhere.
- Do not use TypeScript `any`.
- Use `src/utils/logger.ts`. Never log secrets, keys, tokens, or raw tool arguments at info level.
- Every tool must provide `outputSchema` and `structuredContent`. Read-only tools set `readOnlyHint: true`, `destructiveHint: false`, and `idempotentHint: true`. `omada_wan_speed_test` is an action: `readOnlyHint: false`, `destructiveHint: false`, and `idempotentHint: false`. Write tools use `WRITE_ANNOTATIONS` or `DESTRUCTIVE_WRITE_ANNOTATIONS` from `src/server/common.ts`. Every write tool takes `confirm` default `false`. `confirm: false` is a dry-run: resolve the target, build the request, redact secrets, and return the planned method, path, and body without sending the write. `confirm: true` sends the write. Passwords are tool arguments and must be redacted from results, logs, and dry-run bodies.
- Live Omada controller access is allowed only during development on the development machine. Never contact `omada.miguel.ms` or use those credentials from CI, GitHub Actions, scheduled jobs, or tests. Approved live writes are the Tier 3 leaves (`sites/create`, `sites/update`, `devices/reboot`, `devices/adopt`, `clients/block`, `wifi/ssid-update`, `network/lan-create`, `wan/port-forward-create`), the Tier 4 writes (`clients/unblock`, `network/dhcp-reservation-create`, `network/dhcp-reservation-delete`, `network/lan-delete`, `wan/port-forward-delete`), and the existing WAN speed-test start. `omada_unblock_client` is approved. Live write tests stay on the isolated Docker controller in `tests/integration/`. Never delete the seeded site, the seeded SSID, or the default LAN. Integration tests stay local-only and out of per-PR CI, `npm test`, and `npm run test:coverage`. Keep the three rate-limit write tools deferred.
- Streamable HTTP sessions must stay bounded: max session cap, idle TTL eviction, and cleanup on close.
- Keep `README.md` and `README.Docker.md` aligned with the current env vars, tools, and HTTP-only container behavior.
