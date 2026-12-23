import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfigFromEnv = vi.fn();
const startHttpServer = vi.fn(async () => undefined);
const startStdioServer = vi.fn(async () => undefined);
const initLogger = vi.fn();

vi.mock('../src/env.js', () => ({}));
vi.mock('../src/config.js', () => ({
    loadConfigFromEnv,
    toConnectionConfig: (config: unknown) => config,
}));
vi.mock('../src/omadaClient/index.js', () => ({
    OmadaClient: vi.fn(function MockClient() {
        return {};
    }),
}));
vi.mock('../src/server/http.js', () => ({ startHttpServer }));
vi.mock('../src/server/stdio.js', () => ({ startStdioServer }));
vi.mock('../src/utils/logger.js', () => ({
    initLogger,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

describe('index', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        process.exitCode = undefined;
    });

    it('starts stdio mode', async () => {
        loadConfigFromEnv.mockReturnValue({
            useHttp: false,
            logLevel: 'info',
            logFormat: 'plain',
            authMode: 'api-key',
            baseUrl: 'https://controller.example',
            omadacId: 'omada-1',
            strictSsl: true,
            requestTimeout: 1000,
            startupWarnings: ['warn'],
        });
        await import('../src/index.js');
        await vi.waitFor(() => {
            expect(startStdioServer).toHaveBeenCalled();
        });
    });

    it('starts HTTP mode', async () => {
        loadConfigFromEnv.mockReturnValue({
            useHttp: true,
            logLevel: 'info',
            logFormat: 'plain',
            authMode: 'client-credentials',
            baseUrl: 'https://controller.example',
            omadacId: 'omada-1',
            strictSsl: true,
            requestTimeout: 1000,
            startupWarnings: [],
        });
        await import('../src/index.js');
        await vi.waitFor(() => {
            expect(startHttpServer).toHaveBeenCalled();
        });
    });

    it('writes startup failures to stderr', async () => {
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        loadConfigFromEnv.mockImplementation(() => {
            throw new Error('bad config');
        });
        await import('../src/index.js');
        await vi.waitFor(() => {
            expect(stderr).toHaveBeenCalled();
        });
        stderr.mockRestore();
    });
});
