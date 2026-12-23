import { existsSync, readFileSync } from 'node:fs';

import { z } from 'zod';

import { isValidBindAddress, isValidOrigin } from './utils/config-validations.js';

function emptyToUndefined(value: unknown): unknown {
    if (typeof value !== 'string') {
        return value;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
}

const optionalEnvString = (name: string) =>
    z.preprocess(
        emptyToUndefined,
        z
            .string({ error: `${name} must be a string` })
            .min(1, `${name} must not be empty`)
            .optional()
    );

const booleanStringSchema = (defaultValue: boolean) =>
    z.preprocess(
        emptyToUndefined,
        z
            .enum(['true', 'false'])
            .optional()
            .transform((value) => {
                if (value === undefined) {
                    return defaultValue;
                }
                return value === 'true';
            })
    );

const numericStringSchema = z.preprocess(
    emptyToUndefined,
    z
        .string()
        .optional()
        .transform((value) => (value ? Number.parseInt(value, 10) : undefined))
        .pipe(z.number().int().positive().optional())
);

const listStringSchema = z.preprocess(
    emptyToUndefined,
    z
        .string()
        .optional()
        .transform((value) =>
            value
                ? value
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean)
                : undefined
        )
);

export type AuthMode = 'api-key' | 'client-credentials';

export interface OmadaConnectionConfig {
    baseUrl: string;
    omadacId: string;
    mspId?: string;
    siteId?: string;
    authMode: AuthMode;
    apiKey?: string;
    clientId?: string;
    clientSecret?: string;
    strictSsl: boolean;
    caCertPath?: string;
    caCert?: string;
    requestTimeout: number;
}

export interface EnvironmentConfig extends OmadaConnectionConfig {
    logLevel: 'debug' | 'info' | 'warn' | 'error' | 'silent';
    logFormat: 'plain' | 'json' | 'gcp-json';
    useHttp: boolean;
    httpPort: number;
    httpBindAddr: string;
    httpPath: string;
    httpEnableHealthcheck: boolean;
    httpHealthcheckPath: string;
    httpAllowCors: boolean;
    httpAllowedOrigins: string[];
    httpAuthToken?: string;
    httpMaxSessions: number;
    httpSessionIdleTimeoutMs: number;
    startupWarnings: string[];
}

const envSchema = z
    .object({
        baseUrl: z.preprocess(emptyToUndefined, z.url({ error: 'OMADA_BASE_URL must be a valid URL' })),
        omadacId: z.preprocess(emptyToUndefined, z.string({ error: 'OMADA_OMADAC_ID is required' }).min(1, 'OMADA_OMADAC_ID must not be empty')),
        mspId: optionalEnvString('OMADA_MSP_ID'),
        siteId: optionalEnvString('OMADA_SITE_ID'),
        apiKey: optionalEnvString('OMADA_API_KEY'),
        clientId: optionalEnvString('OMADA_CLIENT_ID'),
        clientSecret: optionalEnvString('OMADA_CLIENT_SECRET'),
        strictSsl: booleanStringSchema(true),
        caCertPath: optionalEnvString('OMADA_CA_CERT_PATH'),
        requestTimeout: numericStringSchema,
        logLevel: z.preprocess(emptyToUndefined, z.enum(['debug', 'info', 'warn', 'error', 'silent']).optional().default('info')),
        logFormat: z.preprocess(emptyToUndefined, z.enum(['plain', 'json', 'gcp-json']).optional().default('plain')),
        useHttp: booleanStringSchema(false),
        httpPort: numericStringSchema,
        httpBindAddr: optionalEnvString('MCP_HTTP_BIND_ADDR'),
        httpPath: optionalEnvString('MCP_HTTP_PATH'),
        httpEnableHealthcheck: booleanStringSchema(true),
        httpHealthcheckPath: optionalEnvString('MCP_HTTP_HEALTHCHECK_PATH'),
        httpAllowCors: booleanStringSchema(false),
        httpAllowedOrigins: listStringSchema,
        httpAuthToken: optionalEnvString('MCP_HTTP_AUTH_TOKEN'),
        httpMaxSessions: numericStringSchema,
        httpSessionIdleTimeoutMs: numericStringSchema,
    })
    .superRefine((data, ctx) => {
        const hasApiKey = Boolean(data.apiKey);
        const hasClientCredentials = Boolean(data.clientId && data.clientSecret);

        if (!hasApiKey && !hasClientCredentials) {
            ctx.addIssue({
                code: 'custom',
                message: 'Provide OMADA_API_KEY, or both OMADA_CLIENT_ID and OMADA_CLIENT_SECRET',
                path: ['apiKey'],
            });
        }

        if (data.apiKey && !data.apiKey.startsWith('AK-')) {
            ctx.addIssue({
                code: 'custom',
                message: 'OMADA_API_KEY must start with AK-',
                path: ['apiKey'],
            });
        }

        if (data.useHttp && !data.httpAuthToken) {
            ctx.addIssue({
                code: 'custom',
                message: 'MCP_HTTP_AUTH_TOKEN is required when MCP_SERVER_USE_HTTP=true',
                path: ['httpAuthToken'],
            });
        }

        if (data.httpBindAddr && !isValidBindAddress(data.httpBindAddr)) {
            ctx.addIssue({
                code: 'custom',
                message: 'MCP_HTTP_BIND_ADDR must be a valid IPv4 or IPv6 address',
                path: ['httpBindAddr'],
            });
        }

        if (data.httpAllowedOrigins) {
            for (const origin of data.httpAllowedOrigins) {
                if (!isValidOrigin(origin)) {
                    ctx.addIssue({
                        code: 'custom',
                        message: `MCP_HTTP_ALLOWED_ORIGINS contains invalid origin: ${origin}`,
                        path: ['httpAllowedOrigins'],
                    });
                }
            }
        }

        if (data.caCertPath && !existsSync(data.caCertPath)) {
            ctx.addIssue({
                code: 'custom',
                message: `OMADA_CA_CERT_PATH does not exist: ${data.caCertPath}`,
                path: ['caCertPath'],
            });
        }
    });

