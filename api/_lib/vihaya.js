import crypto from 'node:crypto';
import { TICKETS, TICKET_MAP } from '../../src/data/tickets.js';

export const VIHAYA_BASE_URL = 'https://vihaya.app/api/v1';

export const DEFAULT_VIHAYA_EVENT_ID = 'dvvs1deCvOVor1lGtfPm';

export const DEFAULT_GOOGLE_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbzg4BDQ-WArUOngDa6oE94DvEvdeHohMEoBrSUJrIpnWT09cjbh-JOoN5sUPZGWIx2H/exec';

export function getVihayaEventId() {
  return String(process.env.VIHAYA_EVENT_ID || DEFAULT_VIHAYA_EVENT_ID).trim();
}

export function resolveSelectedPass(selectedTicketId, selectedTicketIds) {
  const rawId =
    selectedTicketId ||
    (Array.isArray(selectedTicketIds) && selectedTicketIds.length > 0 ? selectedTicketIds[0] : '');
  const cleanId = String(rawId || '').trim().toLowerCase();
  return TICKET_MAP[cleanId] || null;
}

export function getPublicPassConfig() {
  return {
    apiKeyConfigured: Boolean(process.env.VIHAYA_API_KEY),
    eventIdConfigured: Boolean(getVihayaEventId()),
    tiers: TICKETS.map(({ id, name, price, badge, tags, desc, needsDomainChoice }) => ({
      id,
      name,
      price,
      badge,
      tags,
      desc,
      needsDomainChoice: Boolean(needsDomainChoice),
    })),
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
