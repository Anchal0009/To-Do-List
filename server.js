require('dotenv').config();

const path = require('path');
const express = require('express');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json({ limit: '1mb' }));

// --- Storage: MongoDB if MONGODB_URI is set, else in-memory (local dev only) ---
let store;
if (process.env.MONGODB_URI) {
  const mongo = new MongoClient(process.env.MONGODB_URI);
  let col;
  store = {
    async init() {
      await mongo.connect();
      col = mongo.db('taskboard').collection('lists');
    },
    async get(cid) {
      const d = await col.findOne({ _id: cid });
      return d ? d.tasks : [];
    },
    async replace(cid, tasks) {
      await col.updateOne(
        { _id: cid },
        { $set: { tasks, updated: new Date() } },
        { upsert: true }
      );
    },
  };
} else {
  const mem = new Map();
  console.warn('MONGODB_URI not set: using in-memory storage (data resets on restart).');
  store = {
    async init() {},
    async get(c) { return mem.get(c) || []; },
    async replace(c, t) { mem.set(c, t); },
  };
}

// --- Helpers ---
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const rid = () => Math.random().toString(36).slice(2, 9);

function clean(t) {
  return {
    id: str(t.id, 40) || rid(),
    title: str(t.title, 200) || 'Untitled',
    notes: str(t.notes, 5000),
    pri: Math.min(2, Math.max(0, parseInt(t.pri, 10) || 0)),
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : '',
    cat: str(t.cat, 24),
    done: !!t.done,
    created: Number(t.created) || Date.now(),
    subs: (Array.isArray(t.subs) ? t.subs : []).slice(0, 100).map((s) => ({
      id: str(s.id, 40) || rid(),
      t: str(s.t, 120),
      d: !!s.d,
    })),
  };
}

function client(req, res, next) {
  const id = req.get('X-Client-Id') || '';
  if (!/^[a-z0-9]{8,64}$/i.test(id)) {
    return res.status(400).json({ error: 'Missing or invalid X-Client-Id header' });
  }
  req.cid = id;
  next();
}

// --- API ---
app.get('/healthz', (req, res) => res.send('ok'));

app.get('/api/tasks', client, async (req, res) => {
  try {
    res.json(await store.get(req.cid));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not load tasks' });
  }
});

app.put('/api/tasks', client, async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 500) {
    return res.status(400).json({ error: 'Body must be an array of up to 500 tasks' });
  }
  const seen = new Set();
  const tasks = req.body.map(clean).filter((t) => !seen.has(t.id) && seen.add(t.id));
  try {
    await store.replace(req.cid, tasks);
    res.json({ saved: tasks.length });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not save tasks' });
  }
});

// --- Frontend ---
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
);

store
  .init()
  .then(() => app.listen(PORT, () => console.log('Taskboard running on port ' + PORT)))
  .catch((e) => {
    console.error('Startup failed:', e);
    process.exit(1);
  });
