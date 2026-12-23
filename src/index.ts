import './env.js';
import pkg from '../package.json' with { type: 'json' };
import { loadConfigFromEnv, toConnectionConfig } from './config.js';
import { OmadaClient } from './omadaClient/index.js';
import { startHttpServer } from './server/http.js';
import { startStdioServer } from './server/stdio.js';
import { initLogger, logger } from './utils/logger.js';

async function main(): Promise<void> {
    const config = loadConfigFromEnv();
    initLogger(config.logLevel, config.logFormat, !config.useHttp);

    logger.info('Starting Omada MCP server', {
        name: pkg.name,
        version: pkg.version,
        mode: config.useHttp ? 'http' : 'stdio',
        authMode: config.authMode,
        nodeVersion: process.version,
    });

    for (const warning of config.startupWarnings) {
        logger.warn(warning);
    }

    logger.info('Loaded Omada configuration', {
        baseUrl: config.baseUrl,
        omadacId: config.omadacId,
        mspId: config.mspId ?? null,
        siteId: config.siteId ?? null,
        strictSsl: config.strictSsl,
        customCa: Boolean(config.caCertPath),
        requestTimeout: config.requestTimeout,
    });

    if (config.useHttp) {
        await startHttpServer(config);
        return;
    }

    const client = new OmadaClient(toConnectionConfig(config));
    await startStdioServer(client);
}

main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Failed to start Omada MCP server: ${message}\n`);
    process.exitCode = 1;
});
