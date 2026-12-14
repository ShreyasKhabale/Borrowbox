import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  STATUS_DESCRIPTIONS,
  addDaysISO,
  bookingStatus,
  makeBookingId,
  normalizeIndianMobile,
  parseDate,
  rentalDays,
  todayISO,
  validateCustomerDetails,
  validateStatusTransition,
} from '../lib/utils';
import { categoryById, productById } from '../data/products';

const STORAGE_KEY = 'borrowbox:state:v1';
const CART_STORAGE_KEY = 'borrowbox:cart:v1';

const AppContext = createContext(null);

function seedBookings() {
  const today = todayISO();
  return [
    {
      id: 'BB-4821',
      productId: 'hd-projector',
      startDate: addDaysISO(today, 5),
      endDate: addDaysISO(today, 8),
      days: 4,
      rental: 480,
      deposit: 2000,
      total: 2480,
      createdAt: today,
      renter: 'Aarav Sharma',
      pickup: 'BorrowBox Hub · Gate 2',
    },
    {
      id: 'BB-4712',
      productId: 'sports-kit',
      startDate: addDaysISO(today, -2),
      endDate: addDaysISO(today, 1),
      days: 4,
      rental: 320,
      deposit: 500,
      total: 820,
      createdAt: addDaysISO(today, -4),
      renter: 'Aarav Sharma',
      pickup: 'BorrowBox Hub · Gate 2',
    },
    {
      id: 'BB-4509',
      productId: 'scientific-calculator',
      startDate: addDaysISO(today, -14),
      endDate: addDaysISO(today, -11),
      days: 4,
      rental: 120,
      deposit: 300,
      total: 420,
      createdAt: addDaysISO(today, -16),
      renter: 'Aarav Sharma',
      pickup: 'BorrowBox Hub · Gate 2',
    },
  ];
}

function loadStored() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.bookings)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadStoredCart() {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.items)) {
      return [];
    }

    const today = todayISO();
    const seen = new Set();
    const sanitized = [];

    for (const entry of parsed.items) {
      if (!entry || typeof entry !== 'object') continue;
      const product = productById[entry.productId];
      if (!product || !product.available || product.stock < 1) continue;
      if (seen.has(product.id)) continue;
      seen.add(product.id);

      const rawQty = Math.floor(Number(entry.quantity) || 1);
      const quantity = Math.max(1, Math.min(product.stock, rawQty));

      const validStart =
        parseDate(entry.startDate) && entry.startDate >= today
          ? entry.startDate
          : today;
      const validEnd =
        parseDate(entry.endDate) && entry.endDate >= validStart
          ? entry.endDate
          : addDaysISO(validStart, 2);

      sanitized.push({
        productId: product.id,
        quantity,
        startDate: validStart,
        endDate: validEnd,
      });
    }

    return sanitized;
  } catch {
    return [];
  }
}

