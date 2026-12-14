import {
  getVihayaEventId,
  readJsonBody,
  resolvePublicHttpsOrigin,
  resolveSelectedPass,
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
    selectedTicketId,
    selectedTicketIds,
    basicDomain,
    resumeName,
    whyKickstart,
    paymentMode,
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

  const pass = resolveSelectedPass(selectedTicketId, selectedTicketIds);
  if (!pass) {
    return res.status(400).json({ error: 'Please select a valid interview pass.' });
  }

  const cleanDomain = String(basicDomain || '').trim();
  if (pass.needsDomainChoice && !cleanDomain) {
    return res.status(400).json({
      error: 'Please select your preferred interview domain (Core, Tech, or Non-Tech) for the Basic pass.',
    });
  }

  const useLinkMode = paymentMode === 'link';
  const eventId = getVihayaEventId();
  const deptCode = String(department || 'KJSCE').trim().toUpperCase();
  const yearCode = String(year || '').trim().toUpperCase();
  const ksOrderId = `KS27-${deptCode}-${Math.floor(100000 + Math.random() * 900000)}`;

  const displayPassName = pass.needsDomainChoice
    ? `${pass.name} (${cleanDomain})`
    : pass.name;

  const customFields = {
    'Roll Number': cleanRoll,
    Department: deptCode,
    Year: yearCode,
    'Pass Tier': displayPassName,
    Resume: String(resumeName || 'Not uploaded').slice(0, 120),
    'Order Reference': ksOrderId,
  };
  if (whyKickstart && String(whyKickstart).trim()) {
    customFields['Focus Areas'] = String(whyKickstart).trim().slice(0, 300);
  }

  const vihayaPayload = {
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    specialPrice: pass.vihayaName,
    customFields,
  };

  if (useLinkMode) {
    const siteOrigin = resolvePublicHttpsOrigin(req);
    vihayaPayload.paymentMode = 'link';
    vihayaPayload.callbackUrl = `${siteOrigin}/registration-status`;
  }

  try {
    const vihayaRes = await vihayaPost(
      `/events/${encodeURIComponent(eventId)}/register`,
      vihayaPayload
    );

    if (!vihayaRes.ok) {
      const msg =
        vihayaRes.data?.error || vihayaRes.data?.message || `Vihaya returned HTTP ${vihayaRes.status}`;
      return res.status(vihayaRes.status >= 400 ? vihayaRes.status : 502).json({ error: msg });
    }

    const {
      registrationId,
      orderId: vihayaOrderId,
      key,
      amount,
      currency,
      paymentLinkId,
      paymentLinkUrl,
    } = vihayaRes.data;

    if (useLinkMode && (!paymentLinkUrl || !paymentLinkId)) {
      return res.status(400).json({
        error: 'Vihaya did not return a payment link for this ticket tier.',
      });
    }

    if (!useLinkMode && (!vihayaOrderId || !key || !amount)) {
      return res.status(400).json({
        error:
          'Vihaya did not return a Razorpay checkout order. Ensure the event and ticket tiers are published as Paid.',
      });
    }

    const resolvedRupees = amount ? Number(amount) / 100 : pass.price;

    const candidateData = {
      orderId: ksOrderId,
      eventId,
      registrationId,
      vihayaOrderId: vihayaOrderId || '',
      paymentLinkId: paymentLinkId || '',
      fullName: cleanName,
      rollNumber: cleanRoll,
      department: deptCode,
      year: yearCode,
      collegeEmail: cleanEmail,
      phone: cleanPhone,
      selectedTicketNames: displayPassName,
      amountRupees: resolvedRupees,
      currency: currency || 'INR',
      resumeName: String(resumeName || 'Not uploaded').slice(0, 120),
      whyKickstart: String(whyKickstart || '').trim().slice(0, 280),
    };

    const cookieToken = signSessionToken(candidateData);
    res.setHeader('Set-Cookie', serializeCookie('ks_vihaya_pending', cookieToken, 3600));

    return res.status(200).json({
      success: true,
      paymentMode: useLinkMode ? 'link' : 'checkout',
      orderId: ksOrderId,
      eventId,
      registrationId,
      vihayaOrderId: vihayaOrderId || null,
      key: key || null,
      amountPaise: amount ? Number(amount) : Math.round(resolvedRupees * 100),
      currency: currency || 'INR',
      paymentLinkId: paymentLinkId || null,
      paymentLinkUrl: paymentLinkUrl || null,
      amountRupees: resolvedRupees,
      ticketNames: displayPassName,
    });
  } catch (err) {
    console.error('[Vihaya create-payment error]:', err?.message || err);
    return res.status(502).json({
      error: err?.message || 'Unable to connect to Vihaya checkout.',
    });
  }
}
