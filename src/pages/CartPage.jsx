import { useMemo, useState } from 'react';
import Icon from '../components/Icons';
import { useApp } from '../context/AppContext';
import { categoryById, productById } from '../data/products';
import { computeCartTotals, formatDate, money, todayISO } from '../lib/utils';

export default function CartPage() {
  const {
    cart,
    location,
    updateCartQuantity,
    updateCartDates,
    removeFromCart,
    clearCart,
  } = useApp();

  const today = todayISO();
  const [itemErrors, setItemErrors] = useState({});

  const summary = useMemo(() => computeCartTotals(cart, productById), [cart]);

  function setItemError(productId, message) {
    setItemErrors((prev) => {
      if (!message) {
        if (!prev[productId]) return prev;
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: message };
    });
  }

  function handleQtyChange(productId, nextQty) {
    const result = updateCartQuantity(productId, nextQty);
    if (!result.ok) {
      setItemError(productId, result.error);
    } else {
      setItemError(productId, '');
    }
  }

  function handleDateChange(productId, patch) {
    const result = updateCartDates(productId, patch);
    if (!result.ok) {
      setItemError(productId, result.error);
    } else {
      setItemError(productId, '');
    }
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="section-kicker">
              <a href="#/">Home</a> / Rental Cart
            </span>
            <h1>Your Rental Cart</h1>
            <p className="page-sub">
              {summary.itemCount === 0
                ? 'Add items from the catalogue to plan a multi-item pickup.'
                : `${summary.itemCount} ${summary.itemCount === 1 ? 'item' : 'items'} · ${summary.totalUnits} total ${summary.totalUnits === 1 ? 'unit' : 'units'} for pickup in ${location.split(',')[0]}`}
            </p>
          </div>
          {summary.itemCount > 0 && (
            <div className="cart-head-actions">
              <a className="btn btn--ghost btn--sm" href="#/browse">
                Continue browsing
              </a>
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--danger-text"
                onClick={clearCart}
              >
                <Icon name="trash" size={15} /> Clear cart
              </button>
            </div>
          )}
        </div>

        {summary.itemCount === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">
              <Icon name="cart" size={26} />
            </span>
            <h2>Your rental cart is empty</h2>
            <p>
              Browse projectors, cameras, study gear, sports kits and travel
              essentials — pick quantities and rental dates per item.
            </p>
            <div className="confirm-actions">
              <a className="btn btn--primary" href="#/browse">
                Browse items <Icon name="arrowRight" size={16} />
              </a>
              <a className="btn btn--ghost" href="#/">
                Back to home
              </a>
            </div>
          </div>
        ) : (
          <div className="booking-layout">
            <div className="booking-main">
              {summary.lines.map((line) => {
                const { product } = line;
                const category = categoryById[product.categories[0]];
                const atMaxStock = line.quantity >= product.stock;
                const error = itemErrors[product.id];

                return (
                  <article className="panel cart-card" key={product.id}>
                    <div className="cart-card-top">
                      <a
                        className="cart-thumb-link"
                        href={`#/product/${product.id}`}
                        aria-label={product.name}
                      >
                        <img
                          className="cart-thumb"
                          src={product.image}
                          alt={product.name}
                        />
                      </a>

                      <div className="cart-info">
                        <div className="cart-title-row">
                          <div>
                            <span className="product-cat">{category?.name}</span>
                            <h3>
                              <a href={`#/product/${product.id}`}>{product.name}</a>
                            </h3>
                          </div>
                          <button
                            type="button"
                            className="cart-remove-btn"
                            onClick={() => removeFromCart(product.id)}
                            aria-label={`Remove ${product.name}`}
                          >
                            <Icon name="trash" size={15} />
                            <span>Remove</span>
                          </button>
                        </div>

                        <div className="cart-meta-row">
                          <span>{money(product.price)} / day</span>
                          <span className="dot-sep" />
                          <span>{money(product.deposit)} deposit / unit</span>
                          <span className="dot-sep" />
                          <span>{product.stock} in sample stock</span>
                        </div>
                      </div>
                    </div>

                    <div className="cart-controls-grid">
                      <div className="cart-qty-block">
                        <span className="cart-control-label">Quantity</span>
                        <div className="qty-stepper" role="group" aria-label={`Quantity for ${product.name}`}>
                          <button
                            type="button"
                            className="qty-btn"
                            onClick={() => handleQtyChange(product.id, line.quantity - 1)}
                            disabled={line.quantity <= 1}
                            aria-label="Decrease quantity"
                          >
                            <Icon name="minus" size={14} />
                          </button>
                          <span className="qty-value" aria-live="polite">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            className="qty-btn"
                            onClick={() => handleQtyChange(product.id, line.quantity + 1)}
                            aria-label="Increase quantity"
                            title={atMaxStock ? `Max sample stock (${product.stock}) reached` : 'Increase quantity'}
                          >
                            <Icon name="plus" size={14} />
                          </button>
                        </div>
                        {atMaxStock && (
                          <span className="cart-stock-hint">
                            Max sample stock ({product.stock}) reached
                          </span>
                        )}
                      </div>

                      <div className="cart-dates-block">
                        <div className="cart-dates-head">
                          <span className="cart-control-label">Rental dates</span>
                          <span className="pill pill--soft">
                            {line.days} {line.days === 1 ? 'day' : 'days'}
                          </span>
                        </div>
                        <div className="date-fields">
                          <label>
                            <span>Pickup date</span>
                            <input
                              type="date"
                              value={line.startDate}
                              min={today}
                              onChange={(event) =>
                                handleDateChange(product.id, {
                                  startDate: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label>
                            <span>Return date</span>
                            <input
                              type="date"
                              value={line.endDate}
                              min={line.startDate}
                              onChange={(event) =>
                                handleDateChange(product.id, {
                                  endDate: event.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                      </div>
                    </div>

                    {error && (
                      <p className="form-error">
                        <Icon name="info" size={14} /> {error}
                      </p>
                    )}

                    <div className="cart-card-foot">
                      <div className="cart-line-breakdown">
                        <span>
                          Rental: {money(product.price)} × {line.days}{' '}
                          {line.days === 1 ? 'day' : 'days'} × {line.quantity} ={' '}
                          <strong>{money(line.rentalCost)}</strong>
                        </span>
                        <span>
                          Refundable deposit: {money(product.deposit)} ×{' '}
                          {line.quantity} = <strong>{money(line.securityDeposit)}</strong>
                        </span>
                      </div>

                      <div className="cart-line-total">
                        <div className="cart-line-amount">
                          <span>Item subtotal</span>
                          <strong>{money(line.total)}</strong>
                        </div>
                        <a
                          className="btn btn--soft btn--sm"
                          href={`#/book/${product.id}?start=${line.startDate}&end=${line.endDate}`}
                        >
                          Book item <Icon name="arrowRight" size={14} />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}

              <p className="fine-print">
                <Icon name="info" size={14} /> Sample inventory quantities are
                illustrative and are not reserved or decremented until a rental
                booking is confirmed.
              </p>
            </div>

            <aside className="bill-card">
              <h2>Cart summary</h2>

              <div className="cart-summary-items">
                {summary.lines.map((line) => (
                  <div className="cart-summary-row" key={line.productId}>
                    <div>
                      <strong>
                        {line.product.name} × {line.quantity}
                      </strong>
                      <span>
                        {formatDate(line.startDate)} → {formatDate(line.endDate)} ({line.days}{' '}
                        {line.days === 1 ? 'day' : 'days'})
                      </span>
                    </div>
                    <span>{money(line.rentalCost)}</span>
                  </div>
                ))}
              </div>

              <dl className="bill-list">
                <div>
                  <dt>Total estimated rental cost</dt>
                  <dd>{money(summary.totalRental)}</dd>
                </div>
                <div>
                  <dt>Refundable security deposits</dt>
                  <dd>{money(summary.totalDeposit)}</dd>
                </div>
                <div>
                  <dt>Platform fee</dt>
                  <dd className="is-free">Free</dd>
                </div>
                <div>
                  <dt>Hub pickup ({location.split(',')[0]})</dt>
                  <dd className="is-free">Free</dd>
                </div>
                <div className="bill-total">
                  <dt>Estimated payable at pickup</dt>
                  <dd>{money(summary.payableAtPickup)}</dd>
                </div>
              </dl>

              <p className="bill-note">
                Includes <strong>{money(summary.totalDeposit)}</strong> in
                refundable security deposits returned within 24 hours of item
                return. Rental charges alone are{' '}
                <strong>{money(summary.totalRental)}</strong>.
              </p>

              <a className="btn btn--primary btn--lg btn--block" href="#/checkout">
                Proceed to Checkout <Icon name="arrowRight" size={16} />
              </a>

              <a className="btn btn--ghost btn--block cart-continue-btn" href="#/browse">
                Continue browsing
              </a>

              <p className="fine-print">
                <Icon name="info" size={14} /> No online payment required. Submit
                all items above as a single rental request.
              </p>

              <ul className="bill-trust">
                <li>
                  <Icon name="check" size={14} /> Pay at pickup — no online payments
                </li>
                <li>
                  <Icon name="check" size={14} /> Security deposits 100% refundable
                </li>
                <li>
                  <Icon name="check" size={14} /> Saved automatically in your browser
                </li>
              </ul>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