export function AppProvider({ children }) {
  const stored = useRef(loadStored()).current;
  const initialCart = useRef(loadStoredCart()).current;

  const [user, setUser] = useState(stored?.user ?? null);
  const [bookings, setBookings] = useState(stored?.bookings ?? seedBookings());
  const bookingsRef = useRef(bookings);
  bookingsRef.current = bookings;
  const [location, setLocation] = useState(stored?.location ?? 'Koramangala, Bengaluru');
  const [cart, setCart] = useState(initialCart);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ user, bookings, location })
      );
    } catch {
      /* storage unavailable — the prototype still works in memory */
    }
  }, [user, bookings, location]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ version: 1, items: cart })
      );
    } catch {
      /* storage unavailable — cart still works in memory */
    }
  }, [cart]);

  useEffect(() => {
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  function notify(message) {
    setToast({ message, id: Date.now() });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }

  function signIn({ name, email }) {
    setUser({ name: name.trim(), email: email.trim() });
    notify(`Welcome, ${name.trim().split(' ')[0]}!`);
  }

  function signOut() {
    setUser(null);
    notify('You have been signed out.');
  }

  function submitRentalRequest({
    items,
    customer,
    clearCartOnSuccess = false,
    initialNotificationStatus = 'pending',
  }) {
    if (!Array.isArray(items) || items.length === 0) {
      return { ok: false, error: 'Add at least one item before submitting a rental request.' };
    }

    const fieldErrors = validateCustomerDetails(customer);
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        fieldErrors,
        error: 'Please check the highlighted customer details.',
      };
    }

    const today = todayISO();
    const normalizedItems = [];

    for (const rawItem of items) {
      const product = productById[rawItem?.productId];
      if (!product || !product.available || product.stock < 1) {
        return {
          ok: false,
          error: `${product?.name || 'One of the selected items'} is currently unavailable.`,
        };
      }

      const quantity = Math.floor(Number(rawItem.quantity));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > product.stock) {
        return {
          ok: false,
          error: `Invalid quantity for ${product.name} (available sample stock: ${product.stock}).`,
        };
      }

      if (!parseDate(rawItem.startDate) || rawItem.startDate < today) {
        return {
          ok: false,
          error: `Pickup date for ${product.name} cannot be in the past.`,
        };
      }

      if (!parseDate(rawItem.endDate) || rawItem.endDate < rawItem.startDate) {
        return {
          ok: false,
          error: `Return date for ${product.name} must be on or after the pickup date.`,
        };
      }

      const duration = rentalDays(rawItem.startDate, rawItem.endDate);
      const rentalAmount = product.price * duration * quantity;
      const depositAmount = product.deposit * quantity;
      const primaryCategory =
        categoryById[product.categories[0]]?.name || product.categories[0];

      normalizedItems.push({
        productId: product.id,
        name: product.name,
        image: product.image,
        category: primaryCategory,
        quantity,
        dailyPrice: product.price,
        depositPerUnit: product.deposit,
        startDate: rawItem.startDate,
        endDate: rawItem.endDate,
        duration,
        rentalAmount,
        depositAmount,
      });
    }

    const totalRental = normalizedItems.reduce((sum, item) => sum + item.rentalAmount, 0);
    const totalDeposit = normalizedItems.reduce((sum, item) => sum + item.depositAmount, 0);
    const totalPayable = totalRental + totalDeposit;

    const existingIds = bookings.flatMap((b) => [b.id, b.bookingId].filter(Boolean));
    const bookingId = makeBookingId(existingIds);

    const startDates = normalizedItems.map((item) => item.startDate).sort();
    const endDates = normalizedItems.map((item) => item.endDate).sort();
    const renterName = customer.name.trim();
    const normalizedPhone =
      normalizeIndianMobile(customer.phone) || customer.phone.trim();
    const pickupPreference = customer.pickupPreference.trim();

    const createdAtISO = new Date().toISOString();
    const record = {
      id: bookingId,
      bookingId,
      createdAt: today,
      createdAtISO,
      status: 'Requested',
      statusHistory: [
        {
          status: 'Requested',
          timestamp: createdAtISO,
          description: STATUS_DESCRIPTIONS.Requested,
        },
      ],
      renter: renterName,
      renterDetails: {
        name: renterName,
        email: customer.email.trim(),
        phone: normalizedPhone,
        organization: String(customer.organization || '').trim(),
        address: customer.address.trim(),
      },
      pickup: `${location} · ${pickupPreference}`,
      pickupPreference,
      notes: String(customer.notes || '').trim(),
      items: normalizedItems,
      totalRental,
      totalDeposit,
      totalPayable,
      notificationStatus: initialNotificationStatus,
      notificationSentAt: null,
      notificationError: null,
      // Legacy compatibility fields
      productId: normalizedItems[0].productId,
      productName:
        normalizedItems.length === 1
          ? normalizedItems[0].name
          : `${normalizedItems[0].name} + ${normalizedItems.length - 1} more`,
      startDate: startDates[0],
      endDate: endDates[endDates.length - 1],
      days: normalizedItems[0].duration,
      rental: totalRental,
      deposit: totalDeposit,
      total: totalPayable,
    };

    const nextBookings = [record, ...bookingsRef.current];
    bookingsRef.current = nextBookings;
    setBookings(nextBookings);
    if (clearCartOnSuccess) {
      setCart([]);
    }
    notify(`Rental request submitted — Ref ${bookingId}`);
    return { ok: true, booking: record };
  }

  function updateBookingNotification(bookingId, patch) {
    if (!bookingId || !patch) return;
    setBookings((current) => {
      const next = current.map((booking) => {
        if (booking.id !== bookingId && booking.bookingId !== bookingId) {
          return booking;
        }
        return {
          ...booking,
          notificationStatus: patch.notificationStatus ?? booking.notificationStatus,
          notificationSentAt:
            patch.notificationSentAt !== undefined
              ? patch.notificationSentAt
              : booking.notificationSentAt ?? null,
          notificationError:
            patch.notificationError !== undefined
              ? patch.notificationError
              : booking.notificationError ?? null,
        };
      });
      bookingsRef.current = next;
      return next;
    });
  }

  function addBooking(booking) {
    const product = productById[booking.productId];
    const existingIds = bookingsRef.current.flatMap((b) =>
      [b.id, b.bookingId].filter(Boolean)
    );
    const bookingId = makeBookingId(existingIds);
    const createdAtISO = new Date().toISOString();
    const record = {
      ...booking,
      id: bookingId,
      bookingId,
      createdAt: todayISO(),
      createdAtISO,
      status: booking.status || 'Requested',
      statusHistory: [
        {
          status: booking.status || 'Requested',
          timestamp: createdAtISO,
          description:
            STATUS_DESCRIPTIONS[booking.status || 'Requested'] ||
            STATUS_DESCRIPTIONS.Requested,
        },
      ],
      renter: booking.renter || user?.name || 'Guest student',
      pickup: booking.pickup || 'BorrowBox Hub · Gate 2',
      productName: product?.name,
    };
    const nextBookings = [record, ...bookingsRef.current];
    bookingsRef.current = nextBookings;
    setBookings(nextBookings);
    notify(`Booking request saved — Ref ${bookingId}`);
    return record;
  }

  function transitionBookingStatus(id, nextStatus, options = {}) {
    const target = bookingsRef.current.find(
      (booking) => booking.id === id || booking.bookingId === id
    );
    if (!target) {
      const error = 'No matching booking was found in this browser\'s saved booking history.';
      notify(error);
      return { ok: false, error };
    }

    const currentStatus = bookingStatus(target);
    const check = validateStatusTransition(currentStatus, nextStatus);
    if (!check.ok) {
      notify(check.error);
      return { ok: false, error: check.error };
    }

    const nowISO = new Date().toISOString();
    const existingHistory = Array.isArray(target.statusHistory)
      ? target.statusHistory
      : [];
    const baseHistory =
      existingHistory.length > 0
        ? existingHistory
        : [
            {
              status: currentStatus,
              timestamp: target.createdAtISO || target.createdAt || nowISO,
              description: 'Existing local booking record.',
            },
          ];

    const description =
      String(options.description || '').trim() ||
      STATUS_DESCRIPTIONS[nextStatus] ||
      `Status updated to ${nextStatus}.`;

    const updated = {
      ...target,
      status: nextStatus,
      updatedAt: nowISO,
      ...(nextStatus === 'Cancelled'
        ? {
            cancelledAt: nowISO,
            ...(options.reason ? { cancellationReason: String(options.reason).trim() } : {}),
          }
        : {}),
      ...(nextStatus === 'Returned' ? { returnedAt: nowISO } : {}),
      statusHistory: [
        ...baseHistory,
        {
          status: nextStatus,
          timestamp: nowISO,
          description,
        },
      ],
    };

    const nextBookings = bookingsRef.current.map((booking) =>
      booking.id === id || booking.bookingId === id ? updated : booking
    );
    bookingsRef.current = nextBookings;
    setBookings(nextBookings);
    if (options.toastMessage !== false) {
      notify(options.toastMessage || `Booking ${target.bookingId || target.id} marked as ${nextStatus}.`);
    }
    return { ok: true, booking: updated };
  }

  function cancelBooking(id, reason = '') {
    const cleanReason = String(reason || '').trim();
    return transitionBookingStatus(id, 'Cancelled', {
      reason: cleanReason,
      description: cleanReason
        ? `Rental request cancelled locally (${cleanReason}).`
        : STATUS_DESCRIPTIONS.Cancelled,
      toastMessage: 'Rental request cancelled locally.',
    });
  }

  function completeBooking(id) {
    return transitionBookingStatus(id, 'Returned', {
      description: STATUS_DESCRIPTIONS.Returned,
      toastMessage: 'Return recorded locally (pending team inspection).',
    });
  }

  function addToCart(productId, options = {}) {
    const product = productById[productId];
    if (!product || !product.available || product.stock < 1) {
      const error = 'This item is currently unavailable for rent.';
      notify(error);
      return { ok: false, error };
    }

    const today = todayISO();
    const startDate = options.startDate || today;
    const endDate = options.endDate || addDaysISO(startDate, 2);

    if (!parseDate(startDate) || startDate < today) {
      const error = 'Pickup date cannot be in the past.';
      notify(error);
      return { ok: false, error };
    }
    if (!parseDate(endDate) || endDate < startDate) {
      const error = 'Return date must be on or after the pickup date.';
      notify(error);
      return { ok: false, error };
    }

    const qtyToAdd = Math.floor(Number(options.quantity ?? 1));
    if (!Number.isFinite(qtyToAdd) || qtyToAdd < 1) {
      const error = 'Select a quantity of at least 1.';
      return { ok: false, error };
    }

    const existing = cart.find((item) => item.productId === productId);
    const currentQty = existing?.quantity ?? 0;
    const nextQty = currentQty + qtyToAdd;

    if (nextQty > product.stock) {
      const remaining = Math.max(0, product.stock - currentQty);
      const error =
        remaining === 0
          ? `Maximum sample stock (${product.stock}) for ${product.name} is already in your cart.`
          : `Only ${remaining} more ${remaining === 1 ? 'unit' : 'units'} of ${product.name} available in sample stock (max ${product.stock}).`;
      notify(error);
      return { ok: false, error };
    }

    setCart((current) => {
      const match = current.find((item) => item.productId === productId);
      if (match) {
        const mergedQty = Math.min(product.stock, match.quantity + qtyToAdd);
        return current.map((item) =>
          item.productId === productId
            ? { ...item, quantity: mergedQty, startDate, endDate }
            : item
        );
      }
      return [
        ...current,
        {
          productId,
          quantity: Math.min(product.stock, qtyToAdd),
          startDate,
          endDate,
        },
      ];
    });

    notify(`${product.name} added to cart.`);
    return { ok: true };
  }

  function updateCartQuantity(productId, nextQuantity) {
    const product = productById[productId];
    if (!product) return { ok: false, error: 'Product not found.' };

    const qty = Math.floor(Number(nextQuantity));
    if (!Number.isFinite(qty) || qty < 1) {
      return { ok: false, error: 'Quantity cannot be less than 1.' };
    }

    if (qty > product.stock) {
      const error = `Only ${product.stock} ${product.stock === 1 ? 'unit' : 'units'} of ${product.name} available in sample stock.`;
      notify(error);
      return { ok: false, error };
    }

    setCart((current) =>
      current.map((item) =>
        item.productId === productId ? { ...item, quantity: qty } : item
      )
    );
    return { ok: true };
  }

  function updateCartDates(productId, { startDate, endDate }) {
    const existing = cart.find((item) => item.productId === productId);
    if (!existing) return { ok: false, error: 'Item not in cart.' };

    const today = todayISO();
    const nextStart = startDate !== undefined ? startDate : existing.startDate;
    let nextEnd = endDate !== undefined ? endDate : existing.endDate;

    if (!parseDate(nextStart) || nextStart < today) {
      const error = 'Pickup date cannot be in the past.';
      notify(error);
      return { ok: false, error };
    }

    if (endDate === undefined && nextEnd < nextStart) {
      nextEnd = nextStart;
    } else if (!parseDate(nextEnd) || nextEnd < nextStart) {
      const error = 'Return date cannot be earlier than pickup date.';
      notify(error);
      return { ok: false, error };
    }

    setCart((current) =>
      current.map((item) =>
        item.productId === productId
          ? { ...item, startDate: nextStart, endDate: nextEnd }
          : item
      )
    );
    return { ok: true };
  }

  function removeFromCart(productId) {
    const product = productById[productId];
    setCart((current) => current.filter((item) => item.productId !== productId));
    notify(product ? `${product.name} removed from cart.` : 'Item removed from cart.');
  }

  function clearCart() {
    setCart([]);
    notify('Rental cart cleared.');
  }

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const value = useMemo(
    () => ({
      user,
      bookings,
      location,
      setLocation,
      cart,
      cartCount,
      toast,
      notify,
      signIn,
      signOut,
      submitRentalRequest,
      updateBookingNotification,
      transitionBookingStatus,
      cancelBooking,
      addBooking,
      completeBooking,
      addToCart,
      updateCartQuantity,
      updateCartDates,
      removeFromCart,
      clearCart,
    }),
    [user, bookings, location, cart, cartCount, toast]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