const ENV_FIELD_NAMES: Record<string, string> = {
    baseUrl: 'OMADA_BASE_URL',
    omadacId: 'OMADA_OMADAC_ID',
    mspId: 'OMADA_MSP_ID',
    siteId: 'OMADA_SITE_ID',
    apiKey: 'OMADA_API_KEY',
    clientId: 'OMADA_CLIENT_ID',
    clientSecret: 'OMADA_CLIENT_SECRET',
    strictSsl: 'OMADA_STRICT_SSL',
    caCertPath: 'OMADA_CA_CERT_PATH',
    requestTimeout: 'OMADA_TIMEOUT',
    logLevel: 'MCP_SERVER_LOG_LEVEL',
    logFormat: 'MCP_SERVER_LOG_FORMAT',
    useHttp: 'MCP_SERVER_USE_HTTP',
    httpPort: 'MCP_HTTP_PORT',
    httpBindAddr: 'MCP_HTTP_BIND_ADDR',
    httpPath: 'MCP_HTTP_PATH',
    httpEnableHealthcheck: 'MCP_HTTP_ENABLE_HEALTHCHECK',
    httpHealthcheckPath: 'MCP_HTTP_HEALTHCHECK_PATH',
    httpAllowCors: 'MCP_HTTP_ALLOW_CORS',
    httpAllowedOrigins: 'MCP_HTTP_ALLOWED_ORIGINS',
    httpAuthToken: 'MCP_HTTP_AUTH_TOKEN',
    httpMaxSessions: 'MCP_HTTP_MAX_SESSIONS',
    httpSessionIdleTimeoutMs: 'MCP_HTTP_SESSION_IDLE_TIMEOUT_MS',
};

function formatConfigIssue(issue: { message: string; path: PropertyKey[] }): string {
    const field = typeof issue.path[0] === 'string' ? issue.path[0] : undefined;
    const envName = field ? ENV_FIELD_NAMES[field] : undefined;
    if (envName && !issue.message.includes(envName)) {
        return `${envName}: ${issue.message}`;
    }
    return issue.message;
}

function readCaCert(path: string | undefined): string | undefined {
    if (!path) {
        return undefined;
    }
    return readFileSync(path, 'utf8');
}

