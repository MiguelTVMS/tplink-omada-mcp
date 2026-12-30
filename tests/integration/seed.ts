import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'dotenv';

import { CONTROLLER_URL, type ControllerInfo, ControllerSession } from './controller.js';

export const INTEGRATION_DIR = path.dirname(fileURLToPath(import.meta.url));
export const CREDENTIALS_FILE = path.join(INTEGRATION_DIR, '.env.integration');

export const SITE_NAME = 'MCP Integration';
export const SSID_NAME = 'MCP-Integration';
const ADMIN_USER = 'mcp-integration';
const DEVICE_USER = 'mcp-device';

const API_KEY_MODE = 2;
const FULL_ACCESS = 1;
const ALL_SITES = 0;
const ALL_BANDS = 7;

export interface SeededController {
    omadacId: string;
    siteId: string;
    apiKey: string;
    adminPassword: string;
}

/** Random throwaway password that satisfies the controller's complexity rules. */
function throwawayPassword(): string {
    const hex = randomBytes(8).toString('hex');
    const spaced = [...hex].map((char, index) => `${char}${index % 2 === 0 ? 'K' : 'q'}`).join('');
    return `Mcp#${spaced}!`;
}

export function readCredentials(): SeededController | undefined {
    if (!existsSync(CREDENTIALS_FILE)) {
        return undefined;
    }
    const values = parse(readFileSync(CREDENTIALS_FILE));
    const { OMADA_OMADAC_ID: omadacId, OMADA_SITE_ID: siteId, OMADA_API_KEY: apiKey, INTEGRATION_ADMIN_PASSWORD: adminPassword } = values;
    if (!omadacId || !siteId || !apiKey || !adminPassword) {
        return undefined;
    }
    return { omadacId, siteId, apiKey, adminPassword };
}

export function clearCredentials(): void {
    rmSync(CREDENTIALS_FILE, { force: true });
}

function writeCredentials(seeded: SeededController): void {
    const lines = [
        '# Throwaway credentials for the local Docker test controller. Do not commit.',
        `OMADA_BASE_URL=${CONTROLLER_URL}`,
        `OMADA_OMADAC_ID=${seeded.omadacId}`,
        `OMADA_SITE_ID=${seeded.siteId}`,
        `OMADA_API_KEY=${seeded.apiKey}`,
        'OMADA_STRICT_SSL=false',
        `INTEGRATION_ADMIN_USER=${ADMIN_USER}`,
        `INTEGRATION_ADMIN_PASSWORD='${seeded.adminPassword}'`,
        '',
    ];
    writeFileSync(CREDENTIALS_FILE, lines.join('\n'), { mode: 0o600 });
}

export function controllerEnv(seeded: SeededController): Record<string, string> {
    return {
        OMADA_BASE_URL: CONTROLLER_URL,
        OMADA_OMADAC_ID: seeded.omadacId,
        OMADA_SITE_ID: seeded.siteId,
        OMADA_API_KEY: seeded.apiKey,
        OMADA_STRICT_SSL: 'false',
    };
}

/**
 * Completes the 6.4 first-run setup through the same web API calls the setup wizard makes,
 * then creates a Full Access Open API key.
 */
export async function seedController(info: ControllerInfo): Promise<SeededController> {
    if (info.configured || info.registeredRoot) {
        const existing = readCredentials();
        if (info.configured && existing?.omadacId === info.omadacId) {
            return existing;
        }
        throw new Error(
            'The controller is already set up and no matching harness credentials exist. Run `npm run integration:down` and start again.'
        );
    }

    const session = new ControllerSession();
    const adminPassword = throwawayPassword();

    await session.call('POST', '/api/v2/anon/cloud/status', { enable: false });
    await session.call('POST', '/api/v2/anon/local/register', { username: ADMIN_USER, password: adminPassword });
    const login = await session.call<{ token: string }>('POST', '/api/v2/login', { username: ADMIN_USER, password: adminPassword });
    session.setToken(login.token);

    const setup = await session.call<{ siteId: string }>('POST', '/api/v2/anon/cmd/wizardConfigForLocal', {
        orgName: SITE_NAME,
        region: 'United States',
        timeZone: 'UTC',
        language: 1,
        expImprove: false,
        username: DEVICE_USER,
        password: throwawayPassword(),
        networkConfig: {
            enable: true,
            name: 'network',
            devices: [],
            ssidName: SSID_NAME,
            ssidPassword: throwawayPassword(),
            ssidBand: ALL_BANDS,
        },
    });

    const cloud = await session.call<{ enable: boolean }>('GET', `/${info.omadacId}/api/v2/cloud/status`);
    if (cloud.enable) {
        throw new Error('Cloud Access is still enabled on the test controller.');
    }

    const application = await session.call<{ apiKey: string }>('POST', `/${info.omadacId}/api/v2/open-api/applications`, {
        name: 'mcp-integration',
        description: 'Throwaway key for the local integration harness',
        mode: API_KEY_MODE,
        expireTime: null,
        apiKeyPermission: FULL_ACCESS,
        permission: { sitePrivilege: ALL_SITES },
    });

    const seeded = { omadacId: info.omadacId, siteId: setup.siteId, apiKey: application.apiKey, adminPassword };
    writeCredentials(seeded);
    return seeded;
}
