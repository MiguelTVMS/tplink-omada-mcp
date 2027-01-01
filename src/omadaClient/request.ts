import type { OmadaConnectionConfig } from '../config.js';
import type { OmadaApiResponse, PaginatedResult } from '../types.js';
import { formatHttpError, isExpectedUserError, looksLikeHtml, sanitizeEndpointPath, sanitizeErrorText } from '../utils/http-errors.js';
import { logger } from '../utils/logger.js';
import { clarifyPermissionMessage, isPermissionMessage } from '../utils/permission-errors.js';

import type { AuthManager } from './auth.js';
import type { HttpClient } from './http.js';

const RATE_LIMIT_ERROR_CODE = -7132;
const AUTH_ERROR_CODES = new Set([-44106, -44111, -44112, -44113, -44114, -44116, -44211, -44212]);
const MAX_RATE_LIMIT_RETRIES = 4;
const DEFAULT_PAGE_SIZE = 100;
const API_KEY_EXPIRED_CODE = -44112;

export type OmadaHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
    params?: Record<string, string | number | boolean | undefined>;
    apiVersion?: string;
    omadacId?: string;
    body?: unknown;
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

    public async post<T>(path: string, options: RequestOptions = {}): Promise<T> {
        return await this.request<T>('POST', path, options, true, 0);
    }

    public async put<T>(path: string, options: RequestOptions = {}): Promise<T> {
        return await this.request<T>('PUT', path, options, true, 0);
    }

    public async patch<T>(path: string, options: RequestOptions = {}): Promise<T> {
        return await this.request<T>('PATCH', path, options, true, 0);
    }

    public async delete<T>(path: string, options: RequestOptions = {}): Promise<T> {
        return await this.request<T>('DELETE', path, options, true, 0);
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
            const message = this.formatApiError(response);
            if (isExpectedUserError(message)) {
                logger.debug('Omada API error', {
                    errorCode: response.errorCode,
                    message,
                });
            } else {
                logger.error('Omada API error', {
                    errorCode: response.errorCode,
                    message,
                });
            }
            throw new Error(message);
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

    private async request<T>(
        method: OmadaHttpMethod,
        path: string,
        options: RequestOptions,
        retryAuth: boolean,
        rateLimitAttempt: number
    ): Promise<T> {
        const url = this.buildUrl(path, options.params);
        const authorization = await this.auth.getAuthorizationHeader();
        const headers: Record<string, string> = {
            Accept: 'application/json',
            Authorization: authorization,
        };
        if (options.apiVersion) {
            headers['api-version'] = options.apiVersion;
        }
        const init: RequestInit = { method, headers };
        if (options.body !== undefined) {
            headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(options.body);
        }

        logger.debug('Omada request', { method, path: sanitizeEndpointPath(path), apiVersion: options.apiVersion ?? null });

        const response = await this.http.request(url, init);
        const data = await this.parseResponse(response, path);
        logger.debug('Omada response', { method, path: sanitizeEndpointPath(path), status: response.status, errorCode: data.errorCode });

        if (data.errorCode === RATE_LIMIT_ERROR_CODE && rateLimitAttempt < MAX_RATE_LIMIT_RETRIES) {
            const delayMs = 250 * 2 ** rateLimitAttempt;
            logger.warn('Omada rate limit hit, backing off', { path: sanitizeEndpointPath(path), delayMs, attempt: rateLimitAttempt + 1 });
            await sleep(delayMs);
            return await this.request<T>(method, path, options, retryAuth, rateLimitAttempt + 1);
        }

        if (retryAuth && this.config.authMode === 'client-credentials' && this.isAuthFailure(response.status, data)) {
            logger.warn('Omada authentication error, retrying with a fresh token', {
                path: sanitizeEndpointPath(path),
                status: response.status,
                errorCode: data.errorCode,
            });
            this.auth.clearToken();
            return await this.request<T>(method, path, options, false, rateLimitAttempt);
        }

        if (typeof data.msg === 'string') {
            data.msg = clarifyPermissionMessage(method, path, data.msg) ?? data.msg;
        }

        if (!response.ok && typeof data.errorCode !== 'number') {
            if (typeof data.msg === 'string' && isPermissionMessage(data.msg)) {
                throw new Error(data.msg);
            }
            throw new Error(formatHttpError(response.status, path, data.msg));
        }

        if (typeof data.msg === 'string' && looksLikeHtml(data.msg)) {
            data.msg = formatHttpError(response.status || 500, path, data.msg);
        }

        return data as T;
    }

    private async parseResponse(
        response: { status: number; json(): Promise<unknown>; text(): Promise<string> },
        path: string
    ): Promise<OmadaApiResponse<unknown>> {
        try {
            const payload = await response.json();
            return (payload ?? {}) as OmadaApiResponse<unknown>;
        } catch {
            const body = await response.text();
            return { errorCode: -1, msg: formatHttpError(response.status, path, body) };
        }
    }

    private formatApiError(response: OmadaApiResponse<unknown>): string {
        const sanitized = sanitizeErrorText(response.msg, 'Omada API request failed');
        if (this.config.authMode === 'api-key' && response.errorCode === API_KEY_EXPIRED_CODE) {
            return 'Static API Keys require Omada Controller 6.4+. Verify the key is valid, or use OMADA_CLIENT_ID and OMADA_CLIENT_SECRET on 6.3 controllers.';
        }
        return sanitized;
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
