import type { DeviceHealthScore } from "./utilities/DeviceData";
import type { SettingsData, CompareData, EnergyCostResult, DigestSubscription, AlertConfig, SmartAlertConfig, ScheduledReportConfig, AdminUser, FacilityRecord, AdminDevice, MyDeviceListItem, SummaryRecentCounts } from "./utilities/apiUtils";

export const API_URL = 'http://localhost:8000';

let authToken: string | null = null;
let refreshTokenValue: string | null = null;

export function setRefreshToken(token: string) {
    refreshTokenValue = token;
    localStorage.setItem('refreshToken', token);
}

export function getRefreshTokenValue(): string | null {
    if (!refreshTokenValue) {
        refreshTokenValue = localStorage.getItem('refreshToken');
    }
    return refreshTokenValue;
}

export function clearRefreshToken() {
    refreshTokenValue = null;
    localStorage.removeItem('refreshToken');
}

let logoutHandler: (() => void) | null = null;
export function setLogoutHandler(fn: () => void) {
    logoutHandler = fn;
}

async function apiFetch(input: RequestInfo, init?: RequestInit): Promise<Response> {
    let response = await fetch(input, init);

    if (response.status === 401) {
        // Attempt token refresh before giving up
        const storedRefreshToken = getRefreshTokenValue();
        if (storedRefreshToken) {
            const refreshRes = await fetch(`${API_URL}/auth/refresh`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refreshToken: storedRefreshToken }),
            });
            if (refreshRes.ok) {
                const refreshData = await refreshRes.json();
                setToken(refreshData.token);
                // Retry original request with new token
                const retryInit: RequestInit = {
                    ...init,
                    headers: {
                        ...init?.headers,
                        Authorization: `Bearer ${refreshData.token}`,
                    },
                };
                return fetch(input, retryInit);
            }
        }
        // Refresh failed or no refresh token — force logout
        if (logoutHandler) logoutHandler();
        throw new Error('Unauthorized. Please log in again.');
    }
    return response;
}

export function setToken(token: string){
    authToken = token;
    localStorage.setItem('token', token)
}

export function getToken(): string | null {
    if(!authToken){
        authToken = localStorage.getItem("token");
    }
    return authToken;
}

export function clearToken(){
    authToken = null;
    localStorage.removeItem('token')
}

export async function loginrequest(username: string, password: string) {
    const response = await apiFetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { 'Content-Type': 'application/json'},
        body: JSON.stringify({ username, password })
    });
    if(!response.ok) throw new Error('Invalid username or password');

    const data = await response.json();
    setToken(data.token);
    if (data.refreshToken) setRefreshToken(data.refreshToken);
    return data;
}

export async function registerUser(
  username: string,
  email: string,
  password: string,
  confirmPassword: string,
): Promise<void> {
    const res = await apiFetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password, confirmPassword }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Registration failed');
    }    
}

export async function forgotPassword(email: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Request failed');
    }
}

export async function resetPassword(token: string, password: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Reset failed');
    }
}

export async function logoutrequest(refreshToken?: string | null): Promise<void> {
    if (!refreshToken) return;

    try {
        await fetch(`${API_URL}/auth/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
        });
    } catch (err) {
        console.warn('Logout request failed', err);
    }
}

export async function fetchAdminUsers(): Promise<{ users: AdminUser[] }> {
    const res = await apiFetch(`${API_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch users');
    return res.json();
}

export async function fetchAdminRoles(): Promise<{ roles: { id: number; name: string }[] }> {
    const res = await apiFetch(`${API_URL}/admin/roles`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch roles');
    return res.json();
}

export async function adminCreateUser(username: string, email: string, password: string, role: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ username, email, password, role }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to create user');
    }
}

export async function adminUpdateUserRole(uid: string, role: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/users/${uid}/role`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ role }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to update role');
    }
}

export async function adminSetUserStatus(uid: string, active: boolean): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/users/${uid}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ active }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to update status');
    }
}    

export async function* streamChat(message: string, history: any[], context: any) {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ message, history, context })
    });

    if (!response.ok) throw new Error('Chat request failed');
    if (!response.body) throw new Error('No response body');
    
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
            if (line.startsWith('data: ')) {
                const data = line.replace('data: ', '').trim();
                if (data === '[DONE]') return;
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.chunk) yield parsed.chunk;
                } catch {
                    // skip malformed chunks
                }
            }
        }
    }
}

export async function sendA2AChat(message: string): Promise<{ result: { parts: { type: string; text: string }[] } }> {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/api/energy-chat`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ message })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error ?? 'A2A chat request failed');
    }

    return await response.json();
}

export function getDownloadUrl(url: string): string {
    const token = getToken();
    return token ? `${url}?token=${token}` : url;
}

