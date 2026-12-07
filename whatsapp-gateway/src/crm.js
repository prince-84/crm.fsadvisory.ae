const fs = require('fs');
const path = require('path');

function getGatewaySecret() {
  return process.env.GATEWAY_SECRET || '';
}

function getCandidateBaseUrls() {
  const configured = (process.env.CRM_BASE_URL || '').replace(/\/+$/, '');
  const list = [];
  if (configured) list.push(configured);
  if (!list.includes('http://127.0.0.1:8000/api')) list.push('http://127.0.0.1:8000/api');
  if (!list.includes('http://localhost:8000/api')) list.push('http://localhost:8000/api');
  return list;
}

async function postToCrm(endpoint, payload, timeoutMs = 15000) {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const secret = getGatewaySecret();
  const candidates = getCandidateBaseUrls();
  let lastError = null;

  for (const baseUrl of candidates) {
    const url = `${baseUrl}${cleanEndpoint}`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Gateway-Secret': secret,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        return await res.json().catch(() => ({ success: true }));
      }
      lastError = new Error(`HTTP ${res.status} from ${url}`);
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) {
    console.warn(`[CRM Sync Warning] ${cleanEndpoint}:`, lastError.message);
  }
  return null;
}

module.exports = {
  postToCrm,
  sendWebhook: (payload) => postToCrm('/whatsapp/webhook', payload, 12000),
  syncPhoneData: (payload) => postToCrm('/whatsapp/sync-phone-data', payload, 25000),
  syncQr: (payload) => postToCrm('/whatsapp/sync-qr', payload, 8000),
};
