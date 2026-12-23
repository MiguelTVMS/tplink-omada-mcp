import { existsSync } from 'node:fs';

import { config } from 'dotenv';

config({ path: '.env', quiet: true });

if (existsSync('.env.local')) {
    config({ path: '.env.local', override: true, quiet: true });
}
