import type { ClientSummary, DetailLevel, DeviceSummary, OmadaApiResponse, ToolWarning } from '../types.js';
import { sanitizeErrorText } from '../utils/http-errors.js';
import { formatMac } from '../utils/identifiers.js';
import { isPermissionMessage, preferFallbackFailure } from '../utils/permission-errors.js';

import type { ResolvedSite } from './index.js';
import type { RequestOptions } from './request.js';
import type { Tier2Deps } from './tier2.js';

export interface HealthQuery {
    view?: 'site' | 'wifi' | 'clients' | 'device' | 'client';
    device?: string;
    client?: string;
    hours?: number;
    start?: number;
    end?: number;
    detail?: DetailLevel;
}

export interface IncidentQuery {
    device?: string;
    client?: string;
    incidentId?: string;
    anomalyCode?: number;
    category?: number;
    hours?: number;
    start?: number;
    end?: number;
    page?: number;
    pageSize?: number;
    detail?: DetailLevel;
}

export interface ReportQuery {
    tab?: string;
    hours?: number;
    start?: number;
    end?: number;
    topK?: number;
    detail?: DetailLevel;
}

interface TimeWindow {
    start: number;
    end: number;
    [key: string]: number;
}

interface Attempt {
    path: string;
    options?: RequestOptions;
}

const DEVICE_HEALTH_LIMIT = 20;
const HEALTH_WINDOW_MAX_MS = 24 * 60 * 60 * 1000;
const HEALTH_SERIES_KEYS = new Set(['scores', 'timeline', 'assocTime', 'authTime', 'dhcpTime', 'dnsTime']);

export async function getHealth(deps: Tier2Deps, site: ResolvedSite, query: HealthQuery = {}): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const window = resolveWindow(query);
    const detailWindow = latestHealthWindow(window);
    const detail = query.detail ?? 'summary';
    const view = resolveHealthView(query);
    if (window.end - window.start > HEALTH_WINDOW_MAX_MS) {
        warnings.push({
            source: 'health.window',
            message:
                'This controller rejects health windows longer than 24 hours. Timelines are assembled from 24-hour slices. Detail and ranking use the latest 24 hours of the requested window.',
        });
    }

    if (view === 'device') {
        if (!query.device) {
            throw new Error('Device health requires a device name, IP, or MAC.');
        }
        return { view, window, device: await readDeviceHealth(deps, site, query.device, window, detailWindow, warnings), warnings };
    }

    if (view === 'client') {
        if (!query.client) {
            throw new Error('Client health requires a client name, IP, or MAC.');
        }
        return { view, window, client: await readClientHealth(deps, site, query.client, window, detailWindow, warnings), warnings };
    }

    if (view === 'wifi') {
        return { view, window, wifi: await readWifiHealth(deps, site, window, detail, warnings), warnings };
    }

    if (view === 'clients') {
        const timeline = await readHealthTimeline(deps, sitePath(deps, site, '/health/client/timeline'), window, {}, warnings, 'health.clients');
        return { view, window, clients: { timeline }, warnings };
    }

    const siteTimeline = await readHealthTimeline(deps, sitePath(deps, site, '/health/timeline'), window, {}, warnings, 'health.site');
    const wifi = await readWifiHealth(deps, site, window, detail, warnings);
    const clientTimeline = await readHealthTimeline(deps, sitePath(deps, site, '/health/client/timeline'), window, {}, warnings, 'health.clients');
    const devices = await readSiteDeviceHealth(deps, site, window, detailWindow, detail, warnings);
    const switchRanking = await readSwitchRanking(deps, site, detailWindow, warnings);

    return {
        view: 'site',
        window,
        site: { timeline: siteTimeline },
        wifi,
        clients: { timeline: clientTimeline },
        devices,
        switchRanking,
        warnings,
    };
}

