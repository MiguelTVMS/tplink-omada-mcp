export interface OmadaApiResponse<T> {
    errorCode: number;
    msg?: string;
    result?: T;
}

export interface PaginatedResult<T> {
    totalRows?: number;
    currentPage?: number;
    currentSize?: number;
    data?: T[];
}

export interface TokenResult {
    accessToken: string;
    tokenType: string;
    expiresIn: number;
    refreshToken?: string;
}

export interface SiteSummary {
    siteId: string;
    name: string;
    customerId?: string;
    customerName?: string;
    region?: string;
    timeZone?: string;
    scenario?: string;
}

export interface DeviceSummary {
    mac: string;
    name?: string;
    type?: string;
    model?: string;
    ip?: string;
    status?: number;
    firmwareVersion?: string;
    uptime?: string | number;
    cpuUtil?: number;
    memUtil?: number;
    uplinkDeviceName?: string;
    uplinkDeviceMac?: string;
}

export interface ClientSummary {
    mac: string;
    name?: string;
    hostName?: string;
    ip?: string;
    wireless?: boolean;
    ssid?: string;
    rssi?: number;
    snr?: number;
    apName?: string;
    apMac?: string;
    switchName?: string;
    gatewayName?: string;
    active?: boolean;
    lastSeen?: number;
}

export type DetailLevel = 'summary' | 'full';

export interface ToolWarning {
    source: string;
    message: string;
}
