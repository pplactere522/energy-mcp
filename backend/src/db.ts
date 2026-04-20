import Database from 'better-sqlite3';
import path from 'path';
import { randomUUID } from 'crypto';
import type { User, UserRole, Role, MeterInfo, DigestSubscription, Alert, ScheduledReport, SmartAlert, Facility, DashboardLayout, RecentSummaryCounts } from './utilities/db_utils';

const db = new Database(path.join(process.cwd(), 'db', 'readings.db'));

// enable WAL mode for better read performance
db.pragma('journal_mode = WAL');

export function getFacilityDevices(uid: string) {
    return db.prepare(`
        SELECT dl.device_id, d.name as device_name, MAX(dl.timestamp) as last_seen, d.facility_id
        FROM device_latest dl
        LEFT JOIN devices d ON dl.uid = d.uid AND dl.device_id = d.device_id
        WHERE dl.uid = ?
        GROUP BY dl.device_id
        ORDER BY dl.device_id
    `).all(uid);    
}

export function getLatestReadings(uid: string, deviceId: string) {
    return db.prepare(`
        SELECT field, value, timestamp
        FROM device_latest
        WHERE uid = ? and device_id = ?
        ORDER BY field
    `).all(uid, deviceId);
}

export function getAnomalyCount(uid: string, deviceId: string) {
    const month = new Date().toISOString().slice(0, 7); // "2026-03"

    const result = db.prepare(`
        SELECT voltage_anomalies + pf_anomalies as count
        FROM device_anomaly_summary
        WHERE uid = ? AND device_id = ? AND month = ?
    `).get(uid, deviceId, month) as { count: number };

    return result?.count || 0;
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

export function getWaveformSamples(id: number) {
    return db.prepare(`
        SELECT samples_van, samples_vbn, samples_vcn, samples_ia, samples_ib, samples_ic        
        FROM wave_log
        WHERE id = ?
        ORDER BY start_time DESC
        LIMIT ?
    `).all(id, 1);
}

export function getMeterInfo(uid: string, deviceId: string): MeterInfo | undefined {
    return db.prepare(`
        SELECT name, serial, location 
        FROM devices 
        WHERE uid = ? AND device_id = ?
    `).get(uid, deviceId) as MeterInfo | undefined;
}

export function getReadingsByFieldsAndRange(
    uid: string,
    deviceId: string,
    fields: string[],
    start: string,  // ISO 8601, e.g. '2026-04-01T00:00:00Z'
    end: string     // ISO 8601
): { field: string; timestamp: string; value: number }[] {
    if (fields.length === 0) return [];

    // Normalise ISO timestamps to SQLite 'YYYY-MM-DD HH:MM:SS' format
    const toSqlite = (iso: string) =>
        new Date(iso).toISOString().replace('T', ' ').substring(0, 19);

    const startSql = toSqlite(start);
    const endSql   = toSqlite(end);

    const placeholders = fields.map(() => '?').join(', ');

    return db.prepare(`
        SELECT field, timestamp, value
        FROM histlog
        WHERE uid = ?
          AND device_id = ?
          AND field IN (${placeholders})
          AND measurement = 'load_short'
          AND timestamp >= ?
          AND timestamp <= ?
        ORDER BY field, timestamp ASC
    `).all(uid, deviceId, ...fields, startSql, endSql) as {
        field: string;
        timestamp: string;
        value: number;
    }[];
}

export function getCompareReadings(
  uid: string,
  deviceIds: string[],
  field: string,
  hours: number
): { device_id: string; timestamp: string; value: number }[] {
  const placeholders = deviceIds.map(() => '?').join(', ');
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  const stmt = db.prepare(`
    SELECT device_id, timestamp, value
    FROM histlog
    WHERE uid = ?
      AND device_id IN (${placeholders})
      AND field = ?
      AND timestamp >= ?
    ORDER BY timestamp ASC
  `);

  return stmt.all(uid, ...deviceIds, field, cutoff) as {
    device_id: string;
    timestamp: string;
    value: number;
  }[];
}

export function initDB() {
    console.log('Initializing database');
    initUsersTable();
    initDigestTable();
    initAlertTables();
    initSmartAlertsTable();
    initRBAC();
    initAuditLog();
    initPasswordResetTable();
    initFacilitiesTable();
    initDashboardTable();
    initRefreshTokenTable();
}

function initRefreshTokenTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS refresh_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`);
}

export function createRefreshToken(uid: string, token: string, expiresAt: string): void {
    db.prepare(
        `INSERT INTO refresh_tokens (uid, token, expires_at) VALUES (?, ?, ?)`
    ).run(uid, token, expiresAt);
} 

export function getRefreshToken(token: string): { uid: string; token: string; expires_at: string; revoked: number } | undefined {  
    return db.prepare(
        `SELECT uid, token, expires_at, revoked FROM refresh_tokens WHERE token = ?`
    ).get(token) as { uid: string; token: string; expires_at: string; revoked: number } | undefined;
}

export function revokeRefreshToken(token: string): void {
    db.prepare(
        `UPDATE refresh_tokens SET revoked = 1 WHERE token = ?`
    ).run(token);
}

export function deleteExpiredRefreshTokens(): void { 
    const now = new Date().toISOString();
    db.prepare(
        `DELETE FROM refresh_tokens WHERE expires_at <= ? OR revoked = 1`
    ).run(now);
}

function initDashboardTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS dashboard_layouts (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            uid         TEXT NOT NULL UNIQUE,
            layout_json TEXT NOT NULL DEFAULT '[]',
            updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);
}

export function getDashboardLayout(uid: string): DashboardLayout | undefined {
    return db.prepare(
        `SELECT id, uid, layout_json, updated_at FROM dashboard_layouts WHERE uid = ?`
    ).get(uid) as DashboardLayout | undefined;
}

export function upsertDashboardLayout(uid: string, layoutJson: string): void {
    db.prepare(`
        INSERT INTO dashboard_layouts (uid, layout_json, updated_at)
        VALUES (?, ?, datetime('now'))
        ON CONFLICT(uid) DO UPDATE SET
            layout_json = excluded.layout_json,
            updated_at  = excluded.updated_at
    `).run(uid, layoutJson);
}

function initPasswordResetTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);
}

// ─────────────────────────────────────────────
// Facilities
// ─────────────────────────────────────────────

function initFacilitiesTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS facilities (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_id TEXT NOT NULL UNIQUE,
            uid         TEXT NOT NULL,
            name        TEXT NOT NULL,
            rate_per_kwh REAL NOT NULL DEFAULT 0.12,
            created_at  TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);
    // Migrate facilities table to add rate_per_kwh column if not present
    const facilityCols = (db.prepare(`PRAGMA table_info(facilities)`).all() as { name: string }[]).map(c => c.name);
    if (facilityCols.length > 0 && !facilityCols.includes('rate_per_kwh')) {
        db.exec(`ALTER TABLE facilities ADD COLUMN rate_per_kwh REAL NOT NULL DEFAULT 0.12`);
    }
    // Migrate devices table to add facility_id column if not present
    const deviceCols = (db.prepare(`PRAGMA table_info(devices)`).all() as { name: string }[]).map(c => c.name);
    if (deviceCols.length > 0 && !deviceCols.includes('facility_id')) {
        db.exec(`ALTER TABLE devices ADD COLUMN facility_id TEXT REFERENCES facilities(facility_id)`);
    }
}

export function getFacilities(uid: string): Facility[] {
    return db.prepare(`
        SELECT id, facility_id, uid, name, rate_per_kwh, created_at
        FROM facilities
        WHERE uid = ?
        ORDER BY name
    `).all(uid) as Facility[];
}

export function getFacilityById(facilityId: string): Facility | undefined {
    return db.prepare(`
        SELECT id, facility_id, uid, name, rate_per_kwh, created_at FROM facilities WHERE facility_id = ?
    `).get(facilityId) as Facility | undefined;
}

export function createFacility(uid: string, facilityId: string, name: string): void {
    db.prepare(`
        INSERT INTO facilities (facility_id, uid, name, rate_per_kwh) VALUES (?, ?, ?, 0.12)
    `).run(facilityId, uid, name);
}

export function renameFacility(facilityId: string, uid: string, name: string): void {
    db.prepare(`
        UPDATE facilities SET name = ? WHERE facility_id = ? AND uid = ?
    `).run(name, facilityId, uid);
}

export function deleteFacility(facilityId: string, uid: string): void {
    // Unassign all devices first
    db.prepare(`UPDATE devices SET facility_id = NULL WHERE facility_id = ? AND uid = ?`).run(facilityId, uid);
    db.prepare(`UPDATE users SET main_facility_id = NULL WHERE uid = ? AND main_facility_id = ?`).run(uid, facilityId);
    db.prepare(`DELETE FROM facilities WHERE facility_id = ? AND uid = ?`).run(facilityId, uid);
}

export function setMainFacility(uid: string, facilityId: string | null): void {
    db.prepare(`UPDATE users SET main_facility_id = ? WHERE uid = ?`).run(facilityId, uid);
}

export function updateFacilityRatePerKwh(uid: string, facilityId: string, ratePerKwh: number): void {
    db.prepare(`
        UPDATE facilities
        SET rate_per_kwh = ?
        WHERE uid = ? AND facility_id = ?
    `).run(ratePerKwh, uid, facilityId);
}

export function assignDeviceToFacility(uid: string, deviceId: string, facilityId: string | null): void {
    db.prepare(`UPDATE devices SET facility_id = ? WHERE uid = ? AND device_id = ?`).run(facilityId, uid, deviceId);
}

export function getDeviceWattReadingsForFacility(uid: string, facilityId: string): {
  device_id: string;
  avg_watts: number;
  last_seen: string;
}[] {
    return db.prepare(`
        SELECT dl.device_id, AVG(dl.value) as avg_watts, MAX(dl.timestamp) as last_seen
        FROM device_latest dl
        INNER JOIN devices d ON dl.uid = d.uid AND dl.device_id = d.device_id
        WHERE dl.uid = ? AND d.facility_id = ? AND dl.field = 'watts'
        GROUP BY dl.device_id
    `).all(uid, facilityId) as {
        device_id: string;
        avg_watts: number;
        last_seen: string;
    }[];
}

export function getDevicesForFacility(uid: string, facilityId: string) {
    return db.prepare(`
        SELECT dl.device_id, d.name as device_name, MAX(dl.timestamp) as last_seen, d.facility_id
        FROM device_latest dl
        LEFT JOIN devices d ON dl.uid = d.uid AND dl.device_id = d.device_id
        WHERE dl.uid = ? AND d.facility_id = ?
        GROUP BY dl.device_id
        ORDER BY dl.device_id
    `).all(uid, facilityId);
}

export function getUnassignedDevices(uid: string) {
    return db.prepare(`
        SELECT dl.device_id, d.name as device_name, MAX(dl.timestamp) as last_seen, d.facility_id
        FROM device_latest dl
        LEFT JOIN devices d ON dl.uid = d.uid AND dl.device_id = d.device_id
        WHERE dl.uid = ? AND (d.facility_id IS NULL OR d.facility_id = '')
        GROUP BY dl.device_id
        ORDER BY dl.device_id
    `).all(uid);
}

export function getAllDevicesForUser(uid: string) {
    return db.prepare(`
        SELECT dl.device_id, d.name as device_name, MAX(dl.timestamp) as last_seen, d.facility_id
        FROM device_latest dl
        LEFT JOIN devices d ON dl.uid = d.uid AND dl.device_id = d.device_id
        WHERE dl.uid = ?
        GROUP BY dl.device_id
        ORDER BY dl.device_id
    `).all(uid);
}

export function createResetToken(uid: string, token: string): void {
    // Remove any existing tokens for this user first
    db.prepare(`DELETE FROM password_reset_tokens WHERE uid = ?`).run(uid);
    db.prepare(`INSERT INTO password_reset_tokens (uid, token) VALUES (?, ?)`).run(uid, token);
}

export function getResetToken(token: string): { uid: string; token: string; created_at: string } | undefined {
    return db.prepare(`SELECT uid, token, created_at FROM password_reset_tokens WHERE token = ?`).get(token) as
        { uid: string; token: string; created_at: string } | undefined;
}

export function deleteResetToken(token: string): void {
    db.prepare(`DELETE FROM password_reset_tokens WHERE token = ?`).run(token);
}

export function updateUserPassword(uid: string, passwordHash: string): void {
    db.prepare(`UPDATE users SET password_hash = ? WHERE uid = ?`).run(passwordHash, uid);
}

// ─────────────────────────────────────────────
// RBAC — roles, permissions, role_permissions
// ─────────────────────────────────────────────
const permissionsCache = new Map<string, string[]>();

function initRBAC() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS roles (
            id   INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE
        );

        CREATE TABLE IF NOT EXISTS permissions (
            id   INTEGER PRIMARY KEY AUTOINCREMENT,
            key  TEXT NOT NULL UNIQUE
        );

        CREATE TABLE IF NOT EXISTS role_permissions (
            role_id       INTEGER NOT NULL REFERENCES roles(id),
            permission_id INTEGER NOT NULL REFERENCES permissions(id),
            PRIMARY KEY (role_id, permission_id)
        );
    `);

    const allPerms = [
        'read:devices', 'read:facility', 'run:chat', 'read:reports', 'run:reports',
        'read:billing', 'read:scheduler', 'create:scheduler', 'delete:scheduler',
        'read:alerts', 'create:alerts', 'delete:alerts', 'manage:digest', 'read:digest',
        'read:docs', 'read:weather', 'manage:users', 'manage:system', 'manage:facilities',
    ];

    const rolePerms: Record<string, string[]> = {
        super_admin: allPerms,
        operations_admin: [
            'read:devices', 'read:facility', 'run:chat', 'read:reports', 'run:reports',
            'read:billing', 'read:scheduler', 'create:scheduler', 'delete:scheduler',
            'read:alerts', 'create:alerts', 'delete:alerts', 'manage:digest', 'read:digest',
            'read:docs', 'read:weather', 'manage:facilities',
        ],
        analyst: [
            'read:devices', 'read:facility', 'run:chat', 'read:reports', 'run:reports',
            'read:billing', 'read:scheduler', 'read:alerts', 'read:digest',
            'read:docs', 'read:weather',
        ],
        viewer: ['read:devices', 'read:facility', 'read:docs', 'read:weather'],
    };

    const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name) VALUES (?)');
    const insertPerm = db.prepare('INSERT OR IGNORE INTO permissions (key) VALUES (?)');
    const insertRolePerm = db.prepare(`
        INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id FROM roles r, permissions p
        WHERE r.name = ? AND p.key = ?
    `);

    for (const role of Object.keys(rolePerms)) insertRole.run(role);
    for (const perm of allPerms) insertPerm.run(perm);
    for (const [role, perms] of Object.entries(rolePerms)) {
        for (const perm of perms) insertRolePerm.run(role, perm);
    }

    // Migrate existing users from old roles to super_admin
    db.exec(`UPDATE users SET role = 'super_admin' WHERE role IN ('admin', 'customer')`);
}