export async function getIncidents(deps: Tier2Deps, site: ResolvedSite, query: IncidentQuery = {}): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const window = resolveWindow(query);
    const detail = query.detail ?? 'summary';
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const timeFilters = {
        'filters.startTime': window.start,
        'filters.endTime': window.end,
    };

    const overview = await readGet(
        deps,
        sitePath(deps, site, '/anomaly/overview/statistics'),
        { params: timeFilters },
        warnings,
        'incidents.overview'
    );
    const distribution = await readGet(
        deps,
        sitePath(deps, site, '/anomaly/overview/incident-distribution'),
        { params: timeFilters },
        warnings,
        'incidents.distribution'
    );
    const unresolved = await readGet(deps, sitePath(deps, site, '/anomaly/unresolved-incidents'), {}, warnings, 'incidents.unresolved');
    const incidents = await readGetOrFallback(
        deps,
        [
            {
                path: sitePath(deps, site, '/anomaly/incidents'),
                options: { params: { ...timeFilters, page, pageSize }, apiVersion: 'v2' },
            },
            {
                path: sitePath(deps, site, '/anomaly/incidents'),
                options: { params: { ...timeFilters, page, pageSize } },
            },
        ],
        warnings,
        'incidents.list'
    );

    const rankingCodes = collectAnomalyCodes(overview, query.anomalyCode);
    const overviewRanking = [];
    const incidentRanking = [];
    for (const anomalyCode of rankingCodes) {
        const body = { startTime: window.start, endTime: window.end, anomalyCode, topK: 5 };
        overviewRanking.push({
            anomalyCode,
            cards: await readPost(deps, sitePath(deps, site, '/anomaly/overview/ranking-cards'), body, warnings, 'incidents.overviewRanking'),
        });
        incidentRanking.push({
            anomalyCode,
            cards: await readPost(deps, sitePath(deps, site, '/anomaly/incidents/ranking-cards'), body, warnings, 'incidents.ranking'),
        });
    }
    if (rankingCodes.length === 0) {
        warnings.push({
            source: 'incidents.ranking',
            message: 'Ranking cards need an anomalyCode. None was supplied and the overview statistics did not include one.',
        });
    }

    let category: unknown;
    if (query.category !== undefined) {
        category = await readGet(
            deps,
            sitePath(deps, site, '/anomaly/category'),
            { params: { ...timeFilters, category: query.category } },
            warnings,
            'incidents.category'
        );
    }

    let incident: unknown;
    if (query.incidentId) {
        incident = await readGet(
            deps,
            sitePath(deps, site, `/anomaly/incident/${encodeURIComponent(query.incidentId)}`),
            {},
            warnings,
            'incidents.detail'
        );
    }

    const target = await resolveIncidentTarget(deps, site, query);
    let objectHealth: unknown;
    let objectIncidents: unknown;
    if (target) {
        const mac = encodeURIComponent(formatMac(target.mac));
        objectHealth = await readGetOrFallback(
            deps,
            [
                { path: sitePath(deps, site, `/health/incident/${mac}`), options: { params: timeFilters, apiVersion: 'v2' } },
                { path: sitePath(deps, site, `/health/incident/${mac}`), options: { params: timeFilters } },
            ],
            warnings,
            'incidents.health'
        );
        objectIncidents = await readGetOrFallback(
            deps,
            [
                {
                    path: sitePath(deps, site, `/incident/${mac}`),
                    options: { params: { ...timeFilters, page, pageSize }, apiVersion: 'v2' },
                },
                {
                    path: sitePath(deps, site, `/incident/${mac}`),
                    options: { params: { ...timeFilters, page, pageSize } },
                },
            ],
            warnings,
            'incidents.object'
        );
    }

    if (detail === 'summary') {
        return {
            window,
            overview: compactStatistics(overview),
            distribution,
            unresolved,
            incidents: compactIncidentPage(incidents),
            overviewRanking,
            incidentRanking,
            category,
            incident,
            target,
            objectHealth,
            objectIncidents: compactIncidentPage(objectIncidents),
            warnings,
        };
    }

    return {
        window,
        overview,
        distribution,
        unresolved,
        incidents,
        overviewRanking,
        incidentRanking,
        category,
        incident,
        target,
        objectHealth,
        objectIncidents,
        warnings,
    };
}

