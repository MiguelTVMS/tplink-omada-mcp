import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

import { CONTROLLER_URL, waitForController } from './controller.js';
import { CREDENTIALS_FILE, clearCredentials, INTEGRATION_DIR, seedController } from './seed.js';
import { readPinnedVersion, VERSION_FILE } from './version.js';

const repoRoot = path.resolve(INTEGRATION_DIR, '..', '..');
const composeArgs = ['compose', '--file', path.join(INTEGRATION_DIR, 'docker-compose.yml'), '--env-file', VERSION_FILE];

function log(message: string): void {
    process.stderr.write(`[integration] ${message}\n`);
}

function compose(args: string[], capture = false): string {
    const result = spawnSync('docker', [...composeArgs, ...args], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', capture ? 'pipe' : 2, 2],
    });
    if (result.error) {
        throw new Error(`Could not run docker: ${result.error.message}`);
    }
    if (result.status !== 0) {
        throw new Error(`docker compose ${args.join(' ')} exited with ${result.status ?? result.signal}`);
    }
    return capture ? result.stdout.trim() : '';
}

function down(): void {
    compose(['down', '--volumes', '--remove-orphans']);
    clearCredentials();
}

async function up(): Promise<void> {
    const version = readPinnedVersion();
    log(`Starting mbentley/omada-controller:${version}`);
    compose(['up', '--detach']);

    const published = compose(['port', 'omada-controller', '8043'], true);
    if (published !== '127.0.0.1:8043') {
        throw new Error(`Expected the controller on 127.0.0.1:8043, found "${published}"`);
    }

    log('Waiting for the controller to become ready');
    const info = await waitForController();
    if (info.controllerVer !== version) {
        throw new Error(`Controller reports ${info.controllerVer}, expected pinned ${version}`);
    }

    log(`Controller ${info.controllerVer} is ready; seeding`);
    try {
        await seedController(info);
    } catch (error) {
        log(`Seeding failed. If this controller version changed its setup flow, finish setup manually at ${CONTROLLER_URL}.`);
        throw error;
    }
    log(`Seeded controller. Throwaway credentials: ${path.relative(repoRoot, CREDENTIALS_FILE)}`);
}

function runTests(): Promise<number> {
    const vitest = path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');
    const child = spawn(process.execPath, [vitest, 'run', '--config', path.join(INTEGRATION_DIR, 'vitest.config.ts')], {
        cwd: repoRoot,
        stdio: 'inherit',
    });
    return new Promise((resolve) => {
        child.on('error', () => resolve(1));
        child.on('exit', (code) => resolve(code ?? 1));
    });
}

async function main(command: string | undefined): Promise<void> {
    switch (command) {
        case 'up':
            await up();
            log(`Controller is running at ${CONTROLLER_URL}. Stop it with npm run integration:down.`);
            return;
        case 'down':
            down();
            return;
        case 'test': {
            down();
            const interrupt = (): void => {
                log('Interrupted; removing the test controller');
                down();
                process.exit(130);
            };
            process.once('SIGINT', interrupt);
            process.once('SIGTERM', interrupt);
            try {
                await up();
                process.exitCode = await runTests();
            } finally {
                process.off('SIGINT', interrupt);
                process.off('SIGTERM', interrupt);
                log('Removing the test controller');
                down();
            }
            return;
        }
        default:
            throw new Error('Usage: harness.ts <up|down|test>');
    }
}

main(process.argv[2]).catch((error: unknown) => {
    log(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
});
