import Fastify, { fastify } from 'fastify';
import fastifyStatic from '@fastify/static';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import path from 'path';
import { fileURLToPath } from 'url';
import * as dotenv from 'dotenv';
import { EnergyMCPClient } from './mcpClient.js';
import { initDB, getUserByUsername, getUserById, getUserByEmail, createUser,
    getMeterInfo, getFacilityDevices, getLatestReadings, getAnomalyCount,
    getPQEventCount, getDeviceStatus, getRecentReadings, getWaveformEvents,
    getWaveformSamples, getCompareReadings, getFacilitySummaryData, getAnomalyTrends,
    getDeviceHealthData, getDeviceWattReadings, getDigestSubscription,
    upsertDigestSubscription, deleteDigestSubscription,
    getAlerts, createAlert, deleteAlert,
    getScheduledReports, createScheduledReport, deleteScheduledReport,
    getSmartAlerts, createSmartAlert, deleteSmartAlert,
    getRolePermissions, getAllRoles, updateUserRole,
    getAllUsers, setUserStatus, countSuperAdmins, appendAuditLog,
    createResetToken, getResetToken, deleteResetToken, updateUserPassword,
    createRefreshToken, getRefreshToken, revokeRefreshToken,
    getFacilities, getFacilityById, createFacility, renameFacility, deleteFacility,
    assignDeviceToFacility, getAllDevicesForUser, setMainFacility, getDevicesForFacility,
    getDashboardLayout, upsertDashboardLayout,
    getFacilityStatsById, createDemoDeviceWithSeed, deleteOwnedMeter,
    updateFacilityRatePerKwh, getDeviceWattReadingsForFacility, getReadingsByFieldsAndRange,
    getUserByOAuthProvider, linkOAuthToUser, createOAuthUser, 
    getRecentSummaryCounts} from './db.js';
import type { UserRole } from './utilities/db_utils.js';
import { get_readings, getAIResponse } from './utilities/endpoint_utils'
import { requirePermission } from './middleware/authorize.js';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Scheduler } from './scheduler.js';
import { v4 as uuidv4 } from 'uuid';

dotenv.config();

const app = Fastify({
    logger: true,
    pluginTimeout: 60000  //60 seconds
});

const client = new EnergyMCPClient();
const sched = new Scheduler();

initDB();

// ─────────────────────────────────────────────
// Plugins
// ─────────────────────────────────────────────
// await app.register(cors, { origin: '*' });
// must be registered BEFORE routes
await app.register(cors, { 
    origin: true,  // allow all origins in development
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
});

await app.register(jwt, { secret: process.env.JWT_SECRET || 'dev-secret-change-in-production' });


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// const __dirname = path.dirname(fileURLToPath(import.meta.url));

await app.register(fastifyStatic, {
    root: path.join(__dirname, '..', 'downloads'),
    prefix: '/charts/'
});

// ─────────────────────────────────────────────
// Auth helper
// ─────────────────────────────────────────────
async function authenticate(request: any, reply: any) {
    try {
        await request.jwtVerify();
    } catch {
        reply.status(401).send({ error: 'Not authenticated' });
    }
}

async function authenticateRequest(request: any, reply: any): Promise<boolean> {
    const authHeader = request.headers.authorization;
    
    let token: string | undefined;
    
    if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.replace('Bearer ', '');
    } else {
        const query = request.query as { token?: string };
        token = query.token;
    }

    if (!token) {
        reply.status(401).send({ error: 'Not authenticated' });
        return false;
    }

    try {
        const decoded = app.jwt.verify(token);
        request.user = decoded;
        return true;
    } catch (err) {
        console.log('JWT verify error:', err);
        reply.status(401).send({ error: 'Invalid token' });
        return false;
    }
}

// ─────────────────────────────────────────────
// Startup
// ─────────────────────────────────────────────
app.addHook('onReady', async () => {
    await client.initialize();
    console.log('MCP client ready');
});

// ─────────────────────────────────────────────
// Routes
// ─────────────────────────────────────────────

// POST /auth/login
app.post('/auth/login', async (request, reply) => {
    const { username, password } = request.body as { username: string; password: string };

    const user = getUserByUsername(username);
    console.log('user found:', user);
    console.log('password_hash:', user?.password_hash);    
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });
    if (user.active === 0) return reply.status(403).send({ error: 'Account is deactivated' });

    const valid = await bcrypt.compare(password, user.password_hash);
    console.log('valid:', valid);
    if (!valid) return reply.status(401).send({ error: 'Invalid credentials' });

    const token = app.jwt.sign(
        { uid: user.uid, username: user.username, role: user.role, permissions: getRolePermissions(user.role) },
        { expiresIn: '15m' }
    );

    const refreshToken = randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    console.log('Creating refresh token:', { uid: user.uid, refreshToken, expiresAt });
    createRefreshToken(user.uid, refreshToken, expiresAt);

    return reply.send({ token, refreshToken, username: user.username, uid: user.uid, role: user.role, permissions: getRolePermissions(user.role) });
});

// POST /auth/refresh
app.post('/auth/refresh', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };
    if (!refreshToken) return reply.status(400).send({ error: 'Refresh token required' });

    const stored = getRefreshToken(refreshToken);
    if (!stored || stored.revoked || new Date(stored.expires_at) < new Date()) {
        return reply.status(401).send({ error: 'Invalid or expired refresh token' });
    }

    const user = getUserById(stored.uid);
    if (!user || user.active === 0) return reply.status(401).send({ error: 'User not found or inactive' });

    const newToken = app.jwt.sign(
        { uid: user.uid, username: user.username, role: user.role, permissions: getRolePermissions(user.role) },
        { expiresIn: '1h' }
    );
    console.log('Refresh token valid, issuing new token for user:', user.username);

    return reply.send({ token: newToken });
});

// POST /auth/logout
app.post('/auth/logout', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    if (refreshToken) {
        console.log('Revoking refresh token:', refreshToken);
        revokeRefreshToken(refreshToken);
    }
    return reply.send({ message: 'Logged out' });
});