export async function getReports(deps: Tier2Deps, site: ResolvedSite, query: ReportQuery = {}): Promise<Record<string, unknown>> {
    const warnings: ToolWarning[] = [];
    const window = resolveWindow(query);
    const detail = query.detail ?? 'summary';
    const topK = normalizeTopK(query.topK);
    const tabsPayload = await readReportTabs(deps, site, warnings);
    const tabs = normalizeTabs(tabsPayload);
    const selected = selectTab(tabs, query.tab);
    if (query.tab && !selected) {
        throw new Error(`Report tab "${query.tab}" was not found.`);
    }

    const tabIds = selected ? [selected] : detail === 'full' ? tabs : tabs.slice(0, 1);
    const tabDetails = [];
    for (const tab of tabIds) {
        const tabId = String(tab.tabId ?? '');
        if (!tabId) {
            continue;
        }
        const tabInfo = await readGet(deps, sitePath(deps, site, `/report/${encodeURIComponent(tabId)}`), {}, warnings, 'reports.tab');
        const cardTypes = collectCardTypes(tabInfo ?? tab);
        const cards =
            cardTypes.length === 0
                ? null
                : await readPost(
                      deps,
                      sitePath(deps, site, '/report/cards'),
                      {
                          start: Math.floor(window.start / 1000),
                          end: Math.floor(window.end / 1000),
                          cards: cardTypes.map((type) => ({ type, topK })),
                      },
                      warnings,
                      'reports.cards'
                  );
        tabDetails.push({
            tab: detail === 'full' ? (tabInfo ?? tab) : { tabId, name: tab.name, cards: cardTypes },
            cards,
        });
    }

    return {
        window: { start: Math.floor(window.start / 1000), end: Math.floor(window.end / 1000), unit: 'seconds' },
        tabs: detail === 'full' ? tabs : tabs.map((tab) => ({ tabId: tab.tabId, name: tab.name, cardCount: collectCardTypes(tab).length })),
        selected: tabDetails,
        warnings,
    };
}

async function readWifiHealth(
    deps: Tier2Deps,
    site: ResolvedSite,
    window: TimeWindow,
    detail: DetailLevel,
    warnings: ToolWarning[]
): Promise<Record<string, unknown>> {
    const timeline = await readHealthTimeline(deps, sitePath(deps, site, '/wifi/health/timeline'), window, {}, warnings, 'health.wifi');
    const subHealth = await readHealthTimeline(deps, sitePath(deps, site, '/wifi/sub/health/timeline'), window, {}, warnings, 'health.wifiSub');
    const topClients = await readPost(
        deps,
        sitePath(deps, site, '/wifi/health/client/list'),
        { time: window.end, topK: detail === 'full' ? 20 : 5 },
        warnings,
        'health.wifiTop'
    );
    return { timeline, subHealth, topClients };
}

async function readSiteDeviceHealth(
    deps: Tier2Deps,
    site: ResolvedSite,
    window: TimeWindow,
    detailWindow: TimeWindow,
    detail: DetailLevel,
    warnings: ToolWarning[]
): Promise<Record<string, unknown>> {
    const pageSize = detail === 'full' ? 100 : 20;
    const body = { start: detailWindow.start, end: detailWindow.end, page: 1, pageSize };
    const aps = await readBatchOrPerDevice(deps, site, '/eaps/health/detail', 'ap', body, detailWindow, warnings, 'health.aps');
    const switches = await readBatchOrPerDevice(deps, site, '/switches/health/detail', 'switch', body, detailWindow, warnings, 'health.switches');
    const gateways = await readBatchOrPerDevice(deps, site, '/gateways/health/detail', 'gateway', body, detailWindow, warnings, 'health.gateways');

    const switchMacs = await listDeviceMacs(deps, site, 'switch');
    const switchTimeline =
        switchMacs.length === 0
            ? null
            : await readHealthTimeline(
                  deps,
                  sitePath(deps, site, '/switches/health/timeline'),
                  window,
                  { macs: switchMacs.slice(0, DEVICE_HEALTH_LIMIT).join(',') },
                  warnings,
                  'health.switchTimeline'
              );

    return { aps, switches, gateways, switchTimeline };
}

