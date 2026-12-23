import { describe, expect, it } from 'vitest';

import { initLogger, logger } from '../../src/utils/logger.js';

describe('logger', () => {
    it('writes through all formats and levels', () => {
        initLogger('debug', 'plain', true);
        logger.debug('debug');
        logger.info('info', { ok: true });
        logger.info('empty-meta', {});
        logger.warn('warn', { err: new Error('boom') });
        logger.error('error');

        initLogger('info', 'json');
        logger.info('json');

        initLogger('error', 'gcp-json', false);
        logger.error('gcp');
        initLogger('silent');
    });
});
