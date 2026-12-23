import type { OmadaConnectionConfig } from '../config.js';
import type { ClientSummary, DetailLevel, DeviceSummary, OmadaApiResponse, SiteSummary } from '../types.js';
import { formatMac, pickBestMatch } from '../utils/identifiers.js';

import { AuthManager } from './auth.js';
import { createHttpClient, type HttpClient } from './http.js';
import { RequestHandler } from './request.js';

const MSP_FORBIDDEN_CODES = new Set([-1005, -1007]);

export interface ResolvedSite {
    siteId: string;
    name: string;
    omadacId: string;
    customerId?: string;
    customerName?: string;
}

export class OmadaClient {
    private readonly request: RequestHandler;
    private mspMode = false;
    private cachedSites?: SiteSummary[];

    constructor(
        private readonly config: OmadaConnectionConfig,
        http: HttpClient = createHttpClient(config)
    ) {
        const auth = new AuthManager(http, config);
        this.request = new RequestHandler(http, auth, config);
        this.mspMode = Boolean(config.mspId);
    }

    public isMspMode(): boolean {
        return this.mspMode;
    }

    public async listSites(): Promise<SiteSummary[]> {
        if (this.cachedSites) {
            return this.cachedSites;
        }

        if (this.config.mspId || this.mspMode) {
            const sites = await this.listMspSites(this.config.mspId ?? this.config.omadacId);
            this.cachedSites = sites;
            this.mspMode = true;
            return sites;
        }

        const response = await this.request.get<OmadaApiResponse<{ data?: Array<Record<string, unknown>> }>>(this.request.buildOrgPath('/sites'), {
            params: { page: 1, pageSize: 1000 },
        });

        if (response.errorCode !== 0 && MSP_FORBIDDEN_CODES.has(response.errorCode)) {
            const sites = await this.listMspSites(this.config.omadacId);
            this.cachedSites = sites;
            this.mspMode = true;
            return sites;
        }

        const result = this.request.ensureSuccess(response);
        const sites = (result.data ?? []).map((site) => this.toSiteSummary(site));
        this.cachedSites = sites;
        return sites;
    }

