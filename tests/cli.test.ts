import { describe, expect, it } from 'vitest';

import { formatCliHelp, parseCliArgs } from '../src/cli.js';
import { isCliEntrypoint } from '../src/index.js';

describe('CLI args', () => {
    it('parses help, http, and toolsets flags', () => {
        expect(parseCliArgs([])).toEqual({ help: false, http: false });
        expect(parseCliArgs(['--help'])).toMatchObject({ help: true });
        expect(parseCliArgs(['-h'])).toMatchObject({ help: true });
        expect(parseCliArgs(['--http'])).toMatchObject({ http: true });
        expect(parseCliArgs(['--toolsets', 'wifi,wan'])).toMatchObject({ toolsets: 'wifi,wan' });
        expect(parseCliArgs(['--toolsets=sites,devices'])).toMatchObject({ toolsets: 'sites,devices' });
        expect(formatCliHelp()).toContain('MCP_TRANSPORT=stdio|http');
    });

    it('rejects missing toolsets values and unknown flags', () => {
        expect(() => parseCliArgs(['--toolsets'])).toThrow(/--toolsets requires/);
        expect(() => parseCliArgs(['--toolsets', '--http'])).toThrow(/--toolsets requires/);
        expect(() => parseCliArgs(['--nope'])).toThrow(/Unknown argument: --nope/);
    });

    it('detects CLI entrypoints used by node and npx', () => {
        expect(isCliEntrypoint(undefined, '/app/dist/index.js')).toBe(false);
        expect(isCliEntrypoint('/app/dist/index.js', '/app/dist/index.js')).toBe(true);
        expect(isCliEntrypoint('/missing/tplink-omada-mcp', '/app/dist/index.js')).toBe(true);
        expect(isCliEntrypoint('/usr/bin/vitest', '/app/dist/index.js')).toBe(false);
    });
});
