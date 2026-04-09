# Role-Based Access Control — Design & Implementation Plan

## Decisions (locked before coding)

| Decision | Choice |
|---|---|
| Role storage | DB-driven from day 1 (roles + permissions tables) |
| Permission storage | DB-driven junction table (role_permissions) |
| Python server trust boundary | Direct-callable — must enforce auth on each server independently |
| Default role for existing users | `super_admin` (migrate on `initDB`) |
| JWT payload | Add `role` claim (already present in token signing; extend to include resolved permissions array) |

---

## Role Definitions

| Role | Description |
|---|---|
| `super_admin` | Full access to everything, including user management and system config |
| `operations_admin` | Manages devices, alerts, scheduler, and digests — no user management |
| `analyst` | Read-only access to all data, can run chat and generate reports — no write operations |
| `viewer` | Read-only, scoped to facility overview and device readings — no reports or billing |

---

## Permission Catalog

Actions: `read` · `create` · `update` · `delete` · `run` · `manage`

Resources: `devices` · `facility` · `chat` · `reports` · `billing` · `scheduler` · `alerts` · `digest` · `docs` · `users` · `weather`

---

## Role × Permission Matrix

| Permission | super_admin | operations_admin | analyst | viewer |
|---|:---:|:---:|:---:|:---:|
| `read:devices` | ✓ | ✓ | ✓ | ✓ |
| `read:facility` | ✓ | ✓ | ✓ | ✓ |
| `run:chat` | ✓ | ✓ | ✓ | — |
| `read:reports` | ✓ | ✓ | ✓ | — |
| `run:reports` | ✓ | ✓ | ✓ | — |
| `read:billing` | ✓ | ✓ | ✓ | — |
| `read:scheduler` | ✓ | ✓ | ✓ | — |
| `create:scheduler` | ✓ | ✓ | — | — |
| `delete:scheduler` | ✓ | ✓ | — | — |
| `read:alerts` | ✓ | ✓ | ✓ | — |
| `create:alerts` | ✓ | ✓ | — | — |
| `delete:alerts` | ✓ | ✓ | — | — |
| `manage:digest` | ✓ | ✓ | — | — |
| `read:digest` | ✓ | ✓ | ✓ | — |
| `read:docs` | ✓ | ✓ | ✓ | ✓ |
| `read:weather` | ✓ | ✓ | ✓ | ✓ |
| `manage:users` | ✓ | — | — | — |
| `manage:system` | ✓ | — | — | — |

---

## Database Schema Changes

### New tables — add to `initDB()` in `db.ts`

```sql
-- Roles catalog
CREATE TABLE IF NOT EXISTS roles (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE          -- e.g. 'super_admin', 'analyst'
);

-- Flat permission strings (resource:action)
CREATE TABLE IF NOT EXISTS permissions (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    key  TEXT NOT NULL UNIQUE          -- e.g. 'read:devices', 'run:chat'
);

-- Junction table
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       INTEGER NOT NULL REFERENCES roles(id),
    permission_id INTEGER NOT NULL REFERENCES permissions(id),
    PRIMARY KEY (role_id, permission_id)
);
```

### Seed data (run once inside `initDB` if tables are empty)

Insert all four roles and all permissions from the matrix above, then wire them through `role_permissions`.

### Migration — existing `users` table

The `role` column already exists (`TEXT NOT NULL DEFAULT 'customer'`).  
Run this migration once at startup (idempotent UPDATE):

```sql
-- Promote all existing users to super_admin
UPDATE users SET role = 'super_admin' WHERE role IN ('admin', 'customer');
```

The column value becomes the foreign key **name** into `roles.name`.  
No column type change needed — it stays `TEXT`.

### `db_utils.ts` type change

```ts
// Before
role: 'admin' | 'customer';

// After
role: 'super_admin' | 'operations_admin' | 'analyst' | 'viewer';
```

---

## Backend Implementation Plan

### 1 — New DB helper functions (`db.ts`)

| Function | Purpose |
|---|---|
| `getRolePermissions(roleName: string): string[]` | Returns the permission keys for a role, e.g. `['read:devices','run:chat']` |
| `getAllRoles(): Role[]` | For admin user-management endpoints |
| `updateUserRole(uid: string, role: string): void` | For admin to change a user's role |

### 2 — Authorization middleware (`src/middleware/authorize.ts`)

Create a new file. Keep it separate from the existing `authenticate` helper.

```ts
// Checks that request.user has the required permission
// Call after authenticate in preHandler chain

function requirePermission(permission: string) {
    return async (request: any, reply: any) => {
        const userRole = (request.user as { role: string }).role;
        const perms = getRolePermissions(userRole);  // cached lookup
        if (!perms.includes(permission)) {
            reply.status(403).send({ error: 'Forbidden' });
        }
    };
}
```

