import { describe, expect, it } from 'vitest';

import { extractErrorCode, formatTlsError, isTlsCertificateError, wrapFetchError } from '../../src/utils/tls-errors.js';

describe('TLS error helpers', () => {
    it('reads TLS codes from fetch failed causes', () => {
        const error = new Error('fetch failed');
        (error as Error & { cause: { code: string } }).cause = { code: 'SELF_SIGNED_CERT_IN_CHAIN' };
        expect(extractErrorCode(error)).toBe('SELF_SIGNED_CERT_IN_CHAIN');
        expect(isTlsCertificateError(error)).toBe(true);
        expect(wrapFetchError(error).message).toContain('SELF_SIGNED_CERT_IN_CHAIN');
        expect(wrapFetchError(error).message).toContain('OMADA_CA_CERT_PATH');
        expect(wrapFetchError(error).message).toContain('OMADA_STRICT_SSL=false');
    });

    it('recognizes nested certificate codes and message text', () => {
        for (const code of ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'CERT_HAS_EXPIRED']) {
            const nested = new Error('fetch failed');
            (nested as Error & { cause: Error }).cause = Object.assign(new Error(code), { code });
            expect(wrapFetchError(nested).message).toContain(code);
        }
        expect(isTlsCertificateError(new Error('unable to verify the first certificate'))).toBe(true);
        expect(formatTlsError(new Error('certificate')).message).toContain('TLS_CERT_ERROR');
    });

    it('leaves non-TLS errors unchanged', () => {
        const error = new Error('connect ECONNREFUSED');
        expect(wrapFetchError(error)).toBe(error);
        expect(wrapFetchError('boom').message).toBe('boom');
        expect(extractErrorCode('nope')).toBeUndefined();
    });
});
