import { type DryRunWriteResult, runConfirmedWrite } from '../tools/writes.js';
import type { ClientSummary, DetailLevel, DeviceSummary, OmadaApiResponse, SiteSummary } from '../types.js';
import { formatMac, isMacAddress, pickBestMatch } from '../utils/identifiers.js';

import type { ResolvedSite } from './index.js';
import type { RequestHandler } from './request.js';

export type WriteOpResult = Record<string, unknown> | DryRunWriteResult;

const ADOPT_POLL_MS = 2000;
const ADOPT_MAX_POLLS = 15;
const SSID_PATCH_FIELDS = ['name', 'band', 'guestNetEnable', 'security', 'broadcast', 'vlanEnable', 'mloEnable', 'pmfMode', 'enable11r'] as const;
const WPA_PERSONAL = 3;

export interface WriteDeps {
    request: RequestHandler;
    listSites: () => Promise<SiteSummary[]>;
    getSite: (site?: string, detail?: DetailLevel) => Promise<Record<string, unknown>>;
    resolveSite: (site?: string) => Promise<ResolvedSite>;
    listDeviceRecords: (site: ResolvedSite, searchKey?: string) => Promise<Array<Record<string, unknown>>>;
    listPendingDeviceRecords: (site: ResolvedSite, searchKey?: string) => Promise<Array<Record<string, unknown>>>;
    resolveDevice: (site: ResolvedSite, query: string) => Promise<DeviceSummary>;
    listClientRecords: (site: ResolvedSite, searchKey?: string) => Promise<Array<Record<string, unknown>>>;
    listKnownClientRecords: (site: ResolvedSite, searchKey?: string) => Promise<Array<Record<string, unknown>>>;
    resolveClient: (site: ResolvedSite, query: string) => Promise<ClientSummary>;
    listSsids: (site: ResolvedSite) => Promise<Array<Record<string, unknown>>>;
    listLanRecords: (site: ResolvedSite) => Promise<Array<Record<string, unknown>>>;
    listDhcpRecords: (site: ResolvedSite) => Promise<Array<Record<string, unknown>>>;
    listPortForwardRecords: (site: ResolvedSite) => Promise<Array<Record<string, unknown>>>;
    invalidateSites: () => void;
}

export interface CreateSiteInput {
    name: string;
    deviceUsername: string;
    devicePassword: string;
    region?: string;
    scenario?: string;
    timeZone?: string;
    type?: number;
    tagIds?: string[];
    longitude?: number;
    latitude?: number;
    address?: string;
    supportES?: boolean;
    supportL2?: boolean;
    confirm?: boolean;
}

export interface UpdateSiteInput {
    site?: string;
    name?: string;
    region?: string;
    scenario?: string;
    timeZone?: string;
    confirm?: boolean;
}

export interface RebootDeviceInput {
    site?: string;
    device: string;
    confirm?: boolean;
}

export interface AdoptDeviceInput {
    site?: string;
    deviceMac: string;
    username?: string;
    password?: string;
    wait?: boolean;
    pollIntervalMs?: number;
    maxPolls?: number;
    confirm?: boolean;
}

export interface ClientWriteInput {
    site?: string;
    client: string;
    confirm?: boolean;
}

export interface UpdateSsidInput {
    site?: string;
    ssid: string;
    name?: string;
    broadcast?: boolean;
    guest?: boolean;
    password?: string;
    confirm?: boolean;
}

export interface CreateLanInput {
    site?: string;
    name: string;
    vlan: number;
    deviceType?: number;
    gatewaySubnet?: string;
    confirm?: boolean;
}

export interface CreatePortForwardInput {
    site?: string;
    name: string;
    forwardIp: string;
    dMZ?: boolean;
    externalPort?: string;
    forwardPort?: string;
    protocol?: number | string;
    wan?: string;
    status?: boolean;
    from?: number;
    confirm?: boolean;
}

export interface CreateDhcpReservationInput {
    site?: string;
    mac: string;
    network: string;
    ip?: string;
    description?: string;
    status?: boolean;
    confirm?: boolean;
}

export interface DeleteByQueryInput {
    site?: string;
    target: string;
    confirm?: boolean;
}

