export const HOME_TOOLSET_DOMAINS = ['sites', 'devices', 'clients', 'wifi', 'network', 'wan', 'events', 'troubleshoot'] as const;

export const TOOLSET_DOMAINS = [...HOME_TOOLSET_DOMAINS, 'security', 'vpn', 'msp', 'health', 'reports'] as const;

export type ToolsetDomain = (typeof TOOLSET_DOMAINS)[number];

export const TOOLSET_PRESETS = {
    all: TOOLSET_DOMAINS,
    enterprise: TOOLSET_DOMAINS,
    home: HOME_TOOLSET_DOMAINS,
} as const;

export type ToolsetPreset = keyof typeof TOOLSET_PRESETS;

export type ToolsetMaxTier = 1 | 2 | 3 | 4;

export interface ToolsetSelection {
    domains: ToolsetDomain[];
    maxTier: ToolsetMaxTier;
}

const VALID_TOOLSET_TOKENS = [...TOOLSET_DOMAINS, ...Object.keys(TOOLSET_PRESETS)] as const;

export function listValidToolsets(): string[] {
    return [...VALID_TOOLSET_TOKENS];
}

export function parseToolsets(raw: string | undefined): ToolsetDomain[] {
    return parseToolsetSelection(raw).domains;
}

export function parseToolsetSelection(raw: string | undefined): ToolsetSelection {
    if (raw === undefined || raw.trim().length === 0) {
        return { domains: [...TOOLSET_PRESETS.all], maxTier: 2 };
    }

    const tokens = raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);

    if (tokens.length === 0) {
        return { domains: [...TOOLSET_PRESETS.all], maxTier: 2 };
    }

    const unknown = tokens.filter((token) => !VALID_TOOLSET_TOKENS.includes(token as (typeof VALID_TOOLSET_TOKENS)[number]));
    if (unknown.length > 0) {
        throw new Error(`Unknown OMADA_TOOLSETS value(s): ${unknown.join(', ')}. Valid toolsets: ${listValidToolsets().join(', ')}`);
    }

    if (tokens.includes('all') || tokens.includes('enterprise')) {
        return { domains: [...TOOLSET_PRESETS.all], maxTier: 2 };
    }

    const homeOnly = tokens.every((token) => token === 'home');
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

    return {
        domains: TOOLSET_DOMAINS.filter((domain) => enabled.has(domain)),
        maxTier: homeOnly ? 1 : 2,
    };
}

export function resolveToolsetMaxTier(maxTier: ToolsetMaxTier, enableWrites: boolean): ToolsetMaxTier {
    if (enableWrites && maxTier === 2) {
        return 4;
    }
    return maxTier;
}
