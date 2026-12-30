import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { SERVER_INSTRUCTIONS } from '../tools/catalog.js';
import { isExpectedUserError, looksLikeHtml, sanitizeErrorText } from '../utils/http-errors.js';
import { logger } from '../utils/logger.js';
import { runWithToolName } from '../utils/tool-context.js';

export const READ_ONLY_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
} as const;

export const SPEED_TEST_ANNOTATIONS = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
} as const;

export const WRITE_ANNOTATIONS = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
} as const;

export const DESTRUCTIVE_WRITE_ANNOTATIONS = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
} as const;

export const confirmField = z
    .boolean()
    .optional()
    .default(false)
    .describe(
        'false (default) is a dry-run: resolve the target, plan the request, and return the redacted method, path, and body without sending the write. true sends the write.'
    );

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
    const raw = error instanceof Error ? error.message : String(error);
    const message = looksLikeHtml(raw) ? sanitizeErrorText(raw, 'Omada request failed') : raw;
    return {
        isError: true,
        content: [{ type: 'text', text: message }],
    };
}

export function wrapToolHandler<Args>(name: string, handler: (args: Args) => Promise<CallToolResult>): (args: Args) => Promise<CallToolResult> {
    return async (args: Args): Promise<CallToolResult> => {
        return await runWithToolName(name, async () => {
            logger.info('Tool invoked', { tool: name });
            try {
                const result = await handler(args);
                logger.info('Tool completed', { tool: name });
                return result;
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                const safeMessage = looksLikeHtml(message) ? sanitizeErrorText(message, 'Omada request failed') : message;
                if (isExpectedUserError(safeMessage)) {
                    logger.info('Tool failed', {
                        tool: name,
                        error: safeMessage,
                    });
                } else {
                    logger.error('Tool failed', {
                        tool: name,
                        error: safeMessage,
                    });
                }
                return toToolError(error);
            }
        });
    };
}

export function createServer(): McpServer {
    return new McpServer(
        {
            name: 'tplink-omada-mcp',
            version: '1.1.1',
        },
        {
            instructions: SERVER_INSTRUCTIONS,
        }
    );
}

export function getServerInstructions(server: McpServer): string | undefined {
    return (server.server as unknown as { _instructions?: string })._instructions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
