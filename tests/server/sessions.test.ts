import { describe, expect, it, vi } from 'vitest';

import { SessionManager } from '../../src/server/sessions.js';

function session(lastAccessed: number) {
    return {
        lastAccessed,
        closed: false,
        close: vi.fn(async () => undefined),
    };
}

describe('SessionManager', () => {
    it('evicts idle sessions and enforces the max session cap', async () => {
        const manager = new SessionManager<ReturnType<typeof session>>(2, 1000);
        const first = session(0);
        const second = session(500);
        await manager.add('a', first);
        await manager.add('b', second);
        expect(manager.size).toBe(2);

        const third = session(2000);
        await manager.add('c', third);
        expect(manager.size).toBe(2);
        expect(first.close).toHaveBeenCalled();

        const evicted = await manager.evictIdle(4000);
        expect(evicted.length).toBeGreaterThan(0);
        await manager.closeAll();
        expect(manager.size).toBe(0);
    });

    it('touches sessions, ignores missing ids, and runs the sweeper', async () => {
        vi.useFakeTimers();
        const manager = new SessionManager<ReturnType<typeof session>>(4, 50);
        const current = session(Date.now());
        await manager.add('live', current);
        manager.touch('live');
        manager.touch('missing');
        await manager.remove('missing');
        manager.startSweeper(10);
        manager.startSweeper(10);
        current.lastAccessed = Date.now() - 100;
        await vi.advanceTimersByTimeAsync(20);
        manager.stopSweeper();
        await manager.closeAll();
        vi.useRealTimers();
    });
});
