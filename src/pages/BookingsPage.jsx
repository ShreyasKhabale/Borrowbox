import { useMemo, useState } from 'react';
import BookingActionDialog from '../components/BookingActionDialog';
import Icon from '../components/Icons';
import { productById } from '../data/products';
import { useApp } from '../context/AppContext';
import {
  bookingStatus,
  canTransitionStatus,
  formatDate,
  formatDateTime,
  money,
  normalizeBookingItems,
  rentalDays,
  statusSlug,
} from '../lib/utils';

const TABS = ['Upcoming', 'Active', 'Completed', 'Cancelled'];

function matchesTab(status, tab) {
  if (tab === 'Upcoming') {
    return (
      status === 'Requested' ||
      status === 'Confirmed' ||
      status === 'Ready for Pickup'
    );
  }
  if (tab === 'Active') {
    return status === 'Active';
  }
  if (tab === 'Completed') {
    return status === 'Returned';
  }
  if (tab === 'Cancelled') {
    return status === 'Cancelled';
  }
  return false;
}

function getDisplayDuration(booking, items) {
  if (items.length === 1) {
    return items[0].duration;
  }
  if (booking.startDate && booking.endDate) {
    return rentalDays(booking.startDate, booking.endDate);
  }
  return items[0]?.duration || 1;
}

