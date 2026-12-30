export interface CliOptions {
    help: boolean;
    http: boolean;
    toolsets?: string;
}

export function parseCliArgs(argv: string[]): CliOptions {
    const options: CliOptions = { help: false, http: false };

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (!arg) {
            continue;
        }
        if (arg === '--help' || arg === '-h') {
            options.help = true;
            continue;
        }
        if (arg === '--http') {
            options.http = true;
            continue;
        }
        if (arg === '--toolsets') {
            const value = argv[index + 1];
            if (!value || value.startsWith('-')) {
                throw new Error('--toolsets requires a comma-separated list of toolset names');
            }
            options.toolsets = value;
            index += 1;
            continue;
        }
        if (arg.startsWith('--toolsets=')) {
            options.toolsets = arg.slice('--toolsets='.length);
            continue;
        }
        throw new Error(`Unknown argument: ${arg}. Use --help for usage.`);
    }

    return options;
}

export function formatCliHelp(): string {
    return [
        'tplink-omada-mcp — unofficial MCP server for TP-Link Omada Controller',
        '',
        'Usage:',
        '  tplink-omada-mcp                 Start stdio transport (default, for desktop MCP clients)',
        '  tplink-omada-mcp --http          Start authenticated Streamable HTTP transport',
        '  tplink-omada-mcp --toolsets LIST Limit registered tools to the given domains',
        '',
        'Options:',
        '  --http                 Enable HTTP mode (same as MCP_TRANSPORT=http)',
        '  --toolsets LIST        Comma-separated toolsets or presets: all, enterprise, home, sites, devices, clients, wifi, network, wan, events, troubleshoot, security, vpn, msp, health, reports',
        '  -h, --help             Show this help',
        '',
        'Environment:',
        '  MCP_TRANSPORT=stdio|http',
        '  MCP_SERVER_USE_HTTP=true|false',
        '  OMADA_TOOLSETS=all|enterprise|home|sites,devices,...',
        '  OMADA_ENABLE_WRITES=true|false',
        '',
    ].join('\n');
}