// GET /auth/me
app.get('/auth/me', { preHandler: authenticate }, async (request, reply) => {
    const user = request.user as { username: string; uid: string };
    const userData = getUserById(user.uid);
    if (!userData) return reply.status(401).send({ error: 'Invalid credentials' }); 
    return {
        username: user.username,
        uid: user.uid,
        name: userData?.username,
        main_facility_id: userData?.main_facility_id ?? null,
    };
});

// POSE /auth/register
app.post('/auth/register', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    const { username, email, password, confirmPassword, role } = request.body as {
        username: string;
        email: string;
        password: string;
        confirmPassword: string;
        role: UserRole;
    };

    if (!username || !email || !password || !confirmPassword) {
        return reply.status(400).send({ error: 'All fields are required' });
    }

    if (password !== confirmPassword) {
        return reply.status(400).send({ error: 'Passwords do not match' });
    }

    if (getUserByUsername(username)) {
        return reply.status(409).send({ error: 'Username already taken' });
    }

    if (getUserByEmail(email)) {
        return reply.status(409).send({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const uid = randomUUID();
    // Public registration always creates viewer — role can only be changed by super_admin
    createUser(uid, username, email, passwordHash, 'viewer');

    return reply.status(201).send({ message: 'User created successfully' });
});

// POST /auth/forgot-password
app.post('/auth/forgot-password', async (request, reply) => {
    const { email } = request.body as { email: string };
    if (!email) return reply.status(400).send({ error: 'Email is required' });

    const user = getUserByEmail(email);
    // Always return success to avoid leaking whether an email exists
    if (!user) return reply.send({ message: 'If that email is registered, a reset link has been sent.' });

    const token = randomUUID();
    createResetToken(user.uid, token);

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const resetLink = `${frontendUrl}/reset-password?token=${token}`;

    const html = `
        <p>You requested a password reset for your Energy Portal account.</p>
        <p><a href="${resetLink}">Click here to reset your password</a></p>
        <p>If you did not request this, you can ignore this email.</p>
    `;

    const { sendEmail } = await import('./emailClient.js');
    await sendEmail(email, 'Password Reset - Energy Portal', html);

    return reply.send({ message: 'If that email is registered, a reset link has been sent.' });
});

// POST /auth/reset-password
app.post('/auth/reset-password', async (request, reply) => {
    const { token, password } = request.body as { token: string; password: string };
    if (!token || !password) return reply.status(400).send({ error: 'Token and password are required' });
    if (password.length < 6) return reply.status(400).send({ error: 'Password must be at least 6 characters' });

    const record = getResetToken(token);
    if (!record) return reply.status(400).send({ error: 'Invalid or expired reset token' });

    const passwordHash = await bcrypt.hash(password, 10);
    updateUserPassword(record.uid, passwordHash);
    deleteResetToken(token);

    return reply.send({ message: 'Password updated successfully' });
});

// ─────────────────────────────────────────────
// OAuth — Authorization Code flow
// ─────────────────────────────────────────────
// State store: maps a one-time random value → expiry timestamp to prevent CSRF.
const oauthStateStore = new Map<string, number>();
setInterval(() => {
    const now = Date.now();
    for (const [s, exp] of oauthStateStore) {
        if (exp < now) oauthStateStore.delete(s);
    }
}, 5 * 60 * 1000);

// GET /auth/oauth/:provider  — redirect browser to provider
app.get('/auth/oauth/:provider', async (request, reply) => {
    const { provider } = request.params as { provider: string };
    const backendUrl = process.env.BACKEND_URL || 'http://localhost:8000';
    const state = randomUUID();
    oauthStateStore.set(state, Date.now() + 10 * 60 * 1000);
    const redirectUri = `${backendUrl}/auth/oauth/${provider}/callback`;

    if (provider === 'google') {
        const clientId = process.env.GOOGLE_CLIENT_ID;
        if (!clientId) return reply.status(503).send({ error: 'Google OAuth not configured' });
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            state,
            access_type: 'online',
        });
        return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
    }

    if (provider === 'github') {
        const clientId = process.env.GITHUB_CLIENT_ID;
        if (!clientId) return reply.status(503).send({ error: 'GitHub OAuth not configured' });
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            scope: 'user:email',
            state,
        });
        return reply.redirect(`https://github.com/login/oauth/authorize?${params}`);
    }

    return reply.status(400).send({ error: 'Unsupported provider' });
});

