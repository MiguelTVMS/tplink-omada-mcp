import { describe, expect, it } from 'vitest';

import {
    confirmField,
    createServer,
    DESTRUCTIVE_WRITE_ANNOTATIONS,
    getServerInstructions,
    SPEED_TEST_ANNOTATIONS,
    toToolError,
    toToolResult,
    WRITE_ANNOTATIONS,
    wrapToolHandler,
} from '../../src/server/common.js';
import { SERVER_INSTRUCTIONS } from '../../src/tools/catalog.js';

describe('server common', () => {
    it('serializes structured results and errors', () => {
        expect(toToolResult({ ok: true }).structuredContent).toEqual({ ok: true });
        expect(toToolResult(['a']).structuredContent).toEqual({ result: ['a'] });
        expect(toToolError(new Error('fail')).isError).toBe(true);
        expect(toToolError('fail').content[0]).toMatchObject({ text: 'fail' });
        expect(toToolError(new Error('<!doctype html><html><body>Not Found</body></html>')).content[0]).toMatchObject({
            text: expect.not.stringMatching(/<html/i),
        });
    });

    it('wraps handlers and creates a server', async () => {
        const wrapped = wrapToolHandler('demo', async () => toToolResult({ ok: true }));
        await expect(wrapped({})).resolves.toMatchObject({ structuredContent: { ok: true } });
        const failing = wrapToolHandler('demo', () => {
            throw new Error('nope');
        });
        await expect(failing({})).resolves.toMatchObject({ isError: true });
        const failingString = wrapToolHandler('demo', () => {
            throw 'nope';
        });
        await expect(failingString({})).resolves.toMatchObject({ isError: true });
        const missing = wrapToolHandler('demo', () => {
            throw new Error('Device "nope" was not found on site Home.');
        });
        await expect(missing({})).resolves.toMatchObject({ isError: true });
        const server = createServer();
        expect(server).toBeDefined();
        expect(getServerInstructions(server)).toBe(SERVER_INSTRUCTIONS);
    });

    it('exports write annotations and a confirm field that defaults to dry-run', () => {
        expect(WRITE_ANNOTATIONS).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: false });
        expect(DESTRUCTIVE_WRITE_ANNOTATIONS).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: false });
        expect(SPEED_TEST_ANNOTATIONS.readOnlyHint).toBe(false);
        expect(confirmField.parse(undefined)).toBe(false);
        expect(confirmField.parse(true)).toBe(true);
    });
});
