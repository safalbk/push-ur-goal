# Push Ur Goal

Gamified todo and daily activity tracker.

- Nested tasks with optional points
- Completing a task or marking a habit adds score to your profile
- GitHub-style daily score heatmap
- Timeline views for today, 1 week, and 30 days
- Daily score plus monthly gross total
- Activity attendance grid: one row per activity, one column per day

Data is stored in **Firebase Firestore**. The Express API and production React build are served from a **single Render Web Service**.

## Local development

### 1. Firebase

1. Create a project in [Firebase Console](https://console.firebase.google.com/).
2. Enable **Firestore** (production mode is fine).
3. **Project settings → Service accounts → Generate new private key** and save the JSON.
4. Copy [`.env.example`](.env.example) to `.env` in the repo root and set `FIREBASE_SERVICE_ACCOUNT` to the **minified JSON on one line** (or set the variable in your shell).

Optional: deploy composite indexes from [`firestore.indexes.json`](firestore.indexes.json) with the Firebase CLI (`firebase deploy --only firestore:indexes`). The first API error in the console also links to create any missing index.

### 2. Run

```bash
npm install
npm run install:all
npm run dev
```

- App: http://localhost:5173 (Vite proxies `/api` to the server)
- API: http://localhost:3001
- Create an account or log in. The first account receives any existing tracker data. Access tokens last 5 minutes, refresh tokens last 1 day, deleted tokens are kept for 2 days, and tokens older than 3 days are removed.

Reset all data (Firestore):

```bash
npm run reset-data
```

## Deploy on Render

1. Push this repo to GitHub/GitLab and create a **Web Service** on [Render](https://render.com/), or use **Blueprint** with [`render.yaml`](render.yaml).
2. **Root directory** must be blank (repository root). Do **not** set it to `server` or `client`, or scripts like `render:build` will not be found.
3. **Build command:** `npm run render:build` (installs server + client deps, including Vite for the production build)
4. **Start command:** `npm run start --prefix server`
5. **Environment variables:**
   - `NODE_ENV` = `production`
   - `FIREBASE_SERVICE_ACCOUNT` = full service account JSON (paste as secret; Render supports multiline JSON)
6. Open the service URL — static files and `/api/*` are served by Express.

Firestore security rules can deny all client access; only the server uses the Admin SDK.

## Project layout

| Path | Role |
|------|------|
| [`client/`](client/) | Vite + React UI |
| [`server/`](server/) | Express API + Firestore access |
| [`render.yaml`](render.yaml) | Render blueprint |
| [`firestore.indexes.json`](firestore.indexes.json) | Firestore composite indexes |

Legacy `server/populate-*.js` scripts were written for SQLite and are not used with Firestore.