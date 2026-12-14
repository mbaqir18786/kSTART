import React, { useEffect, useRef, useState } from 'react';
import { useLocation, Link, useSearchParams } from 'react-router-dom';
import { sendToGoogleSheets } from '../services/sheets';

function getSafeStoredJson(key) {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function RegistrationStatus() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const confirmAttemptedRef = useRef('');

  const query = new URLSearchParams(
    location.search || window.location.hash.split('?')[1] || ''
  );

  const orderId = searchParams.get('orderId') || query.get('orderId') || '';
  const eventId = searchParams.get('eventId') || query.get('eventId') || '';
  const razorpayPaymentId =
    searchParams.get('razorpay_payment_id') || query.get('razorpay_payment_id') || '';
  const razorpayPaymentLinkId =
    searchParams.get('razorpay_payment_link_id') || query.get('razorpay_payment_link_id') || '';
  const razorpayPaymentLinkStatus = (
    searchParams.get('razorpay_payment_link_status') ||
    query.get('razorpay_payment_link_status') ||
    ''
  ).toLowerCase();

  const [loading, setLoading] = useState(true);
  const [statusData, setStatusData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    window.scrollTo(0, 0);

    // 1. If already verified locally on page reload, render pass without re-saving
    const cachedKey = orderId
      ? `verified_${orderId}`
      : razorpayPaymentId
        ? `verified_pay_${razorpayPaymentId}`
        : '';
    if (cachedKey) {
      const cachedVerified = getSafeStoredJson(cachedKey);
      if (cachedVerified && cachedVerified.paymentStatus === 'VERIFIED_PAID') {
        setStatusData(cachedVerified);
        setError(null);
        setLoading(false);
        return;
      }
    }

    // 2. If Razorpay explicitly reported non-paid link status, reject & save nothing
    if (razorpayPaymentLinkStatus && razorpayPaymentLinkStatus !== 'paid') {
      setStatusData({
        orderId: orderId || 'N/A',
        paymentStatus: razorpayPaymentLinkStatus.toUpperCase(),
      });
      setError(null);
      setLoading(false);
      return;
    }

    // 3. No payment ID -> user did not complete payment; never save to Sheets or show pass
    if (!razorpayPaymentId) {
      setStatusData(
        orderId
          ? { orderId, paymentStatus: 'NOT_PAID' }
          : null
      );
      setError(
        orderId
          ? null
          : 'No confirmed payment reference found. Please complete registration and payment to receive your pass.'
      );
      setLoading(false);
      return;
    }

    // Prevent React StrictMode double invocation for the same payment attempt
    const verificationKey = `${orderId}:${razorpayPaymentId}`;
    if (confirmAttemptedRef.current === verificationKey) {
      return;
    }
    confirmAttemptedRef.current = verificationKey;

    let cancelled = false;

    async function verifyWithServer() {
      setLoading(true);
      const pendingLocal =
        (orderId && getSafeStoredJson(`pending_${orderId}`)) ||
        (razorpayPaymentLinkId && getSafeStoredJson(`pending_plink_${razorpayPaymentLinkId}`)) ||
        getSafeStoredJson('pending_latest') ||
        null;

      try {
        const res = await fetch('/api/vihaya/confirm-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: orderId || pendingLocal?.orderId || '',
            eventId: eventId || pendingLocal?.eventId || '',
            registrationId: pendingLocal?.registrationId || '',
            paymentId: razorpayPaymentId,
            paymentLinkId: razorpayPaymentLinkId || pendingLocal?.paymentLinkId || '',
            candidateData: pendingLocal || undefined,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await res.json() : null;

        if (!res.ok || !data?.verified || !data?.registration) {
          throw new Error(
            data?.error || 'Payment verification failed. Your registration was not saved.'
          );
        }

        const confirmed = data.registration;
        const resolvedOrderId = confirmed.orderId || orderId;

        // Only write fallback row from browser if server verification passed & server sync didn't already confirm
        if (!data.sheetSynced && !localStorage.getItem(`synced_${resolvedOrderId}`)) {
          await sendToGoogleSheets({
            action: 'REGISTER',
            orderId: resolvedOrderId,
            fullName: confirmed.studentName || '',
            rollNumber: confirmed.rollNumber || '',
            department: String(confirmed.department || '').toUpperCase(),
            year: String(confirmed.year || '').toUpperCase(),
            collegeEmail: confirmed.email || '',
            phone: confirmed.phone || '',
            selectedTicketNames: confirmed.ticketNames || '',
            amountRupees: Number(confirmed.amountRupees || 0),
            resumeName: confirmed.resumeName || 'Not uploaded',
            whyKickstart: confirmed.whyKickstart || '',
            paid: 'PAID',
            utr: razorpayPaymentId,
          });
        }

        try {
          localStorage.setItem(`synced_${resolvedOrderId}`, '1');
          localStorage.setItem(`verified_${resolvedOrderId}`, JSON.stringify(confirmed));
          localStorage.setItem(`verified_pay_${razorpayPaymentId}`, JSON.stringify(confirmed));
          if (orderId) localStorage.removeItem(`pending_${orderId}`);
          if (resolvedOrderId) localStorage.removeItem(`pending_${resolvedOrderId}`);
          if (razorpayPaymentLinkId) localStorage.removeItem(`pending_plink_${razorpayPaymentLinkId}`);
          localStorage.removeItem('pending_latest');
        } catch {
          // ignore storage quota
        }

        if (!cancelled) {
          setStatusData(confirmed);
          setError(null);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setStatusData(null);
          setError(
            err.message ||
              'Payment could not be verified. Nothing was recorded to registration records.'
          );
          setLoading(false);
        }
      }
    }

    verifyWithServer();

    return () => {
      cancelled = true;
    };
  }, [orderId, eventId, razorpayPaymentId, razorpayPaymentLinkId, razorpayPaymentLinkStatus]);

  const isPaid = statusData?.paymentStatus === 'VERIFIED_PAID';
  const isNotPaid = Boolean(statusData && !isPaid);

  return (
    <div className="page contact-page" style={{ paddingTop: '8rem', paddingBottom: '6rem' }}>
      <div style={{ maxWidth: '800px', margin: '0 auto', padding: '0 1.5rem' }}>
        {loading && (
          <div style={{ textAlign: 'center', padding: '4rem 1rem' }}>
            <p className="contact-eyebrow">✦ Verifying Payment</p>
            <h2 style={{ fontFamily: 'rader', textTransform: 'uppercase', marginTop: '1rem' }}>
              Confirming Payment &amp; Issuing Pass...
            </h2>
            {orderId && (
              <p style={{ opacity: 0.7, marginTop: '0.5rem' }}>Order Reference: {orderId}</p>
            )}
          </div>
        )}

        {!loading && (error || isNotPaid) && (
          <div
            style={{
              background: '#141417',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: '12px',
              padding: '3rem 2.5rem',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'rgba(239, 68, 68, 0.14)',
                fontSize: '1.75rem',
                marginBottom: '1rem',
                color: '#ef4444',
              }}
            >
              ✕
            </div>
            <span className="contact-eyebrow" style={{ color: '#ef4444' }}>
              ✦ Payment Not Completed
            </span>
            <h1
              style={{
                fontFamily: 'rader',
                textTransform: 'uppercase',
                fontSize: 'clamp(2rem, 4vw, 3rem)',
                margin: '0.5rem 0 1rem',
                color: '#fafafa',
              }}
            >
              Registration Not Saved
            </h1>
            <p style={{ opacity: 0.85, maxWidth: '540px', margin: '0 auto', lineHeight: 1.6 }}>
              {error ||
                `Payment for Order ${statusData?.orderId || ''} was not completed. Your details have not been recorded yet — complete payment to receive your pass.`}
            </p>
            <div style={{ marginTop: '2.5rem' }}>
              <Link
                to="/contact"
                className="pricing-buy-btn"
                style={{
                  display: 'inline-block',
                  textDecoration: 'none',
                  background: '#ffffff',
                  color: '#09090b',
                }}
              >
                Return to Registration →
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && isPaid && statusData && (
          <div
            style={{
              background: '#141417',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              borderRadius: '12px',
              padding: '3rem 2.5rem',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '64px',
                  height: '64px',
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  color: '#ffffff',
                  fontSize: '1.75rem',
                  marginBottom: '1rem',
                }}
              >
                ✓
              </div>
              <span className="contact-eyebrow" style={{ color: '#d4d4d8' }}>
                ✦ Official Pass Confirmed
              </span>
              <h1
                style={{
                  fontFamily: 'rader',
                  textTransform: 'uppercase',
                  fontSize: 'clamp(2rem, 4vw, 3rem)',
                  margin: '0.5rem 0 1rem',
                  color: '#fafafa',
                }}
              >
                Payment Successful!
              </h1>
              <p style={{ opacity: 0.85, maxWidth: '540px', margin: '0 auto', lineHeight: 1.6 }}>
                Your payment has been verified via <strong>Vihaya · Razorpay</strong> and saved to Alumni Cell records. Your spot at KickStart 2027 is confirmed.
              </p>
            </div>

            <div
              style={{
                background: '#09090b',
                borderRadius: '8px',
                padding: '1.75rem',
                marginTop: '2.5rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              <h3
                style={{
                  fontFamily: 'supply-mono',
                  fontSize: '0.85rem',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#ffffff',
                  marginBottom: '1.25rem',
                }}
              >
                Candidate Pass Summary
              </h3>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '1.25rem',
                }}
              >
                <div>
                  <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                    Candidate Name
                  </span>
                  <p style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: '0.2rem' }}>
                    {statusData.studentName}
                  </p>
                </div>
                {statusData.rollNumber && (
                  <div>
                    <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                      Roll Number
                    </span>
                    <p style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: '0.2rem' }}>
                      {statusData.rollNumber}
                    </p>
                  </div>
                )}
                <div>
                  <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                    Department &amp; Year
                  </span>
                  <p style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: '0.2rem' }}>
                    {(statusData.department || 'KJSCE').toUpperCase()}
                    {statusData.year ? ` · ${statusData.year.toUpperCase()}` : ''}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                    Confirmed Pass Tracks
                  </span>
                  <p
                    style={{
                      fontWeight: 600,
                      fontSize: '1.05rem',
                      marginTop: '0.2rem',
                      color: '#ffffff',
                    }}
                  >
                    {statusData.ticketNames}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                    Amount Paid
                  </span>
                  <p style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: '0.2rem' }}>
                    ₹{Number(statusData.amountRupees || 0).toFixed(2)}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                    Order Reference
                  </span>
                  <p
                    style={{
                      fontWeight: 600,
                      fontSize: '0.95rem',
                      marginTop: '0.2rem',
                      fontFamily: 'monospace',
                    }}
                  >
                    {statusData.orderId}
                  </p>
                </div>
                {statusData.utr && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ fontSize: '0.75rem', opacity: 0.6, textTransform: 'uppercase' }}>
                      Payment Verification Reference
                    </span>
                    <p
                      style={{
                        fontWeight: 600,
                        fontSize: '0.95rem',
                        marginTop: '0.2rem',
                        fontFamily: 'monospace',
                        color: '#ffffff',
                      }}
                    >
                      ✓ {statusData.utr} (Verified)
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                marginTop: '2rem',
                padding: '1.25rem',
                borderRadius: '6px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                fontSize: '0.9rem',
                lineHeight: 1.5,
                textAlign: 'center',
              }}
            >
              📅 <strong>Next Steps:</strong> Interview schedules and panel allocations will be
              published prior to event launch. Your Vihaya QR ticket has also been emailed to{' '}
              <code>{statusData.email || 'your Somaiya email'}</code>.
            </div>

            <div
              style={{
                marginTop: '2.5rem',
                display: 'flex',
                gap: '1rem',
                justifyContent: 'center',
                flexWrap: 'wrap',
              }}
            >
              <button
                onClick={() => window.print()}
                className="pricing-buy-btn"
                style={{
                  background: 'transparent',
                  border: '1px solid var(--fg)',
                  color: 'var(--fg)',
                  cursor: 'pointer',
                }}
              >
                🖨️ Print Pass
              </button>
              <Link
                to="/"
                className="pricing-buy-btn"
                style={{ textDecoration: 'none', background: '#ffffff', color: '#09090b' }}
              >
                Return to Home
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
