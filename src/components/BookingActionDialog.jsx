import { useEffect, useState } from 'react';
import Icon from './Icons';

export default function BookingActionDialog({
  action,
  booking,
  onCancel,
  onConfirm,
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    setReason('');
  }, [action, booking]);

  useEffect(() => {
    if (!action || !booking) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [action, booking, onCancel]);

  if (!action || !booking) return null;

  const ref = booking.bookingId || booking.id;
  const isCancel = action === 'cancel';

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-dialog-title"
      >
        <div className="modal-head">
          <span className={`modal-icon ${isCancel ? 'is-warn' : 'is-green'}`}>
            <Icon name={isCancel ? 'alertTriangle' : 'refresh'} size={20} />
          </span>
          <div>
            <span className="product-cat">Ref {ref}</span>
            <h2 id="booking-dialog-title">
              {isCancel ? 'Cancel this rental request?' : 'Mark rental as returned?'}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            aria-label="Close dialog"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body">
          {isCancel ? (
            <>
              <p>
                This will mark booking <strong>{ref}</strong> as{' '}
                <strong>Cancelled</strong> in this browser&apos;s saved booking
                history. The record will remain visible under the Cancelled tab
                and will not be deleted.
              </p>
              <label className="field">
                <span>Reason for cancellation (optional)</span>
                <input
                  type="text"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="e.g. Plans changed / no longer needed"
                  maxLength={120}
                />
              </label>
            </>
          ) : (
            <p>
              This records a <strong>local return report</strong> for booking{' '}
              <strong>{ref}</strong> in this browser and moves it to the{' '}
              <strong>Completed</strong> tab. This is not independent
              verification or deposit release by the BorrowBox team.
            </p>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            {isCancel ? 'Keep Booking' : 'Not Yet'}
          </button>
          <button
            type="button"
            className={`btn ${isCancel ? 'btn--danger' : 'btn--primary'}`}
            onClick={() => onConfirm(reason)}
          >
            {isCancel ? 'Confirm Cancellation' : 'Confirm Local Return'}
          </button>
        </div>
      </div>
    </div>
  );
}