export async function getFacilityData() {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/facility`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) throw new Error('Failed to fetch facility data');
    return response.json();
}

export async function updateMainFacility(facilityId: string | null): Promise<{ main_facility_id: string | null }> {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/facility/main`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ facility_id: facilityId }),
    });

    if (!response.ok) throw new Error('Failed to update main facility');
    return response.json();
}

export async function getDeviceData(deviceId: string) {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/device/${deviceId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) throw new Error('Failed to fetch device data');
    return response.json();
}

export async function getDeviceReadings(deviceId: string, field: string, hours: number = 24) {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(`${API_URL}/device/${deviceId}/readings?field=${encodeURIComponent(field)}&hours=${hours}`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) throw new Error('Failed to fetch readings');


    return response.json();
}

export async function getDeviceReadingsByRange(
    deviceId: string,
    fields: string[],
    start: string,  // ISO 8601
    end: string     // ISO 8601
): Promise<{ device_id: string; fields: string[]; start: string; end: string; readings: { field: string; timestamp: string; value: number }[] }> {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const params = new URLSearchParams({
        fields: fields.join(','),
        start,
        end,
    });

    const response = await apiFetch(`${API_URL}/device/${deviceId}/readings/range?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('Failed to fetch readings by range');
    return response.json();
}

export async function getWaveformSamples(id: string) {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');
    
    const response = await apiFetch(`${API_URL}/waveform/${id}/samples`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!response.ok) throw new Error('Failed to fetch waveform samples');
    return response.json();
}

// [TODO] Move to actual api calls eventually
export function saveSettings(settings: Partial<SettingsData>) {
    const existing = loadSettings() ?? {};
    localStorage.setItem('settings', JSON.stringify({ ...existing, ...settings }));
}

export function loadSettings(): SettingsData | null {
    const raw = localStorage.getItem('settings');
    return raw ? (JSON.parse(raw) as SettingsData) : null;
}

export async function fetchCompareReadings(
    deviceIds: string[],
    field: string,
    hours: number
 ): Promise<CompareData> {

    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const response = await apiFetch(
        `${API_URL}/compare?devices=${deviceIds.join(',')}&field=${encodeURIComponent(field)}&hours=${hours}`,
        { headers: { Authorization: `Bearer ${getToken()}` } }
    );

    if(!response.ok) throw new Error('Field to fetch comparison data');
    return response.json();
}

export async function fetchSummaryRecent(since?: string): Promise<{ since: string; counts: SummaryRecentCounts }> {
    const url = since 
    ?  `${API_URL}/summary/recent?since=${encodeURIComponent(since)}`
    : `${API_URL}/summary/recent`;

    console.log('Fetching recent summary counts with URL:', url);
    const res = await apiFetch(url, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });

    if (!res.ok) throw new Error('Failed to fetch recent summary');
    return res.json();
}

export async function fetchFacilitySummary(): Promise<{ summary: string; data: any }> {
    const res = await apiFetch(`${API_URL}/facility/summary`, {
        headers: { Authorization: `Bearer ${getToken()}`},
    });

    if(!res.ok) throw new Error('Failed to fetch summary');
    return res.json();
}

export async function fetchFacilitySummaryById(facilityId: string): Promise<{ data: {
    facilityName: string;
    totalVoltageAnomalies: number;
    totalPfAnomalies: number;
    worstVoltageDevice: string;
    worstPfDevice: string;
    totalPqEvents: number;
    deviceCount: number;
} }> {
    const res = await apiFetch(`${API_URL}/facility/summary/${encodeURIComponent(facilityId)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch facility summary');
    return res.json();
}

export async function fetchFacilityInsights(): Promise<{ insight: string }> {
    const res = await apiFetch(`${API_URL}/facility/insights`, {
    headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch insights');
    return res.json();
}

export async function fetchDeviceHealthScores(): Promise<{ scores: DeviceHealthScore[] }> {
    const res = await apiFetch(`${API_URL}/facility/health`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch health scores');
    return res.json();
}

export async function fetchEnergyCost(
    reduction: number,
    hours: number,
    facilityId?: string | null
): Promise<EnergyCostResult> {
    const facilityParam = facilityId ? `&facility_id=${encodeURIComponent(facilityId)}` : '';
    const res = await apiFetch(
        `${API_URL}/energy/cost?reduction=${reduction}&hours=${hours}${facilityParam}`,
        { headers: { Authorization: `Bearer ${getToken()}` } }
    );
    if (!res.ok) throw new Error('Failed to fetch energy cost analysis');
    return res.json();
}

export async function updateFacilityRatePerKwh(facilityId: string, ratePerKwh: number): Promise<{ ratePerKwh: number }> {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const res = await apiFetch(`${API_URL}/facility/${encodeURIComponent(facilityId)}/rate`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ratePerKwh }),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? 'Failed to update facility rate');
    }
    return res.json();
}

export async function fetchDigestSubscription(): Promise<{ subscription: DigestSubscription | null }> {
    const res = await apiFetch(`${API_URL}/digest/subscription`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch subscription');
    return res.json();
}

export async function saveDigestSubscription(data: DigestSubscription): Promise<void> {
    const res = await apiFetch(`${API_URL}/digest/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to save subscription');
}

export async function cancelDigestSubscription(): Promise<void> {
    const res = await apiFetch(`${API_URL}/digest/unsubscribe`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to cancel subscription');
}

export async function fetchAlerts(): Promise<{ alerts: AlertConfig[] }> {
    const res = await apiFetch(`${API_URL}/alerts`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch alerts');
    return res.json();
}

export async function createAlert(data: {
  deviceIds: string[];
  alert_type: string;
  threshold?: number;
  email: string;
}): Promise<void> {
    const res = await apiFetch(`${API_URL}/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to create alert');
}

export async function deleteAlert(id: number): Promise<void> {
    const res = await apiFetch(`${API_URL}/alerts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to delete alert');
}

export async function fetchSmartAlerts(): Promise<{ smartAlerts: SmartAlertConfig[] }> {
    const res = await apiFetch(`${API_URL}/smart-alerts`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch smart alerts');
    return res.json();
}

export async function createSmartAlert(data: {
    deviceIds: string[];
    alert_type: string;
    threshold?: number;
    email: string;
}): Promise<void> {
    const res = await apiFetch(`${API_URL}/smart-alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to create smart alert');
}

export async function deleteSmartAlert(id: number): Promise<void> {
    const res = await apiFetch(`${API_URL}/smart-alerts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to delete smart alert');
}

export async function fetchScheduledReports(): Promise<{ reports: ScheduledReportConfig[] }> {
    const res = await apiFetch(`${API_URL}/scheduled-reports`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch scheduled reports');
    return res.json();
}

export async function createScheduledReport(data: Omit<ScheduledReportConfig, 'id'>): Promise<void> {
    const res = await apiFetch(`${API_URL}/scheduled-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to create scheduled report');
}

export async function deleteScheduledReport(id: number): Promise<void> {
    const res = await apiFetch(`${API_URL}/scheduled-reports/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to delete scheduled report');
}

// ─────────────────────────────────────────────
// Admin — Facility management
// ─────────────────────────────────────────────

export async function fetchAdminFacilities(uid: string): Promise<{ facilities: FacilityRecord[] }> {
    const res = await apiFetch(`${API_URL}/admin/facilities?uid=${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch facilities');
    return res.json();
}

export async function adminCreateFacility(uid: string, name: string): Promise<{ facility_id: string }> {
    const res = await apiFetch(`${API_URL}/admin/facilities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ uid, name }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to create facility');
    }
    return res.json();
}

export async function adminRenameFacility(facilityId: string, name: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/facilities/${facilityId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ name }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to rename facility');
    }
}

export async function adminDeleteFacility(facilityId: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/facilities/${facilityId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to delete facility');
    }
}

export async function fetchAdminDevices(uid: string): Promise<{ devices: AdminDevice[] }> {
    const res = await apiFetch(`${API_URL}/admin/devices?uid=${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch devices');
    return res.json();
}

export async function adminAssignDeviceFacility(uid: string, deviceId: string, facilityId: string | null): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/devices/facility`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ uid, deviceId, facilityId }),
    });
    if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to assign device');
    }
}

export async function fetchMyDevices(): Promise<{ devices: MyDeviceListItem[] }> {
    const res = await apiFetch(`${API_URL}/devices`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch devices');
    return res.json();
}

export async function adminCreateDemoDevice(body?: { name?: string; location?: string }): Promise<{ device_id: string; name: string }> {
    const res = await apiFetch(`${API_URL}/admin/demo-devices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? 'Failed to create demo device');
    }
    return res.json();
}

export async function adminDeleteDemoDevice(deviceId: string): Promise<void> {
    const res = await apiFetch(`${API_URL}/admin/demo-devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? 'Failed to delete device');
    }
}

// ─────────────────────────────────────────────
// Dashboard Layout
// ─────────────────────────────────────────────

export async function fetchDashboardLayout(): Promise<{ layout: unknown[] | null }> {
    const res = await apiFetch(`${API_URL}/dashboard/layout`, {
        headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error('Failed to fetch dashboard layout');
    return res.json();
}

export async function saveDashboardLayout(layout: unknown[]): Promise<void> {
    const res = await apiFetch(`${API_URL}/dashboard/layout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ layout }),
    });
    if (!res.ok) throw new Error('Failed to save dashboard layout');
}