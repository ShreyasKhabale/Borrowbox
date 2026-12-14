const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const DAY = 24 * 60 * 60 * 1000;
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function money(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

export function parseDate(iso) {
  if (!iso || typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return null;
  }
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayISO() {
  return toISO(new Date());
}

export function addDaysISO(iso, days) {
  const date = parseDate(iso);
  date.setDate(date.getDate() + days);
  return toISO(date);
}

export function formatDate(iso) {
  const date = parseDate(iso);
  if (!date) return '—';
  const year = date.getFullYear() === new Date().getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}

export function formatLongDate(iso) {
  const date = parseDate(iso);
  if (!date) return '—';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function rentalDays(start, end) {
  const from = parseDate(start);
  const to = parseDate(end);
  if (!from || !to) return 1;
  const diff = Math.round((to - from) / DAY);
  return Math.max(1, diff + 1);
}

export const BOOKING_STATUSES = [
  'Requested',
  'Confirmed',
  'Ready for Pickup',
  'Active',
  'Returned',
  'Cancelled',
];

export const LIFECYCLE_STAGES = [
  'Requested',
  'Confirmed',
  'Ready for Pickup',
  'Active',
  'Returned',
];

export const ALLOWED_STATUS_TRANSITIONS = {
  Requested: ['Confirmed', 'Cancelled'],
  Confirmed: ['Ready for Pickup', 'Cancelled'],
  'Ready for Pickup': ['Active'],
  Active: ['Returned'],
  Returned: [],
  Cancelled: [],
};

export const STATUS_DESCRIPTIONS = {
  Requested: 'Rental request submitted and saved locally in this browser.',
  Confirmed: 'Rental request approved and scheduled for pickup.',
  'Ready for Pickup': 'Items prepared and ready at the pickup point.',
  Active: 'Items picked up and currently out on rent.',
  Returned: 'Locally recorded as returned by the renter (subject to team inspection).',
  Cancelled: 'Rental request cancelled locally before pickup.',
};

export function formatDateTime(iso) {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return parseDate(iso) ? formatLongDate(iso) : '—';
  }
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function bookingStatus(booking) {
  if (!booking) return 'Requested';
  const raw = booking.status;
  if (raw === 'Completed') return 'Returned';
  if (raw === 'Upcoming') return 'Confirmed';
  if (BOOKING_STATUSES.includes(raw)) return raw;

  const today = todayISO();
  if (booking.startDate > today) return 'Confirmed';
  if (booking.endDate < today) return 'Returned';
  return 'Active';
}

export function statusSlug(status) {
  return String(status || 'requested')
    .toLowerCase()
    .replace(/\s+/g, '-');
}

export function canTransitionStatus(fromStatus, toStatus) {
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  if (!Array.isArray(allowed)) return false;
  return allowed.includes(toStatus);
}

export function validateStatusTransition(fromStatus, toStatus) {
  if (!BOOKING_STATUSES.includes(toStatus)) {
    return { ok: false, error: `Unknown booking status: ${toStatus}.` };
  }
  if (fromStatus === toStatus) {
    return { ok: false, error: `Booking is already marked as ${toStatus}.` };
  }
  if (!canTransitionStatus(fromStatus, toStatus)) {
    return {
      ok: false,
      error: `Cannot change booking status from ${fromStatus} to ${toStatus}.`,
    };
  }
  return { ok: true };
}

export function normalizeBookingItems(booking, productById = {}) {
  if (Array.isArray(booking?.items) && booking.items.length > 0) {
    return booking.items.map((item) => {
      const product = productById[item.productId];
      const duration = Math.max(
        1,
        Math.floor(Number(item.duration) || rentalDays(item.startDate, item.endDate))
      );
      const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const dailyPrice = Number(item.dailyPrice ?? product?.price ?? 0);
      const rentalAmount = Number(
        item.rentalAmount ?? dailyPrice * duration * quantity
      );
      const depositAmount = Number(
        item.depositAmount ?? (product?.deposit ?? 0) * quantity
      );
      return {
        ...item,
        name: item.name || product?.name || 'Rental item',
        image: item.image || product?.image || '',
        quantity,
        duration,
        dailyPrice,
        rentalAmount,
        depositAmount,
      };
    });
  }

  const product = productById[booking?.productId];
  const duration = Math.max(
    1,
    Math.floor(Number(booking?.days) || rentalDays(booking?.startDate, booking?.endDate))
  );
  const rentalAmount = Number(booking?.totalRental ?? booking?.rental ?? 0);
  const depositAmount = Number(booking?.totalDeposit ?? booking?.deposit ?? 0);
  const dailyPrice = Number(
    product?.price ?? (duration > 0 ? Math.round(rentalAmount / duration) : 0)
  );

  return [
    {
      productId: booking?.productId || 'legacy-item',
      name: booking?.productName || product?.name || 'Rental item',
      image: product?.image || '',
      quantity: 1,
      dailyPrice,
      startDate: booking?.startDate,
      endDate: booking?.endDate,
      duration,
      rentalAmount,
      depositAmount,
      isLegacyItem: true,
    },
  ];
}

export function getBookingTimeline(booking) {
  const currentStatus = bookingStatus(booking);
  const explicitHistory = Array.isArray(booking?.statusHistory)
    ? booking.statusHistory.filter((entry) => entry && entry.status)
    : [];
  const hasExplicitHistory = explicitHistory.length > 0;

  const historyByStatus = new Map();
  for (const entry of explicitHistory) {
    const normalizedEntryStatus =
      entry.status === 'Completed'
        ? 'Returned'
        : entry.status === 'Upcoming'
          ? 'Confirmed'
          : entry.status;
    historyByStatus.set(normalizedEntryStatus, {
      ...entry,
      status: normalizedEntryStatus,
    });
  }

  if (currentStatus === 'Cancelled') {
    const reachedBeforeCancel = LIFECYCLE_STAGES.filter((stage) =>
      historyByStatus.has(stage)
    );
    const prefixStages =
      reachedBeforeCancel.length > 0 ? reachedBeforeCancel : ['Requested'];

    const steps = prefixStages.map((stage) => {
      const entry = historyByStatus.get(stage);
      return {
        status: stage,
        state: 'done',
        timestamp: entry?.timestamp || booking?.createdAtISO || booking?.createdAt || null,
        description:
          entry?.description ||
          STATUS_DESCRIPTIONS[stage] ||
          'Completed prior to cancellation.',
      };
    });

    const cancelEntry = historyByStatus.get('Cancelled');
    steps.push({
      status: 'Cancelled',
      state: 'cancelled',
      timestamp:
        cancelEntry?.timestamp ||
        booking?.cancelledAt ||
        booking?.updatedAt ||
        null,
      description:
        cancelEntry?.description || STATUS_DESCRIPTIONS.Cancelled,
    });

    return {
      currentStatus,
      hasExplicitHistory,
      steps,
    };
  }

  const currentIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(currentStatus));
  const steps = LIFECYCLE_STAGES.map((stage, idx) => {
    const entry = historyByStatus.get(stage);
    const isFinalReturned = currentStatus === 'Returned' && stage === 'Returned';
    let state = 'pending';
    if (idx < currentIdx || isFinalReturned) {
      state = 'done';
    } else if (idx === currentIdx) {
      state = 'current';
    }

    let fallbackTimestamp = null;
    let fallbackDesc = 'Pending stage';
    if (!hasExplicitHistory && (state === 'done' || state === 'current')) {
      if (stage === 'Requested') {
        fallbackTimestamp = booking?.createdAtISO || booking?.createdAt || null;
        fallbackDesc = 'Saved in legacy local booking history.';
      } else if (stage === 'Returned') {
        fallbackTimestamp = booking?.returnedAt || booking?.endDate || null;
        fallbackDesc = 'Completed in local booking history.';
      } else if (stage === 'Active') {
        fallbackTimestamp = booking?.startDate || null;
        fallbackDesc = 'Active based on legacy rental dates.';
      } else if (stage === 'Confirmed') {
        fallbackTimestamp = booking?.createdAt || null;
        fallbackDesc = 'Scheduled in legacy local booking history.';
      } else {
        fallbackDesc = 'Stage inferred from legacy booking record.';
      }
    } else if (state === 'done' || state === 'current') {
      fallbackDesc = STATUS_DESCRIPTIONS[stage] || '';
    }

    return {
      status: stage,
      state,
      timestamp: entry?.timestamp || fallbackTimestamp,
      description: entry?.description || fallbackDesc,
    };
  });

  return {
    currentStatus,
    hasExplicitHistory,
    steps,
  };
}

function randomChars(length) {
  const len = REF_ALPHABET.length;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => REF_ALPHABET[b % len]).join('');
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += REF_ALPHABET[Math.floor(Math.random() * len)];
  }
  return out;
}

