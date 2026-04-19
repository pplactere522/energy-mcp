
# TODO List

## Security & Auth
- [ ] Implement forced password reset on first login for users created with a temporary password (mark user as requiring reset, force change on login)
- [x] Add user-initiated reset password feature (forgot/reset password flow)
- [x] OAuth support - Allow users to create accounts with google/github etc...
- [x] Logout when token expires
- [x] Refresh token - Implement refresh token system.  On login also generate a refresh token
- [ ] Reset user passwords from admin page

## Feature Queue (from newchat_prompt.md)
- [x] Multiple facilities - Allow user to have multiple facilities
- [x] Frotnend redesign2 - landing page will not longer be facilities.  Will now be a dashboard which will have widgets and configurable ui
- [x] Move devices - Allow users to move devices between facilities
- [x] Reading chart widgets
- [x] Timerange for readings
- [ ] Anomaly explanation — AI explains what likely caused a detected anomaly
- [ ] Comparative benchmarking — "is my voltage normal compared to typical facilities?"
- [ ] AI-generated alerts
- [x] Multi-agent architecture
- [ ] Natural language report scheduling
- [ ] Chat export
- [ ] Chat sessions
- [ ] Scheduled digest (SMS via Twilio — delivery method TBD)
- [x] Expand RAG knowledge base (real company docs)
- [x] Admin view — manage users and device assignments
- [x] Role based access control
- [x] Device Widget
- [ ] "How it works" explainer modal
- [ ] Device detail history tab
- [ ] Energy cost estimator (deferred)
- [ ] Anomaly timeline (deferred)
- [ ] MCP tool for what-if analysis
- [ ] Smart alerts: AI-driven notifications for predicted outages, high usage, or billing spikes
- [ ] What happened? List of events since the last login

## Portfolio & Experience Features
- [ ] Advanced data visualization (interactive, real-time, customizable dashboards)
- [ ] Notifications & alerts (in-app, email/SMS, configurable thresholds)
- [ ] API integrations (third-party APIs, OAuth login, webhooks)
- [ ] AI & automation (anomaly detection, predictive analytics, natural language queries)
- [ ] Reporting & export (PDF/CSV, scheduled/on-demand, data import/export)
- [ ] Testing & quality (automated frontend/backend tests, E2E, CI/CD)
- [ ] Performance & security (caching, rate limiting, security best practices)
- [ ] Mobile responsiveness & PWA (responsive design, offline support)
- [ ] Documentation & developer experience (API docs, in-app help, contribution guidelines)

## Known Issues / Gotchas
- [ ] Health scores all show 1/10 due to high seeded anomaly data — cosmetic for now
- [ ] New registered users have no devices (device assignment is a future admin feature)
- [x] `process_get_devices` in `server_db.py` may still reference `meters` table — should be `devices`
- [ ] Root `readings.db` is stale — always use `backend/db/readings.db`
- [ ] venv is in root, not backend/
- [ ] Python timestamps: use `.replace(' ', 'T')` before `new Date()` in JS
- [ ] `wave_log` columns: use `trigger_time` and `trigger_type` (not `timestamp`/`type`)

## Other
- [ ] Device assignment to users (admin feature, future)
- [ ] Add backend protection to prevent users from deactivating themselves (extra safety)
