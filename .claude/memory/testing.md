# Testing

- Vitest, offline only, mocked HTTP
- Never contact a live Omada controller
- `npm run test:coverage` is mandatory
- Thresholds: 90% lines/statements/functions, 80% branches, per file
- Transport, auth, and request layers are included in coverage
