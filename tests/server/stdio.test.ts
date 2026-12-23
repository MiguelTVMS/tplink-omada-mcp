import { describe, expect, it, vi } from 'vitest';

import { startStdioServer } from '../../src/server/stdio.js';

vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
    StdioServerTransport: vi.fn(function MockTransport() {
        return {};
    }),
}));

vi.mock('../../src/server/common.js', () => ({
    createServer: vi.fn(() => ({
        connect: vi.fn(async () => undefined),
    })),
}));

vi.mock('../../src/tools/index.js', () => ({
    registerAllTools: vi.fn(),
}));

describe('stdio server', () => {
    it('connects the stdio transport', async () => {
        await expect(startStdioServer({} as never)).resolves.toBeUndefined();
    });
});
