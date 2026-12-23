import { logger } from '../utils/logger.js';

export interface ClosableSession {
    lastAccessed: number;
    closed: boolean;
    close(): Promise<void>;
}

export class SessionManager<T extends ClosableSession> {
    private readonly sessions = new Map<string, T>();
    private sweeper?: NodeJS.Timeout;

    constructor(
        private readonly maxSessions: number,
        private readonly idleTimeoutMs: number
    ) {}

    public get size(): number {
        return this.sessions.size;
    }

    public get(sessionId: string): T | undefined {
        return this.sessions.get(sessionId);
    }

    public entries(): IterableIterator<[string, T]> {
        return this.sessions.entries();
    }

    public async add(sessionId: string, session: T): Promise<void> {
        await this.evictIfNeeded();
        this.sessions.set(sessionId, session);
    }

    public touch(sessionId: string, now = Date.now()): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.lastAccessed = now;
        }
    }

    public async remove(sessionId: string): Promise<void> {
        const session = this.sessions.get(sessionId);
        if (!session) {
            return;
        }
        this.sessions.delete(sessionId);
        await session.close();
    }

    public async evictIdle(now = Date.now()): Promise<string[]> {
        const evicted: string[] = [];
        for (const [sessionId, session] of this.sessions.entries()) {
            if (now - session.lastAccessed >= this.idleTimeoutMs) {
                await this.remove(sessionId);
                evicted.push(sessionId);
            }
        }
        if (evicted.length > 0) {
            logger.info('Evicted idle Streamable HTTP sessions', { count: evicted.length });
        }
        return evicted;
    }

    public async evictIfNeeded(): Promise<void> {
        if (this.sessions.size < this.maxSessions) {
            return;
        }

        let oldestId: string | undefined;
        let oldestAccess = Number.POSITIVE_INFINITY;
        for (const [sessionId, session] of this.sessions.entries()) {
            if (session.lastAccessed < oldestAccess) {
                oldestAccess = session.lastAccessed;
                oldestId = sessionId;
            }
        }
        if (oldestId) {
            logger.warn('Evicting least recently used Streamable HTTP session', { sessionId: oldestId, maxSessions: this.maxSessions });
            await this.remove(oldestId);
        }
    }

    public startSweeper(intervalMs = Math.min(this.idleTimeoutMs, 60_000)): void {
        if (this.sweeper) {
            return;
        }
        this.sweeper = setInterval(() => {
            void this.evictIdle();
        }, intervalMs);
        this.sweeper.unref();
    }

    public stopSweeper(): void {
        if (this.sweeper) {
            clearInterval(this.sweeper);
            this.sweeper = undefined;
        }
    }

    public async closeAll(): Promise<void> {
        this.stopSweeper();
        for (const sessionId of [...this.sessions.keys()]) {
            await this.remove(sessionId);
        }
    }
}
