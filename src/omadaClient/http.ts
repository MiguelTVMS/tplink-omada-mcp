import { rootCertificates } from 'node:tls';

import { Agent, type RequestInit as UndiciRequestInit, fetch as undiciFetch } from 'undici';

import type { OmadaConnectionConfig } from '../config.js';
import { wrapFetchError } from '../utils/tls-errors.js';

export interface HttpResponse {
    status: number;
    ok: boolean;
    headers: Headers;
    json(): Promise<unknown>;
    text(): Promise<string>;
}

export interface HttpClient {
    request(url: string, init: RequestInit): Promise<HttpResponse>;
}

export function buildTlsCaOption(caCert?: string): string[] | undefined {
    if (!caCert) {
        return undefined;
    }
    return [caCert, ...rootCertificates];
}

export function createTlsDispatcher(config: Pick<OmadaConnectionConfig, 'strictSsl' | 'caCert'>): Agent {
    return new Agent({
        connect: {
            rejectUnauthorized: config.strictSsl,
            ca: buildTlsCaOption(config.caCert),
        },
    });
}

export function createHttpClient(config: Pick<OmadaConnectionConfig, 'strictSsl' | 'caCert' | 'requestTimeout'>): HttpClient {
    const dispatcher = createTlsDispatcher(config);

    return {
        async request(url: string, init: RequestInit): Promise<HttpResponse> {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), config.requestTimeout);
            try {
                const response = await undiciFetch(url, {
                    ...(init as UndiciRequestInit),
                    dispatcher,
                    signal: controller.signal,
                });
                const body = await response.text();
                return {
                    status: response.status,
                    ok: response.ok,
                    headers: response.headers as unknown as Headers,
                    json: async () => JSON.parse(body) as unknown,
                    text: async () => body,
                };
            } catch (error) {
                throw wrapFetchError(error);
            } finally {
                clearTimeout(timeout);
            }
        },
    };
}
