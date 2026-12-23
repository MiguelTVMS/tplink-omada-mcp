# Dev Workflow

```bash
npm install
npm run check
npm run build
npm run test:coverage
npm audit
npm audit --omit=dev
```

GitFlow: feature branches from `develop`, PRs target `develop`. Never push to `main` or `develop`.
