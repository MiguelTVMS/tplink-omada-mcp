import type { OmadaConnectionConfig } from '../config.js';
import type { ClientSummary, DetailLevel, DeviceSummary, OmadaApiResponse, SiteSummary, ToolWarning } from '../types.js';
import { sanitizeErrorText } from '../utils/http-errors.js';
import { formatMac } from '../utils/identifiers.js';
import { isPermissionMessage, preferFallbackFailure } from '../utils/permission-errors.js';

import type { ResolvedSite } from './index.js';
import type { RequestHandler, RequestOptions } from './request.js';

export interface Tier2Deps {
    request: RequestHandler;
    config: OmadaConnectionConfig;
    listSites: () => Promise<SiteSummary[]>;
    listDeviceRecords: (site: ResolvedSite, searchKey?: string) => Promise<Array<Record<string, unknown>>>;
    resolveDevice: (site: ResolvedSite, query: string) => Promise<DeviceSummary>;
    resolveClient: (site: ResolvedSite, query: string) => Promise<ClientSummary>;
    isMspMode: () => boolean;
}

const SPEED_TEST_POLL_MS = 2000;
const SPEED_TEST_MAX_POLLS = 20;

export async function getFleet(deps: Tier2Deps, detail: DetailLevel): Promise<Record<string, unknown>> {
    const sites = await deps.listSites();
    const warnings: ToolWarning[] = [];
    const fleet = [];
    for (const site of sites) {
        const resolved = toResolved(deps, site);
        const devices = await deps.listDeviceRecords(resolved);
        const counts = countDevices(devices);
        fleet.push(detail === 'full' ? { site: siteSummary(site), devices, counts } : { site: siteSummary(site), counts });
    }

    const customers = deps.isMspMode() ? await listCustomers(deps, warnings) : [];
    return {
        mspMode: deps.isMspMode(),
        sites: fleet,
        customers,
        warnings,
    };
}

export async function getSwitchPorts(
    deps: Tier2Deps,
    site: ResolvedSite,
    query: string | undefined,
    detail: DetailLevel
): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const overview = await listPages(deps, sitePath(deps, site, '/switches/ports/overview'), {}, 1000, warnings, 'switch.overview');
    const poe = await listPages(deps, sitePath(deps, site, '/switches/ports/poe-info'), {}, 1000, warnings, 'switch.poe');
    const counters = await listPages(deps, sitePath(deps, site, '/switches/ports/counters'), {}, 1000, warnings, 'switch.counters');
    const switchDetail = await safeGet(deps, sitePath(deps, site, '/switches/ports/switch-detail'), {}, undefined, warnings, 'switch.detail');
    const poeUsage = await safeGet(deps, sitePath(deps, site, '/dashboard/poe-usage'), {}, undefined, warnings, 'switch.poeUsage');

    let selected: Record<string, unknown> | undefined;
    if (query) {
        const device = await deps.resolveDevice(site, query);
        const type = (device.type ?? '').toLowerCase();
        if (!type.includes('switch') && type !== 'osw') {
            throw new Error(`Device "${query}" is not a switch.`);
        }
        const mac = encodeURIComponent(formatMac(device.mac));
        const info = await safeGet(deps, sitePath(deps, site, `/switches/${mac}`), {}, undefined, warnings, 'switch.info');
        selected = { device: { name: device.name, mac: device.mac, type: device.type }, info };
    }

    if (detail === 'summary') {
        return {
            switch: selected,
            overview: compactRows(overview, ['name', 'mac', 'port', 'portName', 'status', 'linkStatus', 'speed']),
            poe: compactRows(poe, ['name', 'mac', 'port', 'portName', 'poeStatus', 'poePower']),
            poeUsage,
            warnings,
        };
    }

    return { switch: selected, overview, poe, counters, switchDetail, poeUsage, warnings };
}

