import { describe, expect, it } from 'vitest';

import type { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer, getServerInstructions } from '../../src/server/common.js';
import { isToolRegistered, SERVER_INSTRUCTIONS, TOOL_CATALOG } from '../../src/tools/catalog.js';
import { registerAllTools } from '../../src/tools/index.js';
import { HOME_TOOLSET_DOMAINS, parseToolsetSelection, parseToolsets, resolveToolsetMaxTier, TOOLSET_DOMAINS } from '../../src/tools/toolsets.js';

function registeredNames(toolsets?: readonly (typeof TOOLSET_DOMAINS)[number][], maxTier: 1 | 2 | 3 | 4 = 2, enableWrites = false): string[] {
    const server = createServer();
    registerAllTools(server, {} as OmadaClient, toolsets, maxTier, enableWrites);
    return Object.keys((server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools).sort();
}

describe('OMADA_TOOLSETS', () => {
    it('defaults to all domains and supports the home and enterprise presets', () => {
        expect(parseToolsets(undefined)).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('all')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('enterprise')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('home')).toEqual([...HOME_TOOLSET_DOMAINS]);
        expect(parseToolsetSelection('home').maxTier).toBe(1);
        expect(parseToolsetSelection('all').maxTier).toBe(2);
        expect(parseToolsets('wifi,wan')).toEqual(['wifi', 'wan']);
        expect(parseToolsets('WAN, wifi, wifi')).toEqual(['wifi', 'wan']);
        expect(parseToolsets(' , ')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('home,wifi')).toEqual([...HOME_TOOLSET_DOMAINS]);
        expect(parseToolsetSelection('home,security')).toEqual({ domains: [...HOME_TOOLSET_DOMAINS, 'security'], maxTier: 2 });
        expect(parseToolsets('vpn,msp')).toEqual(['vpn', 'msp']);
        expect(parseToolsets('health,reports')).toEqual(['health', 'reports']);
    });

    it('rejects unknown toolset names with the valid list', () => {
        expect(() => parseToolsets('wifi,nope')).toThrow(/Unknown OMADA_TOOLSETS value\(s\): nope/);
        expect(() => parseToolsets('wifi,nope')).toThrow(
            /Valid toolsets: sites, devices, clients, wifi, network, wan, events, troubleshoot, security, vpn, msp, health, reports, all, enterprise, home/
        );
    });

    it('registers only tools from the enabled toolsets and keeps home on Tier 1', () => {
        expect(registeredNames(['wifi', 'wan'])).toEqual(['omada_rf', 'omada_wan', 'omada_wan_speed_test', 'omada_wifi']);
        expect(registeredNames(['sites'])).toEqual(['omada_fleet', 'omada_get_site', 'omada_list_sites', 'omada_overview']);
        expect(registeredNames(['health', 'reports'])).toEqual(['omada_health', 'omada_incidents', 'omada_reports']);
        expect(registeredNames()).toEqual(
            TOOL_CATALOG.filter((item) => item.tier === 1 || item.tier === 2)
                .map((item) => item.name)
                .sort()
        );
        expect(registeredNames([...HOME_TOOLSET_DOMAINS], 1)).toEqual(
            TOOL_CATALOG.filter((item) => item.tier === 1)
                .map((item) => item.name)
                .sort()
        );
        expect(registeredNames(undefined, 4, true)).toEqual(TOOL_CATALOG.map((item) => item.name).sort());
        expect(registeredNames([...HOME_TOOLSET_DOMAINS], 1, true)).toEqual(
            TOOL_CATALOG.filter((item) => item.tier === 1 || ((item.tier === 3 || item.tier === 4) && HOME_TOOLSET_DOMAINS.includes(item.toolset)))
                .map((item) => item.name)
                .sort()
        );
    });

    it('keeps writes gated and still respects domain filters when writes are enabled', () => {
        expect(resolveToolsetMaxTier(2, false)).toBe(2);
        expect(resolveToolsetMaxTier(2, true)).toBe(4);
        expect(resolveToolsetMaxTier(1, true)).toBe(1);

        const writeTool = {
            name: 'omada_create_site',
            toolset: 'sites' as const,
            description: 'planned',
            capabilities: ['sites/create'],
            tier: 3 as const,
        };
        expect(isToolRegistered(writeTool, { domains: TOOLSET_DOMAINS, maxTier: 2, enableWrites: false })).toBe(false);
        expect(isToolRegistered(writeTool, { domains: TOOLSET_DOMAINS, maxTier: 3, enableWrites: true })).toBe(true);
        expect(isToolRegistered(writeTool, { domains: HOME_TOOLSET_DOMAINS, maxTier: 1, enableWrites: true })).toBe(true);
        expect(isToolRegistered(writeTool, { domains: ['wifi'], maxTier: 3, enableWrites: true })).toBe(false);
        expect(isToolRegistered(TOOL_CATALOG[0]!, { domains: TOOLSET_DOMAINS, maxTier: 2, enableWrites: false })).toBe(true);
        expect(
            isToolRegistered(TOOL_CATALOG.find((item) => item.tier === 2)!, { domains: HOME_TOOLSET_DOMAINS, maxTier: 1, enableWrites: true })
        ).toBe(false);
        expect(SERVER_INSTRUCTIONS).toContain('OMADA_ENABLE_WRITES');
    });

    it('publishes keyword-rich server instructions and tool descriptions', () => {
        const server = createServer();
        expect(getServerInstructions(server)).toBe(SERVER_INSTRUCTIONS);
        for (const keyword of [
            'SSID',
            'WLAN',
            'VLAN',
            'DHCP',
            'DNS',
            'WAN',
            'port forwarding',
            'EAP',
            'gateway',
            'client',
            'alerts',
            'events',
            'troubleshoot',
        ]) {
            expect(SERVER_INSTRUCTIONS).toContain(keyword);
        }
        const descriptions = TOOL_CATALOG.map((item) => item.description).join('\n');
        for (const keyword of [
            'SSID',
            'WLAN',
            'VLAN',
            'DHCP',
            'DNS',
            'WAN',
            'port forwarding',
            'EAP',
            'gateway',
            'client',
            'alerts',
            'events',
            'troubleshoot',
        ]) {
            expect(descriptions).toContain(keyword);
        }
    });
});
