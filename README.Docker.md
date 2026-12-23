# TP-Link Omada MCP server (Docker)

Unofficial Model Context Protocol server for TP-Link Omada Controller.

> **Unofficial / not affiliated with TP-Link.**

The container image is **HTTP-only**. It defaults to `MCP_TRANSPORT=http`, binds `0.0.0.0:3000`, and rejects stdio. `MCP_HTTP_AUTH_TOKEN` is required.

## Run

```bash
docker pull ghcr.io/migueltvms/tplink-omada-mcp:latest

docker run --rm -p 3000:3000 \
  --env-file .env \
  -e MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
  ghcr.io/migueltvms/tplink-omada-mcp:latest
```

Send `Authorization: Bearer <MCP_HTTP_AUTH_TOKEN>` to `http://localhost:3000/mcp`. The unauthenticated health endpoint is `http://localhost:3000/health`.

Local desktop clients should use `npx -y tplink-omada-mcp` over stdio instead of this image.

See the main [README](https://github.com/MiguelTVMS/tplink-omada-mcp#readme) for tools, authentication, and configuration.

Omada Controller **6.3+** is required for Client Credentials. Static API Keys require **6.4+**. Set `OMADA_CA_CERT_PATH` for a self-signed controller CA; the certificate is appended to the container trust store roots.

## Contributing

https://github.com/MiguelTVMS/tplink-omada-mcp
