export const TOOLSET_DOMAINS = ['sites', 'devices', 'clients', 'wifi', 'network', 'wan', 'events', 'troubleshoot'] as const;

export type ToolsetDomain = (typeof TOOLSET_DOMAINS)[number];

export const TOOLSET_PRESETS = {
    all: TOOLSET_DOMAINS,
    home: TOOLSET_DOMAINS,
} as const;

export type ToolsetPreset = keyof typeof TOOLSET_PRESETS;

const VALID_TOOLSET_TOKENS = [...TOOLSET_DOMAINS, ...Object.keys(TOOLSET_PRESETS)] as const;

export function listValidToolsets(): string[] {
    return [...VALID_TOOLSET_TOKENS];
}

export function parseToolsets(raw: string | undefined): ToolsetDomain[] {
    if (raw === undefined || raw.trim().length === 0) {
        return [...TOOLSET_PRESETS.all];
    }

    const tokens = raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);

    if (tokens.length === 0) {
        return [...TOOLSET_PRESETS.all];
    }

    const unknown = tokens.filter((token) => !VALID_TOOLSET_TOKENS.includes(token as (typeof VALID_TOOLSET_TOKENS)[number]));
    if (unknown.length > 0) {
        throw new Error(`Unknown OMADA_TOOLSETS value(s): ${unknown.join(', ')}. Valid toolsets: ${listValidToolsets().join(', ')}`);
    }

    if (tokens.includes('all')) {
        return [...TOOLSET_PRESETS.all];
    }

    const enabled = new Set<ToolsetDomain>();
    for (const token of tokens) {
        if (token === 'home') {
            for (const domain of TOOLSET_PRESETS.home) {
                enabled.add(domain);
            }
            continue;
        }
        enabled.add(token as ToolsetDomain);
    }

    return TOOLSET_DOMAINS.filter((domain) => enabled.has(domain));
}
