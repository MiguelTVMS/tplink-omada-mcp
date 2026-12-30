import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { OmadaClient } from '../src/omadaClient/index.js';
import { createServer } from '../src/server/common.js';
import { TOOL_CATALOG } from '../src/tools/catalog.js';
import { registerAllTools } from '../src/tools/index.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const capabilityMap = readFileSync(path.join(repoRoot, 'docs/capability-map.md'), 'utf8');

interface AccessLeaf {
    path: string;
    implemented: boolean;
}

function section(markdown: string, start: string, end?: string): string {
    const startIndex = markdown.indexOf(start);
    if (startIndex < 0) {
        throw new Error(`Missing section: ${start}`);
    }
    const from = startIndex + start.length;
    const endIndex = end ? markdown.indexOf(end, from) : markdown.length;
    return markdown.slice(from, endIndex < 0 ? markdown.length : endIndex);
}

const CAPABILITY_PATH = /(?<![/\w-])((?:sites|devices|clients|wifi|network|wan|events|troubleshoot|security|vpn|msp|health|reports)\/[a-z0-9-]+)\b/;

function parseAccessTree(markdown: string): AccessLeaf[] {
    const tree = section(markdown, '## Section 1', '## Section 2');
    const leaves: AccessLeaf[] = [];
    for (const line of tree.split('\n')) {
        const match = line.match(CAPABILITY_PATH);
        if (!match?.[1]) {
            continue;
        }
        if (!line.includes('[read]') && !line.includes('[write]') && !line.includes('[action]')) {
            continue;
        }
        leaves.push({
            path: match[1],
            implemented: line.includes('✅'),
        });
    }
    return leaves;
}

function parseToolTree(markdown: string): { tools: string[]; capabilities: string[] } {
    const tree = section(markdown, '## Section 2');
    const tools = [...tree.matchAll(/\b(omada_[a-z0-9_]+)\b/g)].map((match) => match[1]!).filter((name, index, all) => all.indexOf(name) === index);
    const capabilities = [...tree.matchAll(new RegExp(CAPABILITY_PATH, 'g'))]
        .map((match) => match[1]!)
        .filter((item, index, all) => all.indexOf(item) === index);
    return { tools, capabilities };
}

function registeredToolNames(enableWrites = true): string[] {
    const server = createServer();
    registerAllTools(server, {} as OmadaClient, undefined, enableWrites ? 4 : 2, enableWrites);
    const registered = (server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools;
    return Object.keys(registered).sort();
}

describe('capability map drift check', () => {
    const accessLeaves = parseAccessTree(capabilityMap);
    const toolTree = parseToolTree(capabilityMap);
    const liveTools = registeredToolNames();
    const catalogTools = TOOL_CATALOG.map((item) => item.name).sort();

    it('lists every registered MCP tool in tools/ and no extras', () => {
        expect(toolTree.tools.sort()).toEqual(liveTools);
        expect(catalogTools).toEqual(liveTools);
    });

    it('references only implemented capability paths from tools/', () => {
        const implemented = new Set(accessLeaves.filter((leaf) => leaf.implemented).map((leaf) => leaf.path));
        const known = new Set(accessLeaves.map((leaf) => leaf.path));
        for (const capability of toolTree.capabilities) {
            expect(known.has(capability), `${capability} is missing from omada-mcp/`).toBe(true);
            expect(implemented.has(capability), `${capability} is not marked implemented`).toBe(true);
        }
    });

    it('references every implemented capability from at least one tool', () => {
        const referenced = new Set(toolTree.capabilities);
        for (const leaf of accessLeaves.filter((item) => item.implemented)) {
            expect(referenced.has(leaf.path), `${leaf.path} is implemented but unused by tools/`).toBe(true);
        }
    });

    it('marks shipped write and pending leaves implemented', () => {
        const shipped = [
            ['sites/create', 'tier-3'],
            ['sites/update', 'tier-3'],
            ['devices/reboot', 'tier-3'],
            ['devices/adopt', 'tier-3'],
            ['clients/block', 'tier-3'],
            ['wifi/ssid-update', 'tier-3'],
            ['network/lan-create', 'tier-3'],
            ['wan/port-forward-create', 'tier-3'],
            ['devices/pending', 'tier-4'],
            ['clients/known', 'tier-4'],
            ['clients/unblock', 'tier-4'],
            ['network/dhcp-reservation-create', 'tier-4'],
            ['network/dhcp-reservation-delete', 'tier-4'],
            ['network/lan-delete', 'tier-4'],
            ['wan/port-forward-delete', 'tier-4'],
        ] as const;
        for (const [path, tier] of shipped) {
            const leaf = accessLeaves.find((item) => item.path === path);
            expect(leaf, `${path} is missing from the access tree`).toBeDefined();
            expect(leaf?.implemented, `${path} must be implemented`).toBe(true);
            expect(capabilityMap).toMatch(new RegExp(`${path.replace('/', '\\/')}\\s+\\[(?:write|read)\\]\\s+\\[${tier}\\].*✅`));
        }
        expect(
            registeredToolNames(false).some((name) => name.startsWith('omada_create_') || name.includes('reboot') || name.includes('delete_'))
        ).toBe(false);
        expect(registeredToolNames(false)).toContain('omada_list_devices');
    });
});
