const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const QRCode = require('qrcode');
const pino = require('pino');
const ffmpegPath = require('ffmpeg-static');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
} = require('@whiskeysockets/baileys');
const crm = require('./crm');

const AUTH_ROOT = path.join(__dirname, '..', 'auth');

function ensureAuthRoot() {
  if (!fs.existsSync(AUTH_ROOT)) {
    fs.mkdirSync(AUTH_ROOT, { recursive: true, mode: 0o700 });
  }
  try {
    fs.chmodSync(AUTH_ROOT, 0o700);
  } catch (_) { }
}

function transcodeToWhatsAppOpus(base64Data) {
  const tmpIn = path.join(__dirname, `tmp_in_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.webm`);
  const tmpOut = path.join(__dirname, `tmp_out_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ogg`);
  try {
    fs.writeFileSync(tmpIn, Buffer.from(base64Data, 'base64'));
    execSync(`"${ffmpegPath}" -y -i "${tmpIn}" -c:a libopus -b:a 32k -vbr on -application voip -page_duration 20000 "${tmpOut}"`, { stdio: 'ignore' });
    return fs.readFileSync(tmpOut);
  } catch (err) {
    console.warn('Opus transcode warning, sending raw buffer:', err.message);
    return Buffer.from(base64Data, 'base64');
  } finally {
    try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch (_) { }
    try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch (_) { }
  }
}

function extractPhoneFromJid(jid, lidMap) {
  if (!jid) return '';
  if (jid.endsWith('@lid') && lidMap && lidMap.has(jid)) {
    return lidMap.get(jid);
  }
  const userPart = jid.split('@')[0].split(':')[0];
  const digits = userPart.replace(/[^0-9]/g, '');
  return digits ? `+${digits}` : '';
}

function extractMessageText(msg) {
  const m = msg?.message;
  if (!m) return { text: '', mediaType: 'text', filename: null, hasMedia: false };
  if (m.conversation) return { text: m.conversation, mediaType: 'text', filename: null, hasMedia: false };
  if (m.extendedTextMessage?.text) return { text: m.extendedTextMessage.text, mediaType: 'text', filename: null, hasMedia: false };
  if (m.imageMessage) return { text: m.imageMessage.caption || '📷 Photo', mediaType: 'image', filename: 'photo.jpg', hasMedia: true };
  if (m.videoMessage) return { text: m.videoMessage.caption || '🎥 Video', mediaType: 'video', filename: 'video.mp4', hasMedia: true };
  if (m.audioMessage) return { text: m.audioMessage.ptt ? '🎤 Voice Note' : '🎵 Audio', mediaType: 'audio', filename: 'voice_note.ogg', hasMedia: true };
  if (m.documentMessage) return { text: m.documentMessage.caption || `📄 ${m.documentMessage.fileName || 'Document'}`, mediaType: 'document', filename: m.documentMessage.fileName || 'document.pdf', hasMedia: true };
  if (m.documentWithCaptionMessage?.message?.documentMessage) {
    const doc = m.documentWithCaptionMessage.message.documentMessage;
    return { text: doc.caption || `📄 ${doc.fileName || 'Document'}`, mediaType: 'document', filename: doc.fileName || 'document.pdf', hasMedia: true };
  }
  if (m.stickerMessage) return { text: '🏷️ Sticker', mediaType: 'image', filename: 'sticker.webp', hasMedia: true };
  return { text: '', mediaType: 'text', filename: null, hasMedia: false };
}

class WhatsAppSession {
  constructor(sessionId) {
    this.id = sessionId;
    this.authDir = path.join(AUTH_ROOT, sessionId);
    this.sock = null;
    this.status = 'disconnected'; // disconnected | connecting | qr_ready | connected
    this.qrCode = null;
    this.qrImage = null;
    this.qrUpdatedAt = null;
    this.user = null;
    this.reconnectTimer = null;
    this.stoppedManually = false;
    this.lidToPhone = new Map();
    this.chatsCache = new Map();
    this.messagesCache = new Map(); // msgId -> WAMessage
  }

  hasSavedCreds() {
    const credsPath = path.join(this.authDir, 'creds.json');
    if (!fs.existsSync(credsPath)) return false;
    try {
      const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      return !!creds?.registered;
    } catch (_) {
      return false;
    }
  }

