import { compareVersions, fetchControllerTags, latestStableVersion, readPinnedVersion, writePinnedVersion } from '../tests/integration/version.js';

const current = readPinnedVersion();
const latest = latestStableVersion(await fetchControllerTags());
if (!latest) {
    throw new Error('No stable mbentley/omada-controller tags were found on Docker Hub.');
}

if (compareVersions(latest, current) > 0) {
    writePinnedVersion(latest);
    process.stdout.write(`${latest}\n`);
} else {
    process.stderr.write(`Omada controller pin ${current} is current (latest stable: ${latest}).\n`);
}
