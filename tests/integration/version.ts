import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'VERSION');
const TAGS_URL = 'https://hub.docker.com/v2/repositories/mbentley/omada-controller/tags?page_size=100&ordering=last_updated';
const STABLE_VERSION = /^\d+\.\d+\.\d+\.\d+$/;
const PIN_LINE = /^OMADA_CONTROLLER_VERSION=(.*)$/m;

export function readPinnedVersion(file = VERSION_FILE): string {
    const version = PIN_LINE.exec(readFileSync(file, 'utf8'))?.[1]?.trim() ?? '';
    if (!STABLE_VERSION.test(version)) {
        throw new Error(`${file} must pin a full stable version such as OMADA_CONTROLLER_VERSION=6.4.0.53`);
    }
    return version;
}

export function writePinnedVersion(version: string, file = VERSION_FILE): void {
    if (!STABLE_VERSION.test(version)) {
        throw new Error(`Refusing to pin non-stable version "${version}"`);
    }
    writeFileSync(file, readFileSync(file, 'utf8').replace(PIN_LINE, `OMADA_CONTROLLER_VERSION=${version}`));
}

export function compareVersions(a: string, b: string): number {
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
        const difference = (left[index] ?? 0) - (right[index] ?? 0);
        if (difference !== 0) {
            return difference;
        }
    }
    return 0;
}

export function latestStableVersion(tags: readonly string[]): string | undefined {
    return tags
        .filter((tag) => STABLE_VERSION.test(tag))
        .sort(compareVersions)
        .at(-1);
}

interface TagPage {
    next: string | null;
    results: { name: string }[];
}

export async function fetchControllerTags(fetchImpl: typeof fetch = fetch): Promise<string[]> {
    const tags: string[] = [];
    let url: string | null = TAGS_URL;
    while (url) {
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) {
            throw new Error(`Docker Hub tag lookup failed with HTTP ${response.status}`);
        }
        const page = (await response.json()) as TagPage;
        tags.push(...page.results.map((tag) => tag.name));
        url = page.next;
    }
    return tags;
}