  getStatusPayload() {
    return {
      session_id: this.id,
      status: this.status,
      user: this.user,
      has_qr: !!this.qrImage,
      qr_age_sec: this.qrUpdatedAt ? Math.floor((Date.now() - this.qrUpdatedAt) / 1000) : null,
    };
  }

  getQrPayload() {
    return {
      session_id: this.id,
      status: this.status,
      qr_code: this.qrCode,
      qr_image: this.qrImage,
      qr_updated_at: this.qrUpdatedAt,
      user: this.user,
      expires_in: this.qrUpdatedAt ? Math.max(1, 20 - Math.floor((Date.now() - this.qrUpdatedAt) / 1000)) : 20,
    };
  }

  async start(force = false) {
    // Fix 1: start() is a no-op when socket is already live unless force=1
    if (!force && this.sock && ['connecting', 'qr_ready', 'connected'].includes(this.status)) {
      return;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stoppedManually = false;

    if (force && this.sock) {
      try {
        this.sock.ev.removeAllListeners();
        this.sock.end(undefined);
      } catch (_) { }
      this.sock = null;
      this.qrCode = null;
      this.qrImage = null;
      this.qrUpdatedAt = null;
    }

    ensureAuthRoot();
    if (!fs.existsSync(this.authDir)) {
      fs.mkdirSync(this.authDir, { recursive: true, mode: 0o700 });
    }

    this.status = 'connecting';
    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1023223821] }));

    const sock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }),
      browser: ['FS Advisory CRM', 'Chrome', '125.0'],
      printQRInTerminal: false,
      markOnlineOnConnect: true,
      syncFullHistory: false,
    });

    this.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      if (this.sock !== sock) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, {
            margin: 2,
            width: 280,
            color: { dark: '#081428', light: '#FFFFFF' },
          });
          this.qrCode = qr;
          this.qrImage = qrDataUrl;
          this.qrUpdatedAt = Date.now();
          this.status = 'qr_ready';
          console.log(`📱 [${this.id}] QR generated/rotated`);
          crm.syncQr({
            session_id: this.id,
            status: 'qr_ready',
            qr_code: qr,
            qr_image: qrDataUrl,
          }).catch(() => { });
        } catch (qrErr) {
          console.error(`[${this.id}] QR encode error:`, qrErr.message);
        }
      }

      if (connection === 'open') {
        const rawId = sock.user?.id || '';
        const cleanDigits = rawId.split(':')[0].split('@')[0].replace(/[^0-9]/g, '');
        const phone = cleanDigits ? `+${cleanDigits}` : '';
        this.status = 'connected';
        this.qrCode = null;
        this.qrImage = null;
        this.qrUpdatedAt = null;
        this.user = {
          phone,
          name: sock.user?.name || '',
          jid: rawId,
        };
        console.log(`🎉 [${this.id}] Connected as ${phone}`);
        crm.syncQr({
          session_id: this.id,
          status: 'connected',
          connected_user: this.user,
        }).catch(() => { });
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        console.log(`⚠️ [${this.id}] Connection closed (code=${statusCode}, loggedOut=${isLoggedOut})`);

        // Clear socket and stale QR on close
        this.sock = null;
        this.qrCode = null;
        this.qrImage = null;
        this.qrUpdatedAt = null;
        this.status = 'disconnected';

        if (isLoggedOut) {
          this.user = null;
          try {
            fs.rmSync(this.authDir, { recursive: true, force: true });
          } catch (_) { }
          crm.syncQr({
            session_id: this.id,
            status: 'disconnected',
          }).catch(() => { });
        } else if (!this.stoppedManually) {
          // Reconnect after 5 seconds when pairing/session should continue
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.start(false).catch((e) => console.error(`[${this.id}] Reconnect failed:`, e.message));
          }, 5000);
        }
      }
    });

    sock.ev.on('contacts.upsert', (contacts) => {
      for (const c of contacts || []) {
        if (c.lid && c.id && c.id.endsWith('@s.whatsapp.net')) {
          const digits = c.id.split('@')[0].replace(/[^0-9]/g, '');
          if (digits) this.lidToPhone.set(c.lid, `+${digits}`);
        }
      }
    });

    sock.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
      for (const c of contacts || []) {
        if (c.lid && c.id && c.id.endsWith('@s.whatsapp.net')) {
          const digits = c.id.split('@')[0].replace(/[^0-9]/g, '');
          if (digits) this.lidToPhone.set(c.lid, `+${digits}`);
        }
      }

      const syncedChats = [];
      for (const ch of chats || []) {
        const jid = ch.id;
        if (!jid || jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@newsletter')) continue;
        const phone = extractPhoneFromJid(jid, this.lidToPhone);
        const chatMsgs = (messages || [])
          .filter((m) => m.key?.remoteJid === jid)
          .slice(-20)
          .map((m) => {
            const parsed = extractMessageText(m);
            const ts = Number(m.messageTimestamp || 0) * 1000 || Date.now();
            return {
              id: m.key?.id,
              from_me: !!m.key?.fromMe,
              text: parsed.text || '',
              media_type: parsed.mediaType,
              timestamp: new Date(ts).toISOString(),
            };
          });

        const entry = {
          remote_jid: jid,
          phone,
          contact_name: ch.name || ch.verifiedName || phone || jid,
          last_message: chatMsgs[chatMsgs.length - 1]?.text || '',
          last_message_at: chatMsgs[chatMsgs.length - 1]?.timestamp || new Date().toISOString(),
          unread_count: ch.unreadCount || 0,
          messages: chatMsgs,
        };
        this.chatsCache.set(jid, entry);
        syncedChats.push(entry);
      }

      if (syncedChats.length > 0) {
        crm.syncPhoneData({
          session_id: this.id,
          phone: this.user?.phone || '',
          chats: syncedChats.slice(0, 100),
        }).catch(() => { });
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      for (const msg of messages || []) {
        const remoteJid = msg.key?.remoteJid;
        if (!remoteJid || remoteJid === 'status@broadcast' || remoteJid.endsWith('@g.us') || remoteJid.endsWith('@newsletter')) continue;
        if (!msg.message) continue;

        if (msg.key?.id) {
          this.messagesCache.set(msg.key.id, msg);
        }

        const parsed = extractMessageText(msg);
        if (!parsed.text && !parsed.hasMedia) continue;

        let mediaBase64 = null;
        if (parsed.hasMedia) {
          try {
            const buf = await downloadMediaMessage(msg, 'buffer', {});
            if (buf && buf.length > 0 && buf.length <= 12 * 1024 * 1024) {
              const mime =
                msg.message.imageMessage?.mimetype ||
                msg.message.audioMessage?.mimetype ||
                msg.message.videoMessage?.mimetype ||
                msg.message.documentMessage?.mimetype ||
                'application/octet-stream';
              mediaBase64 = `data:${mime};base64,${buf.toString('base64')}`;
            }
          } catch (dlErr) {
            console.warn(`[${this.id}] Media download warning:`, dlErr.message);
          }
        }

        const phone = extractPhoneFromJid(remoteJid, this.lidToPhone);
        const ts = Number(msg.messageTimestamp || 0) * 1000 || Date.now();

        await crm.sendWebhook({
          session_id: this.id,
          remote_jid: remoteJid,
          from: remoteJid,
          phone,
          push_name: msg.pushName || null,
          text: parsed.text,
          media_type: parsed.mediaType,
          media_base64: mediaBase64,
          filename: parsed.filename,
          from_me: !!msg.key?.fromMe,
          message_id: msg.key?.id,
          timestamp: new Date(ts).toISOString(),
        });
      }
    });

    sock.ev.on('messages.update', async (updates) => {
      for (const u of updates || []) {
        const statusNum = u.update?.status;
        if (statusNum === undefined || !u.key?.id) continue;
        let ackStatus = 'sent';
        if (statusNum >= 4) ackStatus = 'read';
        else if (statusNum === 3) ackStatus = 'delivered';
        else if (statusNum === 2) ackStatus = 'sent';

        crm.sendWebhook({
          event: 'message_ack',
          type: 'ack',
          session_id: this.id,
          id: u.key.id,
          ack: statusNum,
          status: ackStatus,
        }).catch(() => { });
      }
    });
  }

  async sendMessage({ phone, jid, text, media_base64, media_type, filename, is_voice }) {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error(`Session ${this.id} is not connected`);
    }

    let target = jid;
    if (!target && phone) {
      const clean = String(phone).replace(/[^0-9]/g, '');
      target = `${clean}@s.whatsapp.net`;
    }
    if (!target) {
      throw new Error('Recipient phone or JID is required');
    }
    if (target.endsWith('@c.us')) {
      target = target.replace('@c.us', '@s.whatsapp.net');
    }

    let sent = null;
    if (media_base64) {
      let base64Clean = media_base64;
      let mime = 'application/octet-stream';
      if (media_base64.includes(';base64,')) {
        const parts = media_base64.split(';base64,');
        mime = parts[0].replace('data:', '') || mime;
        base64Clean = parts[1];
      }

      if (is_voice || media_type === 'audio') {
        const opusBuffer = transcodeToWhatsAppOpus(base64Clean);
        sent = await this.sock.sendMessage(target, {
          audio: opusBuffer,
          mimetype: 'audio/ogg; codecs=opus',
          ptt: true,
        });
      } else if (media_type === 'image') {
        const buf = Buffer.from(base64Clean, 'base64');
        sent = await this.sock.sendMessage(target, {
          image: buf,
          caption: text || '',
          mimetype: mime === 'application/octet-stream' ? 'image/jpeg' : mime,
        });
      } else {
        const buf = Buffer.from(base64Clean, 'base64');
        sent = await this.sock.sendMessage(target, {
          document: buf,
          mimetype: mime === 'application/octet-stream' ? 'application/pdf' : mime,
          fileName: filename || 'document.pdf',
          caption: text || '',
        });
      }
    } else {
      sent = await this.sock.sendMessage(target, { text: text || '' });
    }

    return {
      success: true,
      messageId: sent?.key?.id || 'sent',
      status: 'sent',
      ack: 1,
    };
  }

  async syncChatsToCrm() {
    if (this.status !== 'connected') {
      throw new Error(`Session ${this.id} is not connected`);
    }
    const list = Array.from(this.chatsCache.values());
    if (list.length > 0) {
      await crm.syncPhoneData({
        session_id: this.id,
        phone: this.user?.phone || '',
        chats: list.slice(0, 100),
      });
    }
    return list.length;
  }

  async logout() {
    this.stoppedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        await this.sock.logout();
      } catch (_) { }
      try {
        this.sock.ev.removeAllListeners();
        this.sock.end(undefined);
      } catch (_) { }
      this.sock = null;
    }
    this.status = 'disconnected';
    this.qrCode = null;
    this.qrImage = null;
    this.qrUpdatedAt = null;
    this.user = null;
    try {
      fs.rmSync(this.authDir, { recursive: true, force: true });
    } catch (_) { }
    await crm.syncQr({
      session_id: this.id,
      status: 'disconnected',
    }).catch(() => { });
  }
}

class SessionManager {
  constructor() {
    this.sessions = new Map();
  }

  get(sessionId) {
    if (!sessionId) throw new Error('session id is required');
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, new WhatsAppSession(sessionId));
    }
    return this.sessions.get(sessionId);
  }

  async ensureStarted(sessionId, force = false) {
    const sess = this.get(sessionId);
    await sess.start(force);
    return sess;
  }

  // Restore ONLY already-paired sessions from auth/ on boot; never start unpaired/default sessions
  async restorePairedSessionsOnBoot() {
    ensureAuthRoot();
    const entries = fs.readdirSync(AUTH_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!entry.name.startsWith('agent-')) continue;
      const sess = this.get(entry.name);
      if (sess.hasSavedCreds()) {
        console.log(`🔄 Restoring paired WhatsApp session [${entry.name}] from auth/`);
        sess.start(false).catch((e) => console.error(`[${entry.name}] Boot restore error:`, e.message));
      }
    }
  }

  listAll() {
    const out = {};
    for (const [id, sess] of this.sessions.entries()) {
      out[id] = sess.getStatusPayload();
    }
    return out;
  }
}

module.exports = {
  SessionManager,
  AUTH_ROOT,
};