export async function getSecurityPolicy(deps: Tier2Deps, site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const firewall = await safeGet(deps, sitePath(deps, site, '/firewalls'), {}, undefined, warnings, 'security.firewall');
    const aclMode = await safeGet(deps, sitePath(deps, site, '/acls/osg-config-mode'), {}, undefined, warnings, 'security.aclMode');
    const gatewayAcls = await listPages(deps, sitePath(deps, site, '/acls/osg-acls'), {}, 1000, warnings, 'security.osgAcl');
    const switchAcls = await listPages(deps, sitePath(deps, site, '/acls/osw-acls'), {}, 1000, warnings, 'security.oswAcl');
    const eapAcls = await listPages(deps, sitePath(deps, site, '/acls/eap-acls'), {}, 1000, warnings, 'security.eapAcl');
    const customAcls = await listPages(deps, sitePath(deps, site, '/acls/osg-custom-acls'), {}, 1000, warnings, 'security.customAcl');
    const attackDefense = await safeGet(deps, sitePath(deps, site, '/attack-defenses'), {}, undefined, warnings, 'security.attackDefense');
    const ips = await safeGet(deps, sitePath(deps, site, '/network-security/ips'), {}, undefined, warnings, 'security.ips');

    if (detail === 'summary') {
        return {
            firewall: compactObject(firewall, ['enable', 'enabled', 'icmpTimestampEnable', 'sendRedirectsEnable']),
            aclMode,
            acls: {
                gateway: gatewayAcls.length,
                switch: switchAcls.length,
                eap: eapAcls.length,
                custom: customAcls.length,
            },
            attackDefense: compactObject(attackDefense, ['enable', 'enabled']),
            ips: compactObject(ips, ['enable', 'enabled', 'mode']),
            warnings,
        };
    }

    return { firewall, aclMode, gatewayAcls, switchAcls, eapAcls, customAcls, attackDefense, ips, warnings };
}

export async function getVpn(deps: Tier2Deps, site: ResolvedSite, detail: DetailLevel): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const siteToSite = await listPages(deps, sitePath(deps, site, '/vpn/site-to-site-vpns'), {}, 100, warnings, 'vpn.s2s', 'v2');
    const servers = await listPages(deps, sitePath(deps, site, '/vpn/client-to-site-vpn-servers'), {}, 100, warnings, 'vpn.servers', 'v2');
    const clients = await listPages(deps, sitePath(deps, site, '/vpn/client-to-site-vpn-clients'), {}, 100, warnings, 'vpn.clients', 'v2');
    const ipsecStats = await listPages(deps, sitePath(deps, site, '/setting/vpn/stats/ipsec'), {}, VPN_STATS_PAGE_SIZE, warnings, 'vpn.ipsecStats');
    const s2sIpsec = await listPages(
        deps,
        sitePath(deps, site, '/setting/vpn/stats/s2s'),
        { 'filters.vpnType': 2 },
        VPN_STATS_PAGE_SIZE,
        warnings,
        'vpn.s2sIpsec'
    );
    const serverOpenVpn = await listPagesFromPaths(
        deps,
        [sitePath(deps, site, '/setting/vpn/stats/servers'), sitePath(deps, site, '/setting/vpn/stats/server')],
        { 'filters.vpnType': 3 },
        VPN_STATS_PAGE_SIZE,
        warnings,
        'vpn.serverOpenVpn'
    );
    const clientOpenVpn = await listPagesFromPaths(
        deps,
        [sitePath(deps, site, '/setting/vpn/stats/clients'), sitePath(deps, site, '/setting/vpn/stats/client')],
        { 'filters.vpnType': 3 },
        VPN_STATS_PAGE_SIZE,
        warnings,
        'vpn.clientOpenVpn'
    );
    const ipsecTunnels = await safeGet(deps, sitePath(deps, site, '/dashboard/lpset-tunnel-stats'), {}, undefined, warnings, 'vpn.ipsecTunnels');
    const openVpnServers = await safeGet(
        deps,
        sitePath(deps, site, '/dashboard/open-vpn-tunnel-stats'),
        { type: 0 },
        undefined,
        warnings,
        'vpn.openVpnServers'
    );
    const openVpnClients = await safeGet(
        deps,
        sitePath(deps, site, '/dashboard/open-vpn-tunnel-stats'),
        { type: 1 },
        undefined,
        warnings,
        'vpn.openVpnClients'
    );

    if (detail === 'summary') {
        return {
            siteToSite: compactRows(siteToSite, ['id', 'name', 'vpnType', 'enable', 'status']),
            servers: compactRows(servers, ['id', 'name', 'vpnType', 'enable', 'status']),
            clients: compactRows(clients, ['id', 'name', 'vpnType', 'enable', 'status']),
            ipsecStats,
            openVpn: { servers: openVpnServers, clients: openVpnClients },
            warnings,
        };
    }

    return {
        siteToSite,
        servers,
        clients,
        ipsecStats,
        s2sIpsec,
        serverOpenVpn,
        clientOpenVpn,
        ipsecTunnels,
        openVpnServers,
        openVpnClients,
        warnings,
    };
}