function initAuditLog() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS audit_log (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_uid  TEXT NOT NULL,
            target_uid TEXT NOT NULL,
            action     TEXT NOT NULL,
            detail     TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);
}

export function getRolePermissions(roleName: string): string[] {
    if (permissionsCache.has(roleName)) return permissionsCache.get(roleName)!;
    const rows = db.prepare(`
        SELECT p.key FROM permissions p
        JOIN role_permissions rp ON p.id = rp.permission_id
        JOIN roles r ON r.id = rp.role_id
        WHERE r.name = ?
    `).all(roleName) as { key: string }[];
    const perms = rows.map(r => r.key);
    permissionsCache.set(roleName, perms);
    return perms;
}

export function getAllRoles(): Role[] {
    return db.prepare('SELECT id, name FROM roles ORDER BY id').all() as Role[];
}

export function updateUserRole(uid: string, role: UserRole): void {
    permissionsCache.clear(); // invalidate so next request re-resolves
    db.prepare('UPDATE users SET role = ? WHERE uid = ?').run(role, uid);
}

export function getAllUsers(): Omit<User, 'password_hash'>[] {
    return db.prepare(`
        SELECT id, uid, username, email, role, active, created_at
        FROM users
        ORDER BY created_at DESC
    `).all() as Omit<User, 'password_hash'>[];
}

