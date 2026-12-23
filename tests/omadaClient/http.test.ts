import { createServer } from 'node:http';
import { rootCertificates } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';

import { buildTlsCaOption, createHttpClient, createTlsDispatcher } from '../../src/omadaClient/http.js';

describe('http client', () => {
    const servers: Array<ReturnType<typeof createServer>> = [];

    afterEach(async () => {
        await Promise.all(
            servers.splice(0).map(
                (server) =>
                    new Promise<void>((resolve) => {
                        server.close(() => resolve());
                    })
            )
        );
    });

    it('creates a TLS dispatcher with custom CA and strict verification', () => {
        const dispatcher = createTlsDispatcher({ strictSsl: true, caCert: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----' });
        expect(dispatcher).toBeDefined();
        expect(createTlsDispatcher({ strictSsl: false })).toBeDefined();
    });

    it('appends a custom CA to Node root certificates instead of replacing them', () => {
        const customCa = '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----';
        const ca = buildTlsCaOption(customCa);
        expect(ca?.[0]).toBe(customCa);
        expect(ca?.slice(1)).toEqual([...rootCertificates]);
        expect(ca).toHaveLength(rootCertificates.length + 1);
        expect(buildTlsCaOption()).toBeUndefined();
    });

    it('performs HTTP requests against a local mock server', async () => {
        const server = createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, path: req.url }));
        });
        servers.push(server);
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
        const address = server.address();
        if (!address || typeof address === 'string') {
            throw new Error('expected TCP address');
        }

        const client = createHttpClient({ strictSsl: false, requestTimeout: 2000 });
        const response = await client.request(`http://127.0.0.1:${address.port}/ping`, { method: 'GET' });
        expect(response.ok).toBe(true);
        const payload = await response.json();
        const raw = await response.text();
        expect(payload).toEqual({ ok: true, path: '/ping' });
        expect(raw).toContain('ok');
        const hanging = createServer(() => undefined);
        servers.push(hanging);
        await new Promise<void>((resolve) => hanging.listen(0, '127.0.0.1', () => resolve()));
        const hangingAddress = hanging.address();
        if (!hangingAddress || typeof hangingAddress === 'string') {
            throw new Error('expected TCP address');
        }
        const timed = createHttpClient({ strictSsl: true, requestTimeout: 20 });
        await expect(timed.request(`http://127.0.0.1:${hangingAddress.port}/hang`, { method: 'GET' })).rejects.toThrow();
    });
});
