# Coding Patterns & Conventions

- Env vars only in `src/env.ts` and `src/config.ts`
- No `any`
- Logger only via `src/utils/logger.ts`
- Verify every Omada endpoint against official 6.5.0 `llms.txt` / per-operation JSON
- Tools are intent-driven, read-only, annotated, and return `outputSchema`
- Resolve site/device/client by name, IP, or MAC