Add an in-memory cache (plain JS `Map`) keyed by role name, populated on first call, invalidated when `updateUserRole` is called. Since roles are static seed data this is safe.

### 3 — Endpoint protection map

| Route | Method | Current guard | Add permission |
|---|---|---|---|
| `/auth/login` | POST | none | none (public) |
| `/auth/register` | POST | none | `manage:users` — restrict registration to super_admin or remove public access |
| `/auth/me` | GET | authenticate | none (own data) |
| `/devices` | GET | authenticate | `read:devices` |
| `/chat` | POST | authenticate | `run:chat` |
| `/charts/:filename` | GET | authenticateRequest | `read:reports` |
| `/charts/:filename/view` | GET | authenticateRequest | `read:reports` |
| `/reports/:filename` | GET | authenticateRequest | `read:reports` |
| `/facility` | GET | authenticate | `read:facility` |
| `/facility/summary` | GET | authenticate | `read:facility` |
| `/facility/insights` | GET | authenticate | `read:facility` |
| `/facility/health` | GET | authenticate | `read:facility` |
| `/waveform/:id/samples` | GET | authenticate | `read:devices` |
| `/device/:deviceId` | GET | authenticate | `read:devices` |
| `/device/:deviceId/readings` | GET | authenticate | `read:devices` |
| `/compare` | GET | authenticate | `read:devices` |
| `/energy/cost` | GET | authenticate | `read:billing` |
| `/digest/subscribe` | POST | authenticate | `manage:digest` |
| `/digest/subscription` | GET | authenticate | `read:digest` |
| `/digest/unsubscribe` | DELETE | authenticate | `manage:digest` |
| `/alerts` | GET | authenticate | `read:alerts` |
| `/alerts` | POST | authenticate | `create:alerts` |
| `/alerts/:id` | DELETE | authenticate | `delete:alerts` |
| `/scheduled-reports` | GET | authenticate | `read:scheduler` |
| `/scheduled-reports` | POST | authenticate | `create:scheduler` |
| `/scheduled-reports/:id` | DELETE | authenticate | `delete:scheduler` |

Apply as `preHandler: [authenticate, requirePermission('read:devices')]`.

### 4 — JWT payload update

The `login` route already signs `{ uid, username, role }`.  
Extend to also include the resolved permission array so the frontend does not need a second round-trip:

```ts
const perms = getRolePermissions(user.role);
const token = app.jwt.sign(
    { uid: user.uid, username: user.username, role: user.role, permissions: perms },
    { expiresIn: '24h' }
);
```

Return `permissions` in the login response body too.

---

## Python MCP Server Protection

Because all three servers are directly callable over stdio/HTTP, each must validate the caller identity independently.

### Approach

Pass a signed token (or a scoped API key derived from the JWT) as a tool argument or environment variable when the Node backend spawns each Python process.  
For direct calls, require the same token in a `_auth_token` argument on every tool invocation.

### Implementation steps per server

1. Read `MCP_SERVER_SECRET` from environment (set same value as `JWT_SECRET`).
2. Add a `verify_token(token: str) -> dict` helper using `PyJWT`.
3. In `call_tool`, extract `_auth_token` from `arguments`, verify it, check the decoded `permissions` list against the required permission for that tool.
4. Return an MCP error content block on failure instead of raising.

### Tool → Permission mapping

**server_db.py**

| Tool | Required permission |
|---|---|
| `query_readings` | `read:devices` |
| `get_available_fields` | `read:devices` |
| `get_devices` | `read:devices` |
| `compare_devices` | `read:devices` |
| `get_readings_chart` | `read:devices` |
| `get_trigger_events` | `read:devices` |
| `plot_waveform` | `read:devices` |
| `analyze_harmonics` | `read:devices` |
| `get_pq_events` | `read:devices` |
| `compare_pq_events` | `read:devices` |
| `generate_report` | `run:reports` |

**server_rag.py**

| Tool | Required permission |
|---|---|
| `search_docs` | `read:docs` |

**server_weather.py**

| Tool | Required permission |
|---|---|
| `get_weather` | `read:weather` |

---

## Frontend Implementation Plan

### 1 — `AuthContext.tsx` changes

```ts
interface User {
    username: string;
    uid: string;
    role: string;
    permissions: string[];   // add
}

// Add helper
function hasPermission(permission: string): boolean {
    return user?.permissions.includes(permission) ?? false;
}
```

Store `role` and `permissions` from login response in `localStorage` and rehydrate on refresh.

### 2 — Route / nav guards

Add a `RequirePermission` wrapper component:

```tsx
function RequirePermission({ permission, children }: { permission: string; children: React.ReactNode }) {
    const { hasPermission } = useAuth();
    if (!hasPermission(permission)) return <Navigate to="/" replace />;
    return <>{children}</>;
}
```

