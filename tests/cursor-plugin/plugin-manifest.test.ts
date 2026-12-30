import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pluginPath = path.join(repoRoot, '.cursor-plugin/plugin.json');
const mcpPath = path.join(repoRoot, 'mcp.json');
const logoPath = path.join(repoRoot, 'assets/logo.svg');
const packagePath = path.join(repoRoot, 'package.json');
const skillPath = path.join(repoRoot, 'skills/tplink-omada/SKILL.md');

const ALLOWED_SCHEMA_KEYWORDS = new Set(['type', 'title', 'description', 'default', 'enum', 'const', 'properties', 'required', 'items']);
const PLACEHOLDER = /\$\{([A-Z][A-Z0-9_]*)\}/g;

interface PluginAuthor {
    name: string;
    url?: string;
}

interface PluginVariableProperty {
    type?: string;
    title?: string;
    description?: string;
    default?: string;
    enum?: string[];
    const?: string;
    properties?: Record<string, PluginVariableProperty>;
    required?: string[];
    items?: PluginVariableProperty;
}

interface PluginVariables {
    type: string;
    properties: Record<string, PluginVariableProperty>;
    required?: string[];
}

interface PluginManifest {
    name: string;
    displayName?: string;
    version: string;
    description: string;
    author: PluginAuthor | string;
    homepage?: string;
    repository?: string;
    license?: string;
    keywords?: string[];
    logo?: string;
    mcpServers?: unknown;
    variables?: PluginVariables;
}

interface McpConfig {
    mcpServers: Record<
        string,
        {
            command?: string;
            args?: string[];
            env?: Record<string, string>;
        }
    >;
}

function readJson<T>(filePath: string): T {
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function collectSchemaKeywords(value: unknown, keywords: Set<string>): void {
    if (Array.isArray(value)) {
        for (const item of value) {
            collectSchemaKeywords(item, keywords);
        }
        return;
    }
    if (value === null || typeof value !== 'object') {
        return;
    }
    for (const [key, nested] of Object.entries(value)) {
        keywords.add(key);
        collectSchemaKeywords(nested, keywords);
    }
}

function collectPlaceholders(value: unknown, names: Set<string>): void {
    if (typeof value === 'string') {
        for (const match of value.matchAll(PLACEHOLDER)) {
            if (match[1]) {
                names.add(match[1]);
            }
        }
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            collectPlaceholders(item, names);
        }
        return;
    }
    if (value === null || typeof value !== 'object') {
        return;
    }
    for (const nested of Object.values(value)) {
        collectPlaceholders(nested, names);
    }
}

describe('cursor plugin manifest', () => {
    const plugin = readJson<PluginManifest>(pluginPath);
    const mcp = readJson<McpConfig>(mcpPath);
    const pkg = readJson<{ version: string }>(packagePath);

    it('parses plugin.json and mcp.json as valid JSON', () => {
        expect(plugin.name).toBe('tplink-omada-mcp');
        expect(mcp.mcpServers.omada).toBeDefined();
    });

    it('keeps marketplace metadata aligned with the package', () => {
        expect(plugin.displayName).toBe('TP-Link Omada MCP');
        expect(plugin.version).toBe(pkg.version);
        expect(plugin.description.toLowerCase()).toContain('unofficial');
        expect(plugin.description.toLowerCase()).toMatch(/not affiliated with tp-link|not affiliated with tplink/);
        expect(plugin.homepage).toBe('https://github.com/MiguelTVMS/tplink-omada-mcp');
        expect(plugin.repository).toBe('https://github.com/MiguelTVMS/tplink-omada-mcp');
        expect(plugin.license).toBe('MIT');
        expect(plugin.keywords?.length).toBeGreaterThan(0);
        expect(plugin.logo).toBe('assets/logo.svg');
        expect(plugin.mcpServers).toBeUndefined();
    });

    it('declares author as an object with name and url', () => {
        expect(typeof plugin.author).toBe('object');
        expect(plugin.author).not.toBeNull();
        const author = plugin.author as PluginAuthor;
        expect(author.name).toBe('João Miguel Marques Silva');
        expect(author.url).toBe('https://github.com/MiguelTVMS');
    });

    it('commits the logo referenced by the manifest', () => {
        expect(existsSync(logoPath)).toBe(true);
        const svg = readFileSync(logoPath, 'utf8');
        expect(svg).toContain('viewBox="0 0 512 512"');
        expect(svg).toContain('aria-label="TP-Link Omada MCP"');
        expect(svg.replace(/aria-label="[^"]*"/, '').toLowerCase()).not.toContain('tp-link');
    });

    it('declares every mcp.json placeholder in variables.properties', () => {
        expect(plugin.variables?.type).toBe('object');
        const properties = plugin.variables?.properties ?? {};
        const declared = new Set(Object.keys(properties));
        const placeholders = new Set<string>();
        collectPlaceholders(mcp, placeholders);

        expect(placeholders.size).toBeGreaterThan(0);
        for (const name of placeholders) {
            expect(declared.has(name), `${name} is used in mcp.json but missing from variables.properties`).toBe(true);
        }
        for (const name of declared) {
            expect(placeholders.has(name), `${name} is declared in variables.properties but unused in mcp.json`).toBe(true);
        }
        for (const required of plugin.variables?.required ?? []) {
            expect(declared.has(required), `${required} is required but not declared`).toBe(true);
        }
    });

    it('forwards OMADA_ENABLE_WRITES with a false default', () => {
        const writes = plugin.variables?.properties.OMADA_ENABLE_WRITES;
        expect(writes).toBeDefined();
        expect(writes?.default).toBe('false');
        expect(writes?.enum).toEqual(['true', 'false']);
        expect(mcp.mcpServers.omada.env?.OMADA_ENABLE_WRITES).toBe('${OMADA_ENABLE_WRITES}');
    });

    it('uses only supported JSON Schema keywords in variables', () => {
        const keywords = new Set<string>();
        collectSchemaKeywords(plugin.variables, keywords);
        for (const keyword of keywords) {
            if (plugin.variables?.properties && keyword in plugin.variables.properties) {
                continue;
            }
            expect(ALLOWED_SCHEMA_KEYWORDS.has(keyword), `unsupported variables keyword: ${keyword}`).toBe(true);
        }
    });

    it('starts the published package through npx without embedding secrets', () => {
        const server = mcp.mcpServers.omada;
        expect(server.command).toBe('npx');
        expect(server.args).toEqual(['-y', 'tplink-omada-mcp']);
        const serialized = `${readFileSync(pluginPath, 'utf8')}\n${readFileSync(mcpPath, 'utf8')}`;
        expect(serialized).not.toMatch(/AK-[A-Za-z0-9]/);
        expect(serialized.toLowerCase()).not.toContain('client_secret=');
    });

    it('ships a skill with the required frontmatter', () => {
        expect(existsSync(skillPath)).toBe(true);
        const skill = readFileSync(skillPath, 'utf8');
        expect(skill.startsWith('---\n')).toBe(true);
        expect(skill).toContain('name: tplink-omada');
        expect(skill).toMatch(/^description:\s+\S+/m);
    });
});