// GET /auth/oauth/:provider/callback  — exchange code, issue local session
app.get('/auth/oauth/:provider/callback', async (request, reply) => {
    const { provider } = request.params as { provider: string };
    const { code, state, error: providerError } = request.query as { code?: string; state?: string; error?: string };
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const backendUrl = process.env.BACKEND_URL || 'http://localhost:8000';
    const redirectUri = `${backendUrl}/auth/oauth/${provider}/callback`;

    const fail = (msg: string) =>
        reply.redirect(`${frontendUrl}/oauth-callback?error=${encodeURIComponent(msg)}`);

    if (providerError) return fail(providerError);
    if (!code || !state) return fail('Missing code or state');

    const stateExp = oauthStateStore.get(state);
    if (!stateExp || stateExp < Date.now()) return fail('Invalid or expired OAuth state');
    oauthStateStore.delete(state);

    try {
        let oauthId: string;
        let email: string;
        let username: string;

        if (provider === 'google') {
            const clientId = process.env.GOOGLE_CLIENT_ID;
            const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
            if (!clientId || !clientSecret) return fail('Google OAuth not configured');

            const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
            });
            const tokenData = await tokenRes.json() as { access_token?: string };
            if (!tokenData.access_token) return fail('Failed to obtain access token from Google');

            const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` },
            });
            const profile = await profileRes.json() as { sub: string; email: string; email_verified: boolean; given_name?: string; name?: string };
            if (!profile.email_verified) return fail('Google account email is not verified');

            oauthId = profile.sub;
            email = profile.email.toLowerCase();
            username = (profile.given_name || profile.name || email.split('@')[0]).replace(/\s+/g, '').slice(0, 50);

        } else if (provider === 'github') {
            const clientId = process.env.GITHUB_CLIENT_ID;
            const clientSecret = process.env.GITHUB_CLIENT_SECRET;
            if (!clientId || !clientSecret) return fail('GitHub OAuth not configured');

            const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
                body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri }).toString(),
            });
            const tokenData = await tokenRes.json() as { access_token?: string };
            if (!tokenData.access_token) return fail('Failed to obtain access token from GitHub');

            const profileRes = await fetch('https://api.github.com/user', {
                headers: { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'EnergyMCP/1.0' },
            });
            const profile = await profileRes.json() as { id: number; login: string };

            const emailsRes = await fetch('https://api.github.com/user/emails', {
                headers: { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'EnergyMCP/1.0' },
            });
            const emails = await emailsRes.json() as { email: string; primary: boolean; verified: boolean }[];
            const primaryEmail = emails.find(e => e.primary && e.verified);
            if (!primaryEmail) return fail('No verified primary email found on GitHub account');

            oauthId = String(profile.id);
            email = primaryEmail.email.toLowerCase();
            username = (profile.login || email.split('@')[0]).slice(0, 50);

        } else {
            return fail('Unsupported provider');
        }

        // Resolve or create local user
        let user = getUserByOAuthProvider(provider, oauthId);
        if (!user) {
            const existingByEmail = getUserByEmail(email);
            if (existingByEmail) {
                // Verified email matches an existing account — link the provider
                linkOAuthToUser(existingByEmail.uid, provider, oauthId);
                user = getUserById(existingByEmail.uid)!;
            } else {
                // New user — ensure unique username
                let finalUsername = username;
                if (getUserByUsername(finalUsername)) {
                    finalUsername = `${username}_${randomUUID().slice(0, 4)}`;
                }
                const uid = randomUUID();
                createOAuthUser(uid, finalUsername, email, provider, oauthId, 'viewer');
                user = getUserById(uid)!;
            }
        }

        if (!user) return fail('Failed to create or retrieve user account');
        if (user.active === 0) return fail('This account has been deactivated');

        const token = app.jwt.sign(
            { uid: user.uid, username: user.username, role: user.role, permissions: getRolePermissions(user.role) },
            { expiresIn: '15m' }
        );
        const refreshToken = randomUUID();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        createRefreshToken(user.uid, refreshToken, expiresAt);

        const params = new URLSearchParams({
            token,
            refreshToken,
            username: user.username,
            uid: user.uid,
            role: user.role,
            permissions: JSON.stringify(getRolePermissions(user.role)),
        });
        return reply.redirect(`${frontendUrl}/oauth-callback?${params}`);

    } catch (err) {
        console.error('OAuth callback error:', err);
        return fail('An error occurred during authentication');
    }
});

// GET /summary/recent?since=<ISO>  — counts of activity since a given timestamp
app.get('/summary/recent', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { username: string; uid: string };
    const { since } = request.query as { since?: string };

    // Default to last 24 hours if no timestamp provided
    const sinceTs = since ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    console.log(`Fetching recent summary counts for user ${user.username} since ${sinceTs}`);
    const counts = getRecentSummaryCounts(user.uid, sinceTs);
    return { since: sinceTs, counts };
});

// GET /devices
app.get('/devices', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const user = request.user as { username: string; uid: string };
    const devices = getFacilityDevices(user.uid);

    return { devices: devices || [] };
});

// POST /chat  (streaming SSE)
app.post('/chat', { preHandler: [authenticate, requirePermission('run:chat')] }, async (request, reply) => {
    const user = request.user as { username: string; uid: string };
    const { message, history = [], context } = request.body as { message: string; history: any[], context: any };

    reply.raw.setHeader('Access-Control-Allow-Origin', '*');
    reply.raw.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('X-Accel-Buffering', 'no');
    reply.raw.setHeader('Connection', 'keep-alive');

    
    try {
        const jwtString = request.headers.authorization?.replace('Bearer ', '');
        if (!jwtString) {
            return reply.status(401).send({ error: 'Not authenticated' });
        }
        for await (const chunk of client.streamChat(message, history, user.uid, context, jwtString)) {
            reply.raw.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        }
    } catch (err) {
        console.error('Stream error:', err);
        reply.raw.write(`data: ${JSON.stringify({ error: 'Stream failed' })}\n\n`);
    } finally {
        reply.raw.write('data: [DONE]\n\n');
        reply.raw.end();
    }

    return reply;
});

// GET /charts/:filename  (download)
app.get('/charts/:filename', async (request, reply) => {
    if (!await authenticateRequest(request, reply)) return;

    const { filename } = request.params as { filename: string };
    const filepath = `downloads/${filename}`;

    try {
        const fs = await import('fs');
        if (!fs.existsSync(filepath)) {
            return reply.status(404).send({ error: 'Chart not found' });
        }
        reply.header('Content-Disposition', `attachment; filename=${filename}`);
        return reply.sendFile(filename, 'downloads');
    } catch {
        return reply.status(404).send({ error: 'Chart not found' });
    }
});

// GET /charts/:filename/view  (inline)
app.get('/charts/:filename/view', async (request, reply) => {
    if (!await authenticateRequest(request, reply)) return;
    
    const { filename } = request.params as { filename: string };
    const filepath = `downloads/${filename}`;

    const fs = await import('fs');
    if (!fs.existsSync(filepath)) {
        return reply.status(404).send({ error: 'Chart not found' });
    }

    const stream = fs.createReadStream(filepath);
    return reply.type('image/png').send(stream);
});

app.get('/reports/:filename', async (request, reply) => {
    if (!await authenticateRequest(request, reply)) return;
    
    const { filename } = request.params as { filename: string };
    const filepath = `downloads/${filename}`;
    
    const fs = await import('fs');
    if (!fs.existsSync(filepath)) {
        return reply.status(404).send({ error: 'Report not found' });
    }

    reply.header('Content-Disposition', `attachment; filename=${filename}`);
    const stream = fs.createReadStream(filepath);
    return reply.type('text/csv').send(stream);
});

// GET /facility — all devices grouped by facility (+ unassigned)
app.get('/facility', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    
    const userData = getUserById(user.uid);
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });

    const allDevices = getFacilityDevices(user.uid) as any[];
    const facilities = getFacilities(user.uid);

    async function buildDeviceSummary(device: any) {
        const latest    = getLatestReadings(user.uid, device.device_id) as any[];
        const anomalies = getAnomalyCount(user.uid, device.device_id);
        const pqCount   = getPQEventCount(user.uid, device.device_id);
        const status    = getDeviceStatus(device.last_seen);
        return {
            device_id:   device.device_id,
            device_name: device?.device_name || device.device_id,
            facility_id: device.facility_id ?? null,
            status,
            last_seen:   device.last_seen,
            anomalies,
            pq_events:   pqCount,
            latest: get_readings(latest)
        };
    }

    const deviceSummaries = await Promise.all(allDevices.map(buildDeviceSummary));

    // Group devices into their facilities
    const facilityMap: Record<string, typeof deviceSummaries> = {};
    const unassignedDevices: typeof deviceSummaries = [];

    for (const dev of deviceSummaries) {
        if (dev.facility_id) {
            if (!facilityMap[dev.facility_id]) facilityMap[dev.facility_id] = [];
            facilityMap[dev.facility_id].push(dev);
        } else {
            unassignedDevices.push(dev);
        }
    }

    const facilitiesWithDevices = facilities.map(f => ({
        facility_id: f.facility_id,
        name: f.name,
        ratePerKwh: f.rate_per_kwh,
        devices: facilityMap[f.facility_id] ?? [],
    }));

    return {
        uid:                user.uid,
        name:               userData?.username,
        main_facility_id:   userData?.main_facility_id ?? null,
        facilities:         facilitiesWithDevices,
        unassigned_devices: unassignedDevices,
        // flat list kept for backward-compat (chat context, summary, health)
        devices:            deviceSummaries,
    };
});

app.put('/facility/main', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { facility_id } = request.body as { facility_id?: string | null };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });

    if (facility_id === null || facility_id === undefined || facility_id === '') {
        setMainFacility(user.uid, null);
        return reply.send({ message: 'Main facility cleared', main_facility_id: null });
    }

    const target = getFacilityById(facility_id);
    if (!target || target.uid !== user.uid) {
        return reply.status(404).send({ error: 'Facility not found' });
    }

    setMainFacility(user.uid, facility_id);
    return reply.send({ message: 'Main facility updated', main_facility_id: facility_id });
});

app.put('/facility/:facilityId/rate', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { facilityId } = request.params as { facilityId: string };
    const { ratePerKwh } = request.body as { ratePerKwh?: number };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });
    if (!facilityId) return reply.status(400).send({ error: 'facilityId required' });

    const rate = typeof ratePerKwh === 'number' ? ratePerKwh : NaN;
    if (!Number.isFinite(rate) || rate <= 0 || rate > 10) {
        return reply.status(400).send({ error: 'ratePerKwh must be a number between 0 and 10' });
    }

    const facility = getFacilityById(facilityId);
    if (!facility || facility.uid !== user.uid) {
        return reply.status(404).send({ error: 'Facility not found' });
    }

    updateFacilityRatePerKwh(user.uid, facilityId, rate);
    return reply.send({ message: 'Facility rate updated', facility_id: facilityId, ratePerKwh: rate });
});

app.get('/facility/summary', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
  const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  
  
    const data = getFacilitySummaryData(user.uid);
    const month = new Date().toLocaleTimeString('default', { month: 'long', year: 'numeric'});

    const prompt = `You are an energy analyst assistant. Given the following facility data for ${month}, write a concise 2-3 sentence summary for the customer. Be specific with numbers. Highlight the most important issue.
    
    Facility data:
    - Total devices: ${data.deviceCount}
    - Voltage anomalies this month: ${data.totalVoltageAnomalies}
    - Power factor anomalies this month: ${data.totalPfAnomalies}
    - Device with most voltage anomalies: ${data.worstVoltageDevice}
    - Device with most PF anomalies: ${data.worstPfDevice}
    - Total PQ events on record: ${data.totalPqEvents}

    Write the summary directly to the customer, starting with "Your facility...".`;

    const response = await getAIResponse(prompt, 150);
    const json = await response.json() as any;
    const summary = json.choices?.[0]?.message?.content ?? 'Unable to generate summary.';

    return reply.send({ summary, data });
});

app.get('/facility/summary/:facilityId', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    const { facilityId } = request.params as { facilityId: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });
    if (!facilityId) return reply.status(400).send({ error: 'facilityId required' });

    const data = getFacilityStatsById(user.uid, facilityId);
    return reply.send({ data });
});

app.get('/facility/insights', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    // Get anomaly trends
    const trends = getAnomalyTrends(user.uid);
    const devices = getFacilityDevices(user.uid) as { device_id: string, device_name: string }[];

    // Build name map
    const nameMap: Record<string, string> = {};
    for (const d of devices) {
        nameMap[d.device_id] = d.device_name ?? d.device_id;
    }

    // Group trends by device with friendly names
    const grouped: Record<string, { month: string; voltage: number; pf: number }[]> = {};
    for (const row of trends) {
        const name = nameMap[row.device_id] ?? row.device_id;
        if (!grouped[name]) grouped[name] = [];
        grouped[name].push({
            month: row.month,
            voltage: row.voltage_anomalies,
            pf: row.pf_anomalies,
        });
    }

    // Format for prompt
    const trendSummary = Object.entries(grouped)
        .map(([name, months]) => {
        const rows = months.map(m => `  ${m.month}: voltage=${m.voltage}, pf=${m.pf}`).join('\n');
        return `${name}:\n${rows}`;
        })
        .join('\n\n');

    const prompt = `You are an energy systems analyst. Based on the following 90-day anomaly trend data for a customer facility, provide:
    1. A facility-level prediction for the next 30 days — are things improving or worsening overall?
    2. Flag any specific devices showing a worsening trend that need attention.
    3. A brief energy usage outlook based on the pattern of anomalies.

    Keep the response concise — 3 to 5 sentences total. Write directly to the customer starting with "Based on your facility data...".

    Anomaly trend data (voltage and power factor anomalies per device per month):
    ${trendSummary}`;

    const response = await getAIResponse(prompt, 200)
    const json = await response.json() as any;
    const insight = json.choices?.[0]?.message?.content ?? 'Unable to generate insights.';

    return reply.send({ insight });
});

app.get('/facility/health', { preHandler: [authenticate, requirePermission('read:facility')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    const rawData = getDeviceHealthData(user.uid);
    const devices = getFacilityDevices(user.uid) as { device_id: string; device_name: string;}[];

    const nameMap: Record<string, string> = {};
    for (const d of devices) {
        nameMap[d.device_id] = d.device_name ?? d.device_id;
    }  
    
    const deviceSummary = rawData.map(d => ({
        name: nameMap[d.device_id] ?? d.device_id,
        voltage_anomalies: d.voltage_anomalies,
        pf_anomalies: d.pf_anomalies,
        pq_events: d.pq_events,
        last_seen: d.last_seen,
    }));    


    const prompt = `You are an energy systems analyst. Score each device's health from 1-10 based on the data below.
    A score of 10 means perfect health, 1 means critical issues.
    Consider: high anomaly counts = lower score, recent last_seen = good, many PQ events = lower score.
    
    Respond ONLY with a JSON array, no explanation, no markdown. Example:
    [{"device":"dev_01","score":8,"reason":"Low anomalies, stable readings"},{"device":"dev_02","score":4,"reason":"High voltage anomalies over 3 months"}]

    Device data (last 90 days):
    ${JSON.stringify(deviceSummary, null, 2)}`;

    const response = await getAIResponse(prompt, 800)
    const json = await response.json() as any;
    const raw = json.choices?.[0]?.message?.content ?? '[]';

    let scores = [];
    try {
        scores = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch {
        scores = [];
    }

    return reply.send({ scores });
});

// GET /waveform/:id/samples - waveform samples for specific waveform index
app.get('/waveform/:id/samples', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const { id } = request.params as { id: number };
    const samples = getWaveformSamples(id);
    return {
        waveformSamples: samples
    };
});

// GET /device/:deviceId — detailed device page data
app.get('/device/:deviceId', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const user     = request.user as { uid: string };
    const { deviceId } = request.params as { deviceId: string };

    const latest    = getLatestReadings(user.uid, deviceId) as any[];
    const anomalies = getAnomalyCount(user.uid, deviceId);
    const pqCount   = getPQEventCount(user.uid, deviceId);
    const waveforms = getWaveformEvents(user.uid, deviceId);
    const meter     = getMeterInfo(user.uid, deviceId) as any;

    return {
        device_id: deviceId,
        device_name: meter?.name || deviceId,//fallback to id if no name
        uid:       user.uid,
        status:    getDeviceStatus(latest[0]?.timestamp || ''),
        anomaly_count: anomalies,
        pq_event_count: pqCount,
        latest_readings: latest,
        key_readings: get_readings(latest),
        recent_waveforms: waveforms
    };
});

// GET /device/:deviceId/readings?field=readings.voltage.an&hours=24
app.get('/device/:deviceId/readings', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const user     = request.user as { uid: string };
    const { deviceId } = request.params as { deviceId: string };
    const { field, hours } = request.query as { field: string; hours?: string };

    if (!field) return reply.status(400).send({ error: 'field parameter required' });

    const readings = getRecentReadings(user.uid, deviceId, field, parseInt(hours || '24'));
    return { field, device_id: deviceId, readings };
});

// GET /device/:deviceId/readings/range?fields=voltage,current&start=2026-04-01T00:00:00Z&end=2026-04-07T00:00:00Z
app.get('/device/:deviceId/readings/range', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const user     = request.user as { uid: string };
    const { deviceId } = request.params as { deviceId: string };
    const { fields, start, end } = request.query as { fields?: string; start?: string; end?: string };

    if (!fields) return reply.status(400).send({ error: 'fields parameter required (comma-separated)' });
    if (!start)  return reply.status(400).send({ error: 'start parameter required (ISO 8601)' });
    if (!end)    return reply.status(400).send({ error: 'end parameter required (ISO 8601)' });

    const startDate = new Date(start);
    const endDate   = new Date(end);
    if (isNaN(startDate.getTime())) return reply.status(400).send({ error: 'Invalid start date' });
    if (isNaN(endDate.getTime()))   return reply.status(400).send({ error: 'Invalid end date' });
    if (startDate >= endDate)       return reply.status(400).send({ error: 'start must be before end' });

    const fieldList = fields.split(',').map(f => f.trim()).filter(Boolean);
    if (fieldList.length === 0) return reply.status(400).send({ error: 'No valid fields provided' });
    if (fieldList.length > 20)  return reply.status(400).send({ error: 'Maximum 20 fields allowed' });

    const readings = getReadingsByFieldsAndRange(user.uid, deviceId, fieldList, start, end);
    return { device_id: deviceId, fields: fieldList, start, end, readings };
});

app.get('/compare', { preHandler: [authenticate, requirePermission('read:devices')] }, async (request, reply) => {
    const user = (request as any).user;
    const { devices, field, hours } = request.query as {
        devices: string;
        field: string;
        hours?: string;
    };

    if (!devices || !field) {
        return reply.status(400).send({ error: 'devices and field are required' });
    }

    const deviceIds = devices.split(',').map((d) => d.trim()).filter(Boolean);
    const hoursNum = parseInt(hours ?? '24', 10);

    if (deviceIds.length < 1 || deviceIds.length > 10) {
        return reply.status(400).send({ error: 'Provide between 1 and 10 devices' });
    }

    const rows = getCompareReadings(user.uid, deviceIds, field, hoursNum);
    console.log(rows);
    // Group by device_id
    const grouped: Record<string, { timestamp: string; value: number }[]> = {};
    for (const row of rows) {
        if (!grouped[row.device_id]) 
            grouped[row.device_id] = [];
        grouped[row.device_id].push({
        timestamp: row.timestamp,
        value: row.value,
        });
    }

    // Fetch friendly names
    const deviceInfos = deviceIds.map((id) => getMeterInfo(user.uid, id));
    const nameMap: Record<string, string> = {};
    deviceIds.forEach((id, i) => {
        nameMap[id] = deviceInfos[i]?.name ?? id;
    });

    return reply.send({ field, hours: hoursNum, nameMap, data: grouped });
});

app.get('/energy/cost', { preHandler: [authenticate, requirePermission('read:billing')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    const { reduction, hours, facility_id } = request.query as {
        reduction?: string;
        hours?: string;
        facility_id?: string;
    };
    
    const reductionPct = parseFloat(reduction ?? '10') / 100;
    const hoursNum = parseInt(hours ?? '720', 10); // default 30 days
    const userData = getUserById(user.uid);

    const requestedFacilityId = (facility_id ?? '').trim();
    const resolvedFacilityId = requestedFacilityId || (userData?.main_facility_id ?? '');
    if (!resolvedFacilityId) {
        return reply.status(400).send({ error: 'No facility selected and no main facility is set. Please configure a main facility.' });
    }

    const facility = getFacilityById(resolvedFacilityId);
    if (!facility || facility.uid !== user.uid) {
        return reply.status(404).send({ error: 'Facility not found' });
    }

    const ratePerKwh = facility.rate_per_kwh;

    const readings = getDeviceWattReadingsForFacility(user.uid, resolvedFacilityId);
    const devices = getDevicesForFacility(user.uid, resolvedFacilityId) as { device_id: string; device_name: string }[];

    const nameMap: Record<string, string> = {};
    for (const d of devices) {
        nameMap[d.device_id] = d.device_name ?? d.device_id;
    }    

    // Calculate current and projected costs per device
    const deviceCosts = readings.map((r) => {
        const kwh = (r.avg_watts / 1000) * hoursNum;
        const currentCost = kwh * ratePerKwh;
        const projectedKwh = kwh * (1 - reductionPct);
        const projectedCost = projectedKwh * ratePerKwh;
        const saving = currentCost - projectedCost;

        return {
        device: nameMap[r.device_id] ?? r.device_id,
        avg_watts: Math.round(r.avg_watts),
        current_kwh: Math.round(kwh),
        current_cost: Math.round(currentCost * 100) / 100,
        projected_kwh: Math.round(projectedKwh),
        projected_cost: Math.round(projectedCost * 100) / 100,
        saving: Math.round(saving * 100) / 100,
        };
    });

    const totalCurrentCost = deviceCosts.reduce((sum, d) => sum + d.current_cost, 0);
    const totalProjectedCost = deviceCosts.reduce((sum, d) => sum + d.projected_cost, 0);
    const totalSaving = totalCurrentCost - totalProjectedCost;
    
    const prompt = `You are an energy cost analyst. A customer wants to know the impact of reducing their energy consumption by ${reductionPct * 100}% over ${hoursNum} hours.


    Current total estimated cost: $${totalCurrentCost.toFixed(2)}
    Projected total cost after reduction: $${totalProjectedCost.toFixed(2)}
    Total estimated saving: $${totalSaving.toFixed(2)}
    Rate used: $${ratePerKwh}/kWh

    Device breakdown:
    ${deviceCosts.map(d => `${d.device}: currently ${d.avg_watts}W avg, costs $${d.current_cost}, would save $${d.saving}`).join('\n')}

    Write a concise 2-3 sentence narrative for the customer explaining the impact of this reduction. Start with "A ${reductionPct * 100}% reduction in consumption...". Mention the total saving and highlight the highest saving device.`;

    const response = await getAIResponse(prompt, 150);
    const json = await response.json() as any;
    const narrative = json.choices?.[0]?.message?.content ?? 'Unable to generate analysis.';

    return reply.send({
        reduction: reductionPct * 100,
        hours: hoursNum,
        rate: ratePerKwh,
        facility_id: resolvedFacilityId,
        totalCurrentCost: Math.round(totalCurrentCost * 100) / 100,
        totalProjectedCost: Math.round(totalProjectedCost * 100) / 100,
        totalSaving: Math.round(totalSaving * 100) / 100,        
        narrative,
        devices: deviceCosts,
    });
});

app.post('/digest/subscribe', { preHandler: [authenticate, requirePermission('manage:digest')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    const { email, frequency, dayOfWeek, sendTime } = request.body as {
        email: string;
        frequency: 'daily' | 'weekly';
        dayOfWeek: number;
        sendTime: string;
    };

    console.log(`storing: ${email} : ${frequency} : ${sendTime}`);


    if (!email || !frequency || !sendTime) {
        return reply.status(400).send({ error: 'email, frequency and sendTime are required' });
    }  

    upsertDigestSubscription(user.uid, email, frequency, dayOfWeek ?? 1, sendTime);
    return reply.send({ message: 'Subscription saved' });
});


app.get('/digest/subscription', { preHandler: [authenticate, requirePermission('read:digest')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    const sub = getDigestSubscription(user.uid);
    return reply.send({ subscription: sub ?? null });
});

app.delete('/digest/unsubscribe', { preHandler: [authenticate, requirePermission('manage:digest')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };

    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  

    deleteDigestSubscription(user.uid);
    return reply.send({ message: 'Unsubscribed' });
});

// Alerts
app.get('/alerts', { preHandler: [authenticate, requirePermission('read:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  
    
    return reply.send({ alerts: getAlerts(user.uid) });
});

app.post('/alerts', { preHandler: [authenticate, requirePermission('create:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  
    
    const { deviceIds, alert_type, threshold, email } = request.body as {
        deviceIds: string[];
        alert_type: string;
        threshold?: number;
        email: string;
    };

    if (!deviceIds || !alert_type || !email) {
        return reply.status(400).send({ error: 'deviceId, alert_type and email are required' });
    }

    createAlert(user.uid, deviceIds, alert_type, threshold ?? null, email);
    return reply.status(201).send({ message: 'Alert created' });    
});

app.delete('/alerts/:id', { preHandler: [authenticate, requirePermission('delete:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string; username: string };
    if (!user) return reply.status(401).send({ error: 'Invalid credentials' });  
    
    const { id } = request.params as { id: string };
    deleteAlert(user.uid, parseInt(id));
    return reply.send({ message: 'Alert Detected' });
});

// Smart Alerts
app.get('/smart-alerts', { preHandler: [authenticate, requirePermission('read:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    return reply.send({ smartAlerts: getSmartAlerts(user.uid) });
});

app.post('/smart-alerts', { preHandler: [authenticate, requirePermission('create:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { deviceIds, alert_type, threshold, email } = request.body as {
        deviceIds: string[];
        alert_type: string;
        threshold?: number;
        email: string;
    };
    if (!deviceIds || !alert_type || !email) {
        return reply.status(400).send({ error: 'deviceIds, alert_type and email are required' });
    }
    createSmartAlert(user.uid, deviceIds, alert_type, threshold ?? null, email);
    return reply.status(201).send({ message: 'Smart alert created' });
});

app.delete('/smart-alerts/:id', { preHandler: [authenticate, requirePermission('delete:alerts')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { id } = request.params as { id: string };
    deleteSmartAlert(user.uid, parseInt(id));
    return reply.send({ message: 'Smart alert deleted' });
});

// Scheduled Reports
app.get('/scheduled-reports', { preHandler: [authenticate, requirePermission('read:scheduler')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    return reply.send({ reports: getScheduledReports(user.uid) });
});

app.post('/scheduled-reports', { preHandler: [authenticate, requirePermission('create:scheduler')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { report_type, frequency, day_of_week, send_time, email } = request.body as {
        report_type: string;
        frequency: 'daily' | 'weekly';
        day_of_week?: number;
        send_time: string;
        email: string;
    };
    if (!report_type || !frequency || !send_time || !email) {
        
        return reply.status(400).send({ error: 'report_type, frequency, send_time and email are required' });
    }

    createScheduledReport(user.uid, report_type, frequency, day_of_week ?? 1, send_time, email);
    return reply.status(201).send({ message: 'Scheduled report created' });
});

app.delete('/scheduled-reports/:id', { preHandler: [authenticate, requirePermission('delete:scheduler')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { id } = request.params as { id: string };
    deleteScheduledReport(user.uid, parseInt(id));
    return reply.send({ message: 'Scheduled report deleted' });
});

// ─────────────────────────────────────────────
// Admin — user management (manage:users only)
// ─────────────────────────────────────────────

// GET /admin/users
app.get('/admin/users', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    return reply.send({ users: getAllUsers() });
});

// GET /admin/roles
app.get('/admin/roles', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    return reply.send({ roles: getAllRoles() });
});

// POST /admin/users  — create a user with a specific role
app.post('/admin/users', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { username, email, password, role } = request.body as {
        username: string;
        email: string;
        password: string;
        role: UserRole;
    };

    if (!username || !email || !password || !role) {
        return reply.status(400).send({ error: 'username, email, password and role are required' });
    }
    if (getUserByUsername(username)) {
        return reply.status(409).send({ error: 'Username already taken' });
    }
    if (getUserByEmail(email)) {
        return reply.status(409).send({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const uid = randomUUID();
    createUser(uid, username, email, passwordHash, role);
    appendAuditLog(actor.uid, uid, 'create_user', `role=${role}`);
    return reply.status(201).send({ message: 'User created', uid });
});

// PUT /admin/users/:uid/role
app.put('/admin/users/:uid/role', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { uid } = request.params as { uid: string };
    const { role } = request.body as { role: UserRole };

    const validRoles: UserRole[] = ['super_admin', 'operations_admin', 'analyst', 'viewer'];
    if (!validRoles.includes(role)) {
        return reply.status(400).send({ error: 'Invalid role' });
    }

    // Prevent demoting the last active super_admin
    const target = getUserById(uid);
    if (!target) return reply.status(404).send({ error: 'User not found' });
    if (target.role === 'super_admin' && role !== 'super_admin' && countSuperAdmins() <= 1) {
        return reply.status(409).send({ error: 'Cannot demote the last super_admin' });
    }

    updateUserRole(uid, role);
    appendAuditLog(actor.uid, uid, 'change_role', `role=${role}`);
    return reply.send({ message: 'Role updated' });
});

// PUT /admin/users/:uid/status
app.put('/admin/users/:uid/status', { preHandler: [authenticate, requirePermission('manage:users')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { uid } = request.params as { uid: string };
    const { active } = request.body as { active: boolean };

    const target = getUserById(uid);
    if (!target) return reply.status(404).send({ error: 'User not found' });

    // Prevent deactivating the last active super_admin
    if (target.role === 'super_admin' && !active && countSuperAdmins() <= 1) {
        return reply.status(409).send({ error: 'Cannot deactivate the last super_admin' });
    }

    setUserStatus(uid, active ? 1 : 0);
    appendAuditLog(actor.uid, uid, active ? 'activate_user' : 'deactivate_user');
    return reply.send({ message: active ? 'User activated' : 'User deactivated' });
});

// ─────────────────────────────────────────────
// Admin — facility management (manage:facilities)
// ─────────────────────────────────────────────

// GET /admin/facilities?uid=xxx — list facilities for a user
app.get('/admin/facilities', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const { uid } = request.query as { uid: string };
    if (!uid) return reply.status(400).send({ error: 'uid query param required' });
    return reply.send({ facilities: getFacilities(uid) });
});

// POST /admin/facilities — create a facility for a user
app.post('/admin/facilities', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { uid, name } = request.body as { uid: string; name: string };
    if (!uid || !name?.trim()) return reply.status(400).send({ error: 'uid and name are required' });
    const facilityId = randomUUID();
    createFacility(uid, facilityId, name.trim());
    appendAuditLog(actor.uid, uid, 'create_facility', `name=${name}`);
    return reply.status(201).send({ facility_id: facilityId });
});

// PUT /admin/facilities/:facilityId — rename a facility
app.put('/admin/facilities/:facilityId', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { facilityId } = request.params as { facilityId: string };
    const { name } = request.body as { name: string };
    if (!name?.trim()) return reply.status(400).send({ error: 'name is required' });
    const facility = getFacilityById(facilityId);
    if (!facility) return reply.status(404).send({ error: 'Facility not found' });
    renameFacility(facilityId, facility.uid, name.trim());
    appendAuditLog(actor.uid, facility.uid, 'rename_facility', `facilityId=${facilityId} name=${name}`);
    return reply.send({ message: 'Facility renamed' });
});

// DELETE /admin/facilities/:facilityId — delete a facility (unassigns its devices)
app.delete('/admin/facilities/:facilityId', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { facilityId } = request.params as { facilityId: string };
    const facility = getFacilityById(facilityId);
    if (!facility) return reply.status(404).send({ error: 'Facility not found' });
    deleteFacility(facilityId, facility.uid);
    appendAuditLog(actor.uid, facility.uid, 'delete_facility', `facilityId=${facilityId}`);
    return reply.send({ message: 'Facility deleted' });
});

// GET /admin/devices?uid=xxx — list all devices for a user with facility info
app.get('/admin/devices', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const { uid } = request.query as { uid: string };
    if (!uid) return reply.status(400).send({ error: 'uid query param required' });
    return reply.send({ devices: getAllDevicesForUser(uid) });
});

// PUT /admin/devices/facility — assign or unassign a device to/from a facility
app.put('/admin/devices/facility', { preHandler: [authenticate, requirePermission('manage:facilities')] }, async (request, reply) => {
    const actor = request.user as { uid: string };
    const { uid, deviceId, facilityId } = request.body as { uid: string; deviceId: string; facilityId: string | null };
    if (!uid || !deviceId) return reply.status(400).send({ error: 'uid and deviceId are required' });
    assignDeviceToFacility(uid, deviceId, facilityId ?? null);
    appendAuditLog(actor.uid, uid, 'assign_device_facility', `deviceId=${deviceId} facilityId=${facilityId ?? 'unassigned'}`);
    return reply.send({ message: 'Device assignment updated' });
});

// POST /admin/demo-devices — super_admin only: add a demo meter for the current user (unassigned facility) + seed readings
app.post('/admin/demo-devices', { preHandler: [authenticate, requirePermission('manage:system')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const body = (request.body ?? {}) as { name?: string; location?: string };
    const created = createDemoDeviceWithSeed(user.uid, { name: body.name, location: body.location });
    appendAuditLog(user.uid, user.uid, 'create_demo_device', `device_id=${created.device_id} name=${created.name}`);
    return reply.status(201).send(created);
});

// DELETE /admin/demo-devices/:deviceId — super_admin only: remove a meter owned by the current user
app.delete('/admin/demo-devices/:deviceId', { preHandler: [authenticate, requirePermission('manage:system')] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { deviceId } = request.params as { deviceId: string };
    if (!deviceId) return reply.status(400).send({ error: 'deviceId required' });
    const decodedId = decodeURIComponent(deviceId);
    const ok = deleteOwnedMeter(user.uid, decodedId);
    if (!ok) return reply.status(404).send({ error: 'Device not found' });
    appendAuditLog(user.uid, user.uid, 'delete_demo_device', `deviceId=${decodedId}`);
    return reply.send({ message: 'Device removed' });
});

// ─────────────────────────────────────────────
// Dashboard Layout
// ─────────────────────────────────────────────

// GET /dashboard/layout — get the current user's dashboard layout
app.get('/dashboard/layout', { preHandler: [authenticate] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const row = getDashboardLayout(user.uid);
    const layout = row ? JSON.parse(row.layout_json) : null;
    return reply.send({ layout });
});

// POST /dashboard/layout — save the current user's dashboard layout
app.post('/dashboard/layout', { preHandler: [authenticate] }, async (request, reply) => {
    const user = request.user as { uid: string };
    const { layout } = request.body as { layout: unknown };
    if (!Array.isArray(layout)) return reply.status(400).send({ error: 'layout must be an array' });
    upsertDashboardLayout(user.uid, JSON.stringify(layout));
    return reply.send({ message: 'Layout saved' });
});

// POST /api/energy-chat — forwards chat to orchestrator agent
app.post('/api/energy-chat', { preHandler: [authenticate, requirePermission('run:chat')] }, async (request, reply) => {
    const user = request.user as { username: string; uid: string };
    const { message } = request.body as { message: string };
    if (!message) return reply.status(400).send({ error: 'Message is required' });

    try {
        const orchestratorUrl = 'http://localhost:8001/tasks/send';
        const payload = {
            id: uuidv4(),
            message: {
                parts: [
                    { type: 'text', text: message }
                ]
            }
        };
        const response = await fetch(orchestratorUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            const text = await response.text();
            return reply.status(502).send({ error: 'Orchestrator error', details: text });
        }
        const data = await response.json() as { result: { parts: { type: string; text: string }[] } };
        return reply.send({ result: data.result });
    } catch (err) {
        console.error('Energy chat error:', err);
        return reply.status(500).send({ error: 'Failed to contact orchestrator agent' });
    }
});

// ─────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────
try {
    await sched.Run();

    await app.listen({ port: 8000, host: '0.0.0.0' });
    console.log('Server running at http://localhost:8000');

} catch (err) {
    app.log.error(err);
    process.exit(1);
}