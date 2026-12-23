import { describe, expect, it } from 'vitest';

import type { OmadaClient } from '../../src/omadaClient/index.js';
import { createServer, getServerInstructions } from '../../src/server/common.js';
import { SERVER_INSTRUCTIONS, TOOL_CATALOG } from '../../src/tools/catalog.js';
import { registerAllTools } from '../../src/tools/index.js';
import { parseToolsets, TOOLSET_DOMAINS } from '../../src/tools/toolsets.js';

function registeredNames(toolsets?: readonly (typeof TOOLSET_DOMAINS)[number][]): string[] {
    const server = createServer();
    registerAllTools(server, {} as OmadaClient, toolsets);
    return Object.keys((server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools).sort();
}

describe('OMADA_TOOLSETS', () => {
    it('defaults to all domains and supports the home preset', () => {
        expect(parseToolsets(undefined)).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('all')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('home')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('wifi,wan')).toEqual(['wifi', 'wan']);
        expect(parseToolsets('WAN, wifi, wifi')).toEqual(['wifi', 'wan']);
        expect(parseToolsets(' , ')).toEqual([...TOOLSET_DOMAINS]);
        expect(parseToolsets('home,wifi')).toEqual([...TOOLSET_DOMAINS]);
    });

    it('rejects unknown toolset names with the valid list', () => {
        expect(() => parseToolsets('wifi,vpn')).toThrow(/Unknown OMADA_TOOLSETS value\(s\): vpn/);
        expect(() => parseToolsets('wifi,vpn')).toThrow(
            /Valid toolsets: sites, devices, clients, wifi, network, wan, events, troubleshoot, all, home/
        );
    });

    it('registers only tools from the enabled toolsets', () => {
        expect(registeredNames(['wifi', 'wan'])).toEqual(['omada_wan', 'omada_wifi']);
        expect(registeredNames(['sites'])).toEqual(['omada_get_site', 'omada_list_sites', 'omada_overview']);
        expect(registeredNames()).toHaveLength(TOOL_CATALOG.length);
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
