import { request } from 'node:https';
import { setTimeout as sleep } from 'node:timers/promises';

export const CONTROLLER_HOST = '127.0.0.1';
export const CONTROLLER_PORT = 8043;
export const CONTROLLER_URL = `https://${CONTROLLER_HOST}:${CONTROLLER_PORT}`;

export interface ControllerInfo {
    controllerVer: string;
    configured: boolean;
    registeredRoot: boolean;
    omadacId: string;
}

interface WebResponse<T> {
    errorCode: number;
    msg?: string;
    result: T;
}

/** Minimal session client for the controller's web UI API on the local Docker controller. */
export class ControllerSession {
    private readonly cookies = new Map<string, string>();
    private token: string | undefined;

    public setToken(token: string): void {
        this.token = token;
    }

    public async call<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 60_000): Promise<T> {
        const response = await this.send<T>(method, path, body, timeoutMs);
        if (response.errorCode !== 0) {
            throw new Error(`${method} ${path} failed with ${response.errorCode}: ${response.msg ?? 'unknown error'}`);
        }
        return response.result;
    }

    public info(): Promise<ControllerInfo> {
        return this.call<ControllerInfo>('GET', '/api/info', undefined, 5_000);
    }

    private send<T>(method: string, path: string, body: unknown, timeoutMs: number): Promise<WebResponse<T>> {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Omada-Request-Source': 'web-local',
        };
        if (this.cookies.size > 0) {
            headers.Cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
        }
        if (this.token) {
            headers['Csrf-Token'] = this.token;
        }

        return new Promise((resolve, reject) => {
            const req = request(
                {
                    host: CONTROLLER_HOST,
                    port: CONTROLLER_PORT,
                    method,
                    path,
                    headers,
                    // The throwaway controller uses a self-signed certificate and is only reachable on loopback.
                    rejectUnauthorized: false,
                    agent: false,
                    timeout: timeoutMs,
                },
                (res) => {
                    for (const cookie of res.headers['set-cookie'] ?? []) {
                        const [pair = ''] = cookie.split(';');
                        const separator = pair.indexOf('=');
                        if (separator > 0) {
                            this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
                        }
                    }
                    const chunks: Buffer[] = [];
                    res.on('data', (chunk: Buffer) => chunks.push(chunk));
                    res.on('error', reject);
                    res.on('end', () => {
                        try {
                            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as WebResponse<T>);
                        } catch {
                            reject(new Error(`${method} ${path} returned a non-JSON response (HTTP ${res.statusCode})`));
                        }
                    });
                }
            );
            req.on('timeout', () => req.destroy(new Error(`${method} ${path} timed out after ${timeoutMs} ms`)));
            req.on('error', reject);
            req.end(payload);
        });
    }
}

export async function waitForController(timeoutMs = 300_000, intervalMs = 3_000): Promise<ControllerInfo> {
    const session = new ControllerSession();
    const deadline = Date.now() + timeoutMs;
    let lastError = 'no response';
    while (Date.now() < deadline) {
        try {
            return await session.info();
        } catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
        }
        await sleep(intervalMs);
    }
    throw new Error(`Omada controller at ${CONTROLLER_URL} was not ready after ${timeoutMs / 1000}s: ${lastError}`);
}
