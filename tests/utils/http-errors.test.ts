import { describe, expect, it } from 'vitest';

import {
    formatHttpError,
    isExpectedUserError,
    looksLikeHtml,
    sanitizeEndpointPath,
    sanitizeErrorText,
    stripHtml,
} from '../../src/utils/http-errors.js';

describe('http-errors', () => {
    it('detects and strips HTML error pages', () => {
        const html = '<!doctype html><html><head><title>404</title></head><body>Not Found</body></html>';
        expect(looksLikeHtml(html)).toBe(true);
        expect(stripHtml(html)).toContain('404');
        expect(sanitizeErrorText(html)).not.toMatch(/<html/i);
        expect(sanitizeErrorText(undefined)).toBe('request failed');
        expect(sanitizeErrorText('<html></html>', 'fallback')).toBe('fallback');
        expect(sanitizeErrorText('plain error')).toBe('plain error');
    });

    it('sanitizes endpoint paths and formats HTTP errors', () => {
        expect(sanitizeEndpointPath('https://controller.example/openapi/v1/x/sites/s1/logs/clients?page=1')).toBe(
            '/openapi/v1/x/sites/s1/logs/clients'
        );
        expect(sanitizeEndpointPath('/openapi/v1/x/sites')).toBe('/openapi/v1/x/sites');
        expect(sanitizeEndpointPath('http://[invalid')).toBe('http://[invalid');
        expect(formatHttpError(404, '/openapi/v1/x/missing', '<html>nope</html>')).toContain('HTTP 404');
        expect(formatHttpError(404, '/openapi/v1/x/missing', '<html>nope</html>')).not.toMatch(/<html/i);
        expect(formatHttpError(400, '/bad')).toContain('HTTP 400');
        expect(formatHttpError(503, '/down')).toContain('HTTP 503');
        expect(formatHttpError(500, '/x', 'short plain error')).toContain('short plain error');
    });

    it('classifies expected user-facing errors', () => {
        expect(isExpectedUserError('Device "nope" was not found on site Home.')).toBe(true);
        expect(isExpectedUserError('Site name "Home" is ambiguous.')).toBe(true);
        expect(isExpectedUserError('Multiple sites are available')).toBe(true);
        expect(isExpectedUserError('No sites were returned by the controller.')).toBe(true);
        expect(isExpectedUserError('Pass site as a site name or ID')).toBe(true);
        expect(isExpectedUserError('Invalid environment configuration')).toBe(true);
        expect(isExpectedUserError('controller exploded')).toBe(false);
    });
});
