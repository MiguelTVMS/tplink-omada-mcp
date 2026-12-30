import { describe, expect, it } from 'vitest';

import { getToolCatalogEntry, TOOL_CATALOG } from '../../src/tools/catalog.js';
import { TOOLSET_DOMAINS } from '../../src/tools/toolsets.js';

describe('tool catalog', () => {
    it('covers every toolset domain and rejects unknown names', () => {
        const domains = new Set(TOOL_CATALOG.map((item) => item.toolset));
        expect([...domains].sort()).toEqual([...TOOLSET_DOMAINS].sort());
        expect(getToolCatalogEntry('omada_wifi').toolset).toBe('wifi');
        expect(() => getToolCatalogEntry('missing')).toThrow(/Unknown tool catalog entry/);
        expect(TOOL_CATALOG.every((item) => item.tier === 1 || item.tier === 2 || item.tier === 3 || item.tier === 4)).toBe(true);
        expect(TOOL_CATALOG.some((item) => item.tier === 3)).toBe(true);
        expect(TOOL_CATALOG.some((item) => item.tier === 4)).toBe(true);
    });
});
