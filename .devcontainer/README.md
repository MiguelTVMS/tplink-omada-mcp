# Devcontainer usage

The repository ships with a devcontainer configuration for working on the Omada MCP server. The development container is based on the official Node.js 24 image.

## Getting started

1. Install the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers).
2. Open the repository in VS Code and run **Dev Containers: Reopen in Container**.
3. Once the container is running, npm dependencies are installed automatically.

Copy `.env.example` to `.env` and set `OMADA_BASE_URL`, `OMADA_OMADAC_ID`, and either `OMADA_API_KEY` or `OMADA_CLIENT_ID` / `OMADA_CLIENT_SECRET`.

Use `npm run dev` inside the container to launch the MCP server in watch mode. Port `3000` is forwarded for authenticated Streamable HTTP.

Never point the test suite at a live controller. Unit tests use mocked HTTP only.