export default function BookingsPage() {
  const { bookings, cancelBooking, completeBooking } = useApp();
  const [tab, setTab] = useState('Upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const [actionFeedback, setActionFeedback] = useState(null);

  const enriched = useMemo(
    () =>
      bookings.map((booking) => {
        const status = bookingStatus(booking);
        const items = normalizeBookingItems(booking, productById);
        const ref = booking.bookingId || booking.id;
        return {
          ...booking,
          ref,
          status,
          items,
          product: productById[booking.productId],
        };
      }),
    [bookings]
  );

  const counts = useMemo(
    () =>
      TABS.reduce((acc, name) => {
        acc[name] = enriched.filter((booking) =>
          matchesTab(booking.status, name)
        ).length;
        return acc;
      }, {}),
    [enriched]
  );

  const trimmedSearch = searchQuery.trim();
  const normalizedSearch = trimmedSearch.toUpperCase();
  const isSearching = normalizedSearch.length > 0;

  const visible = useMemo(() => {
    const base = isSearching
      ? enriched.filter((booking) =>
          String(booking.ref || '')
            .trim()
            .toUpperCase()
            .includes(normalizedSearch)
        )
      : enriched.filter((booking) => matchesTab(booking.status, tab));

    return [...base].sort((a, b) => {
      if (!isSearching && tab === 'Completed') {
        return (
          (b.returnedAt || b.endDate || '').localeCompare(
            a.returnedAt || a.endDate || ''
          ) || (b.createdAtISO || '').localeCompare(a.createdAtISO || '')
        );
      }
      if (!isSearching && tab === 'Cancelled') {
        return (
          (b.cancelledAt || b.updatedAt || '').localeCompare(
            a.cancelledAt || a.updatedAt || ''
          ) || (b.createdAtISO || '').localeCompare(a.createdAtISO || '')
        );
      }
      return (
        (b.createdAtISO || '').localeCompare(a.createdAtISO || '') ||
        String(a.startDate || '').localeCompare(String(b.startDate || ''))
      );
    });
  }, [enriched, isSearching, normalizedSearch, tab]);

  function handleConfirmAction(reason) {
    if (!pendingAction) return;
    const { action, booking } = pendingAction;
    const ref = booking.ref || booking.bookingId || booking.id;
    const result =
      action === 'cancel'
        ? cancelBooking(ref, reason)
        : completeBooking(ref);

    setPendingAction(null);

    if (result.ok) {
      setActionFeedback({
        type: 'success',
        text:
          action === 'cancel'
            ? `Booking ${ref} was marked as Cancelled locally in this browser.`
            : `Booking ${ref} was marked as Returned locally and moved to Completed (not independently verified by the BorrowBox team).`,
      });
    } else {
      setActionFeedback({
        type: 'error',
        text: result.error || 'Unable to update booking status.',
      });
    }
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="section-kicker">
              <a href="#/">Home</a> / My bookings
            </span>
            <h1>My Bookings</h1>
            <p className="page-sub">
              {bookings.length} saved {bookings.length === 1 ? 'record' : 'records'} in
              this browser · {counts.Active} active · {counts.Upcoming} upcoming
            </p>
          </div>
          <a className="btn btn--primary" href="#/browse">
            Rent something new
          </a>
        </div>

        <section className="booking-search-panel" aria-label="Search bookings by reference">
          <div className="booking-search-row">
            <label className="booking-search-field">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search by booking reference (e.g. BB-20261214-A8K42P)"
                aria-label="Booking reference"
              />
            </label>
            {isSearching && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setSearchQuery('')}
              >
                Clear search
              </button>
            )}
          </div>
          <p className="booking-search-note">
            <Icon name="info" size={14} />
            <span>
              Reference search checks booking records saved in this browser&apos;s
              local storage only (no centralized booking database).
            </span>
          </p>
        </section>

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

        {!isSearching ? (
          <div className="tabs" role="tablist" aria-label="Booking status filter">
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={tab === name}
                className={`tab ${tab === name ? 'is-active' : ''}`}
                onClick={() => setTab(name)}
              >
                {name}
                <span className="tab-count">{counts[name]}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="search-results-banner">
            <strong>
              Search results for &ldquo;{trimmedSearch}&rdquo; ({visible.length})
            </strong>
            <span className="muted-sm">Showing matches across all statuses</span>
          </div>
        )}

        {visible.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">
              <Icon name={isSearching ? 'search' : 'package'} size={26} />
            </span>
            <h2>
              {isSearching
                ? 'No matching booking found'
                : `No ${tab.toLowerCase()} bookings`}
            </h2>
            <p>
              {isSearching
                ? "No matching booking was found in this browser's saved booking history."
                : tab === 'Upcoming'
                  ? 'Submit a rental request and it will appear here with its booking reference and progress timeline.'
                  : tab === 'Active'
                    ? 'Nothing is currently out on rent in this browser.'
                    : tab === 'Completed'
                      ? 'Returned rentals will appear here once completed.'
                      : 'Cancelled rental requests saved in this browser will appear here.'}
            </p>
            {isSearching ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setSearchQuery('')}
              >
                Clear search
              </button>
            ) : (
              <a className="btn btn--primary" href="#/browse">
                Browse items
              </a>
            )}
          </div>
        ) : (
          <div className="booking-list">
            {visible.map((booking) => {
              const items = booking.items;
              const firstItem = items[0];
              const thumbSrc =
                firstItem?.image ||
                productById[firstItem?.productId]?.image ||
                booking.product?.image;
              const thumbAlt = firstItem?.name || 'Rental item';
              const totalUnits = items.reduce(
                (sum, item) => sum + (item.quantity || 1),
                0
              );
              const heading =
                items.length === 1
                  ? `${items[0].name}${items[0].quantity > 1 ? ` × ${items[0].quantity}` : ''}`
                  : `${items.length} products (${totalUnits} units)`;

              const totalRental = Number(booking.totalRental ?? booking.rental ?? 0);
              const totalDeposit = Number(booking.totalDeposit ?? booking.deposit ?? 0);
              const totalPayable = Number(
                booking.totalPayable ?? booking.total ?? totalRental + totalDeposit
              );
              const durationDays = getDisplayDuration(booking, items);
              const canCancel = canTransitionStatus(booking.status, 'Cancelled');
              const canReturn = canTransitionStatus(booking.status, 'Returned');

              return (
                <article className="booking-card" key={booking.ref}>
                  {thumbSrc ? (
                    <img
                      className="booking-thumb"
                      src={thumbSrc}
                      alt={thumbAlt}
                    />
                  ) : (
                    <span className="booking-thumb booking-thumb--fallback">
                      <Icon name="package" size={28} />
                    </span>
                  )}

                  <div className="booking-card-main">
                    <div className="booking-card-top">
                      <div>
                        <span className="product-cat">
                          Ref {booking.ref} · {items.length}{' '}
                          {items.length === 1 ? 'product' : 'products'} ·{' '}
                          {durationDays} {durationDays === 1 ? 'day' : 'days'}
                        </span>
                        <h3>
                          <a href={`#/bookings/${encodeURIComponent(booking.ref)}`}>
                            {heading}
                          </a>
                        </h3>
                      </div>
                      <span
                        className={`status status--${statusSlug(booking.status)}`}
                      >
                        <span className="status-dot" />
                        {booking.status}
                      </span>
                    </div>

                    <ul className="booking-items-mini">
                      {items.map((item) => (
                        <li key={`${item.productId}-${item.startDate}`}>
                          <span>
                            <strong>
                              {item.name} × {item.quantity}
                            </strong>
                            {' · '}
                            {formatDate(item.startDate)} →{' '}
                            {formatDate(item.endDate)} ({item.duration}{' '}
                            {item.duration === 1 ? 'day' : 'days'})
                          </span>
                          <span>{money(item.rentalAmount)}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="booking-facts">
                      <span>
                        <Icon name="user" size={15} />
                        {booking.renterDetails?.name || booking.renter || 'Renter'}
                        {booking.renterDetails?.phone
                          ? ` · ${booking.renterDetails.phone}`
                          : ''}
                      </span>
                      <span>
                        <Icon name="pin" size={15} />
                        {booking.pickup || 'BorrowBox Hub · Gate 2'}
                      </span>
                      {booking.notificationStatus && (
                        <span
                          className={`booking-email-tag is-${booking.notificationStatus}`}
                        >
                          <Icon name="mail" size={14} />
                          {booking.notificationStatus === 'sent' &&
                            `Email accepted${booking.notificationSentAt ? ` (${formatDateTime(booking.notificationSentAt)})` : ''}`}
                          {booking.notificationStatus === 'pending' &&
                            'Sending email notification…'}
                          {booking.notificationStatus === 'failed' &&
                            'Email notification failed'}
                          {booking.notificationStatus === 'not_configured' &&
                            'Email not configured'}
                        </span>
                      )}
                    </div>

                    <div className="booking-card-foot">
                      <div className="booking-amount">
                        <strong>{money(totalPayable)}</strong>
                        <span>
                          Rental {money(totalRental)} + {money(totalDeposit)}{' '}
                          refundable deposit
                        </span>
                      </div>

                      <div className="booking-actions">
                        <a
                          className="btn btn--soft btn--sm"
                          href={`#/bookings/${encodeURIComponent(booking.ref)}`}
                        >
                          View Details <Icon name="arrowRight" size={14} />
                        </a>
                        {canCancel && (
                          <button
                            type="button"
                            className="btn btn--danger-outline btn--sm"
                            onClick={() =>
                              setPendingAction({ action: 'cancel', booking })
                            }
                          >
                            Cancel Request
                          </button>
                        )}
                        {canReturn && (
                          <button
                            type="button"
                            className="btn btn--primary btn--sm"
                            onClick={() =>
                              setPendingAction({ action: 'return', booking })
                            }
                          >
                            Mark as Returned
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <BookingActionDialog
        action={pendingAction?.action}
        booking={pendingAction?.booking}
        onCancel={() => setPendingAction(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
