import crypto from 'node:crypto';

export const VIHAYA_BASE_URL = 'https://vihaya.app/api/v1';

export const DEFAULT_GOOGLE_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbzg4BDQ-WArUOngDa6oE94DvEvdeHohMEoBrSUJrIpnWT09cjbh-JOoN5sUPZGWIx2H/exec';

export const PASS_CATALOG = {
  tech: { id: 'tech', name: 'Technical Interview', price: 50, envVar: 'VIHAYA_EVENT_TECH' },
  'non-tech': { id: 'non-tech', name: 'Non-Technical Interview', price: 40, envVar: 'VIHAYA_EVENT_NON_TECH' },
  mock: { id: 'mock', name: 'Mock Interview', price: 30, envVar: 'VIHAYA_EVENT_MOCK' },
};

export const COMBO_DEFINITIONS = {
  tech: {
    key: 'tech',
    envVar: 'VIHAYA_EVENT_TECH',
    amountRupees: 50,
    label: 'Technical Interview',
    isCombo: false,
  },
  'non-tech': {
    key: 'non-tech',
    envVar: 'VIHAYA_EVENT_NON_TECH',
    amountRupees: 40,
    label: 'Non-Technical Interview',
    isCombo: false,
  },
  mock: {
    key: 'mock',
    envVar: 'VIHAYA_EVENT_MOCK',
    amountRupees: 30,
    label: 'Mock Interview',
    isCombo: false,
  },
  'mock+non-tech': {
    key: 'mock+non-tech',
    envVar: 'VIHAYA_EVENT_NON_TECH_MOCK',
    amountRupees: 70,
    label: 'Non-Technical Interview, Mock Interview',
    isCombo: true,
  },
  'mock+tech': {
    key: 'mock+tech',
    envVar: 'VIHAYA_EVENT_TECH_MOCK',
    amountRupees: 80,
    label: 'Technical Interview, Mock Interview',
    isCombo: true,
  },
  'non-tech+tech': {
    key: 'non-tech+tech',
    envVar: 'VIHAYA_EVENT_TECH_NON_TECH',
    amountRupees: 90,
    label: 'Technical Interview, Non-Technical Interview',
    isCombo: true,
  },
  'mock+non-tech+tech': {
    key: 'mock+non-tech+tech',
    envVar: 'VIHAYA_EVENT_ALL',
    amountRupees: 120,
    label: 'Technical Interview, Non-Technical Interview, Mock Interview',
    isCombo: true,
  },
};

export function normalizeComboKey(selectedTicketIds) {
  if (!Array.isArray(selectedTicketIds) || selectedTicketIds.length === 0) return '';
  const uniqueValid = Array.from(
    new Set(
      selectedTicketIds
        .map((id) => String(id || '').trim().toLowerCase())
        .filter((id) => Boolean(PASS_CATALOG[id]))
    )
  ).sort();
  return uniqueValid.join('+');
}

function parseJsonEventMap() {
  const raw = process.env.VIHAYA_EVENT_MAP;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function resolveEventIdForCombo(comboKey) {
  const def = COMBO_DEFINITIONS[comboKey];
  if (!def) return { definition: null, eventId: '' };

  const jsonMap = parseJsonEventMap();
  let eventId = String(jsonMap[comboKey] || process.env[def.envVar] || '').trim();

  // Single-event fallback only when explicitly set for generic tests on tech
  if (!eventId && comboKey === 'tech' && process.env.VIHAYA_EVENT_ID) {
    eventId = String(process.env.VIHAYA_EVENT_ID).trim();
  }

  return { definition: def, eventId };
}

export function getPublicPassConfig() {
  const apiKeyConfigured = Boolean(process.env.VIHAYA_API_KEY);
  const configuredKeys = [];
  const missingKeys = [];

  for (const [key, def] of Object.entries(COMBO_DEFINITIONS)) {
    const { eventId } = resolveEventIdForCombo(key);
    if (eventId) {
      configuredKeys.push(key);
    } else {
      missingKeys.push({ key, envVar: def.envVar, amountRupees: def.amountRupees });
    }
  }

  const singlePassesConfigured = ['tech', 'non-tech', 'mock'].filter((k) =>
    configuredKeys.includes(k)
  );
  const comboKeysConfigured = configuredKeys.filter((k) => COMBO_DEFINITIONS[k]?.isCombo);

  return {
    apiKeyConfigured,
    configuredKeys,
    singlePassesConfigured,
    multiSelectSupported: comboKeysConfigured.length === 4,
    anyComboConfigured: comboKeysConfigured.length > 0,
    missingKeys,
  };
}

function getSigningSecret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.VIHAYA_COOKIE_SECRET ||
    process.env.VIHAYA_API_KEY ||
    'kickstart_fallback_dev_secret'
  );
}

export function signSessionToken(payload) {
  const dataB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(dataB64)
    .digest('base64url');
  return `${dataB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [dataB64, providedSig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(dataB64)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function serializeCookie(name, value, maxAgeSeconds = 3600) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}');
    } catch {
      return null;
    }
  }
  let raw = '';
  for await (const chunk of req) {
    raw += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return null;
  }
}

export async function vihayaPost(path, payload) {
  const apiKey = process.env.VIHAYA_API_KEY;
  if (!apiKey) {
    throw new Error('VIHAYA_API_KEY is not configured in Vercel Environment Variables.');
  }

  const res = await fetch(`${VIHAYA_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  return { ok: res.ok, status: res.status, data: json };
}

export async function syncPaidToGoogleSheets(candidateData, paymentId) {
  const url =
    process.env.GOOGLE_SHEETS_URL ||
    process.env.VITE_GOOGLE_SHEETS_URL ||
    DEFAULT_GOOGLE_SHEETS_URL;
  if (!url) return false;

  const payload = {
    action: 'REGISTER',
    orderId: candidateData.orderId || '',
    fullName: candidateData.fullName || candidateData.studentName || '',
    rollNumber: candidateData.rollNumber || '',
    department: String(candidateData.department || '').toUpperCase(),
    year: String(candidateData.year || '').toUpperCase(),
    collegeEmail: candidateData.collegeEmail || candidateData.email || '',
    phone: candidateData.phone || '',
    selectedTicketNames: candidateData.selectedTicketNames || candidateData.ticketNames || '',
    amountRupees: Number(candidateData.amountRupees || 0),
    resumeName: candidateData.resumeName || 'Not uploaded',
    whyKickstart: candidateData.whyKickstart || '',
    paid: 'PAID',
    utr: paymentId || '',
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (err) {
    console.warn('[Vihaya Confirm -> Google Sheets Sync Error]:', err?.message || err);
    return false;
  }
}

export function resolvePublicHttpsOrigin(req) {
  if (process.env.PUBLIC_SITE_URL && process.env.PUBLIC_SITE_URL.startsWith('https://')) {
    return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
  }
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').trim();
  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    return `https://${host}`;
  }
  return 'https://kickstart-drab.vercel.app';
}