export async function createSite(deps: WriteDeps, input: CreateSiteInput): Promise<WriteOpResult> {
    const copied = await copySiteDefaults(deps, input);
    const body: Record<string, unknown> = {
        name: input.name,
        region: copied.region,
        scenario: copied.scenario,
        timeZone: copied.timeZone,
        deviceAccountSetting: {
            username: input.deviceUsername,
            password: input.devicePassword,
        },
    };
    copyOptional(body, input, ['type', 'tagIds', 'longitude', 'latitude', 'address', 'supportES', 'supportL2']);
    await assertScenario(deps, String(copied.scenario));
    const path = deps.request.buildOrgPath('/sites');
    return await runConfirmedWrite(input.confirm, { method: 'POST', path, body }, async () => {
        const response = await deps.request.post<OmadaApiResponse<Record<string, unknown>>>(path, { body });
        const result = deps.request.ensureSuccess(response);
        deps.invalidateSites();
        return {
            created: true,
            siteId: result.id ?? result.siteId,
            name: input.name,
        };
    });
}

export async function updateSite(deps: WriteDeps, input: UpdateSiteInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const current = await deps.getSite(resolved.siteId, 'full');
    const body: Record<string, unknown> = {
        region: input.region ?? current.region,
        scenario: input.scenario ?? current.scenario,
        timeZone: input.timeZone ?? current.timeZone,
    };
    if (typeof body.region !== 'string' || typeof body.scenario !== 'string' || typeof body.timeZone !== 'string') {
        throw new Error(`Site ${resolved.name} did not return the required region, scenario, and timeZone snapshot.`);
    }
    if (input.name !== undefined) {
        body.name = input.name;
    }
    await assertScenario(deps, String(body.scenario));
    const path = deps.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}`, resolved.omadacId);
    return await runConfirmedWrite(input.confirm, { method: 'PUT', path, body }, async () => {
        const response = await deps.request.put<OmadaApiResponse<unknown>>(path, { body });
        deps.request.ensureSuccess(response);
        deps.invalidateSites();
        return { updated: true, siteId: resolved.siteId, name: input.name ?? resolved.name };
    });
}

export async function rebootDevice(deps: WriteDeps, input: RebootDeviceInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const device = await deps.resolveDevice(resolved, input.device);
    const mac = formatMac(device.mac);
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/devices/${encodeURIComponent(mac)}/reboot`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'POST', path }, async () => {
        const response = await deps.request.post<OmadaApiResponse<unknown>>(path);
        deps.request.ensureSuccess(response);
        return { rebooted: true, siteId: resolved.siteId, deviceMac: mac, name: device.name };
    });
}

