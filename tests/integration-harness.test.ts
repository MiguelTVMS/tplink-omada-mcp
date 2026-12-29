import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import unitConfig from '../vitest.config.js';
import { compareVersions, fetchControllerTags, latestStableVersion, readPinnedVersion, writePinnedVersion } from './integration/version.js';
import integrationConfig from './integration/vitest.config.js';

const compose = readFileSync(new URL('./integration/docker-compose.yml', import.meta.url), 'utf8');

describe('integration harness', () => {
    it('keeps integration tests out of the offline unit suite', () => {
        expect(unitConfig.test?.include).toEqual(['tests/**/*.test.ts']);
        expect(integrationConfig.test?.include).toEqual(['tests/integration/**/*.integration.ts']);
    });

    it('publishes only the controller API on loopback', () => {
        expect(compose).toContain('mbentley/omada-controller:${OMADA_CONTROLLER_VERSION');
        expect(compose).toContain('"127.0.0.1:8043:8043"');
        expect(compose).not.toMatch(/network_mode:\s*host/);
        expect(compose.match(/:\d+/g)).toEqual([':8043', ':8043']);
        expect(readPinnedVersion()).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
    });

    it('selects the newest full stable tag', () => {
        const tags = ['latest', '6', '6.4', '6.4.0.9', '6.4.0.53', '6.5.0.1-openj9', 'beta-6.5.0.2', '6.3.0.112'];
        expect(latestStableVersion(tags)).toBe('6.4.0.53');
        expect(latestStableVersion(['latest', 'beta'])).toBeUndefined();
        expect(compareVersions('6.10.0.1', '6.9.0.1')).toBeGreaterThan(0);
    });

    it('rewrites only the pinned version', () => {
        const dir = mkdtempSync(path.join(tmpdir(), 'omada-version-'));
        const file = path.join(dir, 'VERSION');
        try {
            writeFileSync(file, '# pin\nOMADA_CONTROLLER_VERSION=6.4.0.53\n');
            writePinnedVersion('6.5.0.1', file);
            expect(readFileSync(file, 'utf8')).toBe('# pin\nOMADA_CONTROLLER_VERSION=6.5.0.1\n');
            expect(() => writePinnedVersion('latest', file)).toThrow();
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('follows Docker Hub tag pages', async () => {
        const pages = [
            { next: 'https://hub.docker.com/next', results: [{ name: '6.4.0.53' }] },
            { next: null, results: [{ name: '6.3.0.112' }] },
        ];
        const fetchImpl = vi.fn(async () => new Response(JSON.stringify(pages.shift())));
        await expect(fetchControllerTags(fetchImpl as unknown as typeof fetch)).resolves.toEqual(['6.4.0.53', '6.3.0.112']);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });
});
