import type { OmadaConnectionConfig } from '../config.js';
import type { ClientSummary, DetailLevel, DeviceSummary, OmadaApiResponse, SiteSummary, ToolWarning } from '../types.js';
import { sanitizeErrorText } from '../utils/http-errors.js';
import { formatMac, pickBestMatch } from '../utils/identifiers.js';
import { preferFallbackFailure } from '../utils/permission-errors.js';

import { AuthManager } from './auth.js';
import { getHealth, getIncidents, getReports, type HealthQuery, type IncidentQuery, type ReportQuery } from './health.js';
import { createHttpClient, type HttpClient } from './http.js';
import { RequestHandler } from './request.js';
import {
    getAudit,
    getFirmware,
    getFleet,
    getMspCustomers,
    getRf,
    getSecurityPolicy,
    getSwitchPorts,
    getVpn,
    startWanSpeedTest,
    type Tier2Deps,
} from './tier2.js';
import {
    type AdoptDeviceInput,
    adoptDevice,
    blockClient,
    type ClientWriteInput,
    type CreateDhcpReservationInput,
    type CreateLanInput,
    type CreatePortForwardInput,
    type CreateSiteInput,
    createDhcpReservation,
    createLan,
    createPortForward,
    createSite,
    type DeleteByQueryInput,
    deleteDhcpReservation,
    deleteLan,
    deletePortForward,
    matchPendingDevice,
    type RebootDeviceInput,
    rebootDevice,
    type UpdateSiteInput,
    type UpdateSsidInput,
    unblockClient,
    updateSite,
    updateSsid,
    type WriteDeps,
    type WriteOpResult,
} from './write-ops.js';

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

    public async listDeviceRecords(site: ResolvedSite, searchKey?: string): Promise<Array<Record<string, unknown>>> {
        return await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/devices`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
    }

    public async listDevices(site: ResolvedSite, searchKey?: string, detail: DetailLevel = 'summary'): Promise<Array<Record<string, unknown>>> {
        const devices = await this.listDeviceRecords(site, searchKey);
        if (detail === 'full') {
            return devices;
        }
        return devices.map((device) => this.toDeviceListSummary(device));
    }

    public async listPendingDeviceRecords(site: ResolvedSite, searchKey?: string): Promise<Array<Record<string, unknown>>> {
        return await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/grid/devices/pending`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
    }

    public async listPendingDevices(
        site: ResolvedSite,
        searchKey?: string,
        detail: DetailLevel = 'summary'
    ): Promise<Array<Record<string, unknown>>> {
        const devices = matchPendingDevice(searchKey ?? '', await this.listPendingDeviceRecords(site, searchKey));
        if (detail === 'full') {
            return devices;
        }
        return devices.map((device) => this.toDeviceListSummary(device));
    }

    public async resolveDevice(site: ResolvedSite, query: string): Promise<DeviceSummary> {
        const devices = (await this.listDeviceRecords(site, query)).map((device) => this.toDeviceSummary(device));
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
        const warnings: ToolWarning[] = [];
        if (type.includes('ap') || type === 'eap') {
            extras.radios = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/aps/${mac}/radios`, site.omadacId),
                undefined,
                undefined,
                warnings,
                'device.radios'
            );
            extras.uplink = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/aps/${mac}/wired-uplink`, site.omadacId),
                undefined,
                undefined,
                warnings,
                'device.uplink'
            );
        }
        if (warnings.length > 0) {
            extras.warnings = warnings;
        }
        return extras;
    }

    public async listClientRecords(site: ResolvedSite, searchKey?: string): Promise<Array<Record<string, unknown>>> {
        return await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
    }

    public async listKnownClientRecords(site: ResolvedSite, searchKey?: string): Promise<Array<Record<string, unknown>>> {
        return await this.request.fetchPaginated<Record<string, unknown>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/insight/clients`, site.omadacId),
            { params: searchKey ? { searchKey } : {} },
            1000
        );
    }

    public async listClients(site: ResolvedSite, searchKey?: string, detail: DetailLevel = 'summary'): Promise<Array<Record<string, unknown>>> {
        const clients = await this.listClientRecords(site, searchKey);
        if (detail === 'full') {
            return clients;
        }
        return clients.map((client) => this.toClientListSummary(client));
    }

    public async resolveClient(site: ResolvedSite, query: string): Promise<ClientSummary> {
        const clients = (await this.listClientRecords(site, query)).map((client) => this.toClientSummary(client));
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
        const warnings: ToolWarning[] = [];
        return {
            ...info,
            history: await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients/${mac}/client-history`, site.omadacId),
                {
                    page: 1,
                    pageSize: 20,
                },
                undefined,
                warnings,
                'client.history'
            ),
            connections: await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/clients/${mac}/client-connection`, site.omadacId),
                { start, end },
                undefined,
                warnings,
                'client.connections'
            ),
            ...(warnings.length > 0 ? { warnings } : {}),
        };
    }

    public async getWifi(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        const groupsResponse = await this.request.get<OmadaApiResponse<Array<Record<string, unknown>> | { data?: Array<Record<string, unknown>> }>>(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/wireless-network/wlans`, site.omadacId)
        );
        const groupsResult = this.request.ensureSuccess(groupsResponse);
        const groups = Array.isArray(groupsResult) ? groupsResult : (groupsResult.data ?? []);
        const ssids: Array<Record<string, unknown>> = [];
        for (const group of groups) {
            const wlanId = String(group.wlanId ?? group.id ?? '');
            if (!wlanId) {
                continue;
            }
            const groupSsids = await this.request.fetchPaginated<Record<string, unknown>>(
                this.request.buildOrgPath(
                    `/sites/${encodeURIComponent(site.siteId)}/wireless-network/wlans/${encodeURIComponent(wlanId)}/ssids`,
                    site.omadacId
                ),
                {},
                100
            );
            ssids.push(
                ...groupSsids.map((ssid) => ({
                    ...ssid,
                    wlanId,
                    wlanName: group.name,
                }))
            );
        }

        const end = Math.floor(Date.now() / 1000);
        const start = end - 60 * 60;
        const warnings: ToolWarning[] = [];
        const summary = await this.safeGet(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/wifi-summary`, site.omadacId),
            {
                start,
                end,
            },
            undefined,
            warnings,
            'wifi.summary'
        );
        const channels = await this.safeGet(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/channels`, site.omadacId),
            undefined,
            undefined,
            warnings,
            'wifi.channels'
        );

        const compactSsids = ssids.map((ssid) => ({
            id: ssid.id ?? ssid.ssidId,
            name: ssid.name,
            enabled: ssid.ssidEnable ?? ssid.description,
            bands: decodeBands(ssid.band),
            security: decodeSecurity(ssid.security),
            guest: ssid.guestNetEnable,
            vlanId: ssid.vlanEnable ? ssid.vlanId : undefined,
            wlanId: ssid.wlanId,
            wlanName: ssid.wlanName,
        }));

        if (detail === 'summary') {
            return { ssids: compactSsids, summary, channels, warnings };
        }
        return { ssids, summary, channels, warnings };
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

    public async getFleet(detail: DetailLevel = 'summary'): Promise<Record<string, unknown>> {
        return await getFleet(this.tier2(), detail);
    }

    public async getSwitchPorts(site: ResolvedSite, query: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getSwitchPorts(this.tier2(), site, query, detail);
    }

    public async getSecurityPolicy(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getSecurityPolicy(this.tier2(), site, detail);
    }

    public async getVpn(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getVpn(this.tier2(), site, detail);
    }

    public async getRf(site: ResolvedSite, query: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getRf(this.tier2(), site, query, detail);
    }

    public async getFirmware(siteId: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getFirmware(this.tier2(), siteId, detail);
    }

    public async getAudit(
        site: ResolvedSite | undefined,
        options: { scope?: 'site' | 'global'; searchKey?: string; page?: number; pageSize?: number }
    ): Promise<Record<string, unknown>> {
        return await getAudit(this.tier2(), site, options);
    }

    public async getMspCustomers(query: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
        return await getMspCustomers(this.tier2(), query, detail);
    }

    public async startWanSpeedTest(
        site: ResolvedSite,
        options: { gateway?: string; wait?: boolean; pollIntervalMs?: number; maxPolls?: number } = {}
    ): Promise<Record<string, unknown>> {
        return await startWanSpeedTest(this.tier2(), site, options);
    }

    public async getHealth(site: ResolvedSite, query: HealthQuery = {}): Promise<Record<string, unknown>> {
        return await getHealth(this.tier2(), site, query);
    }

    public async getIncidents(site: ResolvedSite, query: IncidentQuery = {}): Promise<Record<string, unknown>> {
        return await getIncidents(this.tier2(), site, query);
    }

    public async getReports(site: ResolvedSite, query: ReportQuery = {}): Promise<Record<string, unknown>> {
        return await getReports(this.tier2(), site, query);
    }

    public async createSite(input: CreateSiteInput): Promise<WriteOpResult> {
        return await createSite(this.writeDeps(), input);
    }

    public async updateSite(input: UpdateSiteInput): Promise<WriteOpResult> {
        return await updateSite(this.writeDeps(), input);
    }

    public async rebootDevice(input: RebootDeviceInput): Promise<WriteOpResult> {
        return await rebootDevice(this.writeDeps(), input);
    }

    public async adoptDevice(input: AdoptDeviceInput): Promise<WriteOpResult> {
        return await adoptDevice(this.writeDeps(), input);
    }

    public async blockClient(input: ClientWriteInput): Promise<WriteOpResult> {
        return await blockClient(this.writeDeps(), input);
    }

    public async unblockClient(input: ClientWriteInput): Promise<WriteOpResult> {
        return await unblockClient(this.writeDeps(), input);
    }

    public async updateSsid(input: UpdateSsidInput): Promise<WriteOpResult> {
        return await updateSsid(this.writeDeps(), input);
    }

    public async createLan(input: CreateLanInput): Promise<WriteOpResult> {
        return await createLan(this.writeDeps(), input);
    }

    public async createPortForward(input: CreatePortForwardInput): Promise<WriteOpResult> {
        return await createPortForward(this.writeDeps(), input);
    }

    public async createDhcpReservation(input: CreateDhcpReservationInput): Promise<WriteOpResult> {
        return await createDhcpReservation(this.writeDeps(), input);
    }

    public async deleteDhcpReservation(input: DeleteByQueryInput): Promise<WriteOpResult> {
        return await deleteDhcpReservation(this.writeDeps(), input);
    }

    public async deleteLan(input: DeleteByQueryInput): Promise<WriteOpResult> {
        return await deleteLan(this.writeDeps(), input);
    }

    public async deletePortForward(input: DeleteByQueryInput): Promise<WriteOpResult> {
        return await deletePortForward(this.writeDeps(), input);
    }

    public async getWan(site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
        const devices = (await this.listDeviceRecords(site)).map((device) => this.toDeviceSummary(device));
        const gateways = devices.filter((device) => (device.type ?? '').toLowerCase().includes('gateway') || device.type === 'osg');
        const wan = [];
        const warnings: ToolWarning[] = [];
        for (const gateway of gateways) {
            const mac = encodeURIComponent(formatMac(gateway.mac));
            const status = await this.safeGet(
                this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}/wan-status`, site.omadacId),
                undefined,
                undefined,
                warnings,
                'wan.status'
            );
            const speedTest = await this.readGatewaySpeedTest(site, mac, warnings);
            wan.push({
                gateway: { name: gateway.name, mac: gateway.mac, ip: gateway.ip },
                status,
                speedTest,
            });
        }

        const ispLoad = await this.safeGet(
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/dashboard/gateway/isp/load`, site.omadacId),
            undefined,
            'v2',
            warnings,
            'wan.ispLoad'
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
                warnings,
            };
        }

        return { gateways: wan, ispLoad, portForwards, warnings };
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
            const modules = options.module ? [options.module] : (['System', 'Device', 'Client'] as const);
            const events = [];
            for (const moduleName of modules) {
                const pageResult = await this.request.get<OmadaApiResponse<unknown>>(
                    this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/logs/events`, site.omadacId),
                    {
                        apiVersion: moduleName === 'Client' ? undefined : 'v2',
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

        return result;
    }

    public async troubleshoot(site: ResolvedSite, query: string): Promise<Record<string, unknown>> {
        try {
            const device = await this.resolveDevice(site, query);
            const detail = await this.getDeviceDetail(site, device, 'full');
            const end = Math.floor(Date.now() / 1000);
            const start = end - 24 * 60 * 60;
            const warnings: ToolWarning[] = Array.isArray(detail.warnings) ? (detail.warnings as ToolWarning[]) : [];
            const timeline = await this.safeGet(
                this.request.buildOrgPath(
                    `/sites/${encodeURIComponent(site.siteId)}/devices/${encodeURIComponent(formatMac(device.mac))}/timeline`,
                    site.omadacId
                ),
                { start, end },
                undefined,
                warnings,
                'device.timeline'
            );
            const events = await this.getEvents(site, { kind: 'all', module: 'Device', hours: 24, pageSize: 10 });
            return {
                kind: 'device',
                device,
                detail,
                timeline,
                recent: events,
                warnings,
            };
        } catch (deviceError) {
            try {
                const client = await this.resolveClient(site, query);
                const detail = await this.getClientDetail(site, client, 'full');
                const end = Date.now();
                const start = end - 24 * 60 * 60 * 1000;
                const warnings: ToolWarning[] = Array.isArray(detail.warnings) ? (detail.warnings as ToolWarning[]) : [];
                const timeline = await this.safeGet(
                    this.request.buildOrgPath(
                        `/sites/${encodeURIComponent(site.siteId)}/clients/${encodeURIComponent(formatMac(client.mac))}/client-timeline`,
                        site.omadacId
                    ),
                    { start, end, type: 0 },
                    undefined,
                    warnings,
                    'client.timeline'
                );
                return {
                    kind: 'client',
                    client,
                    detail,
                    timeline,
                    warnings,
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

    private toDeviceListSummary(device: Record<string, unknown>): Record<string, unknown> {
        const summary = this.toDeviceSummary(device);
        return {
            name: summary.name,
            mac: summary.mac,
            type: summary.type,
            model: summary.model,
            status: summary.status,
            ip: summary.ip,
            uptime: summary.uptime,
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

    private toClientListSummary(client: Record<string, unknown>): Record<string, unknown> {
        const summary = this.toClientSummary(client);
        return {
            name: summary.name ?? summary.hostName,
            mac: summary.mac,
            ip: summary.ip,
            wireless: summary.wireless,
            ssid: summary.ssid,
            rssi: summary.rssi,
            signal: summary.rssi,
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

    private tier2(): Tier2Deps {
        return {
            request: this.request,
            config: this.config,
            listSites: () => this.listSites(),
            listDeviceRecords: (site, searchKey) => this.listDeviceRecords(site, searchKey),
            resolveDevice: (site, query) => this.resolveDevice(site, query),
            resolveClient: (site, query) => this.resolveClient(site, query),
            isMspMode: () => this.isMspMode(),
        };
    }

    private writeDeps(): WriteDeps {
        return {
            request: this.request,
            listSites: () => this.listSites(),
            getSite: (site, detail) => this.getSite(site, detail),
            resolveSite: (site) => this.resolveSite(site),
            listDeviceRecords: (site, searchKey) => this.listDeviceRecords(site, searchKey),
            listPendingDeviceRecords: (site, searchKey) => this.listPendingDeviceRecords(site, searchKey),
            resolveDevice: (site, query) => this.resolveDevice(site, query),
            listClientRecords: (site, searchKey) => this.listClientRecords(site, searchKey),
            listKnownClientRecords: (site, searchKey) => this.listKnownClientRecords(site, searchKey),
            resolveClient: (site, query) => this.resolveClient(site, query),
            listSsids: async (site) => {
                const wifi = await this.getWifi(site, 'full');
                return Array.isArray(wifi.ssids) ? (wifi.ssids as Array<Record<string, unknown>>) : [];
            },
            listLanRecords: (site) =>
                this.request.fetchPaginated<Record<string, unknown>>(
                    this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/lan-networks`, site.omadacId),
                    { apiVersion: 'v3' },
                    100
                ),
            listDhcpRecords: (site) =>
                this.request.fetchPaginated<Record<string, unknown>>(
                    this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/setting/service/dhcp`, site.omadacId),
                    {},
                    1000
                ),
            listPortForwardRecords: (site) =>
                this.request.fetchPaginated<Record<string, unknown>>(
                    this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/nat/port-forwardings`, site.omadacId),
                    {},
                    1000
                ),
            invalidateSites: () => {
                this.cachedSites = undefined;
            },
        };
    }

    private async readGatewaySpeedTest(site: ResolvedSite, mac: string, warnings: ToolWarning[]): Promise<unknown> {
        const paths = [
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}/speedTestResult`, site.omadacId),
            this.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/gateways/${mac}/speed-test-result`, site.omadacId),
        ];
        let lastMessage = 'Speed test result could not be read.';
        for (const path of paths) {
            try {
                const response = await this.request.get<OmadaApiResponse<unknown>>(path);
                if (response.errorCode === 0) {
                    return response.result ?? null;
                }
                lastMessage = preferFallbackFailure(
                    lastMessage === 'Speed test result could not be read.' ? undefined : lastMessage,
                    sanitizeErrorText(response.msg, `Optional request failed with errorCode ${response.errorCode}`)
                );
            } catch (error) {
                lastMessage = preferFallbackFailure(
                    lastMessage === 'Speed test result could not be read.' ? undefined : lastMessage,
                    sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Optional request failed')
                );
            }
        }
        warnings.push({ source: 'wan.speedTest', message: lastMessage });
        return null;
    }

    private async safeGet(
        path: string,
        params?: Record<string, string | number | boolean | undefined>,
        apiVersion?: string,
        warnings?: ToolWarning[],
        source = 'optional'
    ): Promise<unknown> {
        try {
            const response = await this.request.get<OmadaApiResponse<unknown>>(path, { params, apiVersion });
            if (response.errorCode !== 0) {
                warnings?.push({
                    source,
                    message: sanitizeErrorText(response.msg, `Optional request failed with errorCode ${response.errorCode}`),
                });
                return null;
            }
            return response.result ?? null;
        } catch (error) {
            warnings?.push({
                source,
                message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Optional request failed'),
            });
            return null;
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
