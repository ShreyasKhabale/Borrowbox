import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons';
import Stars from '../components/Stars';
import { categoryById, productById } from '../data/products';
import { useApp } from '../context/AppContext';
import {
  EMAIL_NOTIFICATION_STATUS,
  sendBorrowBoxNotification,
  validateEmailConfig,
} from '../lib/emailjs';
import {
  addDaysISO,
  computeCartTotals,
  formatDate,
  money,
  parseDate,
  todayISO,
  validateCustomerDetails,
} from '../lib/utils';
import { useRoute } from '../lib/router';

const PICKUP_OPTIONS = [
  'Campus Hub Pickup (Gate 2)',
  'Hostel Gate Handover',
  'Flexible — Discuss on Call',
];

function formatSentTime(isoTimestamp) {
  if (!isoTimestamp) return '';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function BookingPage({
  id,
  mode = id ? 'direct' : 'cart',
  envOverride,
  emailSender,
}) {
  const isDirect = mode === 'direct' && Boolean(id);
  const product = isDirect ? productById[id] : null;
  const { query } = useRoute();
  const {
    user,
    location,
    cart,
    submitRentalRequest,
    updateBookingNotification,
    notify,
  } = useApp();
  const today = todayISO();

  const emailConfig = useMemo(
    () => validateEmailConfig(envOverride),
    [envOverride]
  );

  const initialStart =
    query.start && parseDate(query.start) && query.start >= today ? query.start : today;
  const initialEnd =
    query.end && parseDate(query.end) && query.end >= initialStart
      ? query.end
      : addDaysISO(initialStart, 2);
  const initialQty = product
    ? Math.max(1, Math.min(product.stock || 1, Math.floor(Number(query.qty) || 1)))
    : 1;

  const [directStart, setDirectStart] = useState(initialStart);
  const [directEnd, setDirectEnd] = useState(initialEnd);
  const [directQty, setDirectQty] = useState(initialQty);

  const [customer, setCustomer] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: '',
    organization: '',
    address: '',
    pickupPreference: PICKUP_OPTIONS[0],
    notes: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingEmail, setIsRetryingEmail] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const submittingRef = useRef(false);
  const retryingRef = useRef(false);

  useEffect(() => {
    setFieldErrors({});
    setFormError('');
    setConfirmed(null);
  }, [id, mode]);

  const checkoutItems = useMemo(() => {
    if (isDirect) {
      if (!product) return [];
      return [
        {
          productId: product.id,
          quantity: directQty,
          startDate: directStart,
          endDate: directEnd,
        },
      ];
    }
    return cart;
  }, [isDirect, product, directQty, directStart, directEnd, cart]);

  const summary = useMemo(
    () => computeCartTotals(checkoutItems, productById),
    [checkoutItems]
  );

  function updateField(field, value) {
    setCustomer((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (formError) setFormError('');
  }

  function validateItems() {
    if (checkoutItems.length === 0) {
      return 'Your cart is empty. Add at least one item before checking out.';
    }
    for (const item of checkoutItems) {
      const itemProduct = productById[item.productId];
      if (!itemProduct || !itemProduct.available || itemProduct.stock < 1) {
        return `${itemProduct?.name || 'One selected item'} is currently unavailable.`;
      }
      if (item.quantity < 1 || item.quantity > itemProduct.stock) {
        return `Requested quantity for ${itemProduct.name} exceeds sample stock (${itemProduct.stock}).`;
      }
      if (!parseDate(item.startDate) || item.startDate < today) {
        return `Pickup date for ${itemProduct.name} cannot be in the past.`;
      }
      if (!parseDate(item.endDate) || item.endDate < item.startDate) {
        return `Return date for ${itemProduct.name} must be on or after the pickup date.`;
      }
    }
    return '';
  }

  async function dispatchNotification(booking) {
    const ref = booking.bookingId || booking.id;
    const emailResult = await sendBorrowBoxNotification(booking, {
      env: envOverride,
      sendFn: emailSender,
    });

    const patch = emailResult.ok
      ? {
          notificationStatus: EMAIL_NOTIFICATION_STATUS.SENT,
          notificationSentAt: emailResult.sentAt,
          notificationError: null,
        }
      : {
          notificationStatus:
            emailResult.status || EMAIL_NOTIFICATION_STATUS.FAILED,
          notificationSentAt: null,
          notificationError:
            emailResult.error ||
            'Unable to send notification request through EmailJS.',
        };

    updateBookingNotification(ref, patch);
    setConfirmed((current) => {
      if (!current) return current;
      const currentRef = current.bookingId || current.id;
      if (currentRef !== ref) return current;
      return { ...current, ...patch };
    });

    if (emailResult.ok) {
      notify(`Email notification request accepted for ${ref}`);
    } else {
      notify(patch.notificationError);
    }

    return emailResult;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || isSubmitting) return;

    // 1. Validate customer details
    const customerErrors = validateCustomerDetails(customer);
    setFieldErrors(customerErrors);

    // 2. Validate products, quantities & rental dates
    const itemValidationError = validateItems();

    if (itemValidationError) {
      setFormError(itemValidationError);
      return;
    }
    if (Object.keys(customerErrors).length > 0) {
      setFormError('Please fill in all required customer and pickup details.');
      return;
    }

    // 3. Totals are kept synchronized in `summary` & recalculated inside submitRentalRequest().
    // 4. Verify EmailJS configuration is available before submission (preserve cart if missing).
    if (!emailConfig.configured) {
      setFormError(
        'Email notification configuration is missing. Your cart items are preserved safely until EmailJS environment variables are configured.'
      );
      return;
    }

    setFormError('');
    submittingRef.current = true;
    setIsSubmitting(true);

    // 5, 6, 7: Save booking locally, generate unique reference, clear cart only after persistence
    const result = submitRentalRequest({
      items: checkoutItems,
      customer,
      clearCartOnSuccess: !isDirect,
      initialNotificationStatus: EMAIL_NOTIFICATION_STATUS.PENDING,
    });

    if (!result.ok) {
      submittingRef.current = false;
      setIsSubmitting(false);
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      setFormError(result.error || 'Could not submit rental request.');
      return;
    }

    // 11. Display confirmation screen immediately while notification dispatches
    const savedBooking = result.booking;
    setConfirmed(savedBooking);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      // 8, 9, 10: Trigger EmailJS team template (auto-reply sends customer ack) & update status
      await dispatchNotification(savedBooking);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleRetryEmail() {
    if (!confirmed || retryingRef.current || isRetryingEmail) return;
    const ref = confirmed.bookingId || confirmed.id;

    retryingRef.current = true;
    setIsRetryingEmail(true);

    const pendingPatch = {
      notificationStatus: EMAIL_NOTIFICATION_STATUS.PENDING,
      notificationError: null,
    };
    updateBookingNotification(ref, pendingPatch);
    setConfirmed((current) =>
      current && (current.bookingId || current.id) === ref
        ? { ...current, ...pendingPatch }
        : current
    );

    try {
      await dispatchNotification(confirmed);
    } finally {
      retryingRef.current = false;
      setIsRetryingEmail(false);
    }
  }

  async function copyBookingRef() {
    const ref = confirmed?.bookingId || confirmed?.id;
    if (!ref) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ref);
      } else {
        const input = document.createElement('textarea');
        input.value = ref;
        input.setAttribute('readonly', '');
        input.style.position = 'absolute';
        input.style.left = '-9999px';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedRef(true);
      notify(`Copied booking reference ${ref}`);
      window.setTimeout(() => setCopiedRef(false), 2400);
    } catch {
      notify(`Booking reference: ${ref}`);
    }
  }

  if (confirmed) {
    const confirmedItems = Array.isArray(confirmed.items) ? confirmed.items : [];
    const totalRental = confirmed.totalRental ?? confirmed.rental ?? 0;
    const totalDeposit = confirmed.totalDeposit ?? confirmed.deposit ?? 0;
    const totalPayable = confirmed.totalPayable ?? confirmed.total ?? 0;
    const ref = confirmed.bookingId || confirmed.id;
    const notifStatus =
      confirmed.notificationStatus || EMAIL_NOTIFICATION_STATUS.PENDING;
    const sentTime = formatSentTime(confirmed.notificationSentAt);

    return (
      <div className="page">
        <div className="container container--narrow">
          <div className="confirm-card">
            <span className="confirm-icon">
              <Icon name="check" size={30} />
            </span>
            <span className="status status--requested">
              <span className="status-dot" />
              Requested / Awaiting Approval
            </span>
            <h1>Your rental request has been submitted successfully!</h1>
            <p className="page-sub">
              Your rental request is saved under reference{' '}
              <strong>{ref}</strong>. No online payment was collected — pickup
              and refundable deposit details are settled at handover.
            </p>

            <div className="confirm-code">
              <div>
                <span>Booking reference</span>
                <strong>{ref}</strong>
              </div>
              <button
                type="button"
                className="btn btn--soft btn--sm"
                onClick={copyBookingRef}
              >
                <Icon name={copiedRef ? 'check' : 'copy'} size={15} />
                {copiedRef ? 'Copied' : 'Copy reference'}
              </button>
            </div>

            <div
              className={`email-status-box email-status-box--${notifStatus}`}
              role={notifStatus === 'failed' ? 'alert' : 'status'}
            >
              <div className="email-status-head">
                <span className="email-status-icon">
                  <Icon
                    name={
                      notifStatus === 'failed'
                        ? 'alertTriangle'
                        : notifStatus === 'not_configured'
                          ? 'info'
                          : 'mail'
                    }
                    size={18}
                  />
                </span>
                <div>
                  <strong>
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.PENDING &&
                      'Sending email notification request…'}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.SENT &&
                      `Email notification request accepted${sentTime ? ` (${sentTime})` : ''}`}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.FAILED &&
                      'Email notification request failed'}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.NOT_CONFIGURED &&
                      'Email notifications are not configured'}
                  </strong>
                  <p>
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.PENDING &&
                      'Submitting your request notification to the BorrowBox team and triggering your customer acknowledgement email.'}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.SENT &&
                      `EmailJS accepted the notification request for the BorrowBox team and triggered the linked acknowledgement email to ${confirmed.renterDetails?.email || 'your email address'}. Final inbox delivery depends on mail servers.`}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.FAILED &&
                      `Your booking reference (${ref}) is safely saved, but the EmailJS request failed so the BorrowBox team has not been notified yet. ${confirmed.notificationError || ''}`}
                    {notifStatus === EMAIL_NOTIFICATION_STATUS.NOT_CONFIGURED &&
                      'EmailJS environment variables are missing, so team and customer emails were not sent.'}
                  </p>
                </div>
              </div>

              {notifStatus === EMAIL_NOTIFICATION_STATUS.FAILED && (
                <div className="email-status-actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={handleRetryEmail}
                    disabled={isRetryingEmail}
                  >
                    <Icon name="refresh" size={14} />
                    {isRetryingEmail ? 'Retrying email…' : 'Retry Email'}
                  </button>
                  <span className="email-retry-note">
                    Retries notification only — keeps booking {ref}.
                  </span>
                </div>
              )}
            </div>

            <div className="confirm-details-grid">
              <div>
                <span>Customer name</span>
                <strong>{confirmed.renterDetails?.name || confirmed.renter}</strong>
              </div>
              {confirmed.renterDetails?.email && (
                <div>
                  <span>Email address</span>
                  <strong>{confirmed.renterDetails.email}</strong>
                </div>
              )}
              {confirmed.renterDetails?.phone && (
                <div>
                  <span>Mobile number</span>
                  <strong>{confirmed.renterDetails.phone}</strong>
                </div>
              )}
              {confirmed.renterDetails?.organization && (
                <div>
                  <span>College / organization</span>
                  <strong>{confirmed.renterDetails.organization}</strong>
                </div>
              )}
              {confirmed.renterDetails?.address && (
                <div>
                  <span>Hostel / pickup address</span>
                  <strong>{confirmed.renterDetails.address}</strong>
                </div>
              )}
              <div>
                <span>Pickup preference</span>
                <strong>{confirmed.pickupPreference || confirmed.pickup}</strong>
              </div>
              {confirmed.notes && (
                <div className="is-full">
                  <span>Additional instructions</span>
                  <strong>{confirmed.notes}</strong>
                </div>
              )}
            </div>

            <div className="confirm-items-list">
              {confirmedItems.map((item) => (
                <div className="confirm-item" key={`${item.productId}-${item.startDate}`}>
                  <img src={item.image} alt={item.name} />
                  <div>
                    <strong>
                      {item.name} × {item.quantity}
                    </strong>
                    <span>
                      {formatDate(item.startDate)} → {formatDate(item.endDate)} ·{' '}
                      {item.duration} {item.duration === 1 ? 'day' : 'days'} ·{' '}
                      {money(item.dailyPrice)}/day
                    </span>
                    <span>
                      Rental {money(item.rentalAmount)} + Refundable deposit{' '}
                      {money(item.depositAmount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <dl className="confirm-totals">
              <div>
                <dt>Rental charges</dt>
                <dd>{money(totalRental)}</dd>
              </div>
              <div>
                <dt>Refundable security deposit</dt>
                <dd>{money(totalDeposit)}</dd>
              </div>
              <div className="is-total">
                <dt>Estimated amount payable at pickup</dt>
                <dd>{money(totalPayable)}</dd>
              </div>
            </dl>

            <div className="confirm-actions">
              <a
                className="btn btn--primary"
                href={`#/bookings/${encodeURIComponent(ref)}`}
              >
                Track Booking Details <Icon name="arrowRight" size={16} />
              </a>
              <a className="btn btn--soft" href="#/bookings">
                View My Bookings
              </a>
              <button
                type="button"
                className="btn btn--soft"
                onClick={copyBookingRef}
              >
                <Icon name="copy" size={15} />
                {copiedRef ? 'Reference Copied' : 'Copy Booking Reference'}
              </button>
              <a className="btn btn--ghost" href="#/browse">
                Continue Browsing
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isDirect && !product) {
    return (
      <div className="page container">
        <div className="empty-state">
          <h2>Item not found</h2>
          <p>The requested rental listing could not be found.</p>
          <a className="btn btn--primary" href="#/browse">
            Back to browse
          </a>
        </div>
      </div>
    );
  }

  if (!isDirect && cart.length === 0) {
    return (
      <div className="page container">
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="cart" size={26} />
          </span>
          <h2>Your rental cart is empty</h2>
          <p>
            Add items to your cart first before submitting a multi-item rental
            request.
          </p>
          <div className="confirm-actions">
            <a className="btn btn--primary" href="#/browse">
              Browse items <Icon name="arrowRight" size={16} />
            </a>
            <a className="btn btn--ghost" href="#/cart">
              Back to cart
            </a>
          </div>
        </div>
      </div>
    );
  }

  const directUnavailable = isDirect && (!product.available || product.stock < 1);
  const submitBlockedByConfig = !emailConfig.configured;

  return (
    <div className="page">
      <div className="container">
        <a className="back-link" href={isDirect ? `#/product/${product.id}` : '#/cart'}>
          <Icon name="arrowLeft" size={16} /> {isDirect ? 'Back to item' : 'Back to cart'}
        </a>

        <div className="page-head page-head--compact">
          <div>
            <span className="section-kicker">
              {isDirect ? 'Direct Rental Request' : 'Cart Checkout'}
            </span>
            <h1>Submit rental request</h1>
          </div>
          <div className="stepper">
            <span className="step-item is-done">
              <span className="step-dot">
                <Icon name="check" size={11} />
              </span>
              {isDirect ? 'Item' : 'Cart'}
            </span>
            <span className="step-line" />
            <span className="step-item is-current">
              <span className="step-dot">2</span>
              Details & Review
            </span>
            <span className="step-line" />
            <span className="step-item">
              <span className="step-dot">3</span>
              Reference Issued
            </span>
          </div>
        </div>

        {submitBlockedByConfig && (
          <div className="config-warning" role="alert">
            <span className="config-warning-icon">
              <Icon name="alertTriangle" size={20} />
            </span>
            <div>
              <strong>Email notifications are not configured</strong>
              <p>
                BorrowBox cannot submit rental requests right now because the
                BorrowBox team notification setup is incomplete (missing:{' '}
                <code>{emailConfig.missing.join(', ')}</code>). Your{' '}
                {isDirect ? 'selected item' : 'cart items'} are preserved safely.
              </p>
            </div>
          </div>
        )}

        <form className="booking-layout" onSubmit={handleSubmit} noValidate>
          <div className="booking-main">
            <section className="panel">
              <div className="panel-head">
                <h2>
                  {isDirect
                    ? 'Selected item'
                    : `Requested items (${summary.itemCount} · ${summary.totalUnits} ${summary.totalUnits === 1 ? 'unit' : 'units'})`}
                </h2>
                <a
                  className="link-arrow"
                  href={isDirect ? `#/product/${product.id}` : '#/cart'}
                >
                  {isDirect ? 'Change item' : 'Edit cart'}
                </a>
              </div>

              <div className="checkout-items-list">
                {summary.lines.map((line) => {
                  const itemProduct = line.product;
                  const category = categoryById[itemProduct.categories[0]];
                  return (
                    <div className="checkout-item-card" key={line.productId}>
                      <div className="booking-item">
                        <img src={itemProduct.image} alt={itemProduct.name} />
                        <div className="booking-item-info">
                          <span className="product-cat">{category?.name}</span>
                          <strong>
                            {itemProduct.name} × {line.quantity}
                          </strong>
                          <span className="muted-sm">
                            {formatDate(line.startDate)} → {formatDate(line.endDate)} ·{' '}
                            {line.days} {line.days === 1 ? 'day' : 'days'}
                          </span>
                          <span className="rating-inline">
                            <Stars value={itemProduct.rating} size={12} />{' '}
                            {itemProduct.rating} · {money(itemProduct.price)}/day
                          </span>
                        </div>
                        <div className="checkout-item-amounts">
                          <strong>{money(line.rentalCost)}</strong>
                          <span>rental ({line.quantity} × {line.days}d)</span>
                          <span className="checkout-item-dep">
                            +{money(line.securityDeposit)} deposit
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {isDirect && (
                <div className="direct-adjust-box">
                  <div className="date-fields">
                    <label>
                      <span>Pickup date</span>
                      <input
                        type="date"
                        value={directStart}
                        min={today}
                        onChange={(event) => {
                          setDirectStart(event.target.value);
                          if (event.target.value > directEnd) {
                            setDirectEnd(event.target.value);
                          }
                        }}
                      />
                    </label>
                    <label>
                      <span>Return date</span>
                      <input
                        type="date"
                        value={directEnd}
                        min={directStart}
                        onChange={(event) => setDirectEnd(event.target.value)}
                      />
                    </label>
                  </div>

                  <div className="product-qty-row direct-qty-row">
                    <div>
                      <span className="cart-control-label">Quantity</span>
                      <span className="product-qty-stock">
                        {directUnavailable
                          ? 'Currently unavailable'
                          : `${product.stock} available in sample stock`}
                      </span>
                    </div>
                    <div className="qty-stepper" role="group" aria-label="Quantity">
                      <button
                        type="button"
                        className="qty-btn"
                        disabled={directUnavailable || directQty <= 1}
                        onClick={() => setDirectQty((q) => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                      >
                        <Icon name="minus" size={14} />
                      </button>
                      <span className="qty-value">
                        {directUnavailable ? 0 : directQty}
                      </span>
                      <button
                        type="button"
                        className="qty-btn"
                        disabled={directUnavailable || directQty >= product.stock}
                        onClick={() =>
                          setDirectQty((q) => Math.min(product.stock, q + 1))
                        }
                        aria-label="Increase quantity"
                      >
                        <Icon name="plus" size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Customer & pickup details</h2>
                <span className="muted-sm">* Required fields</span>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Full name *</span>
                  <input
                    type="text"
                    value={customer.name}
                    onChange={(event) => updateField('name', event.target.value)}
                    placeholder="Aarav Sharma"
                    autoComplete="name"
                    required
                  />
                  {fieldErrors.name && (
                    <em className="field-error">{fieldErrors.name}</em>
                  )}
                </label>

                <label className="field">
                  <span>Email address *</span>
                  <input
                    type="email"
                    value={customer.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    placeholder="you@college.edu"
                    autoComplete="email"
                    required
                  />
                  {fieldErrors.email && (
                    <em className="field-error">{fieldErrors.email}</em>
                  )}
                </label>

                <label className="field">
                  <span>Mobile number (India) *</span>
                  <input
                    type="tel"
                    value={customer.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                    placeholder="+91 98765 43210"
                    autoComplete="tel"
                    required
                  />
                  {fieldErrors.phone && (
                    <em className="field-error">{fieldErrors.phone}</em>
                  )}
                </label>

                <label className="field">
                  <span>College / organization (optional)</span>
                  <input
                    type="text"
                    value={customer.organization}
                    onChange={(event) =>
                      updateField('organization', event.target.value)
                    }
                    placeholder="e.g. Christ University / Tech Startup"
                  />
                </label>

                <label className="field field--full">
                  <span>Hostel / building / full address *</span>
                  <input
                    type="text"
                    value={customer.address}
                    onChange={(event) => updateField('address', event.target.value)}
                    placeholder="Block B, Room 304, Koramangala 4th Block"
                    autoComplete="street-address"
                    required
                  />
                  {fieldErrors.address && (
                    <em className="field-error">{fieldErrors.address}</em>
                  )}
                </label>

                <label className="field field--full">
                  <span>Pickup preference *</span>
                  <select
                    value={customer.pickupPreference}
                    onChange={(event) =>
                      updateField('pickupPreference', event.target.value)
                    }
                    required
                  >
                    {PICKUP_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option} ({location.split(',')[0]})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.pickupPreference && (
                    <em className="field-error">
                      {fieldErrors.pickupPreference}
                    </em>
                  )}
                </label>

                <label className="field field--full">
                  <span>Additional instructions (optional)</span>
                  <textarea
                    rows={3}
                    value={customer.notes}
                    onChange={(event) => updateField('notes', event.target.value)}
                    placeholder="Preferred pickup time window, extra cables needed, or gate instructions…"
                  />
                </label>
              </div>

              <p className="inline-note">
                <Icon name="pin" size={14} />
                Neighbourhood hub: {location} · 8 AM – 9 PM.
              </p>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Deposit & pickup policy</h2>
              </div>
              <ul className="policy-list">
                <li>
                  <Icon name="shield" size={16} />
                  <span>
                    Refundable security deposits ({money(summary.totalDeposit)}{' '}
                    total) are collected at pickup and returned within 24 hours
                    after items are inspected on return.
                  </span>
                </li>
                <li>
                  <Icon name="refresh" size={16} />
                  <span>
                    Free cancellation up to 12 hours before pickup. No online
                    payment is collected when submitting this request.
                  </span>
                </li>
                <li>
                  <Icon name="package" size={16} />
                  <span>
                    Please bring a valid college or government ID at handover.
                  </span>
                </li>
              </ul>

              {formError && (
                <p className="form-error" role="alert">
                  <Icon name="info" size={14} /> {formError}
                </p>
              )}
            </section>
          </div>

          <aside className="bill-card">
            <h2>Order summary</h2>

            <div className="cart-summary-items">
              {summary.lines.map((line) => (
                <div className="cart-summary-row" key={line.productId}>
                  <div>
                    <strong>
                      {line.product.name} × {line.quantity}
                    </strong>
                    <span>
                      {money(line.product.price)}/day × {line.days}{' '}
                      {line.days === 1 ? 'day' : 'days'} · Deposit{' '}
                      {money(line.securityDeposit)}
                    </span>
                  </div>
                  <span>{money(line.rentalCost)}</span>
                </div>
              ))}
            </div>

            <dl className="bill-list">
              <div>
                <dt>Total rental charges</dt>
                <dd>{money(summary.totalRental)}</dd>
              </div>
              <div>
                <dt>Total refundable deposit</dt>
                <dd>{money(summary.totalDeposit)}</dd>
              </div>
              <div>
                <dt>Platform fee</dt>
                <dd className="is-free">Free</dd>
              </div>
              <div>
                <dt>Pickup arrangement</dt>
                <dd className="is-free">Free</dd>
              </div>
              <div className="bill-total">
                <dt>Estimated payable at pickup</dt>
                <dd>{money(summary.payableAtPickup)}</dd>
              </div>
            </dl>

            <p className="inline-note">
              <Icon name="info" size={14} />
              <span>
                No online payment required. Submitting sends a team notification
                request and triggers an acknowledgement email to you.
              </span>
            </p>

            <button
              type="submit"
              className="btn btn--primary btn--lg btn--block checkout-submit-btn"
              disabled={isSubmitting || directUnavailable || submitBlockedByConfig}
            >
              {submitBlockedByConfig
                ? 'Email setup required'
                : isSubmitting
                  ? 'Submitting & notifying…'
                  : directUnavailable
                    ? 'Item currently unavailable'
                    : 'Submit Rental Request'}
              {!isSubmitting && !directUnavailable && !submitBlockedByConfig && (
                <Icon name="arrowRight" size={17} />
              )}
            </button>

            <ul className="bill-trust">
              <li>
                <Icon name="check" size={14} /> Unique booking reference issued immediately
              </li>
              <li>
                <Icon name="check" size={14} /> Acknowledgement sent via EmailJS auto-reply
              </li>
              <li>
                <Icon name="check" size={14} /> Zero online payment collected
              </li>
            </ul>
          </aside>
        </form>
      </div>
    </div>
  );
}
