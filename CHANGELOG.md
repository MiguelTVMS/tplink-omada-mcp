# Changelog

All notable changes to this project are documented in this file.

## [Unreleased]

### Fixed

- The release workflow retries MCP Registry publishing for up to 20 minutes while a new npm version becomes available, with a 30-minute job timeout.
- `server.json`, the Docker Hub short description, and the Docker image description now mention opt-in write tools. `server.json` lists `OMADA_ENABLE_WRITES` as an optional variable that defaults to `false`.

### Added

- Tier 3 write tools: `omada_create_site`, `omada_update_site`, `omada_reboot_device`, `omada_adopt_device`, `omada_block_client`, `omada_update_ssid`, `omada_create_lan`, and `omada_create_port_forward`.
- Tier 4 tools: pending-device view on `omada_list_devices`, `omada_unblock_client`, `omada_create_dhcp_reservation`, `omada_delete_dhcp_reservation`, `omada_delete_lan`, and `omada_delete_port_forward`.
- Request-layer `delete()` with the same auth, retry, permission, and coverage rules as the other methods.

### Fixed

- `omada_unblock_client` resolves blocked clients by exact name or MAC from the active and known-client lists, and does not fall through to a different online client. A blank name is rejected instead of matching unnamed clients.
- Integration cleanup restores the seeded SSID by ID, or by either the original or throwaway name. If the ID restore fails, cleanup falls through to those name targets.

## [1.2.0] - 2026-12-30

### Added

- Tier 3 write foundation from #119: `put()` and `patch()` on the request layer, `OMADA_ENABLE_WRITES` default `false`, confirm/dry-run helpers, and secret redaction. This release does not include the eight planned write tools. Writes stay off unless `OMADA_ENABLE_WRITES=true`. With writes disabled, `tools/list` remains the current Tier 1 and Tier 2 surface.
- Opt-in `npm run test:integration` harness that runs against a seeded Docker Omada Software Controller.

## [1.1.1] - 2026-12-28

### Fixed

- `omada_wan_speed_test` keeps polling while the controller reports status `4`, and fills an empty live result from speed-test history so download, upload, and latency are returned.

### Changed

- npm package description and keywords now name Claude Code, Codex, Cursor, Grok Bot, and related Omada MCP search terms.
- Logo `aria-label` is `TP-Link Omada MCP`.