export function setUserStatus(uid: string, active: 0 | 1): void {
    db.prepare('UPDATE users SET active = ? WHERE uid = ?').run(active, uid);
}

export function countSuperAdmins(): number {
    const row = db.prepare(
        `SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin' AND active = 1`
    ).get() as { cnt: number };
    return row.cnt;
}

export function appendAuditLog(actorUid: string, targetUid: string, action: string, detail?: string): void {
    db.prepare(
        `INSERT INTO audit_log (actor_uid, target_uid, action, detail) VALUES (?, ?, ?, ?)`
    ).run(actorUid, targetUid, action, detail ?? null);
}

function initUsersTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'viewer',
        main_facility_id TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);
    // idempotent — add active column to existing DBs that predate this migration
    const cols = (db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[]).map(c => c.name);
    if (!cols.includes('active')) {
        db.exec(`ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1`);
    }
    if (!cols.includes('main_facility_id')) {
        db.exec(`ALTER TABLE users ADD COLUMN main_facility_id TEXT`);
    }
    if (!cols.includes('oauth_provider')) {
        db.exec(`ALTER TABLE users ADD COLUMN oauth_provider TEXT`);
    }
    if (!cols.includes('oauth_provider_id')) {
        db.exec(`ALTER TABLE users ADD COLUMN oauth_provider_id TEXT`);
    }
    if (!cols.includes('email_verified')) {
        db.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`);
    }
}

function initDigestTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS digest_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'weekly',
      day_of_week INTEGER DEFAULT 1,
      send_time TEXT NOT NULL DEFAULT '08:00',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
}

function initAlertTables() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT NOT NULL,
            device_id TEXT NOT NULL,
            alert_type TEXT NOT NULL,
            threshold REAL,
            email TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS scheduled_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT NOT NULL,
            report_type TEXT NOT NULL,
            frequency TEXT NOT NULL DEFAULT 'weekly',
            day_of_week INTEGER DEFAULT 1,
            send_time TEXT NOT NULL DEFAULT '08:00',
            email TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
    `);    
}