export async function adoptDevice(deps: WriteDeps, input: AdoptDeviceInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    if (!isMacAddress(input.deviceMac)) {
        throw new Error(`Device MAC "${input.deviceMac}" is not a valid MAC address.`);
    }
    const mac = formatMac(input.deviceMac);
    const pending = await deps.listPendingDeviceRecords(resolved, mac);
    const match = pending.find((item) => typeof item.mac === 'string' && formatMac(item.mac) === mac);
    if (!match) {
        throw new Error(`Pending device "${mac}" was not found on site ${resolved.name}.`);
    }
    const body: Record<string, unknown> = {};
    if (input.username !== undefined) {
        body.username = input.username;
    }
    if (input.password !== undefined) {
        body.password = input.password;
    }
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/devices/${encodeURIComponent(mac)}/start-adopt`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'POST', path, body }, async () => {
        const response = await deps.request.post<OmadaApiResponse<unknown>>(path, { body });
        deps.request.ensureSuccess(response);
        const wait = input.wait ?? true;
        if (!wait) {
            return { started: true, siteId: resolved.siteId, deviceMac: mac };
        }
        const result = await pollAdoptResult(deps, resolved, mac, input.pollIntervalMs ?? ADOPT_POLL_MS, input.maxPolls ?? ADOPT_MAX_POLLS);
        return { started: true, siteId: resolved.siteId, deviceMac: mac, result };
    });
}

export async function blockClient(deps: WriteDeps, input: ClientWriteInput): Promise<WriteOpResult> {
    return await writeClientAction(deps, input, 'block');
}

export async function unblockClient(deps: WriteDeps, input: ClientWriteInput): Promise<WriteOpResult> {
    return await writeClientAction(deps, input, 'unblock');
}

export async function updateSsid(deps: WriteDeps, input: UpdateSsidInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const ssid = await resolveSsid(deps, resolved, input.ssid);
    const ssidId = String(ssid.id ?? ssid.ssidId ?? '');
    if (!ssidId) {
        throw new Error(`SSID "${input.ssid}" was not found on site ${resolved.name}.`);
    }
    const detailPath = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/wireless-network/ssids/${encodeURIComponent(ssidId)}`,
        resolved.omadacId
    );
    const detailResponse = await deps.request.get<OmadaApiResponse<Record<string, unknown>>>(detailPath);
    const detail = deps.request.ensureSuccess(detailResponse);
    const body = buildSsidSnapshot({ ...ssid, ...detail }, input);
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/wireless-network/ssids/${encodeURIComponent(ssidId)}/basic-config`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'PATCH', path, body }, async () => {
        const response = await deps.request.patch<OmadaApiResponse<unknown>>(path, { body });
        deps.request.ensureSuccess(response);
        return { updated: true, siteId: resolved.siteId, ssidId, name: body.name };
    });
}

export async function createLan(deps: WriteDeps, input: CreateLanInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const deviceType = input.deviceType ?? (await defaultLanDeviceType(deps, resolved));
    if (deviceType === 1 && !input.gatewaySubnet) {
        throw new Error('gatewaySubnet is required when deviceType is 1 (gateway). Format: IP/Mask.');
    }
    const lanNetwork: Record<string, unknown> = {
        name: input.name,
        vlan: input.vlan,
        vlanType: 0,
        igmpSnoopEnable: false,
        deviceType,
    };
    if (deviceType === 1) {
        lanNetwork.gatewaySubnet = input.gatewaySubnet;
        lanNetwork.deviceMac = (await firstGatewayMac(deps, resolved)) ?? '';
    }
    const checkPath = deps.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}/networks/check`, resolved.omadacId);
    const checkResponse = await deps.request.post<OmadaApiResponse<Record<string, unknown>>>(checkPath, {
        body: { lanNetwork, deviceConfig: {} },
    });
    const preconfig = deps.request.ensureSuccess(checkResponse);
    const confirmBody = {
        lanNetwork: isRecord(preconfig.lanNetwork) ? { ...lanNetwork, ...preconfig.lanNetwork } : lanNetwork,
        deviceConfig: isRecord(preconfig.deviceConfig) ? preconfig.deviceConfig : {},
    };
    const path = deps.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}/networks/confirm`, resolved.omadacId);
    return await runConfirmedWrite(input.confirm, { method: 'POST', path, body: confirmBody }, async () => {
        const response = await deps.request.post<OmadaApiResponse<{ networkIdList?: unknown }>>(path, { body: confirmBody });
        const result = deps.request.ensureSuccess(response);
        return { created: true, siteId: resolved.siteId, name: input.name, vlan: input.vlan, networkIdList: result.networkIdList ?? [] };
    });
}

export async function createPortForward(deps: WriteDeps, input: CreatePortForwardInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const wanPort = await resolveWanPort(deps, resolved, input.wan);
    const dMZ = input.dMZ ?? false;
    const body: Record<string, unknown> = {
        name: input.name,
        status: input.status ?? true,
        from: input.from ?? 0,
        forwardIp: input.forwardIp,
        dMZ,
        interfaceWanPortId: [wanPort.portId],
    };
    if (!dMZ) {
        if (!input.externalPort || !input.forwardPort || input.protocol === undefined) {
            throw new Error('externalPort, forwardPort, and protocol are required when dMZ is false.');
        }
        body.externalPort = input.externalPort;
        body.forwardPort = input.forwardPort;
        body.protocol = normalizeProtocol(input.protocol);
    }
    const path = deps.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}/nat/port-forwardings`, resolved.omadacId);
    return await runConfirmedWrite(input.confirm, { method: 'POST', path, body }, async () => {
        const response = await deps.request.post<OmadaApiResponse<unknown>>(path, { body });
        deps.request.ensureSuccess(response);
        return { created: true, siteId: resolved.siteId, name: input.name, wanPortId: wanPort.portId };
    });
}

