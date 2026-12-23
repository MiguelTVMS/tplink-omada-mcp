import { existsSync, readFileSync } from 'node:fs';

import { z } from 'zod';

import { isValidBindAddress, isValidOrigin } from './utils/config-validations.js';

const booleanStringSchema = (defaultValue: boolean) =>
    z
        .enum(['true', 'false'])
        .optional()
        .transform((value) => {
            if (value === undefined) {
                return defaultValue;
            }
            return value === 'true';
        });

const numericStringSchema = z
    .string()
    .optional()
    .transform((value) => (value ? Number.parseInt(value, 10) : undefined))
    .pipe(z.number().int().positive().optional());

const listStringSchema = z
    .string()
    .optional()
    .transform((value) =>
        value
            ? value
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean)
            : undefined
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
        baseUrl: z.url({ message: 'OMADA_BASE_URL must be a valid URL' }),
        omadacId: z.string().min(1, 'OMADA_OMADAC_ID must not be empty'),
        mspId: z.string().min(1).optional(),
        siteId: z.string().min(1).optional(),
        apiKey: z.string().min(1).optional(),
        clientId: z.string().min(1).optional(),
        clientSecret: z.string().min(1).optional(),
        strictSsl: booleanStringSchema(true),
        caCertPath: z.string().min(1).optional(),
        requestTimeout: numericStringSchema,
        logLevel: z.enum(['debug', 'info', 'warn', 'error', 'silent']).optional().default('info'),
        logFormat: z.enum(['plain', 'json', 'gcp-json']).optional().default('plain'),
        useHttp: booleanStringSchema(false),
        httpPort: numericStringSchema,
        httpBindAddr: z.string().optional(),
        httpPath: z.string().optional(),
        httpEnableHealthcheck: booleanStringSchema(true),
        httpHealthcheckPath: z.string().optional(),
        httpAllowCors: booleanStringSchema(false),
        httpAllowedOrigins: listStringSchema,
        httpAuthToken: z.string().min(1).optional(),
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
        const messages = parsed.error.issues.map((issue) => issue.message);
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