export async function getRf(deps: Tier2Deps, site: ResolvedSite, query: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const channels = await safeGet(deps, sitePath(deps, site, '/dashboard/channels'), {}, undefined, warnings, 'rf.channels');
    const interference = await safeGet(deps, sitePath(deps, site, '/dashboard/top-interference'), {}, undefined, warnings, 'rf.interference');
    const roaming = await safeGet(deps, sitePath(deps, site, '/roaming'), {}, undefined, warnings, 'rf.roaming');
    const planning = await safeGet(deps, sitePath(deps, site, '/rf-planning'), {}, undefined, warnings, 'rf.planning');
    const planningResult = await safeGet(deps, sitePath(deps, site, '/rf-planning/result'), {}, undefined, warnings, 'rf.planningResult');

    let accessPoint: Record<string, unknown> | undefined;
    if (query) {
        const device = await deps.resolveDevice(site, query);
        const type = (device.type ?? '').toLowerCase();
        if (!type.includes('ap') && type !== 'eap') {
            throw new Error(`Device "${query}" is not an access point.`);
        }
        const mac = encodeURIComponent(formatMac(device.mac));
        accessPoint = {
            device: { name: device.name, mac: device.mac },
            radios: await safeGet(deps, sitePath(deps, site, `/aps/${mac}/radios`), {}, undefined, warnings, 'rf.radios'),
            radioConfig: await safeGet(deps, sitePath(deps, site, `/aps/${mac}/radio-config`), {}, undefined, warnings, 'rf.radioConfig'),
            availableChannels: await safeGet(
                deps,
                sitePath(deps, site, `/aps/${mac}/available-channel`),
                {},
                undefined,
                warnings,
                'rf.availableChannels'
            ),
            scanResult: await safeGet(deps, sitePath(deps, site, `/aps/${mac}/rf-scan-result`), {}, 'v2', warnings, 'rf.scanResult'),
        };
    }

    if (detail === 'summary') {
        return {
            channels,
            interference,
            roaming: compactObject(roaming, ['enable', 'enabled', 'fastRoaming', 'aiRoaming']),
            planning: compactObject(planning, ['enable', 'enabled', 'mode']),
            accessPoint,
            warnings,
        };
    }

    return { channels, interference, roaming, planning, planningResult, accessPoint, warnings };
}

export async function getFirmware(deps: Tier2Deps, siteId: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const models = await safeGet(deps, deps.request.buildOrgPath('/firmware/model/all'), {}, undefined, warnings, 'firmware.models');
    const tasks = await listPages(deps, deps.request.buildOrgPath('/firmware/tasks'), {}, 1000, warnings, 'firmware.tasks');
    const logs = await listPages(deps, deps.request.buildOrgPath('/firmware/logs'), {}, 1000, warnings, 'firmware.logs');
    const pool = await safeGet(
        deps,
        deps.request.buildOrgPath('/firmware/firmwares'),
        siteId ? { 'filters.siteId': siteId } : {},
        undefined,
        warnings,
        'firmware.pool'
    );
    const badTips = await safeGet(deps, deps.request.buildOrgPath('/firmware/firmwares/bad/tips'), {}, undefined, warnings, 'firmware.badTips');
    const upgradeSettings = await safeGet(
        deps,
        deps.request.buildOrgPath('/firmware/upgrade-settings/simple'),
        {},
        undefined,
        warnings,
        'firmware.settings'
    );
    const critical = await safeGet(deps, deps.request.buildOrgPath('/upgrade/overview/critical'), {}, undefined, warnings, 'firmware.critical');

    if (detail === 'summary') {
        return {
            models,
            tasks: compactRows(asRows(tasks), ['taskName', 'name', 'status', 'type']),
            badTips,
            upgradeSettings,
            critical,
            warnings,
        };
    }

    return { models, tasks, logs, pool, badTips, upgradeSettings, critical, warnings };
}