export function loadConfigFromEnv(env: NodeJS.ProcessEnv = process.env): EnvironmentConfig {
    const parsed = envSchema.safeParse({
        baseUrl: env.OMADA_BASE_URL,
        omadacId: env.OMADA_OMADAC_ID,
        mspId: env.OMADA_MSP_ID,
        siteId: env.OMADA_SITE_ID,
        apiKey: env.OMADA_API_KEY,
        clientId: env.OMADA_CLIENT_ID,
        clientSecret: env.OMADA_CLIENT_SECRET,
        strictSsl: env.OMADA_STRICT_SSL,
        caCertPath: env.OMADA_CA_CERT_PATH,
        requestTimeout: env.OMADA_TIMEOUT,
        logLevel: env.MCP_SERVER_LOG_LEVEL,
        logFormat: env.MCP_SERVER_LOG_FORMAT,
        useHttp: env.MCP_SERVER_USE_HTTP,
        httpPort: env.MCP_HTTP_PORT,
        httpBindAddr: env.MCP_HTTP_BIND_ADDR,
        httpPath: env.MCP_HTTP_PATH,
        httpEnableHealthcheck: env.MCP_HTTP_ENABLE_HEALTHCHECK,
        httpHealthcheckPath: env.MCP_HTTP_HEALTHCHECK_PATH,
        httpAllowCors: env.MCP_HTTP_ALLOW_CORS,
        httpAllowedOrigins: env.MCP_HTTP_ALLOWED_ORIGINS,
        httpAuthToken: env.MCP_HTTP_AUTH_TOKEN,
        httpMaxSessions: env.MCP_HTTP_MAX_SESSIONS,
        httpSessionIdleTimeoutMs: env.MCP_HTTP_SESSION_IDLE_TIMEOUT_MS,
    });

    if (!parsed.success) {
        const messages = parsed.error.issues.map((issue) => formatConfigIssue(issue));
        throw new Error(`Invalid environment configuration:\n${messages.join('\n')}`);
    }

    const warnings: string[] = [];
    const httpAllowedOrigins = parsed.data.httpAllowedOrigins ?? ['127.0.0.1', 'localhost'];
    if (httpAllowedOrigins.includes('*')) {
        warnings.push('Wildcard (*) origin is enabled. Use this only for local development.');
    }

    const authMode: AuthMode = parsed.data.apiKey ? 'api-key' : 'client-credentials';

    return {
        baseUrl: parsed.data.baseUrl.replace(/\/$/, ''),
        omadacId: parsed.data.omadacId,
        mspId: parsed.data.mspId,
        siteId: parsed.data.siteId,
        authMode,
        apiKey: parsed.data.apiKey,
        clientId: parsed.data.clientId,
        clientSecret: parsed.data.clientSecret,
        strictSsl: parsed.data.strictSsl,
        caCertPath: parsed.data.caCertPath,
        caCert: readCaCert(parsed.data.caCertPath),
        requestTimeout: parsed.data.requestTimeout ?? 30_000,
        logLevel: parsed.data.logLevel,
        logFormat: parsed.data.logFormat,
        useHttp: parsed.data.useHttp,
        httpPort: parsed.data.httpPort ?? 3000,
        httpBindAddr: parsed.data.httpBindAddr ?? '127.0.0.1',
        httpPath: parsed.data.httpPath ?? '/mcp',
        httpEnableHealthcheck: parsed.data.httpEnableHealthcheck,
        httpHealthcheckPath: parsed.data.httpHealthcheckPath ?? '/healthz',
        httpAllowCors: parsed.data.httpAllowCors,
        httpAllowedOrigins,
        httpAuthToken: parsed.data.httpAuthToken,
        httpMaxSessions: parsed.data.httpMaxSessions ?? 32,
        httpSessionIdleTimeoutMs: parsed.data.httpSessionIdleTimeoutMs ?? 1_800_000,
        startupWarnings: warnings,
    };
}

export function toConnectionConfig(config: EnvironmentConfig): OmadaConnectionConfig {
    return {
        baseUrl: config.baseUrl,
        omadacId: config.omadacId,
        mspId: config.mspId,
        siteId: config.siteId,
        authMode: config.authMode,
        apiKey: config.apiKey,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        strictSsl: config.strictSsl,
        caCertPath: config.caCertPath,
        caCert: config.caCert,
        requestTimeout: config.requestTimeout,
    };
}
