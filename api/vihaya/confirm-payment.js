import {
  parseCookies,
  readJsonBody,
  serializeCookie,
  signSessionToken,
  syncPaidToGoogleSheets,
  verifySessionToken,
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

  const cookies = parseCookies(req);
  const alreadyVerified = verifySessionToken(cookies.ks_vihaya_verified || '');
  const pendingFromCookie = verifySessionToken(cookies.ks_vihaya_pending || '');

  const requestedOrderId = String(body.orderId || '').trim();
  const paymentId = String(body.paymentId || '').trim();
  const paymentLinkIdFromClient = String(body.paymentLinkId || '').trim();
  const eventIdFromClient = String(body.eventId || '').trim();
  const registrationIdFromClient = String(body.registrationId || '').trim();
  const candidateFromClient =
    body.candidateData && typeof body.candidateData === 'object' ? body.candidateData : null;

  // Idempotent replay protection on page reload after verification
  if (
    alreadyVerified &&
    alreadyVerified.paymentId === paymentId &&
    (!requestedOrderId || alreadyVerified.orderId === requestedOrderId)
  ) {
    return res.status(200).json({
      verified: true,
      alreadyVerified: true,
      sheetSynced: true,
      registration: alreadyVerified,
    });
  }

  if (!paymentId) {
    return res.status(400).json({
      verified: false,
      error: 'No payment reference was received. Registration has not been recorded.',
    });
  }

  const useCookie =
    pendingFromCookie &&
    (!requestedOrderId || pendingFromCookie.orderId === requestedOrderId);

  const eventId = useCookie ? pendingFromCookie.eventId : eventIdFromClient;
  const registrationId = useCookie
    ? pendingFromCookie.registrationId
    : registrationIdFromClient;
  const paymentLinkId = useCookie
    ? pendingFromCookie.paymentLinkId || paymentLinkIdFromClient
    : paymentLinkIdFromClient;

  if (!eventId || !registrationId || !paymentLinkId) {
    return res.status(400).json({
      verified: false,
      error:
        'Missing payment session details (event, registration, or link reference). Cannot confirm payment.',
    });
  }

  // If Razorpay sent a different plink_ id than our signed session, reject immediately
  if (useCookie && paymentLinkIdFromClient && pendingFromCookie.paymentLinkId !== paymentLinkIdFromClient) {
    return res.status(400).json({
      verified: false,
      error: 'Payment link reference mismatch.',
    });
  }

  try {
    // Step 2: Confirm payment strictly with Vihaya (verifies against Razorpay)
    const confirmRes = await vihayaPost(
      `/events/${encodeURIComponent(eventId)}/register`,
      {
        registrationId,
        paymentId,
        paymentLinkId,
      }
    );

    if (!confirmRes.ok) {
      const errMsg =
        confirmRes.data?.error ||
        confirmRes.data?.message ||
        `Payment could not be verified (HTTP ${confirmRes.status}).`;
      return res.status(402).json({
        verified: false,
        error: errMsg,
      });
    }

    const resolvedCandidate = useCookie
      ? pendingFromCookie
      : {
          ...(candidateFromClient || {}),
          orderId: requestedOrderId || registrationId,
          eventId,
          registrationId,
          paymentLinkId,
        };

    // Write to Google Sheets ONLY now after confirmed payment
    const sheetSynced = await syncPaidToGoogleSheets(resolvedCandidate, paymentId);

    const verifiedPayload = {
      orderId: resolvedCandidate.orderId || registrationId,
      eventId,
      registrationId,
      paymentId,
      studentName: resolvedCandidate.fullName || resolvedCandidate.studentName || 'Confirmed Candidate',
      rollNumber: resolvedCandidate.rollNumber || '',
      department: resolvedCandidate.department || '',
      year: resolvedCandidate.year || '',
      email: resolvedCandidate.collegeEmail || resolvedCandidate.email || '',
      phone: resolvedCandidate.phone || '',
      ticketNames: resolvedCandidate.selectedTicketNames || resolvedCandidate.ticketNames || 'KickStart Pass',
      amountRupees: Number(resolvedCandidate.amountRupees || 0),
      resumeName: resolvedCandidate.resumeName || 'Not uploaded',
      whyKickstart: resolvedCandidate.whyKickstart || '',
      paymentStatus: 'VERIFIED_PAID',
      utr: paymentId,
      sheetSynced,
    };

    const verifiedCookieToken = signSessionToken({
      ...verifiedPayload,
      // Keep cookie compact
      whyKickstart: undefined,
    });

    res.setHeader('Set-Cookie', [
      serializeCookie('ks_vihaya_pending', '', 0),
      serializeCookie('ks_vihaya_verified', verifiedCookieToken, 86400),
    ]);

    return res.status(200).json({
      verified: true,
      sheetSynced,
      registration: verifiedPayload,
    });
  } catch (err) {
    console.error('[Vihaya confirm-payment error]:', err?.message || err);
    return res.status(502).json({
      verified: false,
      error: err?.message || 'Unable to verify payment with Vihaya right now.',
    });
  }
}
