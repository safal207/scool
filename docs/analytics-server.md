# SCHOOL-005 — analytics service (not deployed)

Node.js 24+ with built-in SQLite. Single instance with persistent disk; no external npm packages. Deploy behind HTTPS reverse proxy with a persistent database volume, restrict exposed ports, configure request limits at edge, and use strong generated OWNER_TOKEN in server secrets only. Never commit the token or database. No authentication by obscurity: /owner.html is a public shell, the report API requires the token on each request. Token is entered in the dashboard and cleared, not persisted. TLS and secret rotation are mandatory before exposing it.

Environment:
- DB_PATH absolute writable path on persistent disk
- OWNER_TOKEN high-entropy random 32–256 printable non-space ASCII chars; e.g. generate locally with openssl rand -hex 32
- ALLOWED_ORIGIN exact HTTPS origin (for GitHub Pages, https://safal207.github.io ; origin includes no path and therefore also covers other projects on this host)
- RETENTION_DAYS 1–90, default 90; daily UTC aggregate, no raw events persisted.
- HOST defaults to 127.0.0.1; PORT defaults to 8080.

Run node server/analytics-server.cjs. Health /health, public ingestion POST /api/events (allowlisted origin, fixed JSON, rate limited), GET /api/report (Bearer auth), /owner.html report viewer, /owner-dashboard.js. The server does not serve the rest of the repository. Open the dashboard on the service HTTPS domain and enter the token.

Client collection stays OFF (analytics-config.js blank). After review and deployment, set it to HTTPS collector URL ending /api/events, verify consent, test real preflight and data end to end. CORS is not authentication: non-browser clients can spoof Origin. Rate limiting is best effort, single instance, direct peer address only; a reverse proxy may group users together. Configure appropriate upstream abuse protection and avoid logging credentials or raw client IP beyond required operations. Data is directional event counts, not unique visitors or bookings; no user IDs. SQLite keeps aggregated daily counts; backups need matching retention/access policy. No real collector or secret has been provisioned; production security, privacy policy, backup/restore and load testing remain release gates. GitHub Pages cannot host the Node server. Do not expose it directly over plaintext HTTP.

Run node --test tests/analytics-server.test.cjs on Node 24+.
