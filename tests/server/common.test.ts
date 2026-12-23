import { describe, expect, it } from 'vitest';

import { createServer, toToolError, toToolResult, wrapToolHandler } from '../../src/server/common.js';

describe('server common', () => {
    it('serializes structured results and errors', () => {
        expect(toToolResult({ ok: true }).structuredContent).toEqual({ ok: true });
        expect(toToolResult(['a']).structuredContent).toEqual({ result: ['a'] });
        expect(toToolError(new Error('fail')).isError).toBe(true);
        expect(toToolError('fail').content[0]).toMatchObject({ text: 'fail' });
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
        expect(createServer()).toBeDefined();
    });
});