export async function createDhcpReservation(deps: WriteDeps, input: CreateDhcpReservationInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    if (!isMacAddress(input.mac)) {
        throw new Error(`MAC "${input.mac}" is not a valid MAC address.`);
    }
    const lan = await resolveLan(deps, resolved, input.network);
    const body: Record<string, unknown> = {
        mac: formatMac(input.mac),
        netId: lan.id,
        status: input.status ?? true,
    };
    if (input.ip !== undefined) {
        body.ip = input.ip;
    }
    if (input.description !== undefined) {
        body.description = input.description;
    }
    const path = deps.request.buildOrgPath(`/sites/${encodeURIComponent(resolved.siteId)}/setting/service/dhcp`, resolved.omadacId);
    return await runConfirmedWrite(input.confirm, { method: 'POST', path, body }, async () => {
        const response = await deps.request.post<OmadaApiResponse<{ id?: string }>>(path, { body });
        const result = deps.request.ensureSuccess(response);
        return { created: true, siteId: resolved.siteId, mac: body.mac, netId: lan.id, id: result.id };
    });
}

export async function deleteDhcpReservation(deps: WriteDeps, input: DeleteByQueryInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const reservation = await resolveDhcpReservation(deps, resolved, input.target);
    const mac = formatMac(String(reservation.mac));
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/setting/service/dhcp/${encodeURIComponent(mac)}`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'DELETE', path }, async () => {
        const response = await deps.request.delete<OmadaApiResponse<unknown>>(path);
        deps.request.ensureSuccess(response);
        return { deleted: true, siteId: resolved.siteId, mac };
    });
}

export async function deleteLan(deps: WriteDeps, input: DeleteByQueryInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const lan = await resolveLan(deps, resolved, input.target);
    if (isDefaultLan(lan)) {
        throw new Error(`The default LAN "${String(lan.name ?? lan.id)}" cannot be deleted.`);
    }
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/lan-networks/${encodeURIComponent(lan.id)}`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'DELETE', path }, async () => {
        const response = await deps.request.delete<OmadaApiResponse<unknown>>(path);
        deps.request.ensureSuccess(response);
        return { deleted: true, siteId: resolved.siteId, networkId: lan.id, name: lan.name };
    });
}

export async function deletePortForward(deps: WriteDeps, input: DeleteByQueryInput): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const rule = await resolvePortForward(deps, resolved, input.target);
    const id = String(rule.id);
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/nat/port-forwardings/${encodeURIComponent(id)}`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'DELETE', path }, async () => {
        const response = await deps.request.delete<OmadaApiResponse<unknown>>(path);
        deps.request.ensureSuccess(response);
        return { deleted: true, siteId: resolved.siteId, portForwardingId: id, name: rule.name };
    });
}

async function writeClientAction(deps: WriteDeps, input: ClientWriteInput, action: 'block' | 'unblock'): Promise<WriteOpResult> {
    const resolved = await deps.resolveSite(input.site);
    const mac =
        action === 'unblock'
            ? await resolveUnblockClientMac(deps, resolved, input.client)
            : await resolveBlockClientMac(deps, resolved, input.client);
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(resolved.siteId)}/clients/${encodeURIComponent(mac)}/${action}`,
        resolved.omadacId
    );
    return await runConfirmedWrite(input.confirm, { method: 'POST', path }, async () => {
        const response = await deps.request.post<OmadaApiResponse<unknown>>(path);
        deps.request.ensureSuccess(response);
        return { [action === 'block' ? 'blocked' : 'unblocked']: true, siteId: resolved.siteId, clientMac: mac };
    });
}

async function resolveBlockClientMac(deps: WriteDeps, site: ResolvedSite, query: string): Promise<string> {
    if (isMacAddress(query)) {
        const mac = formatMac(query);
        const clients = await deps.listClientRecords(site, mac);
        const found = clients.some((item) => typeof item.mac === 'string' && formatMac(item.mac) === mac);
        if (!found) {
            throw new Error(`Client "${mac}" was not found on site ${site.name}.`);
        }
        return mac;
    }
    const client = await deps.resolveClient(site, query);
    return formatMac(client.mac);
}