function initSmartAlertsTable() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS smart_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT NOT NULL,
            device_id TEXT NOT NULL,
            alert_type TEXT NOT NULL,
            threshold REAL,
            email TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
    `);
}

export function getUserByUsername(username: string) : User | undefined {
    return db.prepare('SELECT * FROM users WHERE username = ?').get(username) as User;
}

export function getUserById(uid: string) : User | undefined {
    return db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as User;
}

export function getUserByEmail(email: string) : User | undefined {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as User;
}

export function createUser(
    uid: string,
    username: string,
    email: string,
    passwordHash: string,
    role: UserRole = 'viewer'
): void {
    db.prepare(`
        INSERT INTO users (uid, username, email, password_hash, role)
        VALUES (?, ?, ?, ?, ?)
    `).run(uid, username, email, passwordHash, role);
}

export function getUserByOAuthProvider(provider: string, providerId: string): User | undefined {
    return db.prepare('SELECT * FROM users WHERE oauth_provider = ? AND oauth_provider_id = ?')
        .get(provider, providerId) as User | undefined;
}

export function linkOAuthToUser(uid: string, provider: string, providerId: string): void {
    db.prepare('UPDATE users SET oauth_provider = ?, oauth_provider_id = ?, email_verified = 1 WHERE uid = ?')
        .run(provider, providerId, uid);
}

export function createOAuthUser(
    uid: string,
    username: string,
    email: string,
    provider: string,
    providerId: string,
    role: UserRole = 'viewer'
): void {
    db.prepare(`
        INSERT INTO users (uid, username, email, password_hash, role, oauth_provider, oauth_provider_id, email_verified)
        VALUES (?, ?, ?, 'oauth:no-password', ?, ?, ?, 1)
    `).run(uid, username, email, role, provider, providerId);
}

export function getFacilitySummaryData(uid: string): {
    totalVoltageAnomalies: number;
    totalPfAnomalies: number;
    worstVoltageDevice: string;
    worstPfDevice: string;
    totalPqEvents: number;
    deviceCount: number;
} {
    const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM

    const anomalies = db.prepare(`
        SELECT device_id,
            SUM(voltage_anomalies) as voltage_anomalies,
            SUM(pf_anomalies) as pf_anomalies
        FROM device_anomaly_summary
        WHERE uid = ? AND month = ?
        GROUP BY device_id
    `).all(uid, currentMonth) as { device_id: string; voltage_anomalies: number; pf_anomalies: number }[];

    const totalVoltageAnomalies = anomalies.reduce((sum, r) => sum + r.voltage_anomalies, 0);
    const totalPfAnomalies = anomalies.reduce((sum, r) => sum + r.pf_anomalies, 0);

    const worstVoltage = anomalies.sort((a, b) => b.voltage_anomalies - a.voltage_anomalies)[0];
    const worstPf = anomalies.sort((a, b) => b.pf_anomalies - a.pf_anomalies)[0];

    const pqCount = db.prepare(`
        SELECT COUNT(*) as count FROM pq_log WHERE uid = ?
    `).get(uid) as { count: number };

    const deviceCount = db.prepare(`
        SELECT COUNT(DISTINCT device_id) as count FROM device_latest WHERE uid = ?
    `).get(uid) as { count: number };

    // Resolve friendly names
    const worstVoltageDevice = getMeterInfo(uid, worstVoltage?.device_id)?.name ?? worstVoltage?.device_id ?? 'unknown';
    const worstPfDevice = getMeterInfo(uid, worstPf?.device_id)?.name ?? worstPf?.device_id ?? 'unknown';

    return {
        totalVoltageAnomalies,
        totalPfAnomalies,
        worstVoltageDevice,
        worstPfDevice,
        totalPqEvents: pqCount.count,
        deviceCount: deviceCount.count,
    };
}

export function getFacilityStatsById(uid: string, facilityId: string): {
    facilityName: string;
    totalVoltageAnomalies: number;
    totalPfAnomalies: number;
    worstVoltageDevice: string;
    worstPfDevice: string;
    totalPqEvents: number;
    deviceCount: number;
} {
    const currentMonth = new Date().toISOString().slice(0, 7);

    const facility = getFacilityById(facilityId);

    const anomalies = db.prepare(`
        SELECT das.device_id,
            SUM(das.voltage_anomalies) as voltage_anomalies,
            SUM(das.pf_anomalies) as pf_anomalies
        FROM device_anomaly_summary das
        INNER JOIN devices d ON das.uid = d.uid AND das.device_id = d.device_id
        WHERE das.uid = ? AND das.month = ? AND d.facility_id = ?
        GROUP BY das.device_id
    `).all(uid, currentMonth, facilityId) as { device_id: string; voltage_anomalies: number; pf_anomalies: number }[];

    const totalVoltageAnomalies = anomalies.reduce((sum, r) => sum + r.voltage_anomalies, 0);
    const totalPfAnomalies = anomalies.reduce((sum, r) => sum + r.pf_anomalies, 0);

    const worstVoltage = [...anomalies].sort((a, b) => b.voltage_anomalies - a.voltage_anomalies)[0];
    const worstPf = [...anomalies].sort((a, b) => b.pf_anomalies - a.pf_anomalies)[0];

    const pqCount = db.prepare(`
        SELECT COUNT(*) as count FROM pq_log pl
        INNER JOIN devices d ON pl.uid = d.uid AND pl.device_id = d.device_id
        WHERE pl.uid = ? AND d.facility_id = ?
    `).get(uid, facilityId) as { count: number };

    const deviceCount = db.prepare(`
        SELECT COUNT(*) as count
        FROM devices
        WHERE uid = ? AND facility_id = ?
    `).get(uid, facilityId) as { count: number };

    const worstVoltageDevice = getMeterInfo(uid, worstVoltage?.device_id)?.name ?? worstVoltage?.device_id ?? 'N/A';
    const worstPfDevice = getMeterInfo(uid, worstPf?.device_id)?.name ?? worstPf?.device_id ?? 'N/A';

    return {
        facilityName: facility?.name ?? facilityId,
        totalVoltageAnomalies,
        totalPfAnomalies,
        worstVoltageDevice,
        worstPfDevice,
        totalPqEvents: pqCount.count,
        deviceCount: deviceCount.count,
    };
}

export function getAnomalyTrends(uid: string): {
  device_id: string;
  month: string;
  voltage_anomalies: number;
  pf_anomalies: number;
}[] {

    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const fromMonth = ninetyDaysAgo.toISOString().slice(0, 7); // YYYY-MM
    
    return db.prepare(`
        SELECT device_id, month, voltage_anomalies, pf_anomalies
        FROM device_anomaly_summary
        WHERE uid = ? AND month >= ?
        ORDER BY device_id, month ASC
    `).all(uid, fromMonth) as {
        device_id: string;
        month: string;
        voltage_anomalies: number;
        pf_anomalies: number;
    }[];
}

export function getDeviceHealthData(uid: string): {
  device_id: string;
  voltage_anomalies: number;
  pf_anomalies: number;
  pq_events: number;
  last_seen: string;
}[] {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const fromMonth = ninetyDaysAgo.toISOString().slice(0, 7);

  return db.prepare(`
    SELECT 
      dl.device_id,
      COALESCE(SUM(das.voltage_anomalies), 0) as voltage_anomalies,
      COALESCE(SUM(das.pf_anomalies), 0) as pf_anomalies,
      COUNT(pq.id) as pq_events,
      MAX(dl.timestamp) as last_seen
    FROM device_latest dl
    LEFT JOIN device_anomaly_summary das 
      ON dl.uid = das.uid AND dl.device_id = das.device_id AND das.month >= ?
    LEFT JOIN pq_log pq 
      ON dl.uid = pq.uid AND dl.device_id = pq.device_id
    WHERE dl.uid = ?
    GROUP BY dl.device_id
  `).all(fromMonth, uid) as {
    device_id: string;
    voltage_anomalies: number;
    pf_anomalies: number;
    pq_events: number;
    last_seen: string;
  }[];
}

export function getDeviceWattReadings(uid: string): {
  device_id: string;
  avg_watts: number;
  last_seen: string;
}[] {
    return db.prepare(`
        SELECT device_id, AVG(value) as avg_watts, MAX(timestamp) as last_seen
        FROM device_latest
        WHERE uid = ? AND field = 'watts'
        GROUP BY device_id        
        `).all(uid) as {
            device_id: string;
            avg_watts: number;
            last_seen: string;            
        }[];
}

export function getDigestSubscription(uid: string): DigestSubscription | undefined {
  return db.prepare('SELECT * FROM digest_subscriptions WHERE uid = ?')
    .get(uid) as DigestSubscription | undefined;
}

export function getAllActiveSubscriptions(): DigestSubscription[] {
    return db.prepare('SELECT * FROM digest_subscriptions WHERE active = 1')
        .all() as DigestSubscription[];
}

export function upsertDigestSubscription(
  uid: string,
  email: string,
  frequency: 'daily' | 'weekly',
  dayOfWeek: number,
  sendTime: string    
): void {
    db.prepare(`
        INSERT INTO digest_subscriptions (uid, email, frequency, day_of_week, send_time, active)
        VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT(uid) DO UPDATE SET
        email = excluded.email,
        frequency = excluded.frequency,
        day_of_week = excluded.day_of_week,
        send_time = excluded.send_time,
        active = 1        
        `).run(uid, email, frequency, dayOfWeek, sendTime);
}

export function deleteDigestSubscription(uid: string): void {
    db.prepare('DELETE FROM digest_subscriptions WHERE uid = ?').run(uid);
}

export function getAlerts(uid: string): Alert[] {
    return db.prepare('SELECT * FROM alerts WHERE uid = ? AND active = 1').all(uid) as Alert[];
}

export function getAllActiveAlerts(): Alert[] {
    return db.prepare('SELECT * FROM alerts WHERE active = 1').all() as Alert[];
}

export function createAlert(
    uid: string,
    deviceIds: string[], 
    alert_type: string,
    threshold: number | null,
    email: string
): void {
    db.prepare(`
        INSERT INTO alerts (uid, device_id, alert_type, threshold, email)
        VALUES (?, ?, ?, ?, ?)
    `).run(uid, deviceIds.join(','), alert_type, threshold, email);
}

export function deleteAlert(uid: string, id: number): void {
    db.prepare('UPDATE alerts SET active = 0 WHERE uid = ? AND id = ?').run(uid, id);
}

export function getScheduledReports(uid: string): ScheduledReport[] {
    return db.prepare('SELECT * FROM scheduled_reports WHERE uid = ? AND active = 1').all(uid) as ScheduledReport[];
}

export function getAllActiveScheduledReports(): ScheduledReport[] {
  return db.prepare('SELECT * FROM scheduled_reports WHERE active = 1').all() as ScheduledReport[];
}

export function createScheduledReport(
  uid: string,
  report_type: string,
  frequency: 'daily' | 'weekly',
  day_of_week: number,
  send_time: string,
  email: string    
): void {
    db.prepare(`
        INSERT INTO scheduled_reports (uid, report_type, frequency, day_of_week, send_time, email)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(uid, report_type, frequency, day_of_week, send_time, email);
}

