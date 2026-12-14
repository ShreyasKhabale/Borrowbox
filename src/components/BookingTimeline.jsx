import Icon from './Icons';
import { formatDateTime, getBookingTimeline, statusSlug } from '../lib/utils';

export default function BookingTimeline({ booking, compact = false }) {
  const { currentStatus, hasExplicitHistory, steps } = getBookingTimeline(booking);

  return (
    <div className={`timeline-wrap ${compact ? 'is-compact' : ''}`}>
      <div className="timeline-head">
        <div>
          <h3>Status timeline</h3>
          <p className="muted-sm">
            {hasExplicitHistory
              ? 'Recorded locally in this browser.'
              : 'Stages inferred from legacy local booking record.'}
          </p>
        </div>
        <span className={`status status--${statusSlug(currentStatus)}`}>
          <span className="status-dot" />
          {currentStatus}
        </span>
      </div>

      <ol className="timeline" aria-label="Booking progress timeline">
        {steps.map((step) => {
          const isDone = step.state === 'done';
          const isCurrent = step.state === 'current';
          const isCancelled = step.state === 'cancelled';

          return (
            <li
              key={step.status}
              className={`timeline-step is-${step.state}`}
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span className="timeline-marker" aria-hidden="true">
                {isDone && <Icon name="check" size={13} />}
                {isCancelled && <Icon name="close" size={13} />}
                {isCurrent && <span className="timeline-pulse" />}
                {step.state === 'pending' && <span className="timeline-ring" />}
              </span>
              <div className="timeline-body">
                <div className="timeline-row">
                  <strong>{step.status}</strong>
                  <span className="timeline-time">
                    {step.timestamp ? formatDateTime(step.timestamp) : 'Pending'}
                  </span>
                </div>
                {!compact && <p>{step.description}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