async function resolveUnblockClientMac(deps: WriteDeps, site: ResolvedSite, query: string): Promise<string> {
    if (isMacAddress(query)) {
        return formatMac(query);
    }
    if (query.trim().length === 0) {
        throw new Error(`Client "${query}" was not found on site ${site.name}.`);
    }
    const [active, known] = await Promise.all([deps.listClientRecords(site, query), deps.listKnownClientRecords(site, query)]);
    const matches = exactClientMacs([...active, ...known], query);
    if (matches.length === 1 && matches[0]) {
        return matches[0];
    }
    if (matches.length > 1) {
        throw new Error(`Client "${query}" is ambiguous: ${matches.join(', ')}. Pass the MAC address instead.`);
    }
    throw new Error(`Client "${query}" was not found on site ${site.name}.`);
}

function exactClientMacs(records: Array<Record<string, unknown>>, query: string): string[] {
    const needle = query.trim().toLowerCase();
    const macs = new Set<string>();
    for (const item of records) {
        const name = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
        const hostName = typeof item.hostName === 'string' ? item.hostName.trim().toLowerCase() : '';
        const nameMatches = name.length > 0 && name === needle;
        const hostNameMatches = hostName.length > 0 && hostName === needle;
        if (!nameMatches && !hostNameMatches) {
            continue;
        }
        if (typeof item.mac === 'string' && item.mac.length > 0) {
            macs.add(formatMac(item.mac));
        }
    }
    return [...macs];
}

async function copySiteDefaults(deps: WriteDeps, input: CreateSiteInput): Promise<{ region: string; scenario: string; timeZone: string }> {
    if (input.region && input.scenario && input.timeZone) {
        return { region: input.region, scenario: input.scenario, timeZone: input.timeZone };
    }
    const sites = await deps.listSites();
    const source = sites[0];
    if (!source) {
        throw new Error('region, scenario, and timeZone are required when the controller has no existing site to copy from.');
    }
    const snapshot = await deps.getSite(source.siteId, 'full');
    const region = input.region ?? optionalString(snapshot.region) ?? source.region;
    const scenario = input.scenario ?? optionalString(snapshot.scenario) ?? source.scenario;
    const timeZone = input.timeZone ?? optionalString(snapshot.timeZone) ?? source.timeZone;
    if (!region || !scenario || !timeZone) {
        throw new Error('region, scenario, and timeZone are required. Copy them from an existing site or pass them explicitly.');
    }
    return { region, scenario, timeZone };
}

async function assertScenario(deps: WriteDeps, scenario: string): Promise<void> {
    const response = await deps.request.get<OmadaApiResponse<unknown>>(deps.request.buildOrgPath('/scenarios'));
    const result = deps.request.ensureSuccess(response);
    const values = Array.isArray(result) ? result.map((item) => String(item)) : [];
    if (values.length > 0 && !values.includes(scenario)) {
        throw new Error(`Scenario "${scenario}" was not found. Available scenarios: ${values.join(', ')}.`);
    }
}

async function resolveSsid(deps: WriteDeps, site: ResolvedSite, query: string): Promise<Record<string, unknown>> {
    const ssids = await deps.listSsids(site);
    const byId = ssids.find((item) => String(item.id ?? item.ssidId ?? '') === query);
    if (byId) {
        return byId;
    }
    const named = ssids.filter((item) => String(item.name ?? '').toLowerCase() === query.toLowerCase());
    if (named.length === 1 && named[0]) {
        return named[0];
    }
    if (named.length > 1) {
        throw new Error(`SSID name "${query}" is ambiguous. Pass the SSID ID instead.`);
    }
    throw new Error(`SSID "${query}" was not found on site ${site.name}.`);
}

