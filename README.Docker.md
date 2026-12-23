# TP-Link Omada MCP server (Docker)

Unofficial Model Context Protocol server for TP-Link Omada Controller.

> **Unofficial / not affiliated with TP-Link.**

## Run

```bash
docker pull ghcr.io/migueltvms/tplink-omada-mcp:latest

docker run --rm -it --env-file .env ghcr.io/migueltvms/tplink-omada-mcp:latest
```

HTTP mode:

```bash
docker run --rm -p 3000:3000 \
  --env-file .env \
  -e MCP_SERVER_USE_HTTP=true \
  -e MCP_HTTP_AUTH_TOKEN=replace-with-a-long-random-token \
  -e MCP_HTTP_BIND_ADDR=0.0.0.0 \
  ghcr.io/migueltvms/tplink-omada-mcp:latest
```

See the main [README](https://github.com/MiguelTVMS/tplink-omada-mcp#readme) for tools, authentication, and configuration.

## Contributing

https://github.com/MiguelTVMS/tplink-omada-mcp