export function deleteScheduledReport(uid: string, id: number): void {
    db.prepare('UPDATE scheduled_reports SET active = 0 WHERE uid = ? AND id = ?').run(uid, id);
}

// ─────────────────────────────────────────────
// Smart Alerts (AI-driven, OpenAI explanations)
// ─────────────────────────────────────────────

export function getSmartAlerts(uid: string): SmartAlert[] {
    return db.prepare('SELECT * FROM smart_alerts WHERE uid = ? AND active = 1').all(uid) as SmartAlert[];
}

export function getAllActiveSmartAlerts(): SmartAlert[] {
    return db.prepare('SELECT * FROM smart_alerts WHERE active = 1').all() as SmartAlert[];
}

export function createSmartAlert(
    uid: string,
    deviceIds: string[],
    alert_type: string,
    threshold: number | null,
    email: string
): void {
    db.prepare(`
        INSERT INTO smart_alerts (uid, device_id, alert_type, threshold, email)
        VALUES (?, ?, ?, ?, ?)
    `).run(uid, deviceIds.join(','), alert_type, threshold, email);
}

export function deleteSmartAlert(uid: string, id: number): void {
    db.prepare('UPDATE smart_alerts SET active = 0 WHERE uid = ? AND id = ?').run(uid, id);
}

