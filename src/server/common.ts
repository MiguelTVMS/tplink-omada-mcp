import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { logger } from '../utils/logger.js';

export const READ_ONLY_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
} as const;

export const siteField = z
    .string()
    .min(1)
    .optional()
    .describe('Site name or ID. Defaults to OMADA_SITE_ID, or to the only site when the controller has a single site.');

export const detailField = z
    .enum(['summary', 'full'])
    .optional()
    .default('summary')
    .describe('summary returns compact fields; full returns the controller payload.');

export function toToolResult(value: unknown): CallToolResult {
    return {
        content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        structuredContent: isRecord(value) ? value : { result: value },
    };
}

export function toToolError(error: unknown): CallToolResult {
    const message = error instanceof Error ? error.message : String(error);
    return {
        isError: true,
        content: [{ type: 'text', text: message }],
    };
}

export function wrapToolHandler<Args>(name: string, handler: (args: Args) => Promise<CallToolResult>): (args: Args) => Promise<CallToolResult> {
    return async (args: Args): Promise<CallToolResult> => {
        logger.info('Tool invoked', { tool: name });
        try {
            const result = await handler(args);
            logger.info('Tool completed', { tool: name });
            return result;
        } catch (error) {
            logger.error('Tool failed', {
                tool: name,
                error: error instanceof Error ? error.message : String(error),
            });
            return toToolError(error);
        }
    };
}

export function createServer(): McpServer {
    return new McpServer({
        name: 'tplink-omada-mcp',
        version: '1.0.0',
    });
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
