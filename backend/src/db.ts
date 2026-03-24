import Database from 'better-sqlite3';
import path from 'path';

const db = new Database(path.join(process.cwd(), 'db', 'readings.db'));

// enable WAL mode for better read performance
db.pragma('journal_mode = WAL');

export function getFacilityDevices(uid: string) {
    return db.prepare(`
        SELECT 
            device_id,
            MAX(timestamp) as last_seen,
            COUNT(DISTINCT field) as field_count
        FROM histlog
        WHERE uid = ?
        GROUP BY device_id
        ORDER BY device_id
    `).all(uid);
}

export function getLatestReadings(uid: string, deviceId: string) {
    return db.prepare(`
        SELECT field, value, timestamp
        FROM histlog h1
        WHERE uid = ? 
        AND device_id = ?
        AND measurement = 'load_short'
        AND timestamp = (
            SELECT MAX(timestamp) 
            FROM histlog h2 
            WHERE h2.uid = h1.uid 
            AND h2.device_id = h1.device_id 
            AND h2.field = h1.field
        )
        ORDER BY field
    `).all(uid, deviceId);
}

export function getAnomalyCount(uid: string, deviceId: string) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
        .toISOString().split('T')[0];

    const voltageAnomalies = db.prepare(`
        SELECT COUNT(*) as count FROM histlog
        WHERE uid = ? AND device_id = ?
        AND field LIKE 'readings.voltage.%'
        AND (value < 108 OR value > 132)
        AND timestamp >= ?
    `).get(uid, deviceId, monthStart) as { count: number };

    const pfAnomalies = db.prepare(`
        SELECT COUNT(*) as count FROM histlog
        WHERE uid = ? AND device_id = ?
        AND field LIKE 'readings.powerfactor.%'
        AND value < 0.90
        AND timestamp >= ?
    `).get(uid, deviceId, monthStart) as { count: number };

    return voltageAnomalies.count + pfAnomalies.count;
}

export function getPQEventCount(uid: string, deviceId: string) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
        .toISOString().split('T')[0];

    const result = db.prepare(`
        SELECT COUNT(*) as count FROM pq_log
        WHERE uid = ? AND device_id = ? AND start_time >= ?
    `).get(uid, deviceId, monthStart) as { count: number };

    return result.count;
}

export function getDeviceStatus(lastSeen: string): 'online' | 'offline' | 'warning' {
    const lastSeenDate = new Date(lastSeen);
    const now = new Date();
    const diffMinutes = (now.getTime() - lastSeenDate.getTime()) / 1000 / 60;

    if (diffMinutes < 30) return 'online';
    if (diffMinutes < 120) return 'warning';
    return 'offline';
}

export function getRecentReadings(uid: string, deviceId: string, field: string, hours: number = 24) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000)
        .toISOString()
        .replace('T', ' ')
        .substring(0, 19);

    return db.prepare(`
        SELECT timestamp, value
        FROM histlog
        WHERE uid = ? AND device_id = ? AND field = ?
        AND measurement = 'load_short'
        AND timestamp >= ?
        ORDER BY timestamp
    `).all(uid, deviceId, field, since);
}

export function getWaveformEvents(uid: string, deviceId: string, limit: number = 10) {
    return db.prepare(`
        SELECT id, trigger_type, trigger_time, duration, 
               rms_van, rms_vbn, rms_vcn
        FROM wave_log
        WHERE uid = ? AND device_id = ?
        ORDER BY start_time DESC
        LIMIT ?
    `).all(uid, deviceId, limit);
}