export function getHistoricalAverage(uid: string, deviceId: string, field: string, hours: number = 168): number | null {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000)
        .toISOString().replace('T', ' ').substring(0, 19);
    const result = db.prepare(`
        SELECT AVG(value) as avg
        FROM histlog
        WHERE uid = ? AND device_id = ? AND field = ?
        AND measurement = 'load_short'
        AND timestamp >= ?
    `).get(uid, deviceId, field, since) as { avg: number | null };
    return result?.avg ?? null;
}

/** Field ranges aligned with `backend/db/seed_utils.py` for demo histlog seeding */
const DEMO_SEED_FIELD_RANGES: Record<string, [number, number]> = {
    'readings.voltage.a': [118, 245],
    'readings.voltage.b': [118, 245],
    'readings.voltage.c': [118, 245],
    'readings.current.a': [0, 20],
    'readings.current.b': [0, 20],
    'readings.current.c': [0, 20],
    'readings.frequency': [59.8, 60.2],
    'readings.watts.total': [0, 5000],
    'readings.powerfactor.total': [0.7, 1.0],
    'energy.wh.q14': [0, 1000],
    'energy.wh.q23': [0, 1000],
    'energy.varh.q12': [0, 1000],
    'energy.varh.q34': [0, 1000],
    'energy.vah.q1234': [0, 1000],
    'energy.interval.wh.q14': [0, 1000],
    'energy.interval.wh.q23': [0, 1000],
    'energy.interval.varh.q12': [0, 1000],
    'energy.interval.varh.q34': [0, 1000],
    'energy.interval.var.q1234': [0, 1000],
    'demand.interval.wh.q14': [0, 1000],
    'demand.interval.wh.q23': [0, 1000],
    'demand.interval.varh.q12': [0, 1000],
    'demand.interval.varh.q34': [0, 1000],
    'demand.interval.var.q1234': [0, 1000],
    'demand.watt.pos.total': [0, 1000],
    'demand.watt.neg.total': [0, 1000],
    'demand.var.pos.total': [0, 1000],
    'demand.var.neg.total': [0, 1000],
    'demand.va.total': [0, 1000],
    'thd.voltage.a': [0, 100],
    'thd.voltage.b': [0, 100],
    'thd.voltage.c': [0, 100],
    'thd.current.a': [0, 100],
    'thd.current.b': [0, 100],
    'thd.current.c': [0, 100],
};

function formatSqliteLocalTimestamp(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function addMilliseconds(d: Date, ms: number): Date {
    return new Date(d.getTime() + ms);
}

/** Same shape as `np.linspace` inclusive of both ends */
function linspace(start: number, end: number, count: number): number[] {
    if (count <= 1) return [start];
    const step = (end - start) / (count - 1);
    return Array.from({ length: count }, (_, i) => start + step * i);
}

/** Port of `seed_pqwave.generate_waveform` (voltages may include sag/swell; currents pass null event). */
function generateDemoWaveform(
    samplesPerCycle: number,
    frequency: number,
    amplitude: number,
    phaseOffset: number,
    distortion: number,
    eventType: 'sag' | 'swell' | 'interruption' | null,
    eventStart: number | null,
    eventEnd: number | null
): number[] {
    const n = samplesPerCycle * 2;
    const times = linspace(0, 2 / frequency, n);
    const wave: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
        const t = times[i];
        let w = amplitude * Math.sin(2 * Math.PI * frequency * t + phaseOffset);
        w += distortion * amplitude * Math.sin(2 * Math.PI * 3 * frequency * t);
        w += distortion * 0.5 * amplitude * Math.sin(2 * Math.PI * 5 * frequency * t);
        w += distortion * 0.3 * amplitude * Math.sin(2 * Math.PI * 7 * frequency * t);
        wave[i] = w;
    }
    if (eventType && eventStart != null && eventEnd != null) {
        const hi = Math.min(eventEnd, n);
        for (let i = Math.max(0, eventStart); i < hi; i++) {
            if (eventType === 'sag') wave[i] *= 0.7;
            else if (eventType === 'swell') wave[i] *= 1.15;
            else if (eventType === 'interruption') wave[i] *= 0.05;
        }
    }
    return wave;
}

