# CLAUDE.md

## Layout
- `mmimm-fe/` — Vite + React 19 + TS. `npm ci`, `npm run dev`, `npm run build`. Env: `VITE_GAS_URL`, `VITE_GOOGLE_CLIENT_ID` (see `mmimm-fe/.env.example`).
- `mmimm-be/` — Google Apps Script web app (`Code.js`, `appsscript.json`), deployed with clasp (`.clasp.json` from `.clasp.json.example`). Test: `node mmimm-be/Code.test.js`.

## Backend
- Single `doPost`: body `{idToken, method, path, body}` sent as `text/plain` (no CORS preflight). Response always HTTP 200 JSON `{status, data|detail}`.
- Routes mirror old API: `/me`, `/me/categories`, `/categories`, `/groups`, `/groups/join`, `/expenses[/:id]`.
- Auth: Google ID token verified via tokeninfo, `aud` = `GOOGLE_CLIENT_ID`, email gated by `ALLOWED_EMAILS` (`*` = all). Users keyed by `sub`.
- Storage: one JSON file in Drive (`DATA_FILE_ID`), shape `{users, groups, expenses, categories}`; mutations under `LockService` script lock.
- Script Properties: `GOOGLE_CLIENT_ID`, `ALLOWED_EMAILS`, `DEFAULT_CURRENCY`, `DATA_FILE_ID`.
- Deploy: web app, execute as me, access Anyone.
