import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadConfigFromEnv, toConnectionConfig } from '../../src/config.js';
import { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer } from '../../src/server/common.js';
import { registerAllTools } from '../../src/tools/index.js';

import { ControllerSession } from './controller.js';
import { controllerEnv, readCredentials, type SeededController, SITE_NAME, SSID_NAME } from './seed.js';
import { readPinnedVersion } from './version.js';

describe('Docker Omada controller', () => {
    let seeded: SeededController;
    let client: Client;

    async function callTool(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError, `${name}: ${JSON.stringify(result.content)}`).not.toBe(true);
        return result.structuredContent as Record<string, unknown>;
    }

    beforeAll(async () => {
        const credentials = readCredentials();
        if (!credentials) {
            throw new Error('No seeded controller found. Run `npm run test:integration`.');
        }
        seeded = credentials;

        const info = await new ControllerSession().info();
        expect(info.omadacId).toBe(seeded.omadacId);
        expect(info.controllerVer).toBe(readPinnedVersion());

        // Built only from the harness credentials, so the developer's .env is never used.
        const config = loadConfigFromEnv(controllerEnv(seeded));
        const server = createServer();
        registerAllTools(server, new OmadaClient(toConnectionConfig(config)));
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        client = new Client({ name: 'integration-tests', version: '0.0.0' });
        await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    });

    afterAll(async () => {
        await client.close();
    });

    it('lists the seeded site', async () => {
        const result = await callTool('omada_list_sites');
        expect(result.sites).toEqual(expect.arrayContaining([expect.objectContaining({ siteId: seeded.siteId, name: SITE_NAME })]));
    });

    it('reads the seeded site and overview', async () => {
        expect(JSON.stringify(await callTool('omada_get_site'))).toContain(SITE_NAME);
        expect(JSON.stringify(await callTool('omada_overview'))).toContain(readPinnedVersion());
    });

    it('reads the seeded Wi-Fi network', async () => {
        expect(JSON.stringify(await callTool('omada_wifi'))).toContain(SSID_NAME);
    });

    it.each(['omada_network', 'omada_list_devices', 'omada_find_clients', 'omada_events', 'omada_security_policy'])(
        'answers %s on an empty controller',
        async (name) => {
            expect(await callTool(name)).toBeTypeOf('object');
        }
    );
});