function rmsOf(samples: number[]): number {
    let sum = 0;
    for (const x of samples) sum += x * x;
    return Math.round(Math.sqrt(sum / samples.length) * 10_000) / 10_000;
}

function samplesToJson(samples: number[]): string {
    return JSON.stringify(samples.map((x) => Math.round(x * 1e6) / 1e6));
}

const DEMO_WAVE_TRIGGER_TYPES = ['threshold', 'manual', 'digital'] as const;
const DEMO_WAVE_SAMPLE_RATES = [64, 128, 256] as const;
const DEMO_WAVE_FREQUENCY = 60.0;

/**
 * Super-admin demo: new meter for `uid`, not linked to a facility, with recent histlog/device_latest.
 */
export function createDemoDeviceWithSeed(
    uid: string,
    options?: { name?: string; location?: string }
): { device_id: string; name: string } {
    const deviceId = randomUUID();
    const countRow = db.prepare('SELECT COUNT(*) as c FROM devices WHERE uid = ?').get(uid) as { c: number };
    const seq = countRow.c + 1;
    const name = options?.name?.trim() || `demo_${String(seq).padStart(2, '0')}`;
    const serial = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
    const location = options?.location?.trim() || 'Demo site';

    const fieldEntries = Object.entries(DEMO_SEED_FIELD_RANGES);
    const insertHist = db.prepare(`
        INSERT INTO histlog (uid, device_id, field, measurement, dst, value, timestamp)
        VALUES (?, ?, ?, 'load_short', ?, ?, ?)
    `);

    const end = new Date();
    const start = new Date(end.getTime() - 21 * 24 * 60 * 60 * 1000);
    const ms15 = 15 * 60 * 1000;
    let t = new Date(Math.ceil(start.getTime() / ms15) * ms15);

    const txn = db.transaction(() => {
        db.prepare(`
            INSERT INTO devices (uid, device_id, name, serial, location, install_date, facility_id)
            VALUES (?, ?, ?, ?, ?, datetime('now'), NULL)
        `).run(uid, deviceId, name, serial, location);

        while (t.getTime() <= end.getTime()) {
            const ts = formatSqliteLocalTimestamp(t);
            const dst = t.getMonth() === 2 && t.getDate() >= 8 ? 1 : 0;
            for (const [field, [low, high]] of fieldEntries) {
                const value = Math.round((low + Math.random() * (high - low)) * 10_000) / 10_000;
                insertHist.run(uid, deviceId, field, dst, value, ts);
            }
            t = new Date(t.getTime() + ms15);
        }

        db.prepare(`
            INSERT OR REPLACE INTO device_latest (uid, device_id, field, value, timestamp)
            SELECT uid, device_id, field, value, timestamp
            FROM histlog h1
            WHERE measurement = 'load_short'
              AND h1.uid = ? AND h1.device_id = ?
              AND timestamp = (
                SELECT MAX(timestamp) FROM histlog h2
                WHERE h2.uid = h1.uid AND h2.device_id = h1.device_id AND h2.field = h1.field
                  AND h2.measurement = 'load_short'
              )
        `).run(uid, deviceId);

        db.prepare(`
            INSERT OR REPLACE INTO device_anomaly_summary
                (uid, device_id, month, voltage_anomalies, pf_anomalies)
            SELECT uid, device_id,
                strftime('%Y-%m', timestamp) AS month,
                SUM(CASE WHEN field LIKE 'readings.voltage.%' AND (value < 108 OR value > 132) THEN 1 ELSE 0 END),
                SUM(CASE WHEN field LIKE 'readings.powerfactor.%' AND value < 0.90 THEN 1 ELSE 0 END)
            FROM histlog
            WHERE uid = ? AND device_id = ?
            GROUP BY uid, device_id, strftime('%Y-%m', timestamp)
        `).run(uid, deviceId);

        const insField = db.prepare(`INSERT OR REPLACE INTO device_fields (uid, device_id, field) VALUES (?, ?, ?)`);
        for (const [field] of fieldEntries) {
            insField.run(uid, deviceId, field);
        }

        const insertWave = db.prepare(`
            INSERT INTO wave_log (
                uid, device_id, start_time, end_time, duration,
                trigger_time, trigger_type, sample_rate, frequency,
                rms_van, rms_vbn, rms_vcn, rms_ia, rms_ib, rms_ic,
                samples_van, samples_vbn, samples_vcn, samples_ia, samples_ib, samples_ic
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const waveSpanMs = end.getTime() - start.getTime();
        const numWaveEvents = 30 + Math.floor(Math.random() * 14);

        for (let w = 0; w < numWaveEvents; w++) {
            const sampleRate = DEMO_WAVE_SAMPLE_RATES[Math.floor(Math.random() * DEMO_WAVE_SAMPLE_RATES.length)];
            const samplesPerCycle = sampleRate;
            const triggerType = DEMO_WAVE_TRIGGER_TYPES[Math.floor(Math.random() * DEMO_WAVE_TRIGGER_TYPES.length)];
            const voltageEventRoll = ['sag', 'swell', null, null][Math.floor(Math.random() * 4)] as
                | 'sag'
                | 'swell'
                | null;

            const atMs = start.getTime() + Math.random() * waveSpanMs;
            const waveStart = new Date(atMs);
            const durationMs = 50 + Math.random() * 450;
            const waveEnd = addMilliseconds(waveStart, durationMs);
            const triggerTime = addMilliseconds(waveStart, Math.random() * durationMs);

            const totalSamples = samplesPerCycle * 2;
            const third = Math.max(1, Math.floor(totalSamples / 3));
            const eventStart = Math.floor(Math.random() * third);
            const eventEnd = eventStart + Math.floor(10 + Math.random() * Math.max(1, third - 10));

            const van = generateDemoWaveform(
                samplesPerCycle,
                DEMO_WAVE_FREQUENCY,
                169.7,
                0,
                0.05,
                voltageEventRoll,
                eventStart,
                eventEnd
            );
            const vbn = generateDemoWaveform(
                samplesPerCycle,
                DEMO_WAVE_FREQUENCY,
                169.7,
                -2.094,
                0.05,
                voltageEventRoll,
                eventStart,
                eventEnd
            );
            const vcn = generateDemoWaveform(
                samplesPerCycle,
                DEMO_WAVE_FREQUENCY,
                169.7,
                2.094,
                0.05,
                voltageEventRoll,
                eventStart,
                eventEnd
            );
            const ia = generateDemoWaveform(samplesPerCycle, DEMO_WAVE_FREQUENCY, 14.14, -0.3, 0.08, null, null, null);
            const ib = generateDemoWaveform(samplesPerCycle, DEMO_WAVE_FREQUENCY, 14.14, -2.394, 0.08, null, null, null);
            const ic = generateDemoWaveform(samplesPerCycle, DEMO_WAVE_FREQUENCY, 14.14, 1.794, 0.08, null, null, null);

            insertWave.run(
                uid,
                deviceId,
                formatSqliteLocalTimestamp(waveStart),
                formatSqliteLocalTimestamp(waveEnd),
                Math.round(durationMs * 100) / 100,
                formatSqliteLocalTimestamp(triggerTime),
                triggerType,
                sampleRate,
                DEMO_WAVE_FREQUENCY,
                rmsOf(van),
                rmsOf(vbn),
                rmsOf(vcn),
                rmsOf(ia),
                rmsOf(ib),
                rmsOf(ic),
                samplesToJson(van),
                samplesToJson(vbn),
                samplesToJson(vcn),
                samplesToJson(ia),
                samplesToJson(ib),
                samplesToJson(ic)
            );
        }
    });

    txn();
    return { device_id: deviceId, name };
}

function deactivateAlertsReferencingDevice(uid: string, deviceId: string): void {
    const deactivateAlert = db.prepare('UPDATE alerts SET active = 0 WHERE uid = ? AND id = ?');
    const alertRows = db
        .prepare('SELECT id, device_id FROM alerts WHERE uid = ? AND active = 1')
        .all(uid) as { id: number; device_id: string }[];
    for (const r of alertRows) {
        const ids = r.device_id.split(',').map((s) => s.trim()).filter(Boolean);
        if (ids.includes(deviceId)) deactivateAlert.run(uid, r.id);
    }
    const deactivateSmart = db.prepare('UPDATE smart_alerts SET active = 0 WHERE uid = ? AND id = ?');
    const smartRows = db
        .prepare('SELECT id, device_id FROM smart_alerts WHERE uid = ? AND active = 1')
        .all(uid) as { id: number; device_id: string }[];
    for (const r of smartRows) {
        const ids = r.device_id.split(',').map((s) => s.trim()).filter(Boolean);
        if (ids.includes(deviceId)) deactivateSmart.run(uid, r.id);
    }
}

/**
 * Remove a meter owned by `uid`. Deletes `devices`, `device_latest`, `device_fields`,
 * `device_anomaly_summary`, `wave_log`, and `pq_log` for that uid/device; deactivates alerts
 * that reference the device. Leaves `histlog` rows in place (bulk data; optional orphans for demo).
 */
export function deleteOwnedMeter(uid: string, deviceId: string): boolean {
    const exists = db.prepare('SELECT 1 FROM devices WHERE uid = ? AND device_id = ?').get(uid, deviceId);
    if (!exists) return false;

    const txn = db.transaction(() => {
        deactivateAlertsReferencingDevice(uid, deviceId);
        db.prepare('DELETE FROM device_latest WHERE uid = ? AND device_id = ?').run(uid, deviceId);
        db.prepare('DELETE FROM device_fields WHERE uid = ? AND device_id = ?').run(uid, deviceId);
        db.prepare('DELETE FROM device_anomaly_summary WHERE uid = ? AND device_id = ?').run(uid, deviceId);
        db.prepare('DELETE FROM wave_log WHERE uid = ? AND device_id = ?').run(uid, deviceId);
        db.prepare('DELETE FROM pq_log WHERE uid = ? AND device_id = ?').run(uid, deviceId);
        db.prepare('DELETE FROM devices WHERE uid = ? AND device_id = ?').run(uid, deviceId);
    });
    txn();
    return true;
}

export function getRecentSummaryCounts(uid: string, since: string): RecentSummaryCounts {
    const pqEvents = (db.prepare(
        `SELECT COUNT(*) as c FROM pq_log WHERE uid = ? AND start_time >= ?`
    ).get(uid, since) as { c: number }).c;

    const waveforms = (db.prepare(
        `SELECT COUNT(*) as c FROM wave_log WHERE uid = ? AND trigger_time >= ?`
    ).get(uid, since) as { c: number }).c;

    const alerts = (db.prepare(
        `SELECT COUNT(*) as c FROM alerts WHERE uid = ? AND created_at >= ?`
    ).get(uid, since) as { c: number }).c;

    const smartAlerts = (db.prepare(
        `SELECT COUNT(*) as c FROM smart_alerts WHERE uid = ? AND created_at >= ?`
    ).get(uid, since) as { c: number }).c;

    const scheduledReports = (db.prepare(
        `SELECT COUNT(*) as c FROM scheduled_reports WHERE uid = ? AND created_at >= ?`
    ).get(uid, since) as { c: number }).c;

    const adminActions = (db.prepare(
        `SELECT COUNT(*) as c FROM audit_log WHERE actor_uid = ? AND created_at >= ?`
    ).get(uid, since) as { c: number }).c;

    return { pqEvents, waveforms, alerts, smartAlerts, scheduledReports, adminActions };
}