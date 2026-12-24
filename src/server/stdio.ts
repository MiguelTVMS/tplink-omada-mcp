import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import type { OmadaClient } from '../omadaClient/index.js';
import { registerAllTools } from '../tools/index.js';
import type { ToolsetDomain } from '../tools/toolsets.js';
import { logger } from '../utils/logger.js';

import { createServer } from './common.js';

export async function startStdioServer(client: OmadaClient, toolsets?: readonly ToolsetDomain[], maxTier: 1 | 2 = 2): Promise<void> {
    logger.info('Starting stdio server');
    const server = createServer();
    registerAllTools(server, client, toolsets, maxTier);
    const transport = new StdioServerTransport();
    await server.connect(transport);
    logger.info('Stdio server connected');
}
