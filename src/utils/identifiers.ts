const MAC_PATTERN = /^[0-9a-f]{2}([:-]?[0-9a-f]{2}){5}$/i;
const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/;

export function normalizeMac(value: string): string {
    return value.replace(/[^0-9a-f]/gi, '').toUpperCase();
}

export function isMacAddress(value: string): boolean {
    return MAC_PATTERN.test(value.trim());
}

export function isIpv4Address(value: string): boolean {
    return IPV4_PATTERN.test(value.trim());
}

export function matchesIdentifier(query: string, candidate: { name?: string; hostName?: string; ip?: string; mac?: string }): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return false;
    }

    if (candidate.mac && normalizeMac(candidate.mac) === normalizeMac(query) && isMacAddress(query)) {
        return true;
    }

    if (candidate.ip && candidate.ip.toLowerCase() === needle) {
        return true;
    }

    const names = [candidate.name, candidate.hostName].filter((value): value is string => Boolean(value));
    return names.some((name) => name.toLowerCase() === needle || name.toLowerCase().includes(needle));
}

export function pickBestMatch<T extends { name?: string; hostName?: string; ip?: string; mac?: string }>(
    query: string,
    items: T[]
): { match?: T; matches: T[] } {
    const matches = items.filter((item) => matchesIdentifier(query, item));
    if (matches.length === 1) {
        return { match: matches[0], matches };
    }

    const exact = matches.filter((item) => {
        const needle = query.trim().toLowerCase();
        return (
            (item.mac && isMacAddress(query) && normalizeMac(item.mac) === normalizeMac(query)) ||
            item.ip?.toLowerCase() === needle ||
            item.name?.toLowerCase() === needle ||
            item.hostName?.toLowerCase() === needle
        );
    });

    if (exact.length === 1) {
        return { match: exact[0], matches };
    }

    return { matches };
}

export function formatMac(value: string): string {
    const hex = normalizeMac(value);
    if (hex.length !== 12) {
        return value;
    }
    return hex.match(/.{2}/g)?.join('-') ?? value;
}
