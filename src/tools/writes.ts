export const REDACTED_SECRET = '[redacted]';

const SECRET_KEYS = new Set(['password', 'passwd', 'secret', 'securitykey', 'psk', 'passphrase', 'clientsecret', 'apikey']);

export type WriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface PlannedWrite {
    method: WriteMethod;
    path: string;
    body?: unknown;
}

export interface DryRunWriteResult {
    dryRun: true;
    confirm: false;
    planned: {
        method: WriteMethod;
        path: string;
        body?: unknown;
    };
}

export function isWriteConfirmed(confirm: boolean | undefined): boolean {
    return confirm === true;
}

export function redactSecrets<T>(value: T): T {
    return redactValue(value) as T;
}

export function planDryRunWrite(planned: PlannedWrite): DryRunWriteResult {
    const result: DryRunWriteResult = {
        dryRun: true,
        confirm: false,
        planned: {
            method: planned.method,
            path: planned.path,
        },
    };
    if (planned.body !== undefined) {
        result.planned.body = redactSecrets(planned.body);
    }
    return result;
}

export async function runConfirmedWrite<T>(
    confirm: boolean | undefined,
    planned: PlannedWrite,
    send: () => Promise<T>
): Promise<T | DryRunWriteResult> {
    if (!isWriteConfirmed(confirm)) {
        return planDryRunWrite(planned);
    }
    return await send();
}

function redactValue(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => redactValue(item));
    }
    if (value === null || typeof value !== 'object') {
        return value;
    }
    const redacted: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
        redacted[key] = isSecretKey(key) ? REDACTED_SECRET : redactValue(nested);
    }
    return redacted;
}

function isSecretKey(key: string): boolean {
    return SECRET_KEYS.has(key.toLowerCase().replaceAll('_', ''));
}