function buildSsidSnapshot(detail: Record<string, unknown>, input: UpdateSsidInput): Record<string, unknown> {
    const body: Record<string, unknown> = {};
    for (const field of SSID_PATCH_FIELDS) {
        if (detail[field] === undefined) {
            // Omada 6.4 SSID GET can omit mloEnable even though PATCH requires it.
            if (field === 'mloEnable') {
                body[field] = false;
                continue;
            }
            throw new Error(`SSID detail did not return the required ${field} snapshot.`);
        }
        body[field] = detail[field];
    }
    if (input.name !== undefined) {
        body.name = input.name;
    }
    if (input.broadcast !== undefined) {
        body.broadcast = input.broadcast;
    }
    if (input.guest !== undefined) {
        body.guestNetEnable = input.guest;
    }
    if (detail.vlanEnable === true && detail.vlanId !== undefined) {
        body.vlanId = detail.vlanId;
    }
    const security = Number(body.security);
    if (security === WPA_PERSONAL || security === 4 || security === 5) {
        if (!isRecord(detail.pskSetting)) {
            throw new Error('SSID detail did not return the required pskSetting snapshot.');
        }
        body.pskSetting = { ...detail.pskSetting };
    }
    if (input.password !== undefined) {
        if (security !== WPA_PERSONAL) {
            throw new Error('password can be changed only on a WPA-Personal SSID.');
        }
        if (!isRecord(body.pskSetting)) {
            throw new Error('SSID detail did not return the required pskSetting snapshot.');
        }
        body.pskSetting = { ...body.pskSetting, securityKey: input.password };
    }
    if (isRecord(detail.entSetting) && security === 2) {
        body.entSetting = detail.entSetting;
    }
    if (isRecord(detail.ppskSetting) && (security === 4 || security === 5)) {
        body.ppskSetting = detail.ppskSetting;
    }
    return body;
}

async function defaultLanDeviceType(deps: WriteDeps, site: ResolvedSite): Promise<number> {
    return (await firstGatewayMac(deps, site)) ? 1 : 3;
}

async function firstGatewayMac(deps: WriteDeps, site: ResolvedSite): Promise<string | undefined> {
    const devices = await deps.listDeviceRecords(site);
    const gateway = devices.find((device) => {
        const type = String(device.type ?? '').toLowerCase();
        return type.includes('gateway') || type === 'osg';
    });
    return gateway && typeof gateway.mac === 'string' ? formatMac(gateway.mac) : undefined;
}

