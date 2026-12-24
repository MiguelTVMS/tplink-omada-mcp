const HTML_PATTERN = /<!doctype html|<html[\s>]|<head[\s>]|<body[\s>]|<title[\s>]/i;

export function looksLikeHtml(value: string): boolean {
    return HTML_PATTERN.test(value);
}

export function stripHtml(value: string): string {
    return value
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

export function sanitizeEndpointPath(pathOrUrl: string): string {
    try {
        const url =
            pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')
                ? new URL(pathOrUrl)
                : new URL(pathOrUrl, 'https://controller.invalid');
        return url.pathname || pathOrUrl;
    } catch {
        return pathOrUrl.split('?')[0] ?? pathOrUrl;
    }
}

export function sanitizeErrorText(value: string | undefined, fallback = 'request failed'): string {
    if (!value) {
        return fallback;
    }
    if (!looksLikeHtml(value)) {
        return value;
    }
    const stripped = stripHtml(value);
    return stripped.length > 0 ? stripped.slice(0, 240) : fallback;
}

export function formatHttpError(status: number, pathOrUrl: string, body?: string): string {
    const path = sanitizeEndpointPath(pathOrUrl);
    const detail = body ? sanitizeErrorText(body, '') : '';
    if (detail && !looksLikeHtml(body ?? '') && detail.length > 0 && detail.length < 180) {
        return `Omada HTTP ${status} for ${path}: ${detail}`;
    }
    if (status === 404) {
        return `Omada HTTP 404 for ${path}: endpoint was not found on this controller.`;
    }
    if (status === 400) {
        return `Omada HTTP 400 for ${path}: the controller rejected the request.`;
    }
    return `Omada HTTP ${status} for ${path}.`;
}

export function isExpectedUserError(message: string): boolean {
    const normalized = message.toLowerCase();
    return (
        normalized.includes('was not found') ||
        normalized.includes('not found') ||
        normalized.includes('is ambiguous') ||
        normalized.includes('multiple sites') ||
        normalized.includes('no sites were returned') ||
        normalized.includes('pass site as') ||
        normalized.includes('invalid environment configuration') ||
        normalized.includes('lack of permission')
    );
}