    public async getSite(site?: string, detail: DetailLevel = 'summary'): Promise<Record<string, unknown>> {
        const resolved = await this.resolveSite(site);
        const response = await this.request.get<OmadaApiResponse<Record<string, unknown>>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}`, resolved.omadacId)
        );
        const info = this.request.ensureSuccess(response);
        if (detail === 'full') {
            return {
                ...info,
                resolved,
            };
        }

        return {
            siteId: info.siteId ?? info.id ?? resolved.siteId,
            name: info.name ?? resolved.name,
            type: info.type,
            region: info.region,
            timeZone: info.timeZone,
            scenario: info.scenario,
            address: info.address,
            customerId: resolved.customerId,
            customerName: resolved.customerName,
        };
    }

    public async resolveSite(site?: string): Promise<ResolvedSite> {
        const sites = await this.listSites();
        const requested = site?.trim() || this.config.siteId;

        if (!requested) {
            if (sites.length === 1 && sites[0]) {
                return this.toResolvedSite(sites[0]);
            }
            throw new Error(
                sites.length === 0
                    ? 'No sites were returned by the controller.'
                    : `Multiple sites are available (${sites.map((item) => item.name).join(', ')}). Pass site as a site name or ID, or set OMADA_SITE_ID.`
            );
        }

        const byId = sites.find((item) => item.siteId === requested);
        if (byId) {
            return this.toResolvedSite(byId);
        }

        const named = sites.filter((item) => item.name.toLowerCase() === requested.toLowerCase());
        if (named.length === 1 && named[0]) {
            return this.toResolvedSite(named[0]);
        }
        if (named.length > 1) {
            throw new Error(`Site name "${requested}" is ambiguous. Pass the site ID instead.`);
        }

        throw new Error(`Site "${requested}" was not found. Available sites: ${sites.map((item) => item.name).join(', ') || '(none)'}.`);
    }

    public async getControllerStatus(): Promise<Record<string, unknown>> {
        const response = await this.request.get<OmadaApiResponse<Record<string, unknown>>>(
            this.request.buildOrgPath('/system/setting/controller-status')
        );
        return this.request.ensureSuccess(response);
    }

    public async getGeneralSettings(): Promise<Record<string, unknown>> {
        try {
            const response = await this.request.get<OmadaApiResponse<Record<string, unknown>>>(
                this.request.buildOrgPath('/global/controller/setting/general')
            );
            return this.request.ensureSuccess(response);
        } catch (error) {
            if (this.mspMode) {
                throw new Error(
                    'Controller general settings are not available with the current MSP credential. Set OMADA_OMADAC_ID to the customer ID for customer-level calls, and OMADA_MSP_ID to the MSP ID for site listing.'
                );
            }
            throw error;
        }
    }

    public async getNetworkOverview(site: ResolvedSite): Promise<unknown> {
        const response = await this.request.get<OmadaApiResponse<unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/card/overview`, site.omadacId)
        );
        return this.request.ensureSuccess(response);
    }

    public async listDevices(site: ResolvedSite, searchKey?: string): Promise<DeviceSummary[]> {
        const devices = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/devices`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
        return devices.map((device) => this.toDeviceSummary(device));
    }

    public async resolveDevice(site: ResolvedSite, query: string): Promise<DeviceSummary> {
        const devices = await this.listDevices(site, query);
        const { match, matches } = pickBestMatch(query, devices);
        if (match) {
            return match;
        }
        if (matches.length > 1) {
            throw new Error(`Device "${query}" is ambiguous: ${matches.map((item) => `${item.name ?? 'unnamed'} (${item.mac})`).join(', ')}`);
        }
        throw new Error(`Device "${query}" was not found on site ${site.name}.`);
    }

    public async getDeviceDetail(site: ResolvedSite, device: DeviceSummary, detail: DetailLevel): Promise<Record<string, unknown>> {
        const type = (device.type ?? '').toLowerCase();
        const mac = encodeURIComponent(formatMac(device.mac));
        let path: string;
        if (type.includes('ap') || type === 'eap') {
            path = `/sites/${encodeURIComponent(site.siteId)}/aps/${mac}`;
        } else if (type.includes('switch') || type === 'osw') {
            path = `/sites/${encodeURIComponent(site.siteId)}/switches/${mac}`;
        } else if (type.includes('gateway') || type === 'osg') {
            path = `/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}`;
        } else {
            return { ...device };
        }

        const response = await this.request.get<OmadaApiResponse<Record<string, unknown>>>(this.request.buildOrgPath(path, site.omadacId));
        const info = this.request.ensureSuccess(response);
        if (detail === 'summary') {
            return this.compactDeviceDetail(device, info);
        }

        const extras: Record<string, unknown> = { ...info };
        if (type.includes('ap') || type === 'eap') {
            extras.radios = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/aps/${mac}/radios`, site.omadacId)
            );
            extras.uplink = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/aps/${mac}/wired-uplink`, site.omadacId)
            );
        }
        return extras;
    }

    public async listClients(site: ResolvedSite, searchKey?: string): Promise<ClientSummary[]> {
        const clients = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
        return clients.map((client) => this.toClientSummary(client));
    }

    public async resolveClient(site: ResolvedSite, query: string): Promise<ClientSummary> {
        const clients = await this.listClients(site, query);
        const { match, matches } = pickBestMatch(query, clients);
        if (match) {
            return match;
        }
        if (matches.length > 1) {
            throw new Error(
                `Client "${query}" is ambiguous: ${matches.map((item) => `${item.name ?? item.hostName ?? 'unnamed'} (${item.mac})`).join(', ')}`
            );
        }
        throw new Error(`Client "${query}" was not found on site ${site.name}.`);
    }

    public async getClientDetail(site: ResolvedSite, client: ClientSummary, detail: DetailLevel): Promise<Record<string, unknown>> {
        const mac = encodeURIComponent(formatMac(client.mac));
        const response = await this.request.get<OmadaApiResponse<Record<string, unknown>>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients/${mac}`, site.omadacId)
        );
        const info = this.request.ensureSuccess(response);
        if (detail === 'summary') {
            return this.compactClientDetail(info);
        }

        const end = Date.now();
        const start = end - 24 * 60 * 60 * 1000;
        return {
            ...info,
            history: await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients/${mac}/client-history`, site.omadacId),
                {
                    page: 1,
                    pageSize: 20,
                }
            ),
            connections: await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients/${mac}/client-connection`, site.omadacId),
                { start, end }
            ),
        };
    }

    public async getWifi(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        const ssids = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/wireless-network/ssids`, site.omadacId),
            { apiVersion: 'v2' },
            100
        );
        const end = Math.floor(Date.now() / 1000);
        const start = end - 60 * 60;
        const summary = await this.safeGet(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/wifi-summary`, site.omadacId),
            {
                start,
                end,
            }
        );
        const channels = await this.safeGet(this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/channels`, site.omadacId));

        const compactSsids = ssids.map((ssid) => ({
            id: ssid.id ?? ssid.ssidId,
            name: ssid.name,
            enabled: ssid.ssidEnable,
            bands: decodeBands(ssid.band),
            security: decodeSecurity(ssid.security),
            guest: ssid.guestNetEnable,
            vlanId: ssid.vlanEnable ? ssid.vlanId : undefined,
        }));

        if (detail === 'summary') {
            return { ssids: compactSsids, summary, channels };
        }
        return { ssids, summary, channels };
    }

    public async getNetwork(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        const lans = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/lan-networks`, site.omadacId),
            { apiVersion: 'v3' },
            100
        );
        const dhcp = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/setting/service/dhcp`, site.omadacId),
            {},
            1000
        );
        const dns = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/setting/lan/dns`, site.omadacId),
            {},
            1000
        );

        if (detail === 'summary') {
            return {
                lans: lans.map((lan) => ({
                    id: lan.id ?? lan.networkId,
                    name: lan.name,
                    vlan: lan.vlan ?? lan.vlanId,
                    gateway: lan.gatewaySubnet ?? lan.gateway,
                    dhcp: lan.dhcpSettings ?? lan.dhcp,
                })),
                dhcpReservations: dhcp.map((item) => ({ name: item.name ?? item.description, mac: item.mac, ip: item.ip, network: item.netName })),
                dnsRules: dns.map((item) => ({ name: item.name, domain: item.domain, type: item.type, enable: item.enable })),
            };
        }

        return { lans, dhcpReservations: dhcp, dnsRules: dns };
    }

    public async getWan(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        const devices = await this.listDevices(site);
        const gateways = devices.filter((device) => (device.type ?? '').toLowerCase().includes('gateway') || device.type === 'osg');
        const wan = [];
        for (const gateway of gateways) {
            const mac = encodeURIComponent(formatMac(gateway.mac));
            const status = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}/wan-status`, site.omadacId)
            );
            const speedTest = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}/speed-test-result`, site.omadacId)
            );
            wan.push({
                gateway: { name: gateway.name, mac: gateway.mac, ip: gateway.ip },
                status,
                speedTest,
            });
        }

        const ispLoad = await this.safeGet(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/gateway/isp/load`, site.omadacId),
            undefined,
            'v2'
        );
        const portForwards = await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/nat/port-forwardings`, site.omadacId),
            {},
            1000
        );

        if (detail === 'summary') {
            return {
                gateways: wan.map((item) => ({
                    gateway: item.gateway,
                    status: item.status,
                    speedTest: item.speedTest,
                })),
                ispLoad,
                portForwards: portForwards.map((item) => ({
                    name: item.name,
                    protocol: item.protocol,
                    externalPort: item.externalPort ?? item.srcPort,
                    forwardIp: item.forwardIp ?? item.destIp,
                    forwardPort: item.forwardPort ?? item.destPort,
                    enable: item.status ?? item.enable,
                })),
            };
        }

        return { gateways: wan, ispLoad, portForwards };
    }

    public async getEvents(
        site: ResolvedSite,
        options: { kind?: 'alerts' | 'events' | 'all'; module?: 'System' | 'Device' | 'Client'; hours?: number; page?: number; pageSize?: number }
    ): Promise<Record<string, unknown>> {
        const hours = options.hours ?? 24;
        const end = Date.now();
        const start = end - hours * 60 * 60 * 1000;
        const page = options.page ?? 1;
        const pageSize = Math.min(options.pageSize ?? 20, 100);
        const kind = options.kind ?? 'all';
        const result: Record<string, unknown> = { site: site.name, hours };

        if (kind === 'alerts' || kind === 'all') {
            const alerts = await this.request.get<OmadaApiResponse<unknown>>(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/logs/alerts`, site.omadacId),
                {
                    params: {
                        page,
                        pageSize,
                        'filters.timeStart': start,
                        'filters.timeEnd': end,
                        'filters.module': options.module,
                    },
                }
            );
            result.alerts = this.request.ensureSuccess(alerts);
        }

        if (kind === 'events' || kind === 'all') {
            if (options.module === 'Client') {
                const clientEvents = await this.request.get<OmadaApiResponse<unknown>>(
                    this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/logs/clients`, site.omadacId),
                    { params: { page, pageSize } }
                );
                result.events = this.request.ensureSuccess(clientEvents);
            } else {
                const modules = options.module ? [options.module] : (['System', 'Device'] as const);
                const events = [];
                for (const moduleName of modules) {
                    const pageResult = await this.request.get<OmadaApiResponse<unknown>>(
                        this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/logs/events`, site.omadacId),
                        {
                            apiVersion: 'v2',
                            params: {
                                page,
                                pageSize,
                                'filters.timeStart': start,
                                'filters.timeEnd': end,
                                'filters.module': moduleName,
                            },
                        }
                    );
                    events.push({ module: moduleName, ...(this.request.ensureSuccess(pageResult) as Record<string, unknown>) });
                }
                result.events = events;
            }
        }

        return result;
    }

    public async troubleshoot(site: ResolvedSite, query: string): Promise<Record<string, unknown>> {
        try {
            const device = await this.resolveDevice(site, query);
            const detail = await this.getDeviceDetail(site, device, 'full');
            const timeline = await this.safeGet(
                this.request.buildOrgPath(
                    `/sites/${encodeURIComponent(site.siteId)}/devices/${encodeURIComponent(formatMac(device.mac))}/timeline`,
                    site.omadacId
                )
            );
            const events = await this.getEvents(site, { kind: 'all', module: 'Device', hours: 24, pageSize: 10 });
            return {
                kind: 'device',
                device,
                detail,
                timeline,
                recent: events,
            };
        } catch (deviceError) {
            try {
                const client = await this.resolveClient(site, query);
                const detail = await this.getClientDetail(site, client, 'full');
                const end = Date.now();
                const start = end - 24 * 60 * 60 * 1000;
                const timeline = await this.safeGet(
                    this.request.buildOrgPath(
                        `/sites/${encodeURIComponent(site.siteId)}/clients/${encodeURIComponent(formatMac(client.mac))}/client-timeline`,
                        site.omadacId
                    ),
                    { start, end, type: 0 }
                );
                return {
                    kind: 'client',
                    client,
                    detail,
                    timeline,
                };
            } catch {
                throw deviceError instanceof Error ? deviceError : new Error(String(deviceError));
            }
        }
    }

    private async listMspSites(mspId: string): Promise<SiteSummary[]> {
        const sites = await this.request.fetchPaginated<Record<string, unknown>>(this.request.buildMspPath('/sites', mspId), {}, 100);
        return sites.map((site) => this.toSiteSummary(site, true));
    }

    private toResolvedSite(site: SiteSummary): ResolvedSite {
        if (this.isMspMode() === false) {
            return {
                siteId: site.siteId,
                name: site.name,
                omadacId: this.config.omadacId,
                customerId: site.customerId,
                customerName: site.customerName,
            };
        }

        if (!site.customerId) {
            throw new Error(
                `MSP site "${site.name}" did not include a customerId. Set OMADA_OMADAC_ID to the customer ID shown in the Omada MSP view, and OMADA_MSP_ID to the MSP ID.`
            );
        }

        return {
            siteId: site.siteId,
            name: site.name,
            omadacId: site.customerId,
            customerId: site.customerId,
            customerName: site.customerName,
        };
    }

    private toSiteSummary(site: Record<string, unknown>, msp = false): SiteSummary {
        return {
            siteId: String(site.siteId ?? ''),
            name: String(site.name ?? site.siteName ?? ''),
            customerId: msp ? optionalString(site.customerId) : undefined,
            customerName: msp ? optionalString(site.customerName) : undefined,
            region: optionalString(site.region),
            timeZone: optionalString(site.timeZone),
            scenario: optionalString(site.scenario),
        };
    }

    private toDeviceSummary(device: Record<string, unknown>): DeviceSummary {
        return {
            mac: String(device.mac ?? ''),
            name: optionalString(device.name),
            type: optionalString(device.type),
            model: optionalString(device.modelName) ?? optionalString(device.model),
            ip: optionalString(device.ip),
            status: optionalNumber(device.status),
            firmwareVersion: optionalString(device.firmwareVersion),
            uptime: (device.uptime as string | number | undefined) ?? undefined,
            cpuUtil: optionalNumber(device.cpuUtil),
            memUtil: optionalNumber(device.memUtil),
            uplinkDeviceName: optionalString(device.uplinkDeviceName),
            uplinkDeviceMac: optionalString(device.uplinkDeviceMac),
        };
    }

    private toClientSummary(client: Record<string, unknown>): ClientSummary {
        return {
            mac: String(client.mac ?? ''),
            name: optionalString(client.name),
            hostName: optionalString(client.hostName),
            ip: optionalString(client.ip),
            wireless: typeof client.wireless === 'boolean' ? client.wireless : undefined,
            ssid: optionalString(client.ssid),
            rssi: optionalNumber(client.rssi),
            snr: optionalNumber(client.snr),
            apName: optionalString(client.apName),
            apMac: optionalString(client.apMac),
            switchName: optionalString(client.switchName),
            gatewayName: optionalString(client.gatewayName),
            active: typeof client.active === 'boolean' ? client.active : undefined,
            lastSeen: optionalNumber(client.lastSeen),
        };
    }

    private compactDeviceDetail(device: DeviceSummary, info: Record<string, unknown>): Record<string, unknown> {
        return {
            name: info.name ?? device.name,
            mac: info.mac ?? device.mac,
            type: device.type,
            model: info.showModel ?? info.model ?? device.model,
            ip: info.ip ?? device.ip,
            firmwareVersion: info.firmwareVersion ?? device.firmwareVersion,
            status: info.status ?? device.status,
            cpuUtil: info.cpuUtil ?? device.cpuUtil,
            memUtil: info.memUtil ?? device.memUtil,
            uptime: info.uptimeLong ?? info.uptime ?? device.uptime,
            ports: info.portList ?? info.portConfigs,
        };
    }

    private compactClientDetail(info: Record<string, unknown>): Record<string, unknown> {
        return {
            name: info.name,
            hostName: info.hostName,
            mac: info.mac,
            ip: info.ip,
            wireless: info.wireless,
            ssid: info.ssid,
            rssi: info.rssi,
            snr: info.snr,
            signalLevel: info.signalLevel,
            apName: info.apName,
            switchName: info.switchName,
            gatewayName: info.gatewayName,
            active: info.active,
            lastSeen: info.lastSeen,
            uptime: info.uptime,
        };
    }

    private async safeGet(path: string, params?: Record<string, string | number | boolean | undefined>, apiVersion?: string): Promise<unknown> {
        try {
            const response = await this.request.get<OmadaApiResponse<unknown>>(path, { params, apiVersion });
            if (response.errorCode !== 0) {
                return { error: response.msg ?? 'request failed', errorCode: response.errorCode };
            }
            return response.result ?? null;
        } catch (error) {
            return { error: error instanceof Error ? error.message : String(error) };
        }
    }
}

function optionalString(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function decodeBands(band: unknown): string[] {
    if (typeof band !== 'number') {
        return [];
    }
    const bands: string[] = [];
    if (band & 1) bands.push('2.4GHz');
    if (band & 2) bands.push('5GHz');
    if (band & 4) bands.push('6GHz');
    return bands;
}

function decodeSecurity(security: unknown): string {
    switch (security) {
        case 0:
            return 'none';
        case 2:
            return 'wpa-enterprise';
        case 3:
            return 'wpa-personal';
        case 4:
            return 'ppsk-without-radius';
        case 5:
            return 'ppsk-with-radius';
        default:
            return 'unknown';
    }
}
