const path = require('path'); 
const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json({ limit: '1mb' }));

// --- Storage: PostgreSQL if DATABASE_URL is set, else in-memory (local dev only) ---
let store;
if (process.env.DATABASE_URL) {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  });
  store = {
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS tasks (
        client_id TEXT NOT NULL, id TEXT NOT NULL, pos INT NOT NULL, data JSONB NOT NULL,
        PRIMARY KEY (client_id, id))`);
    },
    async get(cid) {
      const r = await pool.query('SELECT data FROM tasks WHERE client_id=$1 ORDER BY pos', [cid]);
      return r.rows.map((x) => x.data);
    },
    async replace(cid, tasks) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query('DELETE FROM tasks WHERE client_id=$1', [cid]);
        for (let i = 0; i < tasks.length; i++) {
          await c.query('INSERT INTO tasks (client_id,id,pos,data) VALUES ($1,$2,$3,$4)',
            [cid, tasks[i].id, i, tasks[i]]);
        }
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    },
  };
} else {
  const mem = new Map();
  console.warn('DATABASE_URL not set: using in-memory storage (data resets on restart).');
  store = { async init() {}, async get(c) { return mem.get(c) || []; }, async replace(c, t) { mem.set(c, t); } };
}

// --- Helpers ---
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
function clean(t) {
  return {
    id: str(t.id, 40) || Math.random().toString(36).slice(2, 9),
    title: str(t.title, 200) || 'Untitled',
    notes: str(t.notes, 5000),
    pri: Math.min(2, Math.max(0, parseInt(t.pri, 10) || 0)),
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : '',
    cat: str(t.cat, 24),
    done: !!t.done,
    created: Number(t.created) || Date.now(),
    subs: (Array.isArray(t.subs) ? t.subs : []).slice(0, 100).map((s) => ({
      id: str(s.id, 40) || Math.random().toString(36).slice(2, 9), t: str(s.t, 120), d: !!s.d,
    })),
  };
}
function client(req, res, next) {
  const id = req.get('X-Client-Id') || '';
  if (!/^[a-z0-9]{8,64}$/i.test(id)) return res.status(400).json({ error: 'Missing or invalid X-Client-Id header' });
  req.cid = id; next();
}

// --- API ---
app.get('/healthz', (req, res) => res.send('ok'));
app.get('/api/tasks', client, async (req, res) => {
  try { res.json(await store.get(req.cid)); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Could not load tasks' }); }
});
app.put('/api/tasks', client, async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 500)
    return res.status(400).json({ error: 'Body must be an array of up to 500 tasks' });
  const seen = new Set();
  const tasks = req.body.map(clean).filter((t) => !seen.has(t.id) && seen.add(t.id));
  try { await store.replace(req.cid, tasks); res.json({ saved: tasks.length }); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Could not save tasks' }); }
});

app.use(express.static(path.join(__dirname, 'Public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'Public', 'index.html')));

store.init().then(() => app.listen(PORT, () => console.log('Taskboard running on port ' + PORT)))
  .catch((e) => { console.error('Startup failed:', e); process.exit(1); });
