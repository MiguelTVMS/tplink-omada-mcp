import type { OmadaConnectionConfig } from '../config.js';
import type { OmadaApiResponse, TokenResult } from '../types.js';
import { logger } from '../utils/logger.js';

import type { HttpClient } from './http.js';

const TOKEN_EXPIRY_BUFFER_SECONDS = 30;

export class AuthManager {
    private accessToken?: string;
    private refreshToken?: string;
    private tokenExpiresAt?: number;

    constructor(
        private readonly http: HttpClient,
        private readonly config: OmadaConnectionConfig
    ) {}

    public async getAuthorizationHeader(): Promise<string> {
        if (this.config.authMode === 'api-key') {
            if (!this.config.apiKey) {
                throw new Error('OMADA_API_KEY is required for API key authentication');
            }
            return `Bearer ${this.config.apiKey}`;
        }

        const token = await this.getAccessToken();
        return `AccessToken=${token}`;
    }

    public clearToken(): void {
        this.accessToken = undefined;
        this.refreshToken = undefined;
        this.tokenExpiresAt = undefined;
    }

    public async getAccessToken(): Promise<string> {
        await this.ensureAccessToken();
        return this.accessToken ?? '';
    }

    private async ensureAccessToken(): Promise<void> {
        if (this.accessToken && this.tokenExpiresAt && Date.now() < this.tokenExpiresAt) {
            return;
        }

        if (this.refreshToken) {
            try {
                await this.authenticate('refresh_token');
                return;
            } catch {
                this.clearToken();
            }
        }

        await this.authenticate('client_credentials');
    }

    private async authenticate(grantType: 'client_credentials' | 'refresh_token'): Promise<void> {
        if (!this.config.clientId || !this.config.clientSecret) {
            throw new Error('OMADA_CLIENT_ID and OMADA_CLIENT_SECRET are required for client credentials authentication');
        }

        const params = new URLSearchParams({ grant_type: grantType });
        const body: Record<string, string> = {
            client_id: this.config.clientId,
            client_secret: this.config.clientSecret,
        };

        if (grantType === 'client_credentials') {
            body.omadacId = this.config.omadacId;
        } else {
            if (!this.refreshToken) {
                throw new Error('No refresh token available to refresh the access token');
            }
            params.set('refresh_token', this.refreshToken);
            params.set('client_id', this.config.clientId);
            params.set('client_secret', this.config.clientSecret);
        }

        const url = `${this.config.baseUrl}/openapi/authorize/token?${params.toString()}`;
        const response = await this.http.request(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(body),
        });

        const data = (await response.json()) as OmadaApiResponse<TokenResult>;
        if (!response.ok || data.errorCode !== 0) {
            logger.error('Omada authentication failed', {
                grantType,
                status: response.status,
                errorCode: data.errorCode,
                message: data.msg,
            });
            throw new Error(data.msg ?? 'Omada authentication failed');
        }

        this.setToken(data.result ?? { accessToken: '', tokenType: 'bearer', expiresIn: 0 });
    }

    private setToken(token: TokenResult): void {
        this.accessToken = token.accessToken;
        this.refreshToken = token.refreshToken;
        const expiresInSeconds = Number.isFinite(token.expiresIn) ? token.expiresIn : 0;
        const expiresInMs = Math.max(expiresInSeconds - TOKEN_EXPIRY_BUFFER_SECONDS, 0) * 1000;
        this.tokenExpiresAt = Date.now() + expiresInMs;
    }
}
