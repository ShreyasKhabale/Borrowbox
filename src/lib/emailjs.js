import emailjs from '@emailjs/browser';
import { formatLongDate, money, todayISO, validateEmail } from './utils';

export const EMAIL_NOTIFICATION_STATUS = {
  NOT_CONFIGURED: 'not_configured',
  PENDING: 'pending',
  SENT: 'sent',
  FAILED: 'failed',
};

const REQUIRED_ENV_KEYS = [
  'VITE_EMAILJS_SERVICE_ID',
  'VITE_EMAILJS_PUBLIC_KEY',
  'VITE_EMAILJS_TEAM_TEMPLATE_ID',
];

const RETRY_COOLDOWN_MS = 8000;
const WINDOW_DURATION_MS = 120000;
const MAX_REQUESTS_PER_WINDOW = 5;

let initializedPublicKey = '';
const lastAttemptByBooking = new Map();
const recentRequestTimestamps = [];

function isPlaceholderValue(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return true;
  if (normalized.startsWith('your_') || normalized.startsWith('<your')) return true;
  if (normalized === 'changeme' || normalized === 'placeholder') return true;
  return false;
}

export function getEmailJsConfig(envOverride) {
  const serviceId = String(
    envOverride !== undefined
      ? envOverride?.VITE_EMAILJS_SERVICE_ID || ''
      : import.meta.env.VITE_EMAILJS_SERVICE_ID || ''
  ).trim();
  const publicKey = String(
    envOverride !== undefined
      ? envOverride?.VITE_EMAILJS_PUBLIC_KEY || ''
      : import.meta.env.VITE_EMAILJS_PUBLIC_KEY || ''
  ).trim();
  const teamTemplateId = String(
    envOverride !== undefined
      ? envOverride?.VITE_EMAILJS_TEAM_TEMPLATE_ID || ''
      : import.meta.env.VITE_EMAILJS_TEAM_TEMPLATE_ID || ''
  ).trim();

  return {
    serviceId,
    publicKey,
    teamTemplateId,
  };
}

export function validateEmailConfig(envOverride) {
  const config = getEmailJsConfig(envOverride);
  const missing = [];

  if (isPlaceholderValue(config.serviceId)) {
    missing.push('VITE_EMAILJS_SERVICE_ID');
  }
  if (isPlaceholderValue(config.publicKey)) {
    missing.push('VITE_EMAILJS_PUBLIC_KEY');
  }
  if (isPlaceholderValue(config.teamTemplateId)) {
    missing.push('VITE_EMAILJS_TEAM_TEMPLATE_ID');
  }

  return {
    configured: missing.length === 0,
    missing,
    requiredKeys: REQUIRED_ENV_KEYS,
    config: {
      serviceId: config.serviceId,
      publicKey: config.publicKey,
      teamTemplateId: config.teamTemplateId,
    },
  };
}

export function initEmailJs(publicKey) {
  const key = String(publicKey || '').trim();
  if (isPlaceholderValue(key)) return false;
  if (initializedPublicKey === key) return true;

  emailjs.init({ publicKey: key });
  initializedPublicKey = key;
  return true;
}

