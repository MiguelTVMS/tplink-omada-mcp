import pino from 'pino';

type LogFields = Record<string, unknown>;

type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

type LogFormat = 'plain' | 'json' | 'gcp-json';

const levelToSeverity: Record<string, string> = {
    trace: 'DEBUG',
    debug: 'DEBUG',
    info: 'INFO',
    warn: 'WARNING',
    error: 'ERROR',
    fatal: 'CRITICAL',
};

let instance: pino.Logger;

function createLogger(level: LogLevel = 'info', format: LogFormat = 'plain', useStderr = false): pino.Logger {
    const baseConfig: pino.LoggerOptions = {
        level,
        base: undefined,
        messageKey: 'message',
        timestamp: pino.stdTimeFunctions.isoTime,
    };

    if (format === 'gcp-json') {
        baseConfig.formatters = {
            level(label) {
                return { severity: levelToSeverity[label] ?? label.toUpperCase() };
            },
        };
    } else if (format === 'plain') {
        baseConfig.formatters = {
            level(label) {
                return { level: label.toUpperCase() };
            },
        };
    }

    return useStderr ? pino(baseConfig, process.stderr) : pino(baseConfig);
}

instance = createLogger('info');

/**
 * Initialize the logger with a specific log level and format.
 * This should be called once during application startup.
 */
export function initLogger(level: LogLevel, format: LogFormat = 'plain', useStderr = false): void {
    instance = createLogger(level, format, useStderr);
}

function normalizeMeta(meta?: LogFields): LogFields | undefined {
    if (!meta) {
        return undefined;
    }

    const normalized: LogFields = {};
    for (const [key, value] of Object.entries(meta)) {
        if (value instanceof Error) {
            normalized[key] = { message: value.message, stack: value.stack };
            continue;
        }

        normalized[key] = value;
    }

    return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function write(level: LogLevel, message: string, meta?: LogFields): void {
    const fields = normalizeMeta(meta);
    if (fields) {
        instance[level](fields, message);
    } else {
        instance[level](message);
    }
}

export const logger = {
    debug(message: string, meta?: LogFields) {
        write('debug', message, meta);
    },
    info(message: string, meta?: LogFields) {
        write('info', message, meta);
    },
    warn(message: string, meta?: LogFields) {
        write('warn', message, meta);
    },
    error(message: string, meta?: LogFields) {
        write('error', message, meta);
    },
};
