import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadConfigFromEnv, toConnectionConfig } from '../src/config.js';

const baseEnv = {
    OMADA_BASE_URL: 'https://omada.example.com/',
    OMADA_OMADAC_ID: 'omada-1',
    OMADA_CLIENT_ID: 'client-id',
    OMADA_CLIENT_SECRET: 'client-secret',
};

describe('loadConfigFromEnv', () => {
    it('loads client-credentials configuration', () => {
        const config = loadConfigFromEnv(baseEnv);
        expect(config.baseUrl).toBe('https://omada.example.com');
        expect(config.authMode).toBe('client-credentials');
        expect(config.strictSsl).toBe(true);
        expect(config.httpAllowCors).toBe(false);
        expect(config.httpMaxSessions).toBe(32);
        expect(toConnectionConfig(config).omadacId).toBe('omada-1');
    });

    it('loads API key authentication', () => {
        const config = loadConfigFromEnv({
            OMADA_BASE_URL: 'https://omada.example.com',
            OMADA_OMADAC_ID: 'omada-1',
            OMADA_API_KEY: 'AK-test-key',
        });
        expect(config.authMode).toBe('api-key');
        expect(config.apiKey).toBe('AK-test-key');
    });

    it('requires HTTP auth token when HTTP is enabled', () => {
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                MCP_SERVER_USE_HTTP: 'true',
            })
        ).toThrow(/MCP_HTTP_AUTH_TOKEN/);
    });

    it('loads HTTP settings and custom CA', () => {
        const dir = mkdtempSync(join(tmpdir(), 'omada-ca-'));
        const caPath = join(dir, 'ca.pem');
        writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n');

        const config = loadConfigFromEnv({
            ...baseEnv,
            OMADA_CA_CERT_PATH: caPath,
            OMADA_MSP_ID: 'msp-1',
            OMADA_SITE_ID: 'site-1',
            OMADA_TIMEOUT: '15000',
            MCP_SERVER_USE_HTTP: 'true',
            MCP_HTTP_AUTH_TOKEN: 'secret-token',
            MCP_HTTP_ALLOW_CORS: 'true',
            MCP_HTTP_ALLOWED_ORIGINS: '*',
            MCP_HTTP_MAX_SESSIONS: '8',
            MCP_HTTP_SESSION_IDLE_TIMEOUT_MS: '1000',
            MCP_SERVER_LOG_LEVEL: 'debug',
            MCP_SERVER_LOG_FORMAT: 'json',
        });

        expect(config.caCert).toContain('BEGIN CERTIFICATE');
        expect(config.mspId).toBe('msp-1');
        expect(config.httpAuthToken).toBe('secret-token');
        expect(config.startupWarnings[0]).toContain('Wildcard');
        expect(config.httpMaxSessions).toBe(8);
    });

    it('rejects invalid API keys, origins, bind addresses, and missing credentials', () => {
        expect(() => loadConfigFromEnv({ OMADA_BASE_URL: 'https://omada.example.com', OMADA_OMADAC_ID: 'x' })).toThrow(/OMADA_API_KEY/);
        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: 'https://omada.example.com',
                OMADA_OMADAC_ID: 'x',
                OMADA_API_KEY: 'not-a-key',
            })
        ).toThrow(/AK-/);
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                MCP_HTTP_BIND_ADDR: 'not-an-ip',
            })
        ).toThrow(/BIND_ADDR/);
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                MCP_HTTP_ALLOWED_ORIGINS: 'bad origin',
            })
        ).toThrow(/ALLOWED_ORIGINS/);
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                OMADA_CA_CERT_PATH: '/tmp/does-not-exist-omada-ca.pem',
            })
        ).toThrow(/CA_CERT_PATH/);
    });

    it('treats empty env strings as unset and names the offending variable', () => {
        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: 'https://omada.example.com',
                OMADA_OMADAC_ID: 'omada-1',
                OMADA_CLIENT_ID: '',
                OMADA_CLIENT_SECRET: 'secret',
            })
        ).toThrow(/OMADA_CLIENT_ID is set but empty/);

        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: 'https://omada.example.com',
                OMADA_OMADAC_ID: 'omada-1',
                OMADA_CLIENT_ID: 'id',
                OMADA_CLIENT_SECRET: '',
            })
        ).toThrow(/OMADA_CLIENT_SECRET is set but empty/);

        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: 'https://omada.example.com',
                OMADA_OMADAC_ID: 'omada-1',
                OMADA_API_KEY: '',
                OMADA_CLIENT_ID: 'id',
                OMADA_CLIENT_SECRET: 'secret',
            })
        ).toThrow(/OMADA_API_KEY is set but empty/);

        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: '   ',
                OMADA_OMADAC_ID: 'omada-1',
                OMADA_CLIENT_ID: 'id',
                OMADA_CLIENT_SECRET: 'secret',
            })
        ).toThrow(/OMADA_BASE_URL/);

        expect(() =>
            loadConfigFromEnv({
                OMADA_BASE_URL: 'https://omada.example.com',
                OMADA_OMADAC_ID: '',
                OMADA_CLIENT_ID: 'id',
                OMADA_CLIENT_SECRET: 'secret',
            })
        ).toThrow(/OMADA_OMADAC_ID/);

        const config = loadConfigFromEnv({
            ...baseEnv,
            OMADA_SITE_ID: '  ',
            OMADA_MSP_ID: '',
            OMADA_TIMEOUT: '',
        });
        expect(config.siteId).toBeUndefined();
        expect(config.mspId).toBeUndefined();
        expect(config.requestTimeout).toBe(30_000);
        expect(config.toolsets).toEqual([
            'sites',
            'devices',
            'clients',
            'wifi',
            'network',
            'wan',
            'events',
            'troubleshoot',
            'security',
            'vpn',
            'msp',
            'health',
            'reports',
        ]);
        expect(config.toolsetMaxTier).toBe(2);
        expect(config.enableWrites).toBe(false);
        expect(config.httpHealthcheckPath).toBe('/health');
    });

    it('enables HTTP from MCP_TRANSPORT, CLI, and host aliases', () => {
        const fromTransport = loadConfigFromEnv({
            ...baseEnv,
            MCP_TRANSPORT: 'http',
            MCP_HTTP_AUTH_TOKEN: 'secret-token',
            MCP_HTTP_HOST: '0.0.0.0',
        });
        expect(fromTransport.useHttp).toBe(true);
        expect(fromTransport.httpBindAddr).toBe('0.0.0.0');

        const fromCli = loadConfigFromEnv(
            {
                ...baseEnv,
                MCP_HTTP_AUTH_TOKEN: 'secret-token',
            },
            { http: true }
        );
        expect(fromCli.useHttp).toBe(true);

        const stdioWins = loadConfigFromEnv({
            ...baseEnv,
            MCP_TRANSPORT: 'stdio',
            MCP_SERVER_USE_HTTP: 'true',
            MCP_HTTP_AUTH_TOKEN: 'secret-token',
        });
        expect(stdioWins.useHttp).toBe(false);
    });

    it('rejects invalid transport, unknown toolsets, container stdio, and missing HTTP auth', () => {
        expect(() => loadConfigFromEnv({ ...baseEnv, MCP_TRANSPORT: 'sse' })).toThrow(/MCP_TRANSPORT/);
        expect(() => loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'wifi,nope' })).toThrow(/Unknown OMADA_TOOLSETS/);
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                MCP_REQUIRE_HTTP: 'true',
                MCP_TRANSPORT: 'stdio',
            })
        ).toThrow(/only supports HTTP transport/);
        expect(() =>
            loadConfigFromEnv({
                ...baseEnv,
                MCP_TRANSPORT: 'http',
                MCP_HTTP_HOST: '0.0.0.0',
            })
        ).toThrow(/MCP_HTTP_AUTH_TOKEN/);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'wifi,wan' }).toolsets).toEqual(['wifi', 'wan']);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'home' }).toolsets).toHaveLength(8);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'home' }).toolsetMaxTier).toBe(1);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'enterprise' }).toolsets).toHaveLength(13);
        expect(() => loadConfigFromEnv({ ...baseEnv, OMADA_ENABLE_WRITES: 'yes' })).toThrow(/OMADA_ENABLE_WRITES/);
    });

    it('keeps writes disabled by default and raises maxTier only when writes are enabled', () => {
        expect(loadConfigFromEnv(baseEnv).enableWrites).toBe(false);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_ENABLE_WRITES: 'true' }).enableWrites).toBe(true);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_ENABLE_WRITES: 'true' }).toolsetMaxTier).toBe(3);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_TOOLSETS: 'home', OMADA_ENABLE_WRITES: 'true' }).toolsetMaxTier).toBe(1);
        expect(loadConfigFromEnv({ ...baseEnv, OMADA_ENABLE_WRITES: 'false' }).enableWrites).toBe(false);
    });
});
