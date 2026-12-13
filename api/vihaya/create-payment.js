import {
  normalizeComboKey,
  resolveEventIdForCombo,
  resolvePublicHttpsOrigin,
  readJsonBody,
  serializeCookie,
  signSessionToken,
  vihayaPost,
} from '../_lib/vihaya.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = await readJsonBody(req);
  if (!body) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  const {
    fullName,
    rollNumber,
    department,
    year,
    collegeEmail,
    phone,
    selectedTicketIds,
    resumeName,
    whyKickstart,
  } = body;

  const cleanName = String(fullName || '').trim();
  const cleanRoll = String(rollNumber || '').trim().toUpperCase();
  const cleanEmail = String(collegeEmail || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();

  if (!cleanName || !cleanRoll) {
    return res.status(400).json({ error: 'Full Name and Roll Number are required.' });
  }
  if (!cleanEmail) {
    return res.status(400).json({ error: 'Valid Somaiya Email ID is required.' });
  }
  if (!cleanPhone) {
    return res.status(400).json({ error: 'Contact number is required.' });
  }

  const comboKey = normalizeComboKey(selectedTicketIds);
  if (!comboKey) {
    return res.status(400).json({ error: 'Please select at least one interview track.' });
  }

  const { definition, eventId } = resolveEventIdForCombo(comboKey);
  if (!definition) {
    return res.status(400).json({ error: 'Unsupported pass selection.' });
  }
  if (!eventId) {
    return res.status(400).json({
      error: `Payment pass "${definition.label}" (₹${definition.amountRupees}) is not linked to a Vihaya Event yet (${definition.envVar}).`,
      missingEnvVar: definition.envVar,
      comboKey,
    });
  }

  const deptCode = String(department || 'KJSCE').trim().toUpperCase();
  const yearCode = String(year || '').trim().toUpperCase();
  const orderId = `KS27-${deptCode}-${Math.floor(100000 + Math.random() * 900000)}`;

  const siteOrigin = resolvePublicHttpsOrigin(req);
  const callbackUrl = `${siteOrigin}/registration-status?orderId=${encodeURIComponent(orderId)}&eventId=${encodeURIComponent(eventId)}`;

  const customFields = {
    'Roll Number': cleanRoll,
    Department: deptCode,
    Year: yearCode,
    'Pass Tracks': definition.label,
    Resume: String(resumeName || 'Not uploaded').slice(0, 120),
    'Order Reference': orderId,
  };
  if (whyKickstart && String(whyKickstart).trim()) {
    customFields['Focus Areas'] = String(whyKickstart).trim().slice(0, 300);
  }

  try {
    const vihayaRes = await vihayaPost(`/events/${encodeURIComponent(eventId)}/register`, {
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      customFields,
      paymentMode: 'link',
      callbackUrl,
    });

    if (!vihayaRes.ok) {
      const msg = vihayaRes.data?.error || vihayaRes.data?.message || `Vihaya returned HTTP ${vihayaRes.status}`;
      return res.status(vihayaRes.status >= 400 ? vihayaRes.status : 502).json({ error: msg });
    }

    const { registrationId, paymentLinkId, paymentLinkUrl, amount, currency } = vihayaRes.data;

    // Strictly prevent bypassing payment if the Vihaya event was accidentally left as ₹0 (Free)
    if (!paymentLinkUrl || !paymentLinkId) {
      return res.status(400).json({
        error:
          'This Vihaya event is currently set to Free (₹0) and did not return a payment link. Set its paid price in the Vihaya dashboard first.',
      });
    }

    const candidateData = {
      orderId,
      eventId,
      registrationId,
      paymentLinkId,
      fullName: cleanName,
      rollNumber: cleanRoll,
      department: deptCode,
      year: yearCode,
      collegeEmail: cleanEmail,
      phone: cleanPhone,
      selectedTicketNames: definition.label,
      amountRupees: amount ? Number(amount) / 100 : definition.amountRupees,
      currency: currency || 'INR',
      resumeName: String(resumeName || 'Not uploaded').slice(0, 120),
      whyKickstart: String(whyKickstart || '').trim().slice(0, 280),
    };

    const cookieToken = signSessionToken(candidateData);
    res.setHeader('Set-Cookie', serializeCookie('ks_vihaya_pending', cookieToken, 3600));

    return res.status(200).json({
      success: true,
      orderId,
      eventId,
      registrationId,
      paymentLinkId,
      paymentLinkUrl,
      amountRupees: candidateData.amountRupees,
      ticketNames: candidateData.selectedTicketNames,
    });
  } catch (err) {
    console.error('[Vihaya create-payment error]:', err?.message || err);
    return res.status(502).json({
      error: err?.message || 'Unable to connect to Vihaya checkout.',
    });
  }
}