async function readBatchOrPerDevice(
    deps: Tier2Deps,
    site: ResolvedSite,
    batchPath: string,
    kind: 'ap' | 'switch' | 'gateway',
    body: Record<string, unknown>,
    window: TimeWindow,
    warnings: ToolWarning[],
    source: string
): Promise<unknown> {
    const batch = await tryPost(deps, sitePath(deps, site, batchPath), body);
    if (batch.ok) {
        return batch.result;
    }

    const devices = (await deps.listDeviceRecords(site)).filter((device) => deviceKind(device.type) === kind);
    if (devices.length === 0) {
        warnings.push({
            source,
            message: isPermissionMessage(batch.message)
                ? batch.message
                : sanitizeErrorText(batch.message, 'Batch health detail is unavailable on this controller.'),
        });
        return null;
    }

    warnings.push({
        source,
        message: isPermissionMessage(batch.message)
            ? batch.message
            : 'Batch health detail is unavailable on this controller. Falling back to per-device health detail.',
    });

    const rows = [];
    for (const device of devices.slice(0, DEVICE_HEALTH_LIMIT)) {
        const mac = encodeURIComponent(formatMac(String(device.mac ?? '')));
        const path = deviceHealthPath(kind, mac);
        const detail = await readGet(deps, sitePath(deps, site, path), { params: deviceHealthParams(kind, window) }, warnings, source);
        rows.push({ name: device.name, mac: device.mac, type: device.type, detail });
    }
    if (devices.length > DEVICE_HEALTH_LIMIT) {
        warnings.push({
            source,
            message: `Per-device health fallback returned the first ${DEVICE_HEALTH_LIMIT} devices.`,
        });
    }
    return rows;
}

async function readDeviceHealth(
    deps: Tier2Deps,
    site: ResolvedSite,
    query: string,
    window: TimeWindow,
    detailWindow: TimeWindow,
    warnings: ToolWarning[]
): Promise<Record<string, unknown>> {
    const device = await deps.resolveDevice(site, query);
    const kind = deviceKind(device.type);
    if (!kind) {
        throw new Error(`Device "${query}" is not an AP, switch, or gateway.`);
    }
    const mac = encodeURIComponent(formatMac(device.mac));
    const detail = await readGet(
        deps,
        sitePath(deps, site, deviceHealthPath(kind, mac)),
        { params: deviceHealthParams(kind, detailWindow) },
        warnings,
        'health.device'
    );
    const timeline = await readHealthTimeline(
        deps,
        sitePath(deps, site, deviceTimelinePath(kind, mac)),
        window,
        {},
        warnings,
        'health.deviceTimeline'
    );
    return { device: compactDevice(device), detail, timeline };
}

async function readClientHealth(
    deps: Tier2Deps,
    site: ResolvedSite,
    query: string,
    window: TimeWindow,
    detailWindow: TimeWindow,
    warnings: ToolWarning[]
): Promise<Record<string, unknown>> {
    const client = await deps.resolveClient(site, query);
    const mac = encodeURIComponent(formatMac(client.mac));
    const detail = await readGetOrFallback(
        deps,
        [
            {
                path: sitePath(deps, site, `/clients/${mac}/health/detail`),
                options: { params: detailWindow, apiVersion: 'v2' },
            },
            {
                path: `/openapi/v2/${encodeURIComponent(site.omadacId)}/sites/${encodeURIComponent(site.siteId)}/clients/${mac}/health/detail`,
                options: { params: detailWindow },
            },
        ],
        warnings,
        'health.client'
    );
    const timeline = await readHealthTimeline(
        deps,
        sitePath(deps, site, `/clients/${mac}/health/timeline`),
        window,
        {},
        warnings,
        'health.clientTimeline'
    );
    const lastHealth = await readOptionalGet(
        deps,
        sitePath(deps, site, `/clients/${mac}/health/last-health`),
        warnings,
        'health.clientLast',
        'Client last-health is unavailable on this controller.'
    );
    return { client: compactClient(client), detail, timeline, lastHealth };
}

async function readSwitchRanking(deps: Tier2Deps, site: ResolvedSite, window: TimeWindow, warnings: ToolWarning[]): Promise<unknown> {
    const body = { start: Math.floor(window.start / 1000), end: Math.floor(window.end / 1000) };
    return await readPostOrFallback(
        deps,
        [
            { path: sitePath(deps, site, '/health/switches/ranking-cards'), body },
            { path: sitePath(deps, site, '/health/switches/rankingCards'), body },
        ],
        warnings,
        'health.switchRanking'
    );
}

async function resolveIncidentTarget(
    deps: Tier2Deps,
    site: ResolvedSite,
    query: IncidentQuery
): Promise<{ kind: 'device' | 'client'; name?: string; mac: string } | undefined> {
    if (query.device) {
        const device = await deps.resolveDevice(site, query.device);
        return { kind: 'device', name: device.name, mac: device.mac };
    }
    if (query.client) {
        const client = await deps.resolveClient(site, query.client);
        return { kind: 'client', name: client.name ?? client.hostName, mac: client.mac };
    }
    return undefined;
}

