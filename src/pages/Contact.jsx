import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TICKETS, TICKET_MAP } from '../data/tickets';
import { sendToGoogleSheets } from '../services/sheets';

function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function Contact() {
  const location = useLocation();
  const navigate = useNavigate();

  // Selected ticket pass (1:1 with Vihaya ticket tiers)
  const [selectedTicketId, setSelectedTicketId] = useState(() => {
    const incoming = location.state?.ticket;
    return incoming && TICKET_MAP[incoming] ? incoming : 'duo-core-tech';
  });

  const [basicDomain, setBasicDomain] = useState('Tech');
  const [submitting, setSubmitting] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [resumeName, setResumeName] = useState('');

  // Form input state
  const [formData, setFormData] = useState({
    fullName: '',
    rollNumber: '',
    department: 'ce',
    year: 'te',
    collegeEmail: '',
    phone: '',
    whyKickstart: '',
    terms: false
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Sync ticket passed via route state
  useEffect(() => {
    const incoming = location.state?.ticket;
    if (incoming && TICKET_MAP[incoming]) {
      setSelectedTicketId(incoming);
    }
  }, [location.state?.ticket]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setResumeName(file.name);
    } else {
      setResumeName('');
    }
  };

  const removeResume = () => {
    setResumeName('');
    const input = document.getElementById('resume');
    if (input) input.value = '';
  };

  const selectedTicket = TICKET_MAP[selectedTicketId] || TICKETS[0];
  const calculatedTotal = selectedTicket?.price || 0;
  const displayPassName = selectedTicket?.needsDomainChoice
    ? `${selectedTicket.name} (${basicDomain})`
    : selectedTicket?.name;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedTicket) {
      setErrorMsg('Please select an interview pass to continue.');
      return;
    }

    if (!formData.terms) {
      setErrorMsg('Please agree to the registration confirmation to proceed.');
      return;
    }

    setSubmitting(true);
    setStatusLabel('Opening Razorpay Checkout...');

    const requestBody = {
      fullName: formData.fullName,
      rollNumber: formData.rollNumber,
      department: formData.department,
      year: formData.year,
      collegeEmail: formData.collegeEmail,
      phone: formData.phone,
      selectedTicketId: selectedTicket.id,
      basicDomain: selectedTicket.needsDomainChoice ? basicDomain : '',
      resumeName: resumeName || 'Not uploaded',
      whyKickstart: formData.whyKickstart || ''
    };

    const startLinkFallback = async () => {
      setStatusLabel('Redirecting to Payment Link...');
      const linkRes = await fetch('/api/vihaya/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...requestBody, paymentMode: 'link' })
      });
      const linkCt = linkRes.headers.get('content-type') || '';
      const linkData = linkCt.includes('application/json') ? await linkRes.json() : null;
      if (!linkRes.ok || !linkData?.paymentLinkUrl) {
        throw new Error(linkData?.error || `Payment session could not be created (HTTP ${linkRes.status}).`);
      }
      try {
        const pendingRecord = JSON.stringify({
          orderId: linkData.orderId,
          eventId: linkData.eventId,
          registrationId: linkData.registrationId,
          paymentLinkId: linkData.paymentLinkId,
          fullName: formData.fullName.trim(),
          rollNumber: formData.rollNumber.trim().toUpperCase(),
          department: formData.department.toUpperCase(),
          year: formData.year.toUpperCase(),
          collegeEmail: formData.collegeEmail.trim().toLowerCase(),
          phone: formData.phone.trim(),
          selectedTicketNames: linkData.ticketNames || displayPassName,
          amountRupees: linkData.amountRupees ?? calculatedTotal,
          resumeName: resumeName || 'Not uploaded',
          whyKickstart: formData.whyKickstart || ''
        });
        localStorage.setItem(`pending_${linkData.orderId}`, pendingRecord);
        if (linkData.paymentLinkId) {
          localStorage.setItem(`pending_plink_${linkData.paymentLinkId}`, pendingRecord);
        }
        localStorage.setItem('pending_latest', pendingRecord);
      } catch {
        // ignore storage errors
      }
      window.location.href = linkData.paymentLinkUrl;
    };

    try {
      // 1. Create Vihaya Razorpay order — candidate details are NOT saved to Google Sheets yet
      const [res, scriptLoaded] = await Promise.all([
        fetch('/api/vihaya/create-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        }),
        loadRazorpayCheckoutScript()
      ]);

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;

      if (!res.ok || !data?.vihayaOrderId || !data?.key) {
        throw new Error(
          data?.error ||
            `Payment session could not be created (HTTP ${res.status}). Ensure Vihaya API key is configured.`
        );
      }

      // Automatic fallback to hosted rzp.io link if Razorpay script was blocked (e.g. ad-blocker)
      if (!scriptLoaded || !window.Razorpay) {
        await startLinkFallback();
        return;
      }

      const candidateData = {
        orderId: data.orderId,
        eventId: data.eventId,
        registrationId: data.registrationId,
        vihayaOrderId: data.vihayaOrderId,
        fullName: formData.fullName.trim(),
        rollNumber: formData.rollNumber.trim().toUpperCase(),
        department: formData.department.toUpperCase(),
        year: formData.year.toUpperCase(),
        collegeEmail: formData.collegeEmail.trim().toLowerCase(),
        phone: formData.phone.trim(),
        selectedTicketNames: data.ticketNames || displayPassName,
        amountRupees: data.amountRupees ?? calculatedTotal,
        resumeName: resumeName || 'Not uploaded',
        whyKickstart: formData.whyKickstart || ''
      };

      const rzp = new window.Razorpay({
        key: data.key,
        amount: data.amountPaise,
        currency: data.currency || 'INR',
        name: "KickStart '27 · Alumni Cell",
        description: candidateData.selectedTicketNames,
        order_id: data.vihayaOrderId,
        prefill: {
          name: candidateData.fullName,
          email: candidateData.collegeEmail,
          contact: candidateData.phone
        },
        theme: { color: '#09090b' },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setStatusLabel('');
            setErrorMsg('Payment was cancelled. Your registration was not saved.');
          }
        },
        handler: async (response) => {
          setSubmitting(true);
          setStatusLabel('Verifying Payment & Issuing Pass...');
          try {
            const confirmRes = await fetch('/api/vihaya/confirm-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: data.orderId,
                vihayaOrderId: response.razorpay_order_id || data.vihayaOrderId,
                eventId: data.eventId,
                registrationId: data.registrationId,
                paymentId: response.razorpay_payment_id,
                candidateData
              })
            });
            const confirmCt = confirmRes.headers.get('content-type') || '';
            const confirmData = confirmCt.includes('application/json') ? await confirmRes.json() : null;

            if (!confirmRes.ok || !confirmData?.verified || !confirmData?.registration) {
              throw new Error(confirmData?.error || 'Payment verification failed. Registration was not saved.');
            }

            const confirmed = confirmData.registration;
            const resolvedOrderId = confirmed.orderId || data.orderId;

            if (!confirmData.sheetSynced && !localStorage.getItem(`synced_${resolvedOrderId}`)) {
              await sendToGoogleSheets({
                action: 'REGISTER',
                orderId: resolvedOrderId,
                fullName: confirmed.studentName || candidateData.fullName,
                rollNumber: confirmed.rollNumber || candidateData.rollNumber,
                department: String(confirmed.department || candidateData.department).toUpperCase(),
                year: String(confirmed.year || candidateData.year).toUpperCase(),
                collegeEmail: confirmed.email || candidateData.collegeEmail,
                phone: confirmed.phone || candidateData.phone,
                selectedTicketNames: confirmed.ticketNames || candidateData.selectedTicketNames,
                amountRupees: Number(confirmed.amountRupees || candidateData.amountRupees),
                resumeName: confirmed.resumeName || candidateData.resumeName,
                whyKickstart: confirmed.whyKickstart || candidateData.whyKickstart,
                paid: 'PAID',
                utr: response.razorpay_payment_id
              });
            }

            try {
              localStorage.setItem(`synced_${resolvedOrderId}`, '1');
              localStorage.setItem(`verified_${resolvedOrderId}`, JSON.stringify(confirmed));
            } catch {
              // ignore storage quota
            }

            navigate(`/registration-status?orderId=${encodeURIComponent(resolvedOrderId)}`);
          } catch (confirmErr) {
            setErrorMsg(confirmErr.message || 'Could not verify payment. Please contact Alumni Cell if debited.');
            setSubmitting(false);
            setStatusLabel('');
          }
        }
      });

      rzp.on('payment.failed', (failEvent) => {
        const desc = failEvent?.error?.description || 'Payment failed or declined.';
        setErrorMsg(`${desc} Your registration was not saved.`);
        setSubmitting(false);
        setStatusLabel('');
      });

      rzp.open();
    } catch (err) {
      console.error('[Registration Error]:', err);
      setErrorMsg(err.message || 'Failed to start payment checkout. Please try again.');
      setSubmitting(false);
      setStatusLabel('');
    }
  };

  return (
    <div className="page contact-page">
      <section className="contact-section">
        {/* Mobile & Tablet Compact Header (shown <= 1100px so the form starts right at the top) */}
        <header className="contact-mobile-header">
          <div className="mobile-header-top">
            <span className="contact-eyebrow">✦ Official Drive · Alumni Cell KJSCE</span>
            <span className="mobile-schedule-pill">03–08 Feb · KJSCE</span>
          </div>
          <h1>Candidate Registration</h1>
          <div className="mobile-selected-strip">
            <span className="mobile-strip-label">Selected: {displayPassName}</span>
            <span className="mobile-strip-price">₹{calculatedTotal}.00</span>
          </div>
        </header>

        {/* Left Column: Event Context & Live Order Summary (desktop sidebar; below form on mobile/tablet) */}
        <aside className="contact-left">
          <div className="contact-header">
            <span className="contact-eyebrow">✦ Official Drive · Alumni Cell KJSCE</span>
            <h1>Candidate Registration</h1>
            <p className="contact-lead">
              Prepare for real campus placements with seasoned alumni mentors from Google,
              Morgan Stanley, J.P. Morgan, and Microsoft. Verified registration with instant pass issuance.
            </p>
          </div>

          <div className="editorial-pillars">
            <div className="pillar-item">
              <span className="pillar-num">01</span>
              <div>
                <h4>Direct Alumni Mentorship</h4>
                <p>Personalized 1-on-1 feedback on resume, system design, and communication.</p>
              </div>
            </div>
            <div className="pillar-item">
              <span className="pillar-num">02</span>
              <div>
                <h4>Timed Exam Simulation</h4>
                <p>Replicate actual placement test patterns under strict timed lab conditions.</p>
              </div>
            </div>
            <div className="pillar-item">
              <span className="pillar-num">03</span>
              <div>
                <h4>GD &amp; PI Grilling</h4>
                <p>Group discussions and multi-round interviews with detailed candidate scorecards.</p>
              </div>
            </div>
          </div>

          {/* Live Order Pass Summary Card */}
          <div className="live-summary-card">
            <div className="summary-card-header">
              <span className="summary-card-eyebrow">Pass Breakdown</span>
              <span className="summary-card-count">1 Pass</span>
            </div>

            <div className="summary-passes-list">
              <div className="summary-pass-row">
                <div className="summary-pass-title">
                  <span className="summary-dot" />
                  <span>{displayPassName}</span>
                </div>
                <span className="summary-pass-price">₹{calculatedTotal}</span>
              </div>
            </div>

            <div className="summary-total-row">
              <span>Total Payable</span>
              <span className="summary-total-amount">₹{calculatedTotal}.00</span>
            </div>

            <div className="summary-gateway-badge">
              <span className="gateway-dot" />
              <span>Processed securely via Vihaya · Razorpay</span>
            </div>
          </div>

          <div className="contact-info">
            <div className="contact-info-item">
              <span className="info-label">Event Schedule</span>
              <p>03 Feb – 08 Feb 2026 · CCF &amp; Placement Hall</p>
            </div>
            <div className="contact-info-item">
              <span className="info-label">Support &amp; Queries</span>
              <p>
                <a href="mailto:alumni@somaiya.edu">alumni@somaiya.edu</a>
              </p>
            </div>
          </div>
        </aside>

        {/* Right Column: Clean Unified Form */}
        <main className="contact-form-container">
          <div className="form-header">
            <h2>Select Tracks &amp; Register</h2>
            <p>Customize your preparation track and enter your academic details.</p>
          </div>

          {errorMsg && (
            <div className="form-error-banner" role="alert">
              <span className="error-icon">!</span>
              <span>{errorMsg}</span>
            </div>
          )}

          <form className="contact-form" onSubmit={handleSubmit}>
            {/* Step 1: Pass Selection */}
            <div className="form-block">
              <div className="form-block-header">
                <h3>Select Your KickStart Pass</h3>
                <span className="form-block-hint">All passes include Aptitude Test + GD</span>
              </div>

              <div className="tracks-grid">
                {TICKETS.map((t, index) => {
                  const isSelected = selectedTicketId === t.id;
                  const isFeaturedFull = index === TICKETS.length - 1;
                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`track-card ${isSelected ? 'active' : ''} ${isFeaturedFull ? 'track-card-featured' : ''}`}
                    >
                      <div className="track-card-top">
                        <span className="track-badge">{t.badge || 'Pass'}</span>
                        <div className={`track-checkbox-pill ${isSelected ? 'checked' : ''}`}>
                          {isSelected ? '✓ Selected' : 'Select'}
                        </div>
                      </div>

                      <div className="track-card-body">
                        <div className="track-title-group">
                          <h4 className="track-name">{t.name}</h4>
                          <p className="track-tags">{t.tags}</p>
                        </div>
                        <p className="track-desc">{t.desc}</p>
                      </div>

                      <div className="track-card-bottom">
                        <span className="track-price-label">Registration Pass</span>
                        <span className="track-price">₹{t.price}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedTicket?.needsDomainChoice && (
                <div className="form-grid" style={{ marginTop: '1.25rem' }}>
                  <div className="form-group full-width">
                    <label htmlFor="basicDomain">Choose Your 1 Personal Interview Domain</label>
                    <select
                      id="basicDomain"
                      name="basicDomain"
                      value={basicDomain}
                      onChange={(e) => setBasicDomain(e.target.value)}
                      required
                    >
                      <option value="Tech">Technical (Software / DSA / IT)</option>
                      <option value="Core">Core Engineering</option>
                      <option value="Non-Tech">Non-Technical (Consulting / Product / HR)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Academic & Personal Details */}
            <div className="form-block">
              <div className="form-block-header">
                <h3>Candidate Details</h3>
                <span className="form-block-hint">Used for attendance and mentor allocation</span>
              </div>

              <div className="form-grid">
                <div className="form-group full-width">
                  <label htmlFor="fullName">Full Name</label>
                  <input
                    type="text"
                    id="fullName"
                    name="fullName"
                    placeholder="e.g. Atharva Kulkarni"
                    required
                    value={formData.fullName}
                    onChange={handleInputChange}
                    autoComplete="name"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="rollNumber">Roll Number</label>
                  <input
                    type="text"
                    id="rollNumber"
                    name="rollNumber"
                    placeholder="e.g. 16010121045"
                    required
                    value={formData.rollNumber}
                    onChange={handleInputChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="department">Department</label>
                  <select
                    id="department"
                    name="department"
                    required
                    value={formData.department}
                    onChange={handleInputChange}
                  >
                    <option value="ce">Computer Engineering</option>
                    <option value="it">Information Technology</option>
                    <option value="extc">Electronics &amp; Telecommunication</option>
                    <option value="aids">AI &amp; Data Science</option>
                    <option value="aiml">AI &amp; Machine Learning</option>
                    <option value="mech">Mechanical Engineering</option>
                    <option value="civil">Civil Engineering</option>
                    <option value="ra">Robotics &amp; Automation</option>
                    <option value="elex">Electronics Engineering</option>
                    <option value="other">Other Engineering Branch</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="year">Year of Study</label>
                  <select
                    id="year"
                    name="year"
                    required
                    value={formData.year}
                    onChange={handleInputChange}
                  >
                    <option value="fe">First Year (FE)</option>
                    <option value="se">Second Year (SE)</option>
                    <option value="te">Third Year (TE)</option>
                    <option value="be">Final Year (BE)</option>
                    <option value="pg">Post Graduate (PG)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="collegeEmail">Somaiya Email ID</label>
                  <input
                    type="email"
                    id="collegeEmail"
                    name="collegeEmail"
                    placeholder="student@somaiya.edu"
                    required
                    value={formData.collegeEmail}
                    onChange={handleInputChange}
                    autoComplete="email"
                  />
                </div>

                <div className="form-group full-width">
                  <label htmlFor="phone">Contact Number (WhatsApp)</label>
                  <input
                    type="tel"
                    id="phone"
                    name="phone"
                    placeholder="+91 98765 43210"
                    required
                    value={formData.phone}
                    onChange={handleInputChange}
                    autoComplete="tel"
                  />
                </div>
              </div>
            </div>

            {/* Step 3: Preparation & Resume */}
            <div className="form-block">
              <div className="form-block-header">
                <h3>Preparation Profile</h3>
                <span className="form-block-hint">Helps mentors tailor your mock session</span>
              </div>

              <div className="form-grid">
                <div className="form-group full-width">
                  <label htmlFor="resume">Resume (PDF or DOC)</label>
                  <div className="file-dropzone">
                    <input
                      type="file"
                      id="resume"
                      name="resume"
                      accept=".pdf,.doc,.docx"
                      onChange={handleFileChange}
                      className="file-native-input"
                    />
                    <div className="file-dropzone-inner">
                      <span className="dropzone-icon">📄</span>
                      <div className="dropzone-text">
                        <span className="dropzone-title">Click to upload or drag resume</span>
                        <span className="dropzone-sub">Supported formats: PDF, DOC, DOCX up to 10MB</span>
                      </div>
                    </div>
                  </div>

                  {resumeName && (
                    <div className="resume-tag">
                      <span className="resume-tag-name">✓ {resumeName}</span>
                      <button
                        type="button"
                        onClick={removeResume}
                        className="resume-remove-btn"
                        title="Remove file"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                <div className="form-group full-width">
                  <label htmlFor="whyKickstart">
                    Target Domains &amp; Focus Areas <span className="label-optional">(Optional)</span>
                  </label>
                  <textarea
                    id="whyKickstart"
                    name="whyKickstart"
                    placeholder="e.g. Targeting Software Engineer roles at FinTech firms; want mentors to focus on Graph algorithms, System Design fundamentals, and core behavioral questions."
                    rows={3}
                    value={formData.whyKickstart}
                    onChange={handleInputChange}
                  />
                </div>
              </div>
            </div>

            {/* Step 4: Terms & Proceed */}
            <div className="form-checkout-footer">
              <div className="mobile-inline-summary">
                <div>
                  <span className="mobile-summary-label">Selected Pass</span>
                  <p className="mobile-summary-name">{displayPassName}</p>
                </div>
                <span className="mobile-summary-total">₹{calculatedTotal}.00</span>
              </div>

              <label className="checkbox-container" htmlFor="terms">
                <input
                  type="checkbox"
                  id="terms"
                  name="terms"
                  required
                  checked={formData.terms}
                  onChange={handleInputChange}
                />
                <span className="checkbox-text">
                  I confirm that all candidate details are accurate and agree to proceed to payment to complete my pass registration.
                </span>
              </label>

              <button
                type="submit"
                className="checkout-submit-btn"
                disabled={submitting}
              >
                {submitting ? (
                  <span>{statusLabel || 'Opening Razorpay Checkout...'}</span>
                ) : (
                  <span>Proceed to Payment · ₹{calculatedTotal}.00 →</span>
                )}
              </button>

              <p className="checkout-security-note">
                ✦ Official Alumni Cell verification · Passes emailed immediately upon payment completion
              </p>
            </div>
          </form>
        </main>
      </section>
    </div>
  );
}