Wrap protected routes in `App.tsx`.

### 3 — Sidebar and navigation

In `Layout.tsx`, `SidebarNavGroup.tsx`, and `SidebarNavLink.tsx`, gate each nav item behind a `requiredPermission` prop that calls `hasPermission()`.  
Hide — do not disable — items the user cannot access.

### 4 — Component-level gates

| Component | Permission gate |
|---|---|
| `Chat.tsx` | `run:chat` |
| `BillingReports.tsx`, `EnergyCost.tsx` | `read:billing` |
| `CSuiteReports.tsx`, `Report.tsx` | `run:reports` |
| `Scheduler.tsx` write actions | `create:scheduler` / `delete:scheduler` |
| `Settings.tsx` digest section write | `manage:digest` |
| `Health.tsx`, `HealthBadge.tsx` | `read:facility` |
| Alert create/delete buttons | `create:alerts` / `delete:alerts` |
| User management UI (future) | `manage:users` |

---

## Testing Plan

| Layer | Tests |
|---|---|
| Unit — permission evaluator | `getRolePermissions` returns correct set per role; unknown role returns `[]` |
| Unit — `requirePermission` middleware | Allows matching permission; returns 403 on mismatch; returns 401 with no JWT |
| Integration — Node API | Per-role happy path and 403 path for every protected endpoint |
| Integration — Python servers | Valid token with permission succeeds; valid token missing permission returns MCP error; no token rejected |
| Frontend — auth context | `hasPermission` returns correct values; rehydration from localStorage preserves permissions |
| Frontend — route guard | `RequirePermission` redirects on missing permission; renders children on allowed permission |
| Regression | Login → Chat → Report → Scheduler flows for each role |

---

## Admin User Management

### Policy

| Action | Who can perform it |
|---|---|
| Create user with any role | `super_admin` only |
| Change another user's role | `super_admin` only |
| Deactivate/reactivate a user | `super_admin` only |
| Public self-registration | Always creates `viewer` — no role selection |

**Guards enforced server-side:**
- Demoting or deactivating the last active `super_admin` is blocked (returns 409).
- Deactivated users cannot log in (returns 403).
- Every role change and status change is written to `audit_log`.

### Database additions

```sql
-- Active column added to users table (idempotent migration on startup)
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;

-- Audit trail
CREATE TABLE IF NOT EXISTS audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_uid  TEXT NOT NULL,
    target_uid TEXT NOT NULL,
    action     TEXT NOT NULL,   -- e.g. 'create_user', 'change_role', 'deactivate_user'
    detail     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### New DB helpers (`db.ts`)

| Function | Purpose |
|---|---|
| `getAllUsers()` | Returns all users without password_hash |
| `setUserStatus(uid, active)` | Activate or deactivate a user |
| `countSuperAdmins()` | Count active super_admins — used for last-admin guard |
| `appendAuditLog(actorUid, targetUid, action, detail?)` | Write an audit entry |

### Admin API endpoints (all require `manage:users`)

| Method | Route | Purpose |
|---|---|---|
| GET | `/admin/users` | List all users |
| GET | `/admin/roles` | List available roles |
| POST | `/admin/users` | Create user with chosen role |
| PUT | `/admin/users/:uid/role` | Update a user's role |
| PUT | `/admin/users/:uid/status` | Activate or deactivate a user |

### Frontend

- `AdminUsers.tsx` — user table with inline role dropdown + activate/deactivate actions + create user form
- Route `/admin/users` wrapped in `RequirePermission permission="manage:users"`
- Sidebar "👥 Users" link visible only when `hasPermission('manage:users')`
- `Register.tsx` — role selector removed; endpoint always assigns `viewer`
- `api.ts` — `registerUser` no longer sends a role field; admin functions (`fetchAdminUsers`, `adminCreateUser`, `adminUpdateUserRole`, `adminSetUserStatus`) added

---

## Implementation Order

1. **DB schema** — add roles, permissions, role_permissions tables + seed data + migration in `initDB`
2. **DB helper functions** — `getRolePermissions`, `getAllRoles`, `updateUserRole`
3. **`db_utils.ts`** — update User type role enum
4. **Backend authorize middleware** — `requirePermission()` with in-memory cache
5. **JWT + login route** — include `permissions` in token and response
6. **Apply middleware to all routes** — per endpoint map above
7. **Python server auth** — `verify_token` helper + `_auth_token` check in all three servers
8. **`AuthContext.tsx`** — add role/permissions, `hasPermission()`, localStorage hydration
9. **Frontend guards** — `RequirePermission` component, route wrappers, sidebar gating, component-level gates
10. **Tests** — unit, integration, regression