export async function getAudit(
    deps: Tier2Deps,
    site: ResolvedSite | undefined,
    options: { scope?: 'site' | 'global'; searchKey?: string; page?: number; pageSize?: number }
): Promise<Record<string, unknown>> {
    const scope = options.scope ?? (site ? 'site' : 'global');
    const page = options.page ?? 1;
    const pageSize = Math.min(options.pageSize ?? 20, 100);
    const params = { page, pageSize, searchKey: options.searchKey, 'sorts.time': 'desc' };
    if (scope === 'global' || !site) {
        const response = await deps.request.get<OmadaApiResponse<unknown>>(deps.request.buildOrgPath('/audit-logs'), { params });
        return { scope: 'global', logs: deps.request.ensureSuccess(response) };
    }
    const response = await deps.request.get<OmadaApiResponse<unknown>>(sitePath(deps, site, '/audit-logs'), { params });
    return { scope: 'site', site: site.name, logs: deps.request.ensureSuccess(response) };
}

export async function getMspCustomers(deps: Tier2Deps, query: string | undefined, detail: DetailLevel): Promise<Record<string, unknown>> {
    await deps.listSites();
    if (!deps.isMspMode() && !deps.config.mspId) {
        throw new Error('MSP customer listing requires an MSP-mode controller. Set OMADA_MSP_ID, or use omada_list_sites on a standard controller.');
    }
    const warnings: ToolWarning[] = [];
    const customers = await listCustomers(deps, warnings);
    const filtered = query
        ? customers.filter((customer) => {
              const name = String(customer.name ?? customer.customerName ?? '');
              const id = String(customer.customerId ?? customer.id ?? '');
              return id === query || name.toLowerCase() === query.toLowerCase() || name.toLowerCase().includes(query.toLowerCase());
          })
        : customers;

    if (detail === 'full' && filtered.length === 1 && filtered[0]) {
        const customerId = String(filtered[0].customerId ?? filtered[0].id ?? '');
        const mspId = deps.config.mspId ?? deps.config.omadacId;
        const info = customerId
            ? await safeGet(
                  deps,
                  deps.request.buildMspPath(`/customers/${encodeURIComponent(customerId)}`, mspId),
                  {},
                  undefined,
                  warnings,
                  'msp.customer'
              )
            : filtered[0];
        return { customers: filtered, customer: info, warnings };
    }

    return {
        customers:
            detail === 'full'
                ? filtered
                : filtered.map((customer) => ({
                      customerId: customer.customerId ?? customer.id,
                      name: customer.name ?? customer.customerName,
                  })),
        warnings,
    };
}

export async function startWanSpeedTest(
    deps: Tier2Deps,
    site: ResolvedSite,
    options: { gateway?: string; wait?: boolean; pollIntervalMs?: number; maxPolls?: number }
): Promise<Record<string, unknown>> {
    const gateway = await resolveGateway(deps, site, options.gateway);
    const mac = encodeURIComponent(formatMac(gateway.mac));
    const internet = await readSpeedTestInternet(deps, site, mac);
    const portUuidList = collectPortUuids(internet);
    const virtualWanIdList = await collectVirtualWanIds(deps, site, internet);
    if (portUuidList.length === 0 && virtualWanIdList.length === 0) {
        throw new Error('No WAN port UUIDs or virtual WAN IDs were returned for this gateway, so a speed test cannot be started.');
    }

    const started = await postSpeedTestStart(deps, site, mac, { portUuidList, virtualWanIdList });
    const wait = options.wait ?? true;
    let latest: unknown = null;
    if (wait) {
        latest = await pollSpeedTest(deps, site, mac, options.pollIntervalMs ?? SPEED_TEST_POLL_MS, options.maxPolls ?? SPEED_TEST_MAX_POLLS);
        latest = await fillEmptySpeedTestFromHistory(deps, site, mac, latest, { portUuidList, virtualWanIdList });
    } else {
        latest = await readSpeedTestResult(deps, site, mac, false);
    }

    return {
        started: true,
        gateway: { name: gateway.name, mac: gateway.mac },
        deviceMac: started.deviceMac ?? gateway.mac,
        portUuidList,
        virtualWanIdList,
        latest,
        note: 'The Omada hardware speed test typically reports about 1 Gbit/s even when the internet line is faster. Use omada_wan to read the latest result again.',
    };
}

async function resolveGateway(deps: Tier2Deps, site: ResolvedSite, query?: string): Promise<DeviceSummary> {
    if (query) {
        const device = await deps.resolveDevice(site, query);
        const type = (device.type ?? '').toLowerCase();
        if (!type.includes('gateway') && type !== 'osg') {
            throw new Error(`Device "${query}" is not a gateway.`);
        }
        return device;
    }
    const devices = await deps.listDeviceRecords(site);
    const gateways = devices
        .map((device) => ({
            mac: String(device.mac ?? ''),
            name: typeof device.name === 'string' ? device.name : undefined,
            type: typeof device.type === 'string' ? device.type : undefined,
        }))
        .filter((device) => (device.type ?? '').toLowerCase().includes('gateway') || device.type === 'osg');
    if (gateways.length === 1 && gateways[0]) {
        return gateways[0];
    }
    throw new Error(
        gateways.length === 0
            ? `No gateway was found on site ${site.name}.`
            : `Multiple gateways are available (${gateways.map((item) => item.name ?? item.mac).join(', ')}). Pass gateway as a name or MAC.`
    );
}

function collectPortUuids(internet: unknown): string[] {
    const record = asRecord(internet);
    const uuids = new Set<string>();
    for (const value of asStringArray(record.portUuids)) {
        uuids.add(value);
    }
    for (const item of asRecords(record.wanPortSettings)) {
        pushString(uuids, item.id);
        pushString(uuids, item.portId);
    }
    for (const item of asRecords(record.lteWanSettings)) {
        pushString(uuids, item.portId);
        pushString(uuids, item.portUuId);
    }
    const osg = asRecord(record.osgPortInfo);
    for (const item of asRecords(osg.wanLanPortSettings)) {
        pushString(uuids, item.portUuid);
    }
    const online = asRecord(record.portOnlineStatus);
    for (const item of asRecords(online.wanOnlineStatus)) {
        pushString(uuids, item.portUuid);
    }
    return [...uuids];
}

async function collectVirtualWanIds(deps: Tier2Deps, site: ResolvedSite, internet: unknown): Promise<string[]> {
    const record = asRecord(internet);
    const ids = new Set<string>();
    const online = asRecord(record.portOnlineStatus);
    for (const item of asRecords(online.virtualWanOnlineStatus)) {
        pushString(ids, item.id);
        pushString(ids, item.virtualWanId);
    }
    if (record.supportVirtualWan === true || ids.size > 0) {
        const available = await safeGet(deps, sitePath(deps, site, '/setting/available-virtual-wans'), {}, undefined, undefined, 'wan.virtualWan');
        for (const port of asRecords(asRecord(available).wanPorts)) {
            pushString(ids, port.id);
            pushString(ids, port.virtualWanId);
        }
    }
    return [...ids];
}

async function postSpeedTestStart(
    deps: Tier2Deps,
    site: ResolvedSite,
    mac: string,
    body: { portUuidList: string[]; virtualWanIdList: string[] }
): Promise<{ deviceMac?: string }> {
    const paths = [sitePath(deps, site, `/gateways/${mac}/speedTest`), sitePath(deps, site, `/gateways/${mac}/speed-test`)];
    const failures: string[] = [];
    let permissionFailure: string | undefined;
    for (const path of paths) {
        try {
            const response = await deps.request.post<OmadaApiResponse<{ deviceMac?: string }>>(path, { body });
            return deps.request.ensureSuccess(response);
        } catch (error) {
            const message = sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Speed test start failed');
            failures.push(message);
            if (isPermissionMessage(message)) {
                permissionFailure = preferFallbackFailure(permissionFailure, message);
            }
        }
    }
    if (permissionFailure) {
        throw new Error(permissionFailure);
    }
    throw new Error(
        `Gateway WAN speed test could not be started. Tried POST .../gateways/{gatewayMac}/speedTest and POST .../gateways/{gatewayMac}/speed-test. ${failures.join(' ')}`
    );
}

async function readSpeedTestResult(deps: Tier2Deps, site: ResolvedSite, mac: string, required: boolean): Promise<unknown> {
    const paths = [sitePath(deps, site, `/gateways/${mac}/speedTestResult`), sitePath(deps, site, `/gateways/${mac}/speed-test-result`)];
    let lastError: unknown;
    let permissionError: Error | undefined;
    for (const path of paths) {
        try {
            return await requiredGet(deps, path);
        } catch (error) {
            lastError = error;
            const message = error instanceof Error ? error.message : String(error);
            if (isPermissionMessage(message)) {
                permissionError = error instanceof Error ? error : new Error(message);
            }
        }
    }
    if (required) {
        throw permissionError ?? (lastError instanceof Error ? lastError : new Error('Speed test result could not be read.'));
    }
    return null;
}

async function pollSpeedTest(deps: Tier2Deps, site: ResolvedSite, mac: string, intervalMs: number, maxPolls: number): Promise<unknown> {
    let latest: unknown = null;
    for (let attempt = 0; attempt < maxPolls; attempt += 1) {
        latest = await readSpeedTestResult(deps, site, mac, true);
        const status = asRecord(latest).status;
        if (!isSpeedTestInProgress(status)) {
            return latest;
        }
        if (attempt < maxPolls - 1) {
            await sleep(intervalMs);
        }
    }
    return latest;
}

function isSpeedTestInProgress(status: unknown): boolean {
    return status === 2 || status === 4;
}

function hasUsableSpeedTestResults(latest: unknown): boolean {
    return asRecords(asRecord(latest).portSpeedResults).some((row) => [row.down, row.up, row.latency].some(isFiniteNumber));
}

function isFiniteNumber(value: unknown): boolean {
    return typeof value === 'number' && Number.isFinite(value);
}

async function fillEmptySpeedTestFromHistory(
    deps: Tier2Deps,
    site: ResolvedSite,
    mac: string,
    latest: unknown,
    options: { portUuidList: string[]; virtualWanIdList: string[] }
): Promise<unknown> {
    if (isSpeedTestInProgress(asRecord(latest).status) || hasUsableSpeedTestResults(latest)) {
        return latest;
    }

    const matches: Array<Record<string, unknown>> = [];
    for (const portUuid of options.portUuidList) {
        const row = await readCompletedSpeedTestHistory(deps, site, mac, { portUuid });
        if (row) {
            matches.push(row);
        }
    }
    for (const virtualWanId of options.virtualWanIdList) {
        const row = await readCompletedSpeedTestHistory(deps, site, mac, { virtualWanId });
        if (row) {
            matches.push(row);
        }
    }
    if (matches.length === 0) {
        return latest;
    }

    const live = asRecord(latest);
    return {
        ...live,
        status: typeof live.status === 'number' ? live.status : 1,
        portSpeedResults: matches,
    };
}

async function readCompletedSpeedTestHistory(
    deps: Tier2Deps,
    site: ResolvedSite,
    mac: string,
    filter: { portUuid?: string; virtualWanId?: string }
): Promise<Record<string, unknown> | undefined> {
    const body: Record<string, string | number> = filter.portUuid
        ? { currentPage: 1, currentPageSize: 20, portUuid: filter.portUuid }
        : { currentPage: 1, currentPageSize: 20, virtualWanId: String(filter.virtualWanId ?? '') };

    const paths = [
        sitePath(deps, site, `/gateways/${mac}/speedTestResult/dateList`),
        sitePath(deps, site, `/gateways/${mac}/speed-test-result/date-list`),
    ];
    for (const path of paths) {
        try {
            const response = await deps.request.post<OmadaApiResponse<unknown>>(path, { body });
            const result = deps.request.ensureSuccess(response);
            const match = pickCompletedHistoryRow(historyRows(result));
            if (match) {
                return match;
            }
        } catch {
            // History is a fallback for an empty live result. Keep the live snapshot if this path fails.
        }
    }
    return undefined;
}

