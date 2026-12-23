import type { HttpClient, HttpResponse } from '../../src/omadaClient/http.js';

export interface RecordedRequest {
    url: string;
    init: RequestInit;
}

export function jsonResponse(body: unknown, status = 200): HttpResponse {
    return {
        status,
        ok: status >= 200 && status < 300,
        headers: new Headers(),
        json: async () => body,
        text: async () => JSON.stringify(body),
    };
}

export function createMockHttp(handler: (url: string, init: RequestInit) => HttpResponse | Promise<HttpResponse>): {
    client: HttpClient;
    requests: RecordedRequest[];
} {
    const requests: RecordedRequest[] = [];
    return {
        requests,
        client: {
            async request(url: string, init: RequestInit): Promise<HttpResponse> {
                requests.push({ url, init });
                return await handler(url, init);
            },
        },
    };
}

export function omadaOk<T>(result: T): { errorCode: number; msg: string; result: T } {
    return { errorCode: 0, msg: 'Success.', result };
}