function resolveHealthView(query: HealthQuery): NonNullable<HealthQuery['view']> {
    if (query.view) {
        return query.view;
    }
    if (query.client) {
        return 'client';
    }
    if (query.device) {
        return 'device';
    }
    return 'site';
}

function latestHealthWindow(window: TimeWindow): TimeWindow {
    if (window.end - window.start <= HEALTH_WINDOW_MAX_MS) {
        return window;
    }
    return { start: window.end - HEALTH_WINDOW_MAX_MS, end: window.end };
}

function splitHealthWindow(window: TimeWindow): TimeWindow[] {
    if (window.end - window.start <= HEALTH_WINDOW_MAX_MS) {
        return [window];
    }
    const slices: TimeWindow[] = [];
    let start = window.start;
    while (start < window.end) {
        const end = Math.min(window.end, start + HEALTH_WINDOW_MAX_MS);
        slices.push({ start, end });
        start = end;
    }
    return slices;
}

async function readHealthTimeline(
    deps: Tier2Deps,
    path: string,
    window: TimeWindow,
    extraParams: Record<string, string | number | boolean | undefined>,
    warnings: ToolWarning[],
    source: string
): Promise<unknown> {
    const slices = splitHealthWindow(window);
    const parts: unknown[] = [];
    for (const slice of slices) {
        const part = await readGet(deps, path, { params: { ...extraParams, start: slice.start, end: slice.end } }, warnings, source);
        if (part === null) {
            return null;
        }
        parts.push(part);
    }
    return mergeHealthParts(parts);
}

function mergeHealthParts(parts: unknown[]): unknown {
    if (parts.length === 1) {
        return parts[0];
    }
    if (parts.some((part) => !isRecord(part))) {
        return parts[parts.length - 1];
    }
    const records = parts.filter(isRecord);
    const merged: Record<string, unknown> = { ...records[records.length - 1] };
    const keys = new Set(records.flatMap((record) => Object.keys(record)));
    for (const key of keys) {
        const values = records.map((record) => record[key]).filter((value) => value !== undefined);
        if (values.length === 0) {
            continue;
        }
        if (values.every((value) => Array.isArray(value))) {
            merged[key] = key === 'timeline' ? mergeDeviceTimelines(values) : mergeSeries(values, HEALTH_SERIES_KEYS.has(key));
            continue;
        }
        if (values.every((value) => isRecord(value))) {
            merged[key] = mergeHealthParts(values);
        }
    }
    return merged;
}

function mergeDeviceTimelines(values: unknown[]): unknown[] {
    const byMac = new Map<string, Record<string, unknown>>();
    for (const value of values) {
        for (const row of asRecords(value)) {
            const mac = String(row.mac ?? '');
            const existing = byMac.get(mac);
            if (!existing) {
                byMac.set(mac, { ...row, scores: mergeSeries([row.scores], true) });
                continue;
            }
            existing.scores = mergeSeries([existing.scores, row.scores], true);
        }
    }
    return [...byMac.values()];
}

function mergeSeries(values: unknown[], dedupeByTime: boolean): unknown[] {
    const rows = values.flatMap((value) => (Array.isArray(value) ? value : []));
    if (!dedupeByTime) {
        return rows;
    }
    const byTime = new Map<string, unknown>();
    const untimed: unknown[] = [];
    for (const row of rows) {
        if (isRecord(row) && (typeof row.time === 'number' || typeof row.time === 'string')) {
            byTime.set(String(row.time), row);
            continue;
        }
        untimed.push(row);
    }
    return [...untimed, ...byTime.values()];
}

function resolveWindow(query: { hours?: number; start?: number; end?: number }): TimeWindow {
    const end = query.end ?? Date.now();
    const hours = query.hours ?? 24;
    const start = query.start ?? end - hours * 60 * 60 * 1000;
    if (start >= end) {
        throw new Error('Health and report queries need start before end.');
    }
    return { start, end };
}

function deviceKind(type: unknown): 'ap' | 'switch' | 'gateway' | undefined {
    const value = String(type ?? '').toLowerCase();
    if (value.includes('ap') || value === 'eap') {
        return 'ap';
    }
    if (value.includes('switch') || value === 'osw') {
        return 'switch';
    }
    if (value.includes('gateway') || value === 'osg') {
        return 'gateway';
    }
    return undefined;
}

function deviceHealthPath(kind: 'ap' | 'switch' | 'gateway', mac: string): string {
    if (kind === 'ap') {
        return `/eaps/${mac}/health/detail`;
    }
    if (kind === 'switch') {
        return `/switches/${mac}/health/detail`;
    }
    return `/gateways/${mac}/health/detail`;
}

function deviceTimelinePath(kind: 'ap' | 'switch' | 'gateway', mac: string): string {
    if (kind === 'ap') {
        return `/eaps/${mac}/health/timeline`;
    }
    if (kind === 'switch') {
        return `/switches/${mac}/health/timeline`;
    }
    return `/gateways/${mac}/health/timeline`;
}

function deviceHealthParams(_kind: 'ap' | 'switch' | 'gateway', window: TimeWindow): Record<string, number> {
    return { start: window.start, end: window.end };
}

async function listDeviceMacs(deps: Tier2Deps, site: ResolvedSite, kind: 'switch'): Promise<string[]> {
    const devices = await deps.listDeviceRecords(site);
    return devices.filter((device) => deviceKind(device.type) === kind).map((device) => formatMac(String(device.mac ?? '')));
}

function collectAnomalyCodes(overview: unknown, requested?: number): number[] {
    if (requested !== undefined) {
        return [requested];
    }
    const record = asRecord(overview);
    const rows = asRecords(record.anomalyCategoryEventCounts);
    const codes: number[] = [];
    for (const row of rows) {
        const code = Number(row.anomalyCode);
        if (Number.isFinite(code) && !codes.includes(code)) {
            codes.push(code);
        }
        if (codes.length >= 5) {
            break;
        }
    }
    return codes;
}

function compactStatistics(value: unknown): unknown {
    if (!isRecord(value)) {
        return value;
    }
    return {
        all: value.all,
        unresolved: value.unresolved,
        ongoing: value.ongoing,
        resolved: value.resolved,
        critical: value.critical,
        error: value.error,
        warning: value.warning,
        anomalyCategoryEventCounts: value.anomalyCategoryEventCounts,
    };
}

function compactIncidentPage(value: unknown): unknown {
    if (!isRecord(value)) {
        return value;
    }
    const rows = asRecords(value.data ?? value.incidents ?? value.list);
    if (rows.length === 0) {
        return value;
    }
    return {
        totalRows: value.totalRows,
        data: rows.map((row) => ({
            incidentId: row.incidentId ?? row.id,
            anomalyCode: row.anomalyCode,
            level: row.level,
            status: row.status,
            object: row.object ?? row.deviceName ?? row.clientName,
            mac: row.mac,
            startTime: row.startTime,
            endTime: row.endTime,
        })),
    };
}

function normalizeTabs(value: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(value)) {
        return value.filter(isRecord);
    }
    const record = asRecord(value);
    return asRecords(record.reportTabVOs ?? record.tabs ?? record.data);
}

function selectTab(tabs: Array<Record<string, unknown>>, query?: string): Record<string, unknown> | undefined {
    if (!query) {
        return undefined;
    }
    const needle = query.toLowerCase();
    return tabs.find((tab) => String(tab.tabId ?? '').toLowerCase() === needle || String(tab.name ?? '').toLowerCase() === needle);
}

function collectCardTypes(tab: unknown): string[] {
    const record = asRecord(tab);
    const types = new Set<string>();
    for (const card of asStringArray(record.cards)) {
        types.add(card);
    }
    for (const group of asRecords(record.cardGroupList)) {
        for (const card of asStringArray(group.cardList)) {
            types.add(card);
        }
    }
    return [...types];
}

function normalizeTopK(value?: number): number {
    if (value === 10 || value === 20) {
        return value;
    }
    return 5;
}

async function readGet(deps: Tier2Deps, path: string, options: RequestOptions, warnings: ToolWarning[], source: string): Promise<unknown> {
    const attempt = await tryGet(deps, path, options);
    if (attempt.ok) {
        return attempt.result;
    }
    warnings.push({ source, message: attempt.message });
    return null;
}

