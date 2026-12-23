import { describe, expect, it } from 'vitest';

import { createServer, getServerInstructions, toToolError, toToolResult, wrapToolHandler } from '../../src/server/common.js';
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
});