export function makeBookingId(existingIds = []) {
  const used = new Set(existingIds);
  const dateStamp = todayISO().replace(/-/g, '');
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = `BB-${dateStamp}-${randomChars(6)}`;
    if (!used.has(candidate)) return candidate;
  }
  return `BB-${dateStamp}-${randomChars(8)}`;
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

export function normalizeIndianMobile(phone) {
  const compact = String(phone || '').replace(/[\s()-]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(compact)) {
    return `+91 ${compact.slice(3, 8)} ${compact.slice(8)}`;
  }
  if (/^[6-9]\d{9}$/.test(compact)) {
    return `+91 ${compact.slice(0, 5)} ${compact.slice(5)}`;
  }
  return null;
}

export function validateIndianMobile(phone) {
  return normalizeIndianMobile(phone) !== null;
}

export function validateCustomerDetails(details) {
  const errors = {};
  const name = String(details?.name || '').trim();
  const email = String(details?.email || '').trim();
  const phone = String(details?.phone || '').trim();
  const address = String(details?.address || '').trim();
  const pickupPreference = String(details?.pickupPreference || '').trim();

  if (name.length < 2) {
    errors.name = 'Enter your full name (at least 2 characters).';
  }
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!validateEmail(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!phone) {
    errors.phone = 'Mobile number is required.';
  } else if (!validateIndianMobile(phone)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number (with or without +91).';
  }
  if (address.length < 5) {
    errors.address = 'Enter your hostel, building, or full pickup/delivery address.';
  }
  if (!pickupPreference) {
    errors.pickupPreference = 'Select a pickup preference.';
  }

  return errors;
}

export function computeCartItem(item, product) {
  if (!item || !product) return null;
  const days = rentalDays(item.startDate, item.endDate);
  const quantity = Math.max(1, Math.min(product.stock || 1, Math.floor(Number(item.quantity) || 1)));
  const rentalCost = product.price * days * quantity;
  const securityDeposit = product.deposit * quantity;
  return {
    ...item,
    quantity,
    days,
    product,
    rentalCost,
    securityDeposit,
    total: rentalCost + securityDeposit,
  };
}

export function computeCartTotals(cart, productById) {
  const lines = (cart || [])
    .map((item) => computeCartItem(item, productById[item.productId]))
    .filter(Boolean);

  const totalRental = lines.reduce((sum, line) => sum + line.rentalCost, 0);
  const totalDeposit = lines.reduce((sum, line) => sum + line.securityDeposit, 0);
  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);

  return {
    lines,
    itemCount: lines.length,
    totalUnits,
    totalRental,
    totalDeposit,
    payableAtPickup: totalRental + totalDeposit,
  };
}