function sanitizeText(value, fallback = '', maxLength = 400) {
  const cleaned = String(value ?? '')
    .replace(/\0/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return fallback;
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

function formatCreatedAt(booking) {
  if (booking?.createdAtISO) {
    const parsed = new Date(booking.createdAtISO);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    }
  }
  if (booking?.createdAt) {
    return formatLongDate(booking.createdAt);
  }
  return formatLongDate(todayISO());
}

export function formatItemsSummary(booking) {
  const items = Array.isArray(booking?.items) && booking.items.length > 0
    ? booking.items
    : booking?.productName
      ? [
          {
            name: booking.productName,
            quantity: 1,
            startDate: booking.startDate,
            endDate: booking.endDate,
            duration: booking.days || 1,
            dailyPrice: booking.rental && booking.days
              ? Math.round(booking.rental / Math.max(1, booking.days))
              : 0,
            rentalAmount: booking.rental ?? booking.totalRental ?? 0,
            depositAmount: booking.deposit ?? booking.totalDeposit ?? 0,
          },
        ]
      : [];

  if (items.length === 0) {
    return 'No items listed';
  }

  return items
    .map((item, index) => {
      const name = sanitizeText(item.name || item.productId, 'Rental item', 120);
      const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const duration = Math.max(1, Math.floor(Number(item.duration) || 1));
      const period = `${formatLongDate(item.startDate)} to ${formatLongDate(item.endDate)} (${duration} ${duration === 1 ? 'day' : 'days'})`;
      const dailyPrice = money(item.dailyPrice ?? 0);
      const rentalAmount = money(item.rentalAmount ?? 0);
      const depositAmount = money(item.depositAmount ?? 0);

      return [
        `${index + 1}. ${name} × ${quantity}`,
        `   Period: ${period}`,
        `   Daily Price: ${dailyPrice}/day | Rental: ${rentalAmount} | Refundable Deposit: ${depositAmount}`,
      ].join('\n');
    })
    .join('\n\n');
}

export function buildBorrowBoxTemplateParams(booking) {
  const bookingReference = sanitizeText(
    booking?.bookingId || booking?.id,
    'UNASSIGNED',
    64
  );
  const customerName = sanitizeText(
    booking?.renterDetails?.name || booking?.renter,
    'Customer',
    120
  );
  const customerEmail = sanitizeText(booking?.renterDetails?.email, '', 160);
  const customerPhone = sanitizeText(
    booking?.renterDetails?.phone,
    'Not provided',
    40
  );
  const organization = sanitizeText(
    booking?.renterDetails?.organization,
    'Not provided',
    160
  );
  const pickupAddress = sanitizeText(
    booking?.renterDetails?.address,
    'Not provided',
    300
  );
  const pickupPreference = sanitizeText(
    booking?.pickupPreference || booking?.pickup,
    'Not specified',
    160
  );
  const notes = sanitizeText(booking?.notes, 'None', 800);

  const totalRental = money(booking?.totalRental ?? booking?.rental ?? 0);
  const totalDeposit = money(booking?.totalDeposit ?? booking?.deposit ?? 0);
  const totalPayable = money(booking?.totalPayable ?? booking?.total ?? 0);

  // Ready for optional future reCAPTCHA v2 token injection after domain deployment.
  return {
    booking_reference: bookingReference,
    created_at: sanitizeText(formatCreatedAt(booking), todayISO(), 80),
    booking_status: sanitizeText(booking?.status, 'Requested', 40),
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    organization,
    pickup_address: pickupAddress,
    pickup_preference: pickupPreference,
    notes,
    items_summary: formatItemsSummary(booking),
    total_rental: totalRental,
    total_deposit: totalDeposit,
    total_payable: totalPayable,
  };
}

export function sanitizeEmailError(error) {
  if (!error) {
    return 'Unable to send notification request through EmailJS.';
  }

  const status = typeof error?.status === 'number' ? error.status : null;
  const rawMessage = String(error?.text || error?.message || error || '').trim();
  const safeMessage = rawMessage
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 180);

  if (status === 400 || status === 404) {
    return 'EmailJS rejected the service or template configuration. Please verify the setup.';
  }
  if (status === 401 || status === 403) {
    return 'EmailJS authorization failed. Please check the public key or domain allowlist.';
  }
  if (status === 429) {
    return 'Too many email requests right now. Please wait a moment and retry.';
  }
  if (/network|failed to fetch|offline|timeout/i.test(safeMessage)) {
    return 'Network issue while contacting EmailJS. Check your internet connection and retry.';
  }

  return safeMessage || 'Email notification request could not be completed.';
}

function checkClientThrottle(bookingReference, now = Date.now()) {
  while (
    recentRequestTimestamps.length > 0 &&
    now - recentRequestTimestamps[0] > WINDOW_DURATION_MS
  ) {
    recentRequestTimestamps.shift();
  }

  if (recentRequestTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const waitSeconds = Math.max(
      1,
      Math.ceil((WINDOW_DURATION_MS - (now - recentRequestTimestamps[0])) / 1000)
    );
    return {
      throttled: true,
      error: `Too many notification attempts. Please wait ${waitSeconds} seconds before retrying.`,
    };
  }

  const lastAttempt = lastAttemptByBooking.get(bookingReference);
  if (lastAttempt && now - lastAttempt < RETRY_COOLDOWN_MS) {
    const waitSeconds = Math.max(
      1,
      Math.ceil((RETRY_COOLDOWN_MS - (now - lastAttempt)) / 1000)
    );
    return {
      throttled: true,
      error: `Please wait ${waitSeconds} seconds before retrying this notification.`,
    };
  }

  return { throttled: false };
}

export function resetEmailThrottleState() {
  lastAttemptByBooking.clear();
  recentRequestTimestamps.length = 0;
  initializedPublicKey = '';
}

export async function sendBorrowBoxNotification(booking, options = {}) {
  const validation = validateEmailConfig(options.env);
  if (!validation.configured) {
    return {
      ok: false,
      status: EMAIL_NOTIFICATION_STATUS.NOT_CONFIGURED,
      missing: validation.missing,
      error: 'EmailJS configuration is missing in this environment.',
    };
  }

  const templateParams = buildBorrowBoxTemplateParams(booking);

  if (!validateEmail(templateParams.customer_email)) {
    return {
      ok: false,
      status: EMAIL_NOTIFICATION_STATUS.FAILED,
      error: 'A valid customer email address is required to trigger notifications.',
    };
  }

  const now = options.now ?? Date.now();
  const throttle = checkClientThrottle(templateParams.booking_reference, now);
  if (throttle.throttled) {
    return {
      ok: false,
      status: EMAIL_NOTIFICATION_STATUS.FAILED,
      throttled: true,
      error: throttle.error,
    };
  }

  lastAttemptByBooking.set(templateParams.booking_reference, now);
  recentRequestTimestamps.push(now);

  try {
    initEmailJs(validation.config.publicKey);
    const sendFn =
      typeof options.sendFn === 'function' ? options.sendFn : emailjs.send;

    const response = await sendFn(
      validation.config.serviceId,
      validation.config.teamTemplateId,
      templateParams,
      { publicKey: validation.config.publicKey }
    );

    return {
      ok: true,
      status: EMAIL_NOTIFICATION_STATUS.SENT,
      sentAt: new Date().toISOString(),
      statusCode: response?.status ?? 200,
      templateParams,
    };
  } catch (error) {
    return {
      ok: false,
      status: EMAIL_NOTIFICATION_STATUS.FAILED,
      error: sanitizeEmailError(error),
    };
  }
}
