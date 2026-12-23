import type { IncomingMessage, ServerResponse } from 'node:http';
import http from 'node:http';

import type { EnvironmentConfig } from '../config.js';
import { normalizePath } from '../utils/config-validations.js';
import { logger } from '../utils/logger.js';

import { closeAllStreamSessions, createSessionManager, handleStreamRequest, isAuthorized } from './stream.js';

function getRequestUrl(req: IncomingMessage, fallbackPort: number): URL | undefined {
    if (!req.url) {
        return undefined;
    }
    const host = req.headers.host ?? `localhost:${fallbackPort}`;
    try {
        return new URL(req.url, `http://${host}`);
    } catch {
        return undefined;
    }
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
    const payload = JSON.stringify(body);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
    });
    res.end(payload);
}

function applyCors(req: IncomingMessage, res: ServerResponse, config: EnvironmentConfig): boolean {
    if (!config.httpAllowCors) {
        return true;
    }

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!origin) {
        return true;
    }

    const allowed = config.httpAllowedOrigins.includes('*') || config.httpAllowedOrigins.some((item) => origin.includes(item));
    if (!allowed) {
        sendJson(res, 403, { error: 'Origin not allowed' });
        return false;
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Mcp-Session-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    return true;
}

export async function startHttpServer(config: EnvironmentConfig): Promise<http.Server> {
    const port = config.httpPort;
    const host = config.httpBindAddr;
    const endpointPath = normalizePath(config.httpPath);
    const sessions = createSessionManager(config);
    sessions.startSweeper();

    const httpServer = http.createServer((req, res) => {
        void (async () => {
            const url = getRequestUrl(req, port);
            if (!url) {
                sendJson(res, 400, { error: 'Invalid request URL.' });
                return;
            }

            if (!applyCors(req, res, config)) {
                return;
            }

            if (req.method === 'OPTIONS') {
                res.writeHead(204);
                res.end();
                return;
            }

            if (config.httpEnableHealthcheck && isHealthcheckPath(url.pathname, config.httpHealthcheckPath)) {
                sendJson(res, 200, { status: 'ok' });
                return;
            }

            if (url.pathname !== endpointPath) {
                sendJson(res, 404, { error: 'Not Found' });
                return;
            }

            if (!isAuthorized(req, config.httpAuthToken)) {
                sendJson(res, 401, { error: 'Unauthorized' });
                return;
            }

            const bodyChunks: Buffer[] = [];
            if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
                req.on('data', (chunk) => {
                    bodyChunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
                });
                await new Promise<void>((resolve) => {
                    req.on('end', () => resolve());
                });
            }

            let parsedBody: unknown;
            if (bodyChunks.length > 0) {
                const rawBody = Buffer.concat(bodyChunks).toString('utf8');
                try {
                    parsedBody = JSON.parse(rawBody);
                } catch {
                    sendJson(res, 400, { error: 'Invalid JSON body' });
                    return;
                }
            }

            try {
                await handleStreamRequest(config, req, res, parsedBody, sessions);
            } catch (error) {
                logger.error('Failed to handle MCP HTTP request', { error: error instanceof Error ? error.message : String(error) });
                if (!res.headersSent) {
                    sendJson(res, 500, { jsonrpc: '2.0', error: { code: -32000, message: 'Internal server error' }, id: null });
                } else {
                    res.end();
                }
            }
        })();
    });

    await new Promise<void>((resolve) => {
        httpServer.listen(port, host, () => {
            logger.info('HTTP server listening', { endpoint: `http://${host}:${port}${endpointPath}` });
            resolve();
        });
    });

    const shutdown = async () => {
        await shutdownHttpServer(httpServer, sessions);
    };

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.on(signal, () => {
            void shutdown().finally(() => {
                process.exit(0);
            });
        });
    }

    return httpServer;
}

export async function shutdownHttpServer(httpServer: http.Server, sessions: Parameters<typeof closeAllStreamSessions>[0]): Promise<void> {
    logger.info('Shutting down HTTP server');
    await closeAllStreamSessions(sessions);
    await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => {
            if (error && (error as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING') {
                reject(error);
                return;
            }
            resolve();
        });
    });
}

function isHealthcheckPath(pathname: string, configuredPath: string): boolean {
    return pathname === configuredPath || pathname === '/health' || pathname === '/healthz';
}

export { applyCors, getRequestUrl, sendJson };
