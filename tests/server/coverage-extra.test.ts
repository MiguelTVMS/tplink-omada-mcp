import type { IncomingMessage, ServerResponse } from 'node:http';

import { describe, expect, it, vi } from 'vitest';

import type { EnvironmentConfig } from '../../src/config.js';
import { applyCors, getRequestUrl, sendJson } from '../../src/server/http.js';
import { SessionManager } from '../../src/server/sessions.js';
import { handleStreamRequest, isAuthorized, type StreamTransportState } from '../../src/server/stream.js';

vi.mock('../../src/omadaClient/index.js', () => ({
    OmadaClient: vi.fn(function MockOmadaClient() {
        return {};
    }),
}));
vi.mock('../../src/tools/index.js', () => ({ registerAllTools: vi.fn() }));
vi.mock('../../src/server/common.js', () => ({
    createServer: vi.fn(() => ({
        connect: vi.fn(async () => undefined),
        close: vi.fn(() => {
            throw new Error('close failed');
        }),
    })),
}));
vi.mock('@modelcontextprotocol/sdk/server/streamableHttp.js', () => ({
    StreamableHTTPServerTransport: vi.fn(function (
        this: { handleRequest: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; onerror?: (error: Error) => void },
        options: { onsessioninitialized?: (sessionId: string) => void; onsessionclosed?: (sessionId: string) => void }
    ) {
        this.handleRequest = vi.fn(() => {
            options.onsessioninitialized?.('sess-1');
            this.onerror?.(new Error('transport'));
        });
        options.sessionIdGenerator?.();
        this.close = vi.fn(() => {
            throw new Error('transport close failed');
        });
    }),
}));

const config = {
    httpPort: 0,
    httpBindAddr: '127.0.0.1',
    httpPath: 'mcp',
    httpEnableHealthcheck: false,
    httpHealthcheckPath: '/healthz',
    httpAllowCors: false,
    httpAllowedOrigins: ['*'],
    httpAuthToken: 'token',
    httpMaxSessions: 4,
    httpSessionIdleTimeoutMs: 1000,
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'api-key',
    apiKey: 'AK-abc',
    strictSsl: true,
    requestTimeout: 1000,
} as EnvironmentConfig;

describe('server coverage extras', () => {
    it('covers URL parsing, CORS helpers, and stream session reuse', async () => {
        expect(getRequestUrl({} as IncomingMessage, 3000)).toBeUndefined();
        expect(getRequestUrl({ url: 'http://[', headers: {} } as IncomingMessage, 3000)).toBeUndefined();
        const res = {
            writeHead: vi.fn(),
            end: vi.fn(),
            setHeader: vi.fn(),
        } as unknown as ServerResponse;
        sendJson(res, 200, { ok: true });
        expect(applyCors({ headers: {} } as IncomingMessage, res, { ...config, httpAllowCors: true })).toBe(true);
        expect(isAuthorized({ headers: { authorization: ['Bearer token'] } } as unknown as IncomingMessage, 'token')).toBe(false);
        expect(isAuthorized({ headers: { authorization: 'Bearer token' } } as IncomingMessage, undefined)).toBe(false);

        const sessions = new SessionManager<StreamTransportState>(4, 1000);
        const response = {
            statusCode: 200,
            writeHead: vi.fn(),
            end: vi.fn(),
        } as unknown as ServerResponse;
        await handleStreamRequest(
            { ...config, httpAllowedOrigins: ['localhost'] },
            { headers: { authorization: 'Bearer token' }, on: vi.fn() } as unknown as IncomingMessage,
            response,
            {},
            sessions
        );
        await handleStreamRequest(
            { ...config, httpAllowedOrigins: ['localhost'] },
            { headers: { authorization: 'Bearer token', 'mcp-session-id': ['sess-1'] }, on: vi.fn() } as unknown as IncomingMessage,
            response,
            {},
            sessions
        );
        await sessions.closeAll();
    });

    it('covers CORS helper branches', () => {
        const res = {
            writeHead: vi.fn(),
            end: vi.fn(),
            setHeader: vi.fn(),
        } as unknown as ServerResponse;
        expect(
            applyCors({ headers: { origin: 'http://localhost' } } as IncomingMessage, res, {
                ...config,
                httpAllowCors: true,
                httpAllowedOrigins: ['*'],
            })
        ).toBe(true);
        expect(getRequestUrl({ url: '/mcp', headers: {} } as IncomingMessage, 3000)?.pathname).toBe('/mcp');
    });
});
