import type { IncomingMessage, ServerResponse } from 'node:http';

import { describe, expect, it, vi } from 'vitest';

import type { EnvironmentConfig } from '../../src/config.js';
import { SessionManager } from '../../src/server/sessions.js';
import {
    closeAllStreamSessions,
    createSessionManager,
    createStreamTransport,
    handleStreamRequest,
    isAuthorized,
    type StreamTransportState,
} from '../../src/server/stream.js';

vi.mock('../../src/omadaClient/index.js', () => ({
    OmadaClient: vi.fn(function MockOmadaClient() {
        return {};
    }),
}));

vi.mock('../../src/tools/index.js', () => ({
    registerAllTools: vi.fn(),
}));

vi.mock('../../src/server/common.js', () => ({
    createServer: vi.fn(() => ({
        connect: vi.fn(async () => undefined),
        close: vi.fn(async () => undefined),
    })),
}));

vi.mock('@modelcontextprotocol/sdk/server/streamableHttp.js', () => ({
    StreamableHTTPServerTransport: vi.fn(function (
        this: { handleRequest: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; onerror: unknown },
        options: {
            sessionIdGenerator?: () => string;
            onsessioninitialized?: (sessionId: string) => void;
            onsessionclosed?: (sessionId: string) => void;
        }
    ) {
        this.handleRequest = vi.fn(() => {
            options.sessionIdGenerator?.();
            options.onsessioninitialized?.('sess-1');
        });
        this.close = vi.fn(() => {
            options.onsessionclosed?.('sess-1');
        });
        this.onerror = undefined;
    }),
}));

const config = {
    httpAuthToken: 'token',
    httpAllowedOrigins: ['localhost'],
    httpMaxSessions: 2,
    httpSessionIdleTimeoutMs: 1000,
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
} as EnvironmentConfig;

function mockRes() {
    const res = {
        statusCode: 200,
        body: '',
        writeHead: vi.fn((status: number) => {
            res.statusCode = status;
        }),
        end: vi.fn((payload?: string) => {
            res.body = payload ?? '';
        }),
        headersSent: false,
    };
    return res as unknown as ServerResponse & { statusCode: number; body: string };
}

describe('stream transport', () => {
    it('rejects missing bearer tokens and unknown sessions', async () => {
        expect(isAuthorized({ headers: {} } as IncomingMessage, 'token')).toBe(false);
        expect(isAuthorized({ headers: { authorization: 'Bearer token' } } as IncomingMessage, 'token')).toBe(true);
        expect(isAuthorized({ headers: { authorization: 'Bearer nope!' } } as IncomingMessage, 'token')).toBe(false);
        expect(isAuthorized({ headers: { authorization: 'Bearer tokez' } } as IncomingMessage, 'token')).toBe(false);

        const sessions = createSessionManager(config);
        const res = mockRes();
        await handleStreamRequest(config, { headers: {} } as IncomingMessage, res, {}, sessions);
        expect(res.statusCode).toBe(401);

        const missing = mockRes();
        await handleStreamRequest(
            config,
            { headers: { authorization: 'Bearer token', 'mcp-session-id': 'missing' }, on: vi.fn() } as unknown as IncomingMessage,
            missing,
            {},
            sessions
        );
        expect(missing.statusCode).toBe(404);
        await sessions.closeAll();
    });

    it('creates a session for authorized initialize requests', async () => {
        const sessions = new SessionManager<StreamTransportState>(4, 1000);
        const res = mockRes();
        const req = {
            headers: { authorization: 'Bearer token' },
            on: vi.fn(),
        } as unknown as IncomingMessage;
        await handleStreamRequest(config, req, res, { method: 'initialize' }, sessions);
        expect(sessions.size).toBe(1);
        const state = sessions.get('sess-1');
        await state?.close();
        await state?.close();
        await closeAllStreamSessions(sessions);
        await handleStreamRequest(
            config,
            {
                headers: { authorization: 'Bearer token' },
                on: (_event: string, handler: () => void) => handler(),
            } as unknown as IncomingMessage,
            mockRes(),
            {},
            sessions
        );
    });

    it('covers connected session reuse, array session headers, and wildcard origins', async () => {
        const sessions = new SessionManager<StreamTransportState>(4, 1000);
        const state = createStreamTransport({} as never, { ...config, httpAllowedOrigins: ['*'] }, sessions);
        await handleStreamRequest(
            { ...config, httpAllowedOrigins: ['*'] },
            { headers: { authorization: 'Bearer token' }, on: vi.fn() } as unknown as IncomingMessage,
            mockRes(),
            {},
            sessions
        );
        const live = sessions.get('sess-1') ?? state;
        await handleStreamRequest(
            config,
            {
                headers: { authorization: 'Bearer token', 'mcp-session-id': ['sess-1'] },
                on: (_event: string, handler: () => void) => handler(),
            } as unknown as IncomingMessage,
            mockRes(),
            {},
            sessions
        );
        await live.close();
        await live.close();
        await sessions.closeAll();
    });
});