function historyRows(result: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(result)) {
        return asRecords(result);
    }
    return asRecords(asRecord(result).data);
}

function pickCompletedHistoryRow(rows: Array<Record<string, unknown>>): Record<string, unknown> | undefined {
    const completed = rows.filter((row) => isFiniteNumber(row.down) && isFiniteNumber(row.up) && isFiniteNumber(row.latency));
    if (completed.length === 0) {
        return undefined;
    }
    return completed.reduce((best, row) => (historyTime(row) >= historyTime(best) ? row : best));
}

function historyTime(row: Record<string, unknown>): number {
    return typeof row.time === 'number' ? row.time : 0;
}

async function listCustomers(deps: Tier2Deps, warnings: ToolWarning[]): Promise<Array<Record<string, unknown>>> {
    const mspId = deps.config.mspId ?? deps.config.omadacId;
    try {
        return await deps.request.fetchPaginated<Record<string, unknown>>(deps.request.buildMspPath('/customers', mspId), {}, 100);
    } catch (error) {
        warnings.push({
            source: 'msp.customers',
            message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'MSP customer listing failed'),
        });
        return [];
    }
}

async function listPagesFromPaths(
    deps: Tier2Deps,
    paths: string[],
    params: Record<string, string | number | boolean | undefined>,
    pageSize: number,
    warnings: ToolWarning[],
    source: string,
    apiVersion?: string
): Promise<Array<Record<string, unknown>>> {
    let lastMessage = 'Optional request failed';
    for (const path of paths) {
        const page = await readPageList(deps, path, params, pageSize, apiVersion);
        if (page.ok) {
            if (page.warning) {
                warnings.push({ source, message: page.warning });
            }
            return page.rows;
        }
        lastMessage = preferFallbackFailure(lastMessage === 'Optional request failed' ? undefined : lastMessage, page.message);
    }
    warnings.push({ source, message: lastMessage });
    return [];
}

async function listPages(
    deps: Tier2Deps,
    path: string,
    params: Record<string, string | number | boolean | undefined>,
    pageSize: number,
    warnings: ToolWarning[],
    source: string,
    apiVersion?: string
): Promise<Array<Record<string, unknown>>> {
    const page = await readPageList(deps, path, params, pageSize, apiVersion);
    if (!page.ok) {
        warnings.push({ source, message: page.message });
        return [];
    }
    if (page.warning) {
        warnings.push({ source, message: page.warning });
    }
    return page.rows;
}

async function readPageList(
    deps: Tier2Deps,
    path: string,
    params: Record<string, string | number | boolean | undefined>,
    pageSize: number,
    apiVersion?: string
): Promise<{ ok: true; rows: Array<Record<string, unknown>>; warning?: string } | { ok: false; message: string }> {
    try {
        const first = await deps.request.get<OmadaApiResponse<unknown>>(path, { params: { ...params, page: 1, pageSize }, apiVersion });
        if (first.errorCode !== 0) {
            return { ok: false, message: sanitizeErrorText(first.msg, `Optional request failed with errorCode ${first.errorCode}`) };
        }
        const result = first.result;
        if (Array.isArray(result)) {
            return { ok: true, rows: result.filter(isRecord) };
        }
        const page = asRecord(result);
        const rows = asRecords(page.data);
        const totalRows = typeof page.totalRows === 'number' ? page.totalRows : rows.length;
        let current = 2;
        while (rows.length < totalRows) {
            const next = await deps.request.get<OmadaApiResponse<unknown>>(path, { params: { ...params, page: current, pageSize }, apiVersion });
            if (next.errorCode !== 0) {
                return {
                    ok: true,
                    rows,
                    warning: sanitizeErrorText(next.msg, `Optional request failed with errorCode ${next.errorCode}`),
                };
            }
            const nextRows = Array.isArray(next.result) ? next.result.filter(isRecord) : asRecords(asRecord(next.result).data);
            if (nextRows.length === 0) {
                break;
            }
            rows.push(...nextRows);
            current += 1;
        }
        return { ok: true, rows };
    } catch (error) {
        return {
            ok: false,
            message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Optional request failed'),
        };
    }
}

const VPN_STATS_PAGE_SIZE = 100;

