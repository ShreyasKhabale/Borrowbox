import { useMemo, useRef, useState } from 'react';
import BookingActionDialog from '../components/BookingActionDialog';
import BookingTimeline from '../components/BookingTimeline';
import Icon from '../components/Icons';
import { useApp } from '../context/AppContext';
import { productById } from '../data/products';
import {
  EMAIL_NOTIFICATION_STATUS,
  sendBorrowBoxNotification,
} from '../lib/emailjs';
import {
  bookingStatus,
  canTransitionStatus,
  formatDate,
  formatDateTime,
  money,
  normalizeBookingItems,
  statusSlug,
} from '../lib/utils';

export default function BookingDetailPage({
  bookingId,
  envOverride,
  emailSender,
}) {
  const {
    bookings,
    cancelBooking,
    completeBooking,
    updateBookingNotification,
    notify,
  } = useApp();

  const [pendingAction, setPendingAction] = useState(null);
  const [actionFeedback, setActionFeedback] = useState(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [isRetryingEmail, setIsRetryingEmail] = useState(false);
  const retryingRef = useRef(false);

  const booking = useMemo(() => {
    const normalized = String(bookingId || '').trim().toUpperCase();
    return bookings.find((entry) => {
      const ref = String(entry.bookingId || entry.id || '').trim().toUpperCase();
      return ref === normalized;
    });
  }, [bookings, bookingId]);

  if (!booking) {
    return (
      <div className="page container">
        <a className="back-link" href="#/bookings">
          <Icon name="arrowLeft" size={16} /> Back to My Bookings
        </a>
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="search" size={26} />
          </span>
          <h2>Booking not found in this browser</h2>
          <p>
            No matching booking was found in this browser&apos;s saved booking
            history. BorrowBox stores bookings locally per browser without a
            centralized database.
          </p>
          <a className="btn btn--primary" href="#/bookings">
            Back to My Bookings
          </a>
        </div>
      </div>
    );
  }

  const ref = booking.bookingId || booking.id;
  const currentStatus = bookingStatus(booking);
  const items = normalizeBookingItems(booking, productById);
  const totalRental = Number(booking.totalRental ?? booking.rental ?? 0);
  const totalDeposit = Number(booking.totalDeposit ?? booking.deposit ?? 0);
  const totalPayable = Number(
    booking.totalPayable ?? booking.total ?? totalRental + totalDeposit
  );
  const canCancel = canTransitionStatus(currentStatus, 'Cancelled');
  const canReturn = canTransitionStatus(currentStatus, 'Returned');
  const notifStatus = booking.notificationStatus;
  const isLegacyRecord = !Array.isArray(booking.items) && !booking.statusHistory;

  async function handleCopyRef() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ref);
      }
      setCopiedRef(true);
      notify(`Copied booking reference ${ref}`);
      window.setTimeout(() => setCopiedRef(false), 2400);
    } catch {
      notify(`Booking reference: ${ref}`);
    }
  }

  function handleConfirmDialog(reason) {
    if (!pendingAction) return;
    const result =
      pendingAction === 'cancel'
        ? cancelBooking(ref, reason)
        : completeBooking(ref);
    setPendingAction(null);

    if (result.ok) {
      setActionFeedback({
        type: 'success',
        text:
          pendingAction === 'cancel'
            ? `Booking ${ref} was marked as Cancelled locally in this browser.`
            : `Booking ${ref} was marked as Returned locally (subject to BorrowBox team inspection).`,
      });
    } else {
      setActionFeedback({
        type: 'error',
        text: result.error || 'Could not update booking status.',
      });
    }
  }

  async function handleRetryEmail() {
    if (retryingRef.current || isRetryingEmail) return;
    retryingRef.current = true;
    setIsRetryingEmail(true);

    updateBookingNotification(ref, {
      notificationStatus: EMAIL_NOTIFICATION_STATUS.PENDING,
      notificationError: null,
    });

    try {
      const emailResult = await sendBorrowBoxNotification(booking, {
        env: envOverride,
        sendFn: emailSender,
      });

      if (emailResult.ok) {
        updateBookingNotification(ref, {
          notificationStatus: EMAIL_NOTIFICATION_STATUS.SENT,
          notificationSentAt: emailResult.sentAt,
          notificationError: null,
        });
        setActionFeedback({
          type: 'success',
          text: `Email notification request accepted by EmailJS for ${ref}.`,
        });
        notify(`Email notification request accepted for ${ref}`);
      } else {
        updateBookingNotification(ref, {
          notificationStatus:
            emailResult.status || EMAIL_NOTIFICATION_STATUS.FAILED,
          notificationSentAt: null,
          notificationError:
            emailResult.error ||
            'Unable to send notification request through EmailJS.',
        });
        setActionFeedback({
          type: 'error',
          text:
            emailResult.error ||
            'Email notification retry failed. Booking record remains preserved.',
        });
        notify(emailResult.error || 'Email notification retry failed.');
      }
    } finally {
      retryingRef.current = false;
      setIsRetryingEmail(false);
    }
  }

  return (
    <div className="page">
      <div className="container">
        <a className="back-link" href="#/bookings">
          <Icon name="arrowLeft" size={16} /> Back to My Bookings
        </a>

        <div className="page-head booking-detail-head">
          <div>
            <span className="section-kicker">
              <a href="#/bookings">My bookings</a> / {ref}
            </span>
            <div className="booking-detail-title-row">
              <h1>Booking {ref}</h1>
              <span className={`status status--${statusSlug(currentStatus)}`}>
                <span className="status-dot" />
                {currentStatus}
              </span>
            </div>
            <p className="page-sub">
              Submitted{' '}
              {formatDateTime(booking.createdAtISO || booking.createdAt)} ·{' '}
              {items.length} {items.length === 1 ? 'product' : 'products'} ·
              Saved locally in this browser
            </p>
          </div>

          <div className="booking-detail-head-actions">
            <button
              type="button"
              className="btn btn--soft btn--sm"
              onClick={handleCopyRef}
            >
              <Icon name={copiedRef ? 'check' : 'copy'} size={15} />
              {copiedRef ? 'Copied' : 'Copy reference'}
            </button>
            {canCancel && (
              <button
                type="button"
                className="btn btn--danger-outline btn--sm"
                onClick={() => setPendingAction('cancel')}
              >
                <Icon name="close" size={15} />
                Cancel Booking
              </button>
            )}
            {canReturn && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => setPendingAction('return')}
              >
                <Icon name="refresh" size={15} />
                Mark as Returned
              </button>
            )}
          </div>
        </div>

        <div className="local-storage-banner">
          <Icon name="info" size={16} />
          <span>
            Status records and updates are saved locally in this browser&apos;s
            storage and do not sync across separate devices.
            {isLegacyRecord &&
              ' This is a legacy prototype booking record displayed with safe compatibility defaults.'}
          </span>
        </div>

        {actionFeedback && (
          <div
            className={`action-feedback is-${actionFeedback.type}`}
            role={actionFeedback.type === 'error' ? 'alert' : 'status'}
          >
            <Icon
              name={actionFeedback.type === 'error' ? 'alertTriangle' : 'check'}
              size={16}
            />
            <span>{actionFeedback.text}</span>
          </div>
        )}

        <div className="booking-layout">
          <div className="booking-main">
            <section className="panel">
              <BookingTimeline booking={booking} />
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Requested products ({items.length})</h2>
                <span className="muted-sm">
                  {items.reduce((sum, item) => sum + item.quantity, 0)} total units
                </span>
              </div>

              <div className="checkout-items-list">
                {items.map((item) => {
                  const catalogMatch = productById[item.productId];
                  return (
                    <div
                      className="checkout-item-card"
                      key={`${item.productId}-${item.startDate}`}
                    >
                      <div className="booking-item">
                        {item.image ? (
                          <img src={item.image} alt={item.name} />
                        ) : (
                          <span className="booking-item-fallback">
                            <Icon name="package" size={22} />
                          </span>
                        )}
                        <div className="booking-item-info">
                          <strong>
                            {catalogMatch ? (
                              <a href={`#/product/${catalogMatch.id}`}>
                                {item.name}
                              </a>
                            ) : (
                              item.name
                            )}{' '}
                            × {item.quantity}
                          </strong>
                          <span className="muted-sm">
                            {formatDate(item.startDate)} → {formatDate(item.endDate)}{' '}
                            · {item.duration} {item.duration === 1 ? 'day' : 'days'}
                          </span>
                          <span className="muted-sm">
                            Daily rate: {money(item.dailyPrice)}/day per unit
                          </span>
                        </div>
                        <div className="checkout-item-amounts">
                          <strong>{money(item.rentalAmount)}</strong>
                          <span>rental charge</span>
                          <span className="checkout-item-dep">
                            +{money(item.depositAmount)} refundable deposit
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Customer &amp; pickup details</h2>
              </div>

              <div className="confirm-details-grid">
                <div>
                  <span>Customer name</span>
                  <strong>
                    {booking.renterDetails?.name || booking.renter || 'Not recorded'}
                  </strong>
                </div>
                <div>
                  <span>Email address</span>
                  <strong>
                    {booking.renterDetails?.email || 'Not recorded (legacy record)'}
                  </strong>
                </div>
                <div>
                  <span>Mobile number</span>
                  <strong>
                    {booking.renterDetails?.phone || 'Not recorded (legacy record)'}
                  </strong>
                </div>
                <div>
                  <span>College / organization</span>
                  <strong>
                    {booking.renterDetails?.organization || 'Not provided'}
                  </strong>
                </div>
                <div className="is-full">
                  <span>Hostel / pickup address</span>
                  <strong>
                    {booking.renterDetails?.address || booking.pickup || 'Not recorded'}
                  </strong>
                </div>
                <div>
                  <span>Pickup preference</span>
                  <strong>
                    {booking.pickupPreference || booking.pickup || 'BorrowBox Hub'}
                  </strong>
                </div>
                <div>
                  <span>Additional notes</span>
                  <strong>{booking.notes || 'None'}</strong>
                </div>
              </div>
            </section>
          </div>

          <aside className="bill-card">
            <h2>Payment &amp; notification</h2>

            <dl className="bill-list">
              <div>
                <dt>Total rental charges</dt>
                <dd>{money(totalRental)}</dd>
              </div>
              <div>
                <dt>Refundable security deposit</dt>
                <dd>{money(totalDeposit)}</dd>
              </div>
              <div className="bill-total">
                <dt>Estimated amount payable</dt>
                <dd>{money(totalPayable)}</dd>
              </div>
            </dl>

            <p className="inline-note">
              <Icon name="shield" size={14} />
              <span>
                {currentStatus === 'Returned'
                  ? 'Marked as returned locally. Refundable security deposit return is subject to BorrowBox team inspection.'
                  : currentStatus === 'Cancelled'
                    ? 'This request was cancelled locally before pickup.'
                    : 'No online payment collected. Settlement and deposit inspection happen in person.'}
              </span>
            </p>

            <div className="detail-notif-card">
              <h3>Email notification status</h3>
              {!notifStatus ? (
                <p className="muted-sm">
                  No EmailJS record stored for this legacy booking.
                </p>
              ) : (
                <div
                  className={`email-status-box email-status-box--${notifStatus}`}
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
                        size={17}
                      />
                    </span>
                    <div>
                      <strong>
                        {notifStatus === EMAIL_NOTIFICATION_STATUS.SENT &&
                          'Notification request accepted'}
                        {notifStatus === EMAIL_NOTIFICATION_STATUS.PENDING &&
                          'Sending email notification…'}
                        {notifStatus === EMAIL_NOTIFICATION_STATUS.FAILED &&
                          'Email notification failed'}
                        {notifStatus === EMAIL_NOTIFICATION_STATUS.NOT_CONFIGURED &&
                          'Email notifications not configured'}
                      </strong>
                      {booking.notificationSentAt && (
                        <p>
                          Accepted at {formatDateTime(booking.notificationSentAt)}.
                          EmailJS acceptance confirms request submission, not
                          guaranteed inbox delivery.
                        </p>
                      )}
                      {notifStatus === EMAIL_NOTIFICATION_STATUS.FAILED && (
                        <p>
                          {booking.notificationError ||
                            'EmailJS request failed. Booking remains saved locally.'}
                        </p>
                      )}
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
                        Retries email only — keeps booking {ref}.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="detail-sidebar-actions">
              {canCancel && (
                <button
                  type="button"
                  className="btn btn--danger-outline btn--block"
                  onClick={() => setPendingAction('cancel')}
                >
                  <Icon name="close" size={15} />
                  Cancel Booking
                </button>
              )}
              {canReturn && (
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  onClick={() => setPendingAction('return')}
                >
                  <Icon name="refresh" size={15} />
                  Mark as Returned
                </button>
              )}
              <a className="btn btn--ghost btn--block" href="#/bookings">
                Back to My Bookings
              </a>
            </div>
          </aside>
        </div>
      </div>

      <BookingActionDialog
        action={pendingAction}
        booking={booking}
        onCancel={() => setPendingAction(null)}
        onConfirm={handleConfirmDialog}
      />
    </div>
  );
}
