import type { OmadaConnectionConfig } from '../config.js';
import type { OmadaApiResponse, PaginatedResult } from '../types.js';
import { logger } from '../utils/logger.js';

import type { AuthManager } from './auth.js';
import type { HttpClient } from './http.js';

const RATE_LIMIT_ERROR_CODE = -7132;
const AUTH_ERROR_CODES = new Set([-44106, -44111, -44112, -44113, -44114, -44116, -44211, -44212]);
const MAX_RATE_LIMIT_RETRIES = 4;
const DEFAULT_PAGE_SIZE = 100;

export interface RequestOptions {
    params?: Record<string, string | number | boolean | undefined>;
    apiVersion?: string;
    omadacId?: string;
}

export class RequestHandler {
    constructor(
        private readonly http: HttpClient,
        private readonly auth: AuthManager,
        private readonly config: OmadaConnectionConfig
    ) {}

    public async get<T>(path: string, options: RequestOptions = {}): Promise<T> {
        return await this.request<T>('GET', path, options, true, 0);
    }

    public async fetchPaginated<T>(path: string, options: RequestOptions = {}, pageSize = DEFAULT_PAGE_SIZE): Promise<T[]> {
        const records: T[] = [];
        let page = 1;
        let totalRows: number | undefined;

        do {
            const response = await this.get<OmadaApiResponse<PaginatedResult<T>>>(path, {
                ...options,
                params: {
                    ...(options.params ?? {}),
                    page,
                    pageSize,
                },
            });
            const result = this.ensureSuccess(response);
            const pageData = result.data ?? [];
            totalRows = result.totalRows ?? totalRows;
            records.push(...pageData);
            page += 1;
            if (pageData.length === 0) {
                break;
            }
        } while (!totalRows || records.length < totalRows);

        return records;
    }

    public ensureSuccess<T>(response: OmadaApiResponse<T>): T {
        if (response.errorCode !== 0) {
            logger.error('Omada API error', {
                errorCode: response.errorCode,
                message: response.msg,
            });
            throw new Error(response.msg ?? 'Omada API request failed');
        }

        return (response.result ?? ({} as T)) as T;
    }

    public buildOrgPath(relativePath: string, omadacId = this.config.omadacId): string {
        const normalized = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
        return `/openapi/v1/${encodeURIComponent(omadacId)}${normalized}`;
    }

    public buildMspPath(relativePath: string, mspId: string): string {
        const normalized = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
        return `/openapi/v1/msp/${encodeURIComponent(mspId)}${normalized}`;
    }

    private async request<T>(method: string, path: string, options: RequestOptions, retryAuth: boolean, rateLimitAttempt: number): Promise<T> {
        const url = this.buildUrl(path, options.params);
        const authorization = await this.auth.getAuthorizationHeader();
        const headers: Record<string, string> = {
            Accept: 'application/json',
            Authorization: authorization,
        };
        if (options.apiVersion) {
            headers['api-version'] = options.apiVersion;
        }

        logger.debug('Omada request', { method, path, apiVersion: options.apiVersion ?? null });

        const response = await this.http.request(url, { method, headers });
        let payload: unknown;
        try {
            payload = await response.json();
        } catch {
            payload = { errorCode: -1, msg: await response.text() };
        }

        const data = (payload ?? {}) as OmadaApiResponse<unknown>;
        logger.debug('Omada response', { method, path, status: response.status, errorCode: data.errorCode });

        if (data.errorCode === RATE_LIMIT_ERROR_CODE && rateLimitAttempt < MAX_RATE_LIMIT_RETRIES) {
            const delayMs = 250 * 2 ** rateLimitAttempt;
            logger.warn('Omada rate limit hit, backing off', { path, delayMs, attempt: rateLimitAttempt + 1 });
            await sleep(delayMs);
            return await this.request<T>(method, path, options, retryAuth, rateLimitAttempt + 1);
        }

        if (retryAuth && this.config.authMode === 'client-credentials' && this.isAuthFailure(response.status, data)) {
            logger.warn('Omada authentication error, retrying with a fresh token', {
                path,
                status: response.status,
                errorCode: data.errorCode,
            });
            this.auth.clearToken();
            return await this.request<T>(method, path, options, false, rateLimitAttempt);
        }

        if (!response.ok && typeof data.errorCode !== 'number') {
            throw new Error(`Omada HTTP ${response.status} for ${path}`);
        }

        return data as T;
    }

    private isAuthFailure(status: number, data: OmadaApiResponse<unknown>): boolean {
        if (status === 401 || status === 403) {
            return true;
        }
        if (typeof data.errorCode === 'number' && AUTH_ERROR_CODES.has(data.errorCode)) {
            return true;
        }
        const message = data.msg?.toLowerCase() ?? '';
        return message.includes('access token has expired') || message.includes('token has expired') || message.includes('token expired');
    }

    private buildUrl(path: string, params?: Record<string, string | number | boolean | undefined>): string {
        const url = new URL(path, `${this.config.baseUrl}/`);
        if (params) {
            for (const [key, value] of Object.entries(params)) {
                if (value !== undefined) {
                    url.searchParams.set(key, String(value));
                }
            }
        }
        return url.toString();
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
