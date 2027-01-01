# syntax=docker/dockerfile:1.7

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime

LABEL org.opencontainers.image.title="TP-Link Omada MCP Server"
LABEL org.opencontainers.image.description="Model Context Protocol server for TP-Link Omada Controller with opt-in write tools"
LABEL org.opencontainers.image.authors="João Miguel Tabosa Vaz Marques Silva <joao@miguel.ms>"
LABEL org.opencontainers.image.url="https://github.com/MiguelTVMS/tplink-omada-mcp"
LABEL org.opencontainers.image.source="https://github.com/MiguelTVMS/tplink-omada-mcp"
LABEL org.opencontainers.image.documentation="https://github.com/MiguelTVMS/tplink-omada-mcp#readme"
LABEL org.opencontainers.image.licenses="MIT"

WORKDIR /app
ENV NODE_ENV=production
ENV MCP_TRANSPORT=http
ENV MCP_REQUIRE_HTTP=true
ENV MCP_HTTP_HOST=0.0.0.0
ENV MCP_HTTP_BIND_ADDR=0.0.0.0
ENV MCP_HTTP_PORT=3000
ENV MCP_HTTP_HEALTHCHECK_PATH=/health

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.MCP_HTTP_PORT||3000)+(process.env.MCP_HTTP_HEALTHCHECK_PATH||'/health')).then((response)=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