async function resolveWanPort(deps: WriteDeps, site: ResolvedSite, wan?: string): Promise<{ portId: string; portName?: string }> {
    const path = deps.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}/internet/basic-info`, site.omadacId);
    const response = await deps.request.get<OmadaApiResponse<{ portList?: Array<Record<string, unknown>> }>>(path);
    const result = deps.request.ensureSuccess(response);
    const wanPorts = (result.portList ?? []).filter((port) => Number(port.portMode) === 0 && typeof port.portId === 'string');
    if (wanPorts.length === 0) {
        throw new Error('No WAN ports were returned by internet basic-info. Port forwarding needs a WAN port ID from GET .../internet/basic-info.');
    }
    if (!wan) {
        const first = wanPorts[0];
        return { portId: String(first?.portId), portName: optionalString(first?.portName) };
    }
    const match = wanPorts.find((port) => String(port.portId) === wan || String(port.portName ?? '').toLowerCase() === wan.toLowerCase());
    if (!match) {
        throw new Error(
            `WAN port "${wan}" was not found. Available WAN ports: ${wanPorts.map((port) => String(port.portName ?? port.portId)).join(', ')}.`
        );
    }
    return { portId: String(match.portId), portName: optionalString(match.portName) };
}

async function resolveLan(deps: WriteDeps, site: ResolvedSite, query: string): Promise<{ id: string; name?: string; primary?: unknown }> {
    const lans = await deps.listLanRecords(site);
    const byId = lans.find((item) => String(item.id ?? item.networkId ?? '') === query);
    if (byId) {
        return lanRef(byId);
    }
    const named = lans.filter((item) => String(item.name ?? '').toLowerCase() === query.toLowerCase());
    if (named.length === 1 && named[0]) {
        return lanRef(named[0]);
    }
    if (named.length > 1) {
        throw new Error(`LAN name "${query}" is ambiguous. Pass the network ID instead.`);
    }
    throw new Error(`LAN "${query}" was not found on site ${site.name}.`);
}

function lanRef(lan: Record<string, unknown>): { id: string; name?: string; primary?: unknown } {
    const id = String(lan.id ?? lan.networkId ?? '');
    if (!id) {
        throw new Error('The LAN list did not return a network ID.');
    }
    return { id, name: optionalString(lan.name), primary: lan.primary };
}

function isDefaultLan(lan: { name?: string; primary?: unknown }): boolean {
    return lan.primary === true;
}

async function resolveDhcpReservation(deps: WriteDeps, site: ResolvedSite, query: string): Promise<Record<string, unknown>> {
    const reservations = await deps.listDhcpRecords(site);
    if (isMacAddress(query)) {
        const mac = formatMac(query);
        const match = reservations.find((item) => typeof item.mac === 'string' && formatMac(item.mac) === mac);
        if (!match) {
            throw new Error(`DHCP reservation "${mac}" was not found on site ${site.name}.`);
        }
        return match;
    }
    throw new Error(`DHCP reservation "${query}" was not found. Pass the reservation MAC address.`);
}

async function resolvePortForward(deps: WriteDeps, site: ResolvedSite, query: string): Promise<Record<string, unknown>> {
    const rules = await deps.listPortForwardRecords(site);
    const byId = rules.find((item) => String(item.id ?? '') === query);
    if (byId) {
        return byId;
    }
    const named = rules.filter((item) => String(item.name ?? '').toLowerCase() === query.toLowerCase());
    if (named.length === 1 && named[0]) {
        if (named[0].id === undefined) {
            throw new Error(`Port forwarding rule "${query}" did not return an ID.`);
        }
        return named[0];
    }
    if (named.length > 1) {
        throw new Error(`Port forwarding name "${query}" is ambiguous. Pass the rule ID instead.`);
    }
    throw new Error(`Port forwarding rule "${query}" was not found on site ${site.name}.`);
}

async function pollAdoptResult(
    deps: WriteDeps,
    site: ResolvedSite,
    mac: string,
    pollIntervalMs: number,
    maxPolls: number
): Promise<Record<string, unknown>> {
    const path = deps.request.buildOrgPath(
        `/sites/${encodeURIComponent(site.siteId)}/devices/${encodeURIComponent(mac)}/adopt-result`,
        site.omadacId
    );
    let last: Record<string, unknown> = {};
    for (let attempt = 0; attempt < maxPolls; attempt += 1) {
        const response = await deps.request.get<OmadaApiResponse<Record<string, unknown>>>(path);
        last = deps.request.ensureSuccess(response);
        const code = last.adoptErrorCode;
        if (code === 0) {
            return last;
        }
        if (typeof code === 'number' && code < 0) {
            throw new Error(`Adopt failed for ${mac} with adoptErrorCode ${code}.`);
        }
        await sleep(pollIntervalMs);
    }
    throw new Error(`Adopt result for ${mac} did not finish after ${maxPolls} polls.`);
}

function normalizeProtocol(value: number | string): number {
    if (typeof value === 'number') {
        if (value === 0 || value === 1 || value === 2) {
            return value;
        }
        throw new Error('protocol must be 0 (ALL), 1 (TCP), or 2 (UDP).');
    }
    switch (value.trim().toLowerCase()) {
        case 'all':
        case '0':
            return 0;
        case 'tcp':
        case '1':
            return 1;
        case 'udp':
        case '2':
            return 2;
        default:
            throw new Error('protocol must be ALL, TCP, UDP, or 0, 1, 2.');
    }
}

function copyOptional(target: Record<string, unknown>, source: CreateSiteInput, keys: Array<keyof CreateSiteInput>): void {
    for (const key of keys) {
        if (source[key] !== undefined) {
            target[key] = source[key];
        }
    }
}

function optionalString(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

export function matchPendingDevice(query: string, devices: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    if (!query.trim()) {
        return devices;
    }
    const summaries = devices.map((device) => ({
        name: optionalString(device.name),
        ip: optionalString(device.ip),
        mac: optionalString(device.mac),
        raw: device,
    }));
    const { match, matches } = pickBestMatch(query, summaries);
    if (match) {
        return [match.raw];
    }
    return matches.map((item) => item.raw);
}
