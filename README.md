# Project Green Country frontend

This site uses static HTML, CSS, and vanilla JavaScript modules. It has no
frontend build step or framework.

## Run locally

Start the backend separately on port `5000`. From `frontend`, run:

```powershell
npm start
```

This dependency-free server exposes `src` pages and components at the site
root and maps the existing `public` assets under `/public`. Locally it binds to
`127.0.0.1:5173`; use `FRONTEND_PORT` to choose another local port.

## Render web service

Create a Node web service from the frontend repository with the repository root
as its root directory, `npm install` as the build command, and `npm start` as
the start command. Render supplies `PORT`; in production the server listens on
`0.0.0.0` so the service can receive external traffic.

After Render assigns the frontend its public HTTPS URL, add that exact origin
to the backend service's `CORS_ORIGINS` environment variable. Keep the backend
allowlist empty until the frontend URL exists; an empty production allowlist
blocks browser cross-origin access by design. Do not use a wildcard.

In local development the API client uses `http://localhost:5000/api`.

## API configuration

The shared client is `src/lib/api.js`. Its default backend is the Render API
for non-local hosts and the local API for localhost/127.0.0.1. To select a
different backend without editing JavaScript, put this meta tag on a page:

```html
<meta name="api-base-url" content="https://your-backend.example/api">
```

The frontend contains no backend credentials. Login tokens are held in
`sessionStorage` for the current browser tab because the API currently issues
bearer tokens and does not provide an HTTP-only cookie session.

The verified location map intentionally shows an unavailable notice until an
API feed can prove each public map point is tied to approved, independently
verified, non-test planting records. Public statistics show an unavailable
state if the reporting API fails; the UI does not fabricate counts.
