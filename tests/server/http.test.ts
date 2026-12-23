import { connect } from 'node:net';

import { describe, expect, it, vi } from 'vitest';

import type { EnvironmentConfig } from '../../src/config.js';

vi.mock('../../src/server/stream.js', async () => {
    const actual = await vi.importActual<typeof import('../../src/server/stream.js')>('../../src/server/stream.js');
    return {
        ...actual,
        handleStreamRequest: vi.fn((_config, _req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
        }),
    };
});

import { startHttpServer } from '../../src/server/http.js';

const config = {
    httpPort: 0,
    httpBindAddr: '127.0.0.1',
    httpPath: '/mcp',
    httpEnableHealthcheck: true,
    httpHealthcheckPath: '/health',
    httpAllowCors: true,
    httpAllowedOrigins: ['localhost', '127.0.0.1'],
    httpAuthToken: 'token',
    httpMaxSessions: 4,
    httpSessionIdleTimeoutMs: 1000,
} as EnvironmentConfig;

async function listen(serverConfig: EnvironmentConfig = config): Promise<{ port: number; close: () => Promise<void> }> {
    const server = await startHttpServer({ ...serverConfig, httpPort: 0 });
    const address = server.address();
    if (!address || typeof address === 'string') {
        throw new Error('expected TCP address');
    }
    return {
        port: address.port,
        close: async () =>
            await new Promise<void>((resolve) => {
                server.close(() => resolve());
            }).catch(() => undefined),
    };
}

describe('HTTP server', () => {
    it('serves health, rejects unauthorized MCP calls, and accepts authorized requests', async () => {
        const server = await listen();
        try {
            const health = await fetch(`http://127.0.0.1:${server.port}/health`);
            expect(health.status).toBe(200);
            const legacyHealth = await fetch(`http://127.0.0.1:${server.port}/healthz`);
            expect(legacyHealth.status).toBe(200);

            const unauthorized = await fetch(`http://127.0.0.1:${server.port}/mcp`, { method: 'POST', body: '{}' });
            expect(unauthorized.status).toBe(401);

            const authorized = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'POST',
                headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json', Origin: 'http://localhost' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
            });
            expect(authorized.status).toBe(200);

            const missing = await fetch(`http://127.0.0.1:${server.port}/nope`);
            expect(missing.status).toBe(404);

            const preflight = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'OPTIONS',
                headers: { Origin: 'http://localhost' },
            });
            expect(preflight.status).toBe(204);

            const badOrigin = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'POST',
                headers: { Authorization: 'Bearer token', Origin: 'http://evil.example', 'Content-Type': 'application/json' },
                body: '{}',
            });
            expect(badOrigin.status).toBe(403);

            const badJson = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'POST',
                headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
                body: '{',
            });
            expect(badJson.status).toBe(400);

            const get = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                headers: { Authorization: 'Bearer token' },
            });
            expect(get.status).toBe(200);

            const invalid = await new Promise<string>((resolve, reject) => {
                const socket = connect(server.port, '127.0.0.1', () => {
                    socket.write('GET http://[ HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
                });
                let data = '';
                socket.on('data', (chunk) => {
                    data += chunk.toString('utf8');
                });
                socket.on('end', () => resolve(data));
                socket.on('error', reject);
            });
            expect(invalid).toContain('400');
        } finally {
            await server.close();
        }
    });

    it('covers disabled health checks, disabled CORS, and handler failures', async () => {
        const { handleStreamRequest } = await import('../../src/server/stream.js');
        vi.mocked(handleStreamRequest).mockImplementationOnce(() => {
            throw new Error('handler failed');
        });
        const server = await listen({ ...config, httpEnableHealthcheck: false, httpAllowCors: false });
        try {
            const health = await fetch(`http://127.0.0.1:${server.port}/health`);
            expect(health.status).toBe(404);
            const failed = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'POST',
                headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
                body: '{}',
            });
            expect(failed.status).toBe(500);
            vi.mocked(handleStreamRequest).mockImplementationOnce((_config, _req, res) => {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                throw new Error('after headers');
            });
            const partial = await fetch(`http://127.0.0.1:${server.port}/mcp`, {
                method: 'POST',
                headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
                body: '{}',
            });
            expect(partial.status).toBe(200);
            const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
            process.emit('SIGTERM');
            await vi.waitFor(() => {
                expect(exit).toHaveBeenCalledWith(0);
            });
            exit.mockRestore();
        } finally {
            await server.close();
        }
    });

    it('shuts down cleanly on SIGINT after closing the HTTP server', async () => {
        const server = await listen();
        const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
        try {
            process.emit('SIGINT');
            await vi.waitFor(() => {
                expect(exit).toHaveBeenCalledWith(0);
            });
        } finally {
            exit.mockRestore();
            await server.close();
        }
    });
});
