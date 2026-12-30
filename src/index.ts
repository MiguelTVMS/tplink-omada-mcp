#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import './env.js';
import pkg from '../package.json' with { type: 'json' };
import { formatCliHelp, parseCliArgs } from './cli.js';
import { loadConfigFromEnv, toConnectionConfig } from './config.js';
import { OmadaClient } from './omadaClient/index.js';
import { startHttpServer } from './server/http.js';
import { startStdioServer } from './server/stdio.js';
import { initLogger, logger } from './utils/logger.js';

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
    const cli = parseCliArgs(argv);
    if (cli.help) {
        process.stdout.write(formatCliHelp());
        return;
    }

    const config = loadConfigFromEnv(process.env, cli);
    initLogger(config.logLevel, config.logFormat, !config.useHttp);

    logger.info('Starting Omada MCP server', {
        name: pkg.name,
        version: pkg.version,
        mode: config.useHttp ? 'http' : 'stdio',
        authMode: config.authMode,
        toolsets: config.toolsets,
        enableWrites: config.enableWrites,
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
    await startStdioServer(client, config.toolsets, config.toolsetMaxTier, config.enableWrites);
}

export async function runCli(argv: string[] = process.argv.slice(2)): Promise<void> {
    try {
        await main(argv);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        process.stderr.write(`Failed to start Omada MCP server: ${message}\n`);
        process.exitCode = 1;
    }
}

export function isCliEntrypoint(invoked = process.argv[1], self = fileURLToPath(import.meta.url)): boolean {
    if (!invoked) {
        return false;
    }
    const resolvedInvoked = path.resolve(invoked);
    if (resolvedInvoked === self) {
        return true;
    }
    try {
        return realpathSync(resolvedInvoked) === realpathSync(self);
    } catch {
        return invoked.endsWith('tplink-omada-mcp') || invoked.endsWith(`${path.sep}index.js`) || invoked.endsWith(`${path.sep}index.ts`);
    }
}

if (isCliEntrypoint()) {
    void runCli();
}
