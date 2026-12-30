import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import type { EnvironmentConfig } from '../config.js';
import { toConnectionConfig } from '../config.js';
import { OmadaClient } from '../omadaClient/index.js';
import { registerAllTools } from '../tools/index.js';
import { logger } from '../utils/logger.js';

import { createServer } from './common.js';
import { SessionManager } from './sessions.js';

export interface StreamTransportState {
    transport: StreamableHTTPServerTransport;
    server: ReturnType<typeof createServer>;
    connected: boolean;
    closed: boolean;
    lastAccessed: number;
    close(): Promise<void>;
}

function respondWithJson(res: ServerResponse, statusCode: number, payload: unknown): void {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
}

export function isAuthorized(req: IncomingMessage, expectedToken: string | undefined): boolean {
    if (!expectedToken) {
        return false;
    }
    const header = req.headers.authorization;
    if (!header || Array.isArray(header) || !header.startsWith('Bearer ')) {
        return false;
    }
    const provided = header.slice('Bearer '.length);
    const expected = Buffer.from(expectedToken);
    const actual = Buffer.from(provided);
    if (expected.length !== actual.length) {
        return false;
    }
    return timingSafeEqual(expected, actual);
}

async function connectSession(state: StreamTransportState): Promise<void> {
    if (state.connected || state.closed) {
        return;
    }
    await state.server.connect(state.transport);
    state.connected = true;
}

async function closeTransport(state: StreamTransportState): Promise<void> {
    if (state.closed) {
        return;
    }
    state.closed = true;
    state.connected = false;
    try {
        await state.server.close();
    } catch (error) {
        logger.error('Failed to close Streamable HTTP server', { error: error instanceof Error ? error.message : String(error) });
    }
    try {
        await state.transport.close();
    } catch (error) {
        logger.error('Failed to close Streamable HTTP transport', { error: error instanceof Error ? error.message : String(error) });
    }
}

function getSessionIdFromHeaders(req: IncomingMessage): string | undefined {
    const header = req.headers['mcp-session-id'];
    if (Array.isArray(header)) {
        return header[0];
    }
    return header;
}

export function createSessionManager(config: EnvironmentConfig): SessionManager<StreamTransportState> {
    return new SessionManager<StreamTransportState>(config.httpMaxSessions, config.httpSessionIdleTimeoutMs);
}

export function createStreamTransport(
    client: OmadaClient,
    config: EnvironmentConfig,
    sessions: SessionManager<StreamTransportState>
): StreamTransportState {
    const mcpServer = createServer();
    registerAllTools(mcpServer, client, config.toolsets, config.toolsetMaxTier, config.enableWrites);

    const state: StreamTransportState = {
        transport: undefined as unknown as StreamableHTTPServerTransport,
        server: mcpServer,
        connected: false,
        closed: false,
        lastAccessed: Date.now(),
        close: async () => undefined,
    };

    const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        allowedOrigins: config.httpAllowedOrigins.includes('*') ? undefined : config.httpAllowedOrigins,
        enableDnsRebindingProtection: !config.httpAllowedOrigins.includes('*'),
        onsessioninitialized: (sessionId: string) => {
            void sessions.add(sessionId, state);
            logger.info('Session initialized', { sessionId });
        },
        onsessionclosed: (sessionId: string) => {
            void sessions.remove(sessionId);
            logger.info('Session closed', { sessionId });
        },
    });

    transport.onerror = (error: Error) => {
        logger.error('Streamable HTTP transport error', { message: error.message });
    };

    state.transport = transport;
    state.close = async () => {
        await closeTransport(state);
    };
    return state;
}

export async function handleStreamRequest(
    config: EnvironmentConfig,
    req: IncomingMessage,
    res: ServerResponse,
    parsedBody: unknown,
    sessions: SessionManager<StreamTransportState>
): Promise<void> {
    if (!isAuthorized(req, config.httpAuthToken)) {
        respondWithJson(res, 401, { error: 'Unauthorized' });
        return;
    }

    const headerSessionId = getSessionIdFromHeaders(req);
    let state = headerSessionId ? sessions.get(headerSessionId) : undefined;

    if (headerSessionId && !state) {
        respondWithJson(res, 404, { error: 'Stream session not found', jsonrpc: '2.0', id: null });
        return;
    }

    if (!state) {
        const client = new OmadaClient(toConnectionConfig(config));
        state = createStreamTransport(client, config, sessions);
    }
    await connectSession(state);

    if (headerSessionId) {
        sessions.touch(headerSessionId);
    }
    state.lastAccessed = Date.now();

    req.on('close', () => {
        if (headerSessionId) {
            sessions.touch(headerSessionId);
        }
    });

    await state.transport.handleRequest(req, res, parsedBody);
}

export async function closeAllStreamSessions(sessions: SessionManager<StreamTransportState>): Promise<void> {
    await sessions.closeAll();
}
