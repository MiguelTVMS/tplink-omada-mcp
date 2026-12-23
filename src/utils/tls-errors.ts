const TLS_ERROR_CODES = new Set([
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'CERT_HAS_EXPIRED',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'UNABLE_TO_GET_ISSUER_CERT',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'CERT_NOT_YET_VALID',
    'HOSTNAME_MISMATCH',
]);

export function extractErrorCode(error: unknown): string | undefined {
    let current: unknown = error;
    const seen = new Set<unknown>();

    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        const record = current as { code?: unknown; cause?: unknown; message?: unknown };
        if (typeof record.code === 'string' && record.code.length > 0) {
            return record.code;
        }
        if (typeof record.message === 'string') {
            for (const code of TLS_ERROR_CODES) {
                if (record.message.includes(code)) {
                    return code;
                }
            }
        }
        current = record.cause;
    }

    return undefined;
}

export function isTlsCertificateError(error: unknown): boolean {
    const code = extractErrorCode(error);
    if (code && TLS_ERROR_CODES.has(code)) {
        return true;
    }

    const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    return (
        message.includes('certificate') ||
        message.includes('self signed') ||
        message.includes('unable to verify') ||
        [...TLS_ERROR_CODES].some((item) => message.includes(item.toLowerCase()))
    );
}

export function formatTlsError(error: unknown): Error {
    const code = extractErrorCode(error) ?? 'TLS_CERT_ERROR';
    return new Error(
        `TLS certificate verification failed (${code}). Set OMADA_CA_CERT_PATH to the controller CA certificate, or set OMADA_STRICT_SSL=false for local testing.`
    );
}

export function wrapFetchError(error: unknown): Error {
    if (isTlsCertificateError(error)) {
        return formatTlsError(error);
    }
    if (error instanceof Error) {
        return error;
    }
    return new Error(String(error));
}
