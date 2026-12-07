const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const { SessionManager, AUTH_ROOT } = require('./session');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = parseInt(process.env.PORT || '5003', 10);
const GATEWAY_SECRET = process.env.GATEWAY_SECRET || '';

// Ensure private permissions for auth/ and .env on POSIX systems
try {
  if (!fs.existsSync(AUTH_ROOT)) fs.mkdirSync(AUTH_ROOT, { recursive: true, mode: 0o700 });
  fs.chmodSync(AUTH_ROOT, 0o700);
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) fs.chmodSync(envPath, 0o600);
} catch (_) { }

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const manager = new SessionManager();

// Fix 3: Shared secret authentication on every /api/* endpoint
app.use('/api', (req, res, next) => {
  if (!GATEWAY_SECRET) {
    return res.status(401).json({ success: false, error: 'Gateway secret not configured' });
  }
  const headerSecret =
    req.headers['x-gateway-secret'] ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '');
  if (!headerSecret || headerSecret !== GATEWAY_SECRET) {
    return res.status(401).json({ success: false, error: 'Unauthorized: invalid gateway secret' });
  }
  next();
});

function resolveSessionId(req) {
  return String(req.query.session || req.body?.session || '').trim();
}

app.get('/api/sessions', (_, res) => {
  res.json({ success: true, sessions: manager.listAll() });
});

app.get('/api/status', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  try {
    const sess = manager.get(sessionId);
    // If saved creds exist on disk (e.g., after restart) or explicit start requested, ensure started on demand
    if (sess.status === 'disconnected' && sess.hasSavedCreds()) {
      await sess.start(false);
    }
    return res.json(sess.getStatusPayload());
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/qr', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  const force = req.query.force === '1' || req.query.reload === '1';

  try {
    const sess = await manager.ensureStarted(sessionId, force);

    // Wait briefly (up to 6s) only if socket just started and QR/connected isn't ready yet
    if (sess.status === 'connecting') {
      const startWait = Date.now();
      while (Date.now() - startWait < 6000 && sess.status === 'connecting') {
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    return res.json(sess.getQrPayload());
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/send', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  try {
    const sess = manager.get(sessionId);
    const result = await sess.sendMessage(req.body || {});
    return res.json(result);
  } catch (err) {
    console.error(`[${sessionId}] Send error:`, err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/sync', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  try {
    const sess = manager.get(sessionId);
    const count = await sess.syncChatsToCrm();
    return res.json({ success: true, synced: count });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/logout', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  try {
    const sess = manager.get(sessionId);
    await sess.logout();
    return res.json({ success: true, session_id: sessionId, status: 'disconnected' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/avatar/:phone', async (req, res) => {
  const sessionId = resolveSessionId(req);
  if (!sessionId) {
    return res.status(400).json({ success: false, error: 'session parameter is required' });
  }
  try {
    const sess = manager.get(sessionId);
    if (sess.status !== 'connected' || !sess.sock) {
      return res.status(503).json({ success: false });
    }
    const clean = String(req.params.phone || '').replace(/[^0-9]/g, '');
    const url = await sess.sock.profilePictureUrl(`${clean}@s.whatsapp.net`, 'image');
    return url ? res.json({ success: true, url }) : res.status(404).json({ success: false });
  } catch (_) {
    return res.status(404).json({ success: false });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`🚀 Baileys Multi-Session WhatsApp Gateway listening on http://${HOST}:${PORT}`);
  // Fix 1 & Fix 5: Do NOT start any default session on boot; only restore already-paired agent-* sessions
  manager.restorePairedSessionsOnBoot().catch(() => { });
});