async function readSpeedTestInternet(deps: Tier2Deps, site: ResolvedSite, mac: string): Promise<unknown> {
    const gateway = await tryInternet(deps, sitePath(deps, site, `/gateways/${mac}/internet`));
    if (gateway.ok && collectPortUuids(gateway.result).length > 0) {
        return gateway.result;
    }

    const siteInternet = await tryInternet(deps, sitePath(deps, site, '/internet'));
    if (siteInternet.ok) {
        return siteInternet.result;
    }
    if (gateway.ok) {
        return gateway.result;
    }
    if (isPermissionMessage(gateway.message)) {
        throw new Error(gateway.message);
    }
    if (isPermissionMessage(siteInternet.message)) {
        throw new Error(siteInternet.message);
    }
    throw new Error(`WAN port lookup failed. Gateway internet: ${gateway.message}. Site internet: ${siteInternet.message}`);
}

async function tryInternet(deps: Tier2Deps, path: string): Promise<{ ok: true; result: unknown } | { ok: false; message: string }> {
    try {
        const response = await deps.request.get<OmadaApiResponse<unknown>>(path);
        if (response.errorCode !== 0) {
            return { ok: false, message: sanitizeErrorText(response.msg, `Internet lookup failed with errorCode ${response.errorCode}`) };
        }
        return { ok: true, result: response.result ?? null };
    } catch (error) {
        return { ok: false, message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Internet lookup failed') };
    }
}

async function requiredGet(deps: Tier2Deps, path: string, options: RequestOptions = {}): Promise<unknown> {
    const response = await deps.request.get<OmadaApiResponse<unknown>>(path, options);
    return deps.request.ensureSuccess(response);
}

async function safeGet(
    deps: Tier2Deps,
    path: string,
    params: Record<string, string | number | boolean | undefined>,
    apiVersion: string | undefined,
    warnings: ToolWarning[] | undefined,
    source: string
): Promise<unknown> {
    try {
        const response = await deps.request.get<OmadaApiResponse<unknown>>(path, { params, apiVersion });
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

function sitePath(deps: Tier2Deps, site: ResolvedSite, relative: string): string {
    return deps.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}${relative}`, site.omadacId);
}

function toResolved(deps: Tier2Deps, site: SiteSummary): ResolvedSite {
    return {
        siteId: site.siteId,
        name: site.name,
        omadacId: site.customerId && deps.isMspMode() ? site.customerId : deps.config.omadacId,
        customerId: site.customerId,
        customerName: site.customerName,
    };
}

function siteSummary(site: SiteSummary): Record<string, unknown> {
    return {
        siteId: site.siteId,
        name: site.name,
        customerId: site.customerId,
        customerName: site.customerName,
        region: site.region,
    };
}

function countDevices(devices: Array<Record<string, unknown>>): Record<string, number> {
    const counts = { total: devices.length, ap: 0, switch: 0, gateway: 0, other: 0 };
    for (const device of devices) {
        const type = String(device.type ?? '').toLowerCase();
        if (type.includes('ap') || type === 'eap') counts.ap += 1;
        else if (type.includes('switch') || type === 'osw') counts.switch += 1;
        else if (type.includes('gateway') || type === 'osg') counts.gateway += 1;
        else counts.other += 1;
    }
    return counts;
}

function compactRows(rows: Array<Record<string, unknown>>, keys: string[]): Array<Record<string, unknown>> {
    return rows.map((row) => compactObject(row, keys) ?? {});
}

function compactObject(value: unknown, keys: string[]): Record<string, unknown> | null {
    if (!isRecord(value)) {
        return null;
    }
    const compacted: Record<string, unknown> = {};
    for (const key of keys) {
        if (value[key] !== undefined) {
            compacted[key] = value[key];
        }
    }
    return Object.keys(compacted).length > 0 ? compacted : value;
}

function asRows(value: unknown): Array<Record<string, unknown>> {
    return Array.isArray(value) ? value.filter(isRecord) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
    return isRecord(value) ? value : {};
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
    return Array.isArray(value) ? value.filter(isRecord) : [];
}

function asStringArray(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];
}

function pushString(target: Set<string>, value: unknown): void {
    if (typeof value === 'string' && value.length > 0) {
        target.add(value);
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
