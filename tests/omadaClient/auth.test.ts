import { describe, expect, it } from 'vitest';

import type { OmadaConnectionConfig } from '../../src/config.js';
import { AuthManager } from '../../src/omadaClient/auth.js';
import { createMockHttp, jsonResponse, omadaOk } from '../helpers/mock-http.js';

const oauthConfig: OmadaConnectionConfig = {
    baseUrl: 'https://controller.example',
    omadacId: 'omada-1',
    authMode: 'client-credentials',
    clientId: 'id',
    clientSecret: 'secret',
    strictSsl: true,
    requestTimeout: 1000,
};

describe('AuthManager', () => {
    it('returns a Bearer header for API keys', async () => {
        const { client } = createMockHttp(() => jsonResponse({}));
        const auth = new AuthManager(client, { ...oauthConfig, authMode: 'api-key', apiKey: 'AK-abc' });
        await expect(auth.getAuthorizationHeader()).resolves.toBe('Bearer AK-abc');
    });

    it('obtains and caches client-credentials tokens', async () => {
        const { client, requests } = createMockHttp(() =>
            jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 7200, refreshToken: 'RT-1' }))
        );
        const auth = new AuthManager(client, oauthConfig);
        await expect(auth.getAuthorizationHeader()).resolves.toBe('AccessToken=AT-1');
        await expect(auth.getAccessToken()).resolves.toBe('AT-1');
        expect(requests).toHaveLength(1);
        expect(requests[0]?.url).toContain('/openapi/authorize/token?grant_type=client_credentials');
    });

    it('refreshes tokens and falls back to client credentials', async () => {
        let calls = 0;
        const { client } = createMockHttp((url) => {
            calls += 1;
            if (url.includes('refresh_token') && calls === 2) {
                return jsonResponse({ errorCode: -44114, msg: 'refresh expired' });
            }
            return jsonResponse(omadaOk({ accessToken: `AT-${calls}`, tokenType: 'bearer', expiresIn: 0, refreshToken: 'RT-1' }));
        });
        const auth = new AuthManager(client, oauthConfig);
        await auth.getAccessToken();
        await expect(auth.getAccessToken()).resolves.toMatch(/^AT-/);
    });

    it('refreshes successfully when a refresh token is present', async () => {
        const { client, requests } = createMockHttp((url) => {
            if (url.includes('refresh_token')) {
                return jsonResponse(omadaOk({ accessToken: 'AT-refresh', tokenType: 'bearer', expiresIn: 7200, refreshToken: 'RT-2' }));
            }
            return jsonResponse(omadaOk({ accessToken: 'AT-1', tokenType: 'bearer', expiresIn: 0, refreshToken: 'RT-1' }));
        });
        const auth = new AuthManager(client, oauthConfig);
        await auth.getAccessToken();
        await expect(auth.getAccessToken()).resolves.toBe('AT-refresh');
        expect(requests.some((item) => item.url.includes('refresh_token'))).toBe(true);
    });

    it('throws when authentication fails or credentials are missing', async () => {
        const { client } = createMockHttp(() => jsonResponse({ errorCode: -44106, msg: 'invalid' }, 200));
        const auth = new AuthManager(client, oauthConfig);
        await expect(auth.getAccessToken()).rejects.toThrow(/invalid/);

        const missing = new AuthManager(client, { ...oauthConfig, clientId: undefined, clientSecret: undefined });
        await expect(missing.getAccessToken()).rejects.toThrow(/CLIENT_ID/);

        const missingKey = new AuthManager(client, { ...oauthConfig, authMode: 'api-key' });
        await expect(missingKey.getAuthorizationHeader()).rejects.toThrow(/API_KEY/);
    });
});
