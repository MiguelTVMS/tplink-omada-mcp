import { describe, expect, it } from 'vitest';

import { formatMac, isIpv4Address, isMacAddress, matchesIdentifier, normalizeMac, pickBestMatch } from '../../src/utils/identifiers.js';

describe('identifiers', () => {
    it('normalizes and formats MAC addresses', () => {
        expect(normalizeMac('aa:bb:cc:dd:ee:ff')).toBe('AABBCCDDEEFF');
        expect(isMacAddress('AA-BB-CC-DD-EE-FF')).toBe(true);
        expect(isMacAddress('not-a-mac')).toBe(false);
        expect(formatMac('aabbccddeeff')).toBe('AA-BB-CC-DD-EE-FF');
        expect(formatMac('short')).toBe('short');
        expect(isIpv4Address('192.168.1.10')).toBe(true);
        expect(isIpv4Address('ap-living')).toBe(false);
    });

    it('matches by name, IP, or MAC and picks exact matches', () => {
        const items = [
            { name: 'Living AP', mac: 'AA-BB-CC-DD-EE-01', ip: '192.168.1.2' },
            { name: 'Office AP', mac: 'AA-BB-CC-DD-EE-02', ip: '192.168.1.3' },
        ];
        expect(matchesIdentifier('192.168.1.2', items[0]!)).toBe(true);
        expect(matchesIdentifier('aa:bb:cc:dd:ee:01', items[0]!)).toBe(true);
        expect(matchesIdentifier('living', items[0]!)).toBe(true);
        expect(matchesIdentifier('', items[0]!)).toBe(false);
        expect(pickBestMatch('Living AP', items).match?.mac).toBe('AA-BB-CC-DD-EE-01');
        expect(pickBestMatch('AP', items).matches).toHaveLength(2);
        expect(
            pickBestMatch('Office AP', [
                { name: 'Office AP', mac: 'AA-BB-CC-DD-EE-02', ip: '192.168.1.3' },
                { name: 'Office AP Backup', mac: 'AA-BB-CC-DD-EE-03', ip: '192.168.1.4' },
            ]).match?.mac
        ).toBe('AA-BB-CC-DD-EE-02');
        expect(
            pickBestMatch('dup', [
                { name: 'dup', mac: 'AA-BB-CC-DD-EE-01' },
                { name: 'dup', mac: 'AA-BB-CC-DD-EE-02' },
            ]).match
        ).toBeUndefined();
        expect(pickBestMatch('missing', items).matches).toHaveLength(0);
    });
});
