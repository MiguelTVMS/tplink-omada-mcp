# Changelog

All notable changes to this project are documented in this file.

## [Unreleased]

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