async function readOptionalGet(deps: Tier2Deps, path: string, warnings: ToolWarning[], source: string, missingMessage: string): Promise<unknown> {
    const attempt = await tryGet(deps, path, {});
    if (attempt.ok) {
        return attempt.result;
    }
    warnings.push({ source, message: isPermissionMessage(attempt.message) ? attempt.message : missingMessage });
    return null;
}

async function readReportTabs(deps: Tier2Deps, site: ResolvedSite, warnings: ToolWarning[]): Promise<unknown> {
    const current = await tryGet(deps, sitePath(deps, site, '/report/all-tabs'), {});
    if (current.ok && normalizeTabs(current.result).length > 0) {
        return current.result;
    }

    const fallback = await tryGet(deps, sitePath(deps, site, '/report/allTabs'), {});
    if (fallback.ok && normalizeTabs(fallback.result).length > 0) {
        return fallback.result;
    }
    if (fallback.ok) {
        return fallback.result;
    }
    if (current.ok) {
        return current.result;
    }

    warnings.push({
        source: 'reports.tabs',
        message: preferFallbackFailure(current.message, fallback.message),
    });
    return null;
}

async function readGetOrFallback(deps: Tier2Deps, attempts: Attempt[], warnings: ToolWarning[], source: string): Promise<unknown> {
    let lastMessage = 'Optional request failed';
    for (const attempt of attempts) {
        const result = await tryGet(deps, attempt.path, attempt.options ?? {});
        if (result.ok) {
            return result.result;
        }
        lastMessage = preferFallbackFailure(lastMessage === 'Optional request failed' ? undefined : lastMessage, result.message);
    }
    warnings.push({ source, message: lastMessage });
    return null;
}

async function readPost(deps: Tier2Deps, path: string, body: unknown, warnings: ToolWarning[], source: string): Promise<unknown> {
    const attempt = await tryPost(deps, path, body);
    if (attempt.ok) {
        return attempt.result;
    }
    warnings.push({ source, message: attempt.message });
    return null;
}

async function readPostOrFallback(
    deps: Tier2Deps,
    attempts: Array<{ path: string; body: unknown }>,
    warnings: ToolWarning[],
    source: string
): Promise<unknown> {
    let lastMessage = 'Optional request failed';
    for (const attempt of attempts) {
        const result = await tryPost(deps, attempt.path, attempt.body);
        if (result.ok) {
            return result.result;
        }
        lastMessage = preferFallbackFailure(lastMessage === 'Optional request failed' ? undefined : lastMessage, result.message);
    }
    warnings.push({ source, message: lastMessage });
    return null;
}

async function tryGet(
    deps: Tier2Deps,
    path: string,
    options: RequestOptions
): Promise<{ ok: true; result: unknown } | { ok: false; message: string }> {
    try {
        const response = await deps.request.get<OmadaApiResponse<unknown>>(path, options);
        if (response.errorCode !== 0) {
            return { ok: false, message: sanitizeErrorText(response.msg, `Optional request failed with errorCode ${response.errorCode}`) };
        }
        return { ok: true, result: response.result ?? null };
    } catch (error) {
        return { ok: false, message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Optional request failed') };
    }
}

async function tryPost(deps: Tier2Deps, path: string, body: unknown): Promise<{ ok: true; result: unknown } | { ok: false; message: string }> {
    try {
        const response = await deps.request.post<OmadaApiResponse<unknown>>(path, { body });
        if (response.errorCode !== 0) {
            return { ok: false, message: sanitizeErrorText(response.msg, `Optional request failed with errorCode ${response.errorCode}`) };
        }
        return { ok: true, result: response.result ?? null };
    } catch (error) {
        return { ok: false, message: sanitizeErrorText(error instanceof Error ? error.message : String(error), 'Optional request failed') };
    }
}

function sitePath(deps: Tier2Deps, site: ResolvedSite, relative: string): string {
    return deps.request.buildOrgPath(`/sites/${encodeURIComponent(site.siteId)}${relative}`, site.omadacId);
}

function compactDevice(device: DeviceSummary): Record<string, unknown> {
    return { name: device.name, mac: device.mac, type: device.type };
}

function compactClient(client: ClientSummary): Record<string, unknown> {
    return { name: client.name ?? client.hostName, mac: client.mac, ip: client.ip };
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

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
