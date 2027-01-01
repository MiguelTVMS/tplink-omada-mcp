import { describe, expect, it, vi } from 'vitest';

import { confirmField } from '../../src/server/common.js';
import { isWriteConfirmed, planDryRunWrite, REDACTED_SECRET, redactSecrets, runConfirmedWrite } from '../../src/tools/writes.js';

describe('write confirm and redaction helpers', () => {
    it('treats omitted or false confirm as a dry-run and true as a live write', async () => {
        expect(isWriteConfirmed(undefined)).toBe(false);
        expect(isWriteConfirmed(false)).toBe(false);
        expect(isWriteConfirmed(true)).toBe(true);
        expect(confirmField.parse(undefined)).toBe(false);
        expect(confirmField.parse(false)).toBe(false);
        expect(confirmField.parse(true)).toBe(true);

        const send = vi.fn(async () => ({ updated: true }));
        const planned = {
            method: 'DELETE' as const,
            path: '/openapi/v1/omada-1/sites/s1',
            body: { name: 'Home', deviceAccountSetting: { username: 'admin', password: 'Secret#1' } },
        };

        await expect(runConfirmedWrite(undefined, planned, send)).resolves.toEqual({
            dryRun: true,
            confirm: false,
            planned: {
                method: 'DELETE',
                path: '/openapi/v1/omada-1/sites/s1',
                body: { name: 'Home', deviceAccountSetting: { username: 'admin', password: REDACTED_SECRET } },
            },
        });
        await expect(runConfirmedWrite(false, planned, send)).resolves.toMatchObject({ dryRun: true, confirm: false });
        expect(send).not.toHaveBeenCalled();

        await expect(runConfirmedWrite(true, planned, send)).resolves.toEqual({ updated: true });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('redacts passwords, adopt credentials, and SSID security keys in nested bodies', () => {
        expect(
            redactSecrets({
                deviceAccountSetting: { username: 'device', password: 'Adopt#Pass1' },
                username: 'adopt-user',
                password: 'adopt-secret',
                pskSetting: { securityKey: 'wifi-secret', versionPsk: 3 },
                nested: [{ passphrase: 'other' }, { name: 'keep' }],
                empty: null,
            })
        ).toEqual({
            deviceAccountSetting: { username: 'device', password: REDACTED_SECRET },
            username: 'adopt-user',
            password: REDACTED_SECRET,
            pskSetting: { securityKey: REDACTED_SECRET, versionPsk: 3 },
            nested: [{ passphrase: REDACTED_SECRET }, { name: 'keep' }],
            empty: null,
        });
        expect(redactSecrets('plain')).toBe('plain');
        expect(planDryRunWrite({ method: 'POST', path: '/openapi/v1/omada-1/sites/s1/devices/AA/reboot' })).toEqual({
            dryRun: true,
            confirm: false,
            planned: { method: 'POST', path: '/openapi/v1/omada-1/sites/s1/devices/AA/reboot' },
        });
    });
});
