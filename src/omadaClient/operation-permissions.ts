export interface DocumentedOperationPermission {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    omada63: readonly string[];
    omada64?: readonly string[];
    omada65: readonly string[];
}

/** Permissions copied from Omada Software Controller 6.3, 6.4, and 6.5 operation descriptions. */
export const DOCUMENTED_OPERATION_PERMISSIONS: readonly DocumentedOperationPermission[] = [
    { method: 'GET', path: '/openapi/v1/{omadacId}/sites', omada63: [], omada65: ['Global Dashboard Page View Only'] },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/system/setting/controller-status',
        omada63: ['Global Other Setting View Only'],
        omada65: ['Global Other Setting View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/global/controller/setting/general',
        omada63: ['Global Other Setting View Only'],
        omada65: ['Global Other Setting View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}',
        omada63: ['Global Dashboard Manager View Only'],
        omada65: ['Global Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/card/overview',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/devices',
        omada63: ['Site Device Manager View Only', 'MSP Device Manager View Only'],
        omada65: ['Site Devices Page View Only', 'MSP Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radios',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/wired-uplink',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients',
        omada63: ['Site Clients Manager View Only', 'Site Device Manager View Only'],
        omada65: ['Site Clients Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}',
        omada63: ['Site Clients Manager View Only', 'Site Device Manager View Only'],
        omada65: ['Site Clients Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-history',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-connection',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/insight/clients',
        omada63: ['Site Insight Manager View Only', 'Site Clients Manager View Only'],
        omada64: ['Site Insight Page View Only', 'Site Clients Page View Only'],
        omada65: ['Site Insight Page View Only', 'Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wireless-network/wlans',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wireless-network/wlans/{wlanId}/ssids',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/wifi-summary',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/channels',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/lan-networks',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/lan/dns',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/wan-status',
        omada63: ['Global Dashboard Manager View Only', 'Site Device Manager View Only'],
        omada65: ['Global Dashboard Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result',
        omada63: [],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTestResult/dateList',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test-result/date-list',
        omada63: [],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speedTest',
        omada63: ['Site Dashboard Manager Modify'],
        omada65: ['Site Dashboard Page Modify'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/speed-test',
        omada63: [],
        omada65: ['Site Dashboard Page Modify'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/gateway/isp/load',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/logs/alerts',
        omada63: ['Site Log & Audit Log Manager View Only'],
        omada65: ['Site Logs Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/logs/events',
        omada63: ['Site Log & Audit Log Manager View Only'],
        omada65: ['Site Logs Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/timeline',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/client-timeline',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/ports/overview',
        omada63: ['Site Device Manager View Only', 'Device Config Page View Only'],
        omada65: ['Site Devices Page View Only', 'Device Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/ports/poe-info',
        omada63: ['Site Device Manager View Only', 'Device Config Page View Only'],
        omada65: ['Site Devices Page View Only', 'Device Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/ports/counters',
        omada63: ['Site Device Manager View Only', 'Device Config Page View Only'],
        omada65: ['Site Devices Page View Only', 'Device Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/ports/switch-detail',
        omada63: ['Site Device Manager View Only', 'Device Config Page View Only'],
        omada65: ['Site Devices Page View Only', 'Device Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/poe-usage',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/firewalls',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/acls/osg-config-mode',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/acls/osg-acls',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/acls/osw-acls',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/acls/eap-acls',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/acls/osg-custom-acls',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/attack-defenses',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/attack-defense',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/network-security/ips',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/vpn/site-to-site-vpns',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/vpn/client-to-site-vpn-servers',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/vpn/client-to-site-vpn-clients',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/ipsec',
        omada63: ['Site Insight Manager View Only', 'Device Config Page View Only'],
        omada65: ['Site Insight Page View Only', 'Device Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/s2s',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/servers',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/server',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/clients',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/vpn/stats/client',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/lpset-tunnel-stats',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/open-vpn-tunnel-stats',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/dashboard/top-interference',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/roaming',
        omada63: ['Site Settings Manager View Only', 'Site Map Manager View Only', 'Site Hotspot Manager View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Site Map Page View Only', 'Site Hotspot Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/rf-planning',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/rf-planning/result',
        omada63: [],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/radio-config',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/available-channel',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/aps/{apMac}/rf-scan-result',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    { method: 'GET', path: '/openapi/v1/{omadacId}/firmware/model/all', omada63: [], omada65: ['Site Manual Firmware Upgrade View Only'] },
    { method: 'GET', path: '/openapi/v1/{omadacId}/firmware/tasks', omada63: [], omada65: ['Site Manual Firmware Upgrade View Only'] },
    { method: 'GET', path: '/openapi/v1/{omadacId}/firmware/logs', omada63: [], omada65: ['Site Manual Firmware Upgrade View Only'] },
    { method: 'GET', path: '/openapi/v1/{omadacId}/firmware/firmwares', omada63: [], omada65: ['Site Manual Firmware Upgrade View Only'] },
    { method: 'GET', path: '/openapi/v1/{omadacId}/firmware/firmwares/bad/tips', omada63: [], omada65: ['Site Manual Firmware Upgrade View Only'] },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/firmware/upgrade-settings/simple',
        omada63: [],
        omada65: ['Site Manual Firmware Upgrade View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/upgrade/overview/critical',
        omada63: ['Site Manual Firmware Upgrade View Only'],
        omada65: ['Site Manual Firmware Upgrade View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/audit-logs',
        omada63: ['Site Log & Audit Log Manager View Only'],
        omada65: ['Site Logs Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/audit-logs',
        omada63: ['Global Log & Audit Log Manager View Only'],
        omada65: ['Global Logs Page View Only'],
    },
    { method: 'GET', path: '/openapi/v1/msp/{mspId}/sites', omada63: ['MSP Site Manager View Only'], omada65: ['MSP Site Page View Only'] },
    { method: 'GET', path: '/openapi/v1/msp/{mspId}/customers', omada63: ['MSP Dashboard View Only'], omada65: ['MSP Dashboard Page View Only'] },
    {
        method: 'GET',
        path: '/openapi/v1/msp/{mspId}/customers/{customerId}',
        omada63: ['MSP Dashboard View Only'],
        omada65: ['MSP Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/internet',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/internet',
        omada63: ['Site Settings Manager View Only', 'Site Device Manager View Only'],
        omada65: ['Site Network Config Page View Only', 'Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/available-virtual-wans',
        omada63: [
            'Site Settings Manager View Only',
            'Network Config Page View Only',
            'Device Config Page View Only',
            'Site Device Manager View Only',
        ],
        omada65: [
            'Site Network Config Page View Only',
            'Network Config Page View Only',
            'Device Config Page View Only',
            'Site Devices Page View Only',
        ],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/health/timeline',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/health/client/timeline',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wifi/health/timeline',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wifi/sub/health/timeline',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wifi/health/client/list',
        omada63: ['Site Dashboard Manager View Only'],
        omada65: ['Site Dashboard Page View Only'],
    },
    { method: 'POST', path: '/openapi/v1/{omadacId}/sites/{siteId}/eaps/health/detail', omada63: [], omada65: ['Site Devices Page View Only'] },
    { method: 'POST', path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/health/detail', omada63: [], omada65: ['Site Devices Page View Only'] },
    { method: 'POST', path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/health/detail', omada63: [], omada65: ['Site Devices Page View Only'] },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/health/timeline',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/health/switches/ranking-cards',
        omada63: [],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/health/switches/rankingCards',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/eaps/{apMac}/health/detail',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/eaps/{apMac}/health/timeline',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}/health/detail',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/switches/{switchMac}/health/timeline',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/health/detail',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/gateways/{gatewayMac}/health/timeline',
        omada63: ['Site Device Manager View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v2/{omadacId}/sites/{siteId}/clients/{clientMac}/health/detail',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/timeline',
        omada63: ['Site Clients Manager View Only'],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/health/last-health',
        omada63: [],
        omada65: ['Site Clients Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/statistics',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/incident-distribution',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/unresolved-incidents',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/incidents',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/incident/{incidentId}',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/category',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/overview/ranking-cards',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/anomaly/incidents/ranking-cards',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/health/incident/{mac}',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/incident/{mac}',
        omada63: ['Incidents Page View Only'],
        omada65: ['Incidents Page View Only'],
    },
    { method: 'GET', path: '/openapi/v1/{omadacId}/sites/{siteId}/report/all-tabs', omada63: [], omada65: ['Site Insights-reports Page View Only'] },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/report/allTabs',
        omada63: ['Site Network Report Manager View Only'],
        omada65: ['Site Insights-reports Page View Only'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/report/{tabId}',
        omada63: ['Site Network Report Manager View Only'],
        omada65: ['Site Insights-reports Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/report/cards',
        omada63: ['Site Network Report Manager View Only', 'Site Dashboard Manager View Only'],
        omada65: ['Site Insights-reports Page View Only', 'Site Dashboard Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites',
        omada63: ['Global Dashboard Manager Modify'],
        omada64: ['Global Dashboard Page Modify'],
        omada65: ['Global Dashboard Page Modify'],
    },
    {
        method: 'PUT',
        path: '/openapi/v1/{omadacId}/sites/{siteId}',
        omada63: ['Global Dashboard Manager Modify'],
        omada64: ['Global Dashboard Page Modify'],
        omada65: ['Global Dashboard Page Modify'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/scenarios',
        omada63: [],
        omada64: ['Site Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/reboot',
        omada63: ['Site Device Manager Modify'],
        omada64: ['Site Devices Page Modify'],
        omada65: ['Site Devices Page Modify', 'Site Reboot Device Access'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/start-adopt',
        omada63: ['Site Adopt Device Manager Access'],
        omada64: ['Site Adopt Device Page Access'],
        omada65: ['Site Adopt Device Page Access'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/devices/{deviceMac}/adopt-result',
        omada63: ['Site Adopt Device Manager Access'],
        omada64: ['Site Adopt Device Page Access'],
        omada65: ['Site Adopt Device Page Access'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/block',
        omada63: ['Site Clients Manager Modify', 'Site Insight Manager Modify'],
        omada64: ['Site Clients Page Modify', 'Site Insight Page Modify'],
        omada65: ['Site Clients Page Modify', 'Site Insight Page Modify'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wireless-network/ssids/{ssidId}',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada64: ['Site Network Config Page View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'PATCH',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/wireless-network/ssids/{ssidId}/basic-config',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/networks/check',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada64: ['Site Network Config Page View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/networks/confirm',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/internet/basic-info',
        omada63: ['Site Settings Manager View Only', 'Network Config Page View Only'],
        omada64: ['Site Network Config Page View Only', 'Network Config Page View Only'],
        omada65: ['Site Network Config Page View Only', 'Network Config Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify', 'Site Device Manager Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
    },
    {
        method: 'GET',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/grid/devices/pending',
        omada63: ['Site Device Manager View Only'],
        omada64: ['Site Devices Page View Only'],
        omada65: ['Site Devices Page View Only'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/clients/{clientMac}/unblock',
        omada63: ['Site Clients Manager Modify', 'Site Insight Manager Modify'],
        omada64: ['Site Clients Page Modify', 'Site Insight Page Modify'],
        omada65: ['Site Clients Page Modify', 'Site Insight Page Modify'],
    },
    {
        method: 'POST',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify', 'Site Device Manager Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
    },
    {
        method: 'DELETE',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/setting/service/dhcp/{mac}',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify', 'Site Device Manager Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
    },
    {
        method: 'DELETE',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/lan-networks/{networkId}',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify'],
    },
    {
        method: 'DELETE',
        path: '/openapi/v1/{omadacId}/sites/{siteId}/nat/port-forwardings/{portForwardingId}',
        omada63: ['Site Settings Manager Modify', 'Network Config Page Modify', 'Site Device Manager Modify'],
        omada64: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
        omada65: ['Site Network Config Page Modify', 'Network Config Page Modify', 'Site Devices Page Modify'],
    },
];

const COMPILED_PERMISSIONS = DOCUMENTED_OPERATION_PERMISSIONS.map((entry) => ({
    ...entry,
    pattern: templatePattern(entry.path),
    specificity: entry.path.split('/').filter((segment) => segment.length > 0 && !segment.startsWith('{')).length,
}));

export function lookupDocumentedPermission(method: string, path: string): DocumentedOperationPermission | undefined {
    const normalizedMethod = method.toUpperCase();
    const pathname = path.split('?')[0] || path;
    let best: (typeof COMPILED_PERMISSIONS)[number] | undefined;
    for (const entry of COMPILED_PERMISSIONS) {
        if (entry.method !== normalizedMethod || !entry.pattern.test(pathname)) {
            continue;
        }
        if (!best || entry.specificity > best.specificity) {
            best = entry;
        }
    }
    return best;
}

export function describeDocumentedPermission(method: string, path: string): string | undefined {
    const match = lookupDocumentedPermission(method, path);
    if (!match) {
        return undefined;
    }
    const versions = [
        { label: '6.3', text: joinPermissions(match.omada63) },
        { label: '6.4', text: joinPermissions(match.omada64 ?? []) },
        { label: '6.5', text: joinPermissions(match.omada65) },
    ].filter((item): item is { label: string; text: string } => Boolean(item.text));

    if (versions.length === 0) {
        return undefined;
    }

    const grouped = new Map<string, string[]>();
    for (const version of versions) {
        const labels = grouped.get(version.text) ?? [];
        labels.push(version.label);
        grouped.set(version.text, labels);
    }

    if (grouped.size === 1 && versions.length === 3) {
        return versions[0]?.text;
    }
    if (grouped.size === 1 && match.omada64 === undefined && versions.length === 2) {
        return versions[0]?.text;
    }

    return [...grouped.entries()].map(([text, labels]) => `${text} (Omada ${labels.join('/')})`).join(' or ');
}

function joinPermissions(permissions: readonly string[]): string | undefined {
    return permissions.length > 0 ? permissions.join(' or ') : undefined;
}

function templatePattern(template: string): RegExp {
    const escaped = template
        .split('/')
        .map((segment) => {
            if (segment.startsWith('{') && segment.endsWith('}')) {
                return '[^/]+';
            }
            return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('/');
    return new RegExp(`^${escaped}$`);
}
