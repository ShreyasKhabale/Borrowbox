import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icons';
import Stars from '../components/Stars';
import ProductCard from '../components/ProductCard';
import { PRODUCTS, categoryById, productById } from '../data/products';
import { useApp } from '../context/AppContext';
import {
  addDaysISO,
  formatDate,
  money,
  rentalDays,
  todayISO,
} from '../lib/utils';
import { navigate } from '../lib/router';

const DURATIONS = [1, 3, 7];

export default function ProductPage({ id }) {
  const product = productById[id];
  const { location, notify, cart, addToCart } = useApp();
  const today = todayISO();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDaysISO(today, 2));
  const [quantity, setQuantity] = useState(1);
  const [cartFeedback, setCartFeedback] = useState(null);

  useEffect(() => {
    setQuantity(1);
    setCartFeedback(null);
  }, [id]);

  const inCartQty = useMemo(
    () => cart.find((item) => item.productId === id)?.quantity ?? 0,
    [cart, id]
  );

  const days = rentalDays(start, end);
  const rental = days * (product?.price || 0) * quantity;
  const depositTotal = (product?.deposit || 0) * quantity;
  const maxStock = product?.stock || 0;
  const isAvailable = Boolean(product?.available && maxStock > 0);
  const remainingStock = Math.max(0, maxStock - inCartQty);

  const similar = useMemo(() => {
    if (!product) return [];
    return PRODUCTS.filter(
      (item) =>
        item.id !== product.id &&
        item.categories.some((category) => product.categories.includes(category))
    ).slice(0, 3);
  }, [product]);

  if (!product) {
    return (
      <div className="page container">
        <div className="empty-state">
          <h2>Item not found</h2>
          <p>This listing may have been taken down.</p>
          <a className="btn btn--primary" href="#/browse">
            Back to browse
          </a>
        </div>
      </div>
    );
  }

  function pickDuration(duration) {
    setEnd(addDaysISO(start, duration - 1));
    setCartFeedback(null);
  }

  function changeStart(value) {
    setStart(value);
    if (value > end) setEnd(addDaysISO(value, days - 1));
    setCartFeedback(null);
  }

  function changeQuantity(nextQty) {
    if (!isAvailable) return;
    if (nextQty < 1) return;
    if (nextQty > maxStock) {
      setCartFeedback({
        type: 'error',
        message: `Only ${maxStock} ${maxStock === 1 ? 'unit' : 'units'} available in sample stock.`,
      });
      return;
    }
    setQuantity(nextQty);
    setCartFeedback(null);
  }

  function handleAddToCart() {
    if (!isAvailable) {
      setCartFeedback({
        type: 'error',
        message: 'This item is currently unavailable for rent.',
      });
      return;
    }
    if (start < today) {
      setCartFeedback({
        type: 'error',
        message: 'Pickup date cannot be in the past.',
      });
      return;
    }
    if (end < start) {
      setCartFeedback({
        type: 'error',
        message: 'Return date must be on or after the pickup date.',
      });
      return;
    }

    const result = addToCart(product.id, {
      quantity,
      startDate: start,
      endDate: end,
    });

    if (result.ok) {
      setCartFeedback({
        type: 'success',
        message: `Added ${quantity} × ${product.name} to your rental cart.`,
      });
    } else {
      setCartFeedback({
        type: 'error',
        message: result.error,
      });
    }
  }

  function bookNow() {
    if (end < start) {
      notify('Return date must be on or after the pickup date.');
      return;
    }
    navigate(`/book/${product.id}?start=${start}&end=${end}&qty=${quantity}`);
  }

  const category = categoryById[product.categories[0]];

  return (
    <div className="page">
      <div className="container">
        <a className="back-link" href="#/browse">
          <Icon name="arrowLeft" size={16} /> Back to browse
        </a>

        <div className="detail-grid">
          <div className="detail-gallery">
            <img src={product.image} alt={product.name} />
            <div className="gallery-strip">
              <div>
                <Icon name="shield" size={16} />
                <span>Deposit refundable</span>
              </div>
              <div>
                <Icon name="truck" size={16} />
                <span>Free pickup nearby</span>
              </div>
              <div>
                <Icon name="refresh" size={16} />
                <span>Sanitised after each use</span>
              </div>
            </div>
          </div>

          <div className="detail-main">
            <div className="detail-topline">
              <span className="product-cat">{category?.name}</span>
              <span className={isAvailable ? 'pill pill--ok' : 'pill pill--off'}>
                <span className="pill-dot" />
                {isAvailable
                  ? `${product.stock} in sample stock`
                  : `Available from ${formatDate(product.availableFrom)}`}
              </span>
            </div>

            <h1>{product.name}</h1>
            <p className="detail-tagline">{product.tagline}</p>

            <div className="detail-meta">
              <span className="rating-badge">
                {product.rating.toFixed(1)}
                <Stars value={product.rating} size={12} />
              </span>
              <span>{product.reviews} reviews</span>
              <span className="dot-sep" />
              <span>Condition: <strong>{product.condition}</strong></span>
              <span className="dot-sep" />
              <span>{product.distance} away</span>
            </div>

            <div className="price-panel">
              <div className="price-main">
                <strong>{money(product.price)}</strong>
                <span>per day</span>
              </div>
              <div className="price-deposit">
                <span>Refundable deposit</span>
                <strong>{money(product.deposit)} / unit</strong>
              </div>
            </div>

            <div className="booking-box">
              <div className="booking-box-head">
                <h3>Choose your rental dates & quantity</h3>
                <span className="muted-sm">
                  {days} {days === 1 ? 'day' : 'days'} selected
                </span>
              </div>

              <div className="date-fields">
                <label>
                  <span>Pickup date</span>
                  <input
                    type="date"
                    value={start}
                    min={today}
                    onChange={(event) => changeStart(event.target.value)}
                  />
                </label>
                <label>
                  <span>Return date</span>
                  <input
                    type="date"
                    value={end}
                    min={start}
                    onChange={(event) => {
                      setEnd(event.target.value);
                      setCartFeedback(null);
                    }}
                  />
                </label>
              </div>

              <div className="duration-chips">
                {DURATIONS.map((duration) => (
                  <button
                    key={duration}
                    type="button"
                    className={`chip chip--button ${days === duration ? 'is-active' : ''}`}
                    onClick={() => pickDuration(duration)}
                  >
                    {duration} {duration === 1 ? 'day' : 'days'}
                  </button>
                ))}
              </div>

              <div className="product-qty-row">
                <div>
                  <span className="cart-control-label">Quantity</span>
                  <span className="product-qty-stock">
                    {isAvailable
                      ? inCartQty > 0
                        ? `${inCartQty} in cart · ${remainingStock} remaining of ${maxStock} sample stock`
                        : `${maxStock} available in sample stock`
                      : 'Currently out of stock'}
                  </span>
                </div>
                <div className="qty-stepper" role="group" aria-label="Select quantity">
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => changeQuantity(quantity - 1)}
                    disabled={!isAvailable || quantity <= 1}
                    aria-label="Decrease quantity"
                  >
                    <Icon name="minus" size={14} />
                  </button>
                  <span className="qty-value" aria-live="polite">
                    {isAvailable ? quantity : 0}
                  </span>
                  <button
                    type="button"
                    className="qty-btn"
                    onClick={() => changeQuantity(quantity + 1)}
                    disabled={!isAvailable}
                    aria-label="Increase quantity"
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </div>
              </div>

              <div className="booking-summary-line">
                <span>
                  {money(product.price)} × {days} {days === 1 ? 'day' : 'days'} × {quantity}
                </span>
                <strong>{money(rental)}</strong>
              </div>
              <div className="booking-summary-line">
                <span>+ Refundable security deposit ({quantity} × {money(product.deposit)})</span>
                <strong>{money(depositTotal)}</strong>
              </div>
              <div className="booking-summary-line booking-summary-line--total">
                <span>Estimated total</span>
                <strong>{money(rental + depositTotal)}</strong>
              </div>

              <div className="booking-cta-row">
                <button
                  type="button"
                  className="btn btn--primary btn--lg"
                  onClick={handleAddToCart}
                  disabled={!isAvailable}
                >
                  <Icon name="cart" size={17} />
                  {isAvailable ? 'Add to Cart' : 'Unavailable'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--lg"
                  onClick={bookNow}
                  disabled={!isAvailable}
                >
                  {isAvailable ? 'Book Now' : 'Currently unavailable'}
                  {isAvailable && <Icon name="arrowRight" size={17} />}
                </button>
              </div>

              {cartFeedback && (
                <div
                  className={
                    cartFeedback.type === 'success' ? 'cart-feedback' : 'form-error'
                  }
                  role="status"
                >
                  <Icon
                    name={cartFeedback.type === 'success' ? 'check' : 'info'}
                    size={15}
                  />
                  <span>{cartFeedback.message}</span>
                  {cartFeedback.type === 'success' && (
                    <a className="cart-feedback-link" href="#/cart">
                      View cart <Icon name="arrowRight" size={14} />
                    </a>
                  )}
                </div>
              )}

              <p className="fine-print">
                <Icon name="info" size={14} />
                No payment is taken — sample stock counts are illustrative and not
                decremented on cart add.
              </p>
            </div>

            <section className="detail-section">
              <h2>About this item</h2>
              <p>{product.description}</p>
              <ul className="feature-list">
                {product.features.map((feature) => (
                  <li key={feature}>
                    <Icon name="check" size={15} /> {feature}
                  </li>
                ))}
              </ul>
            </section>

            <section className="detail-section">
              <h2>Pickup & host</h2>
              <div className="host-card">
                <span className="avatar avatar--lg">
                  {product.owner.name.charAt(0)}
                </span>
                <div>
                  <strong>{product.owner.name}</strong>
                  <span>
                    Verified host since {product.owner.since} · {product.distance}{' '}
                    away
                  </span>
                  <span className="host-loc">
                    <Icon name="pin" size={13} /> {location} · Gate 2 pickup hub
                  </span>
                </div>
                <span className="pill pill--soft">Sample host</span>
              </div>
              <p className="fine-print">
                <Icon name="info" size={14} /> Ratings, review counts and host
                details shown here are sample prototype data.
              </p>
            </section>
          </div>
        </div>

        {similar.length > 0 && (
          <section className="section section--flush">
            <div className="section-head">
              <div>
                <span className="section-kicker">You might also need</span>
                <h2>Similar items nearby</h2>
              </div>
            </div>
            <div className="product-grid">
              {similar.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
