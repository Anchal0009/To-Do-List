# Taskboard (Full Stack To-Do App)

Express + PostgreSQL backend, vanilla JS frontend. Each browser gets its own private list (anonymous client ID), so no login is needed.

## Run locally
```bash
npm install
npm start          # http://localhost:3000 (in-memory data)
# For Postgres locally:  DATABASE_URL=postgres://user:pass@localhost:5432/taskboard npm start
```

## Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit: Taskboard"
git branch -M main
git remote add origin https://github.com/<your-username>/taskboard.git
git push -u origin main
```

## Deploy on Render
1. Render Dashboard → **New** → **Blueprint** → connect your GitHub repo.
2. Render reads `render.yaml`, creates the web service and a Postgres database, and wires `DATABASE_URL` automatically.
3. Click **Apply**. When the build finishes, open the `.onrender.com` URL.

## API
- `GET  /api/tasks`: list tasks (header `X-Client-Id` required)
- `PUT  /api/tasks`: replace the task list (array, max 500)
- `GET  /healthz`: health check
