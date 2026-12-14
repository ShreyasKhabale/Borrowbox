# BorrowBox

**Rent What You Need, When You Need It.**

BorrowBox is a hyperlocal rental platform prototype for college students and
hostel/PG residents. Instead of buying a projector, drill or suitcase for one
use, students rent it from a verified host within walking distance of campus.

> This is an academic startup prototype. All data is mock data, bookings are
> simulated, and no payment gateway, delivery service, GPS tracking or backend
> database is connected.

**Live demo:** https://taydechinmay487.github.io/borrowbox/

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build to dist/
npm run preview  # preview the production build
```

## What's included

- **Home** — hero search, location selector, category grid, popular and
  recommended items, how-it-works strip.
- **Browse Items** — live search, six category filters, availability toggle,
  and sorting by price or rating.
- **Product details** — image, description, condition, rating, host, per-day
  price, refundable deposit, duration selector and date pickers with a live
  price estimate.
- **Booking / checkout** — unified multi-item cart checkout (`#/checkout`) and
  direct single-item booking (`#/book/:id`), customer validation, unique
  `BB-YYYYMMDD-XXXXXX` booking references, and EmailJS team + auto-reply
  acknowledgement notifications.
- **My Bookings & Tracking** — local booking reference search (`#/bookings`),
  four lifecycle tabs (`Upcoming`, `Active`, `Completed`, `Cancelled`),
  dedicated booking detail view (`#/bookings/:id`) with a visual `statusHistory`
  timeline, EmailJS notification status/retry, and local cancellation & return
  reporting with confirmation dialogs.
- **Login / Sign up** — mock authentication held in `localStorage`.
- **How It Works** — four-step flow, buy-vs-rent comparison and FAQs.

State (session, cart, bookings, location) persists in `localStorage`; three sample
bookings are seeded on first load so the bookings screen is populated.

## EmailJS Setup (Phase 4)

Copy `.env.example` to `.env.local` for local development and set your EmailJS
public configuration values:

```bash
VITE_EMAILJS_SERVICE_ID=your_emailjs_service_id
VITE_EMAILJS_PUBLIC_KEY=your_emailjs_public_key
VITE_EMAILJS_TEAM_TEMPLATE_ID=your_emailjs_team_template_id
```

For GitHub Pages deployment, add the same three names as GitHub Repository
Variables under **Settings → Secrets and variables → Actions → Variables**.
Customer acknowledgement emails are sent via the EmailJS template's **Linked
Template / Auto-Reply** using `{{customer_email}}`.

## Stack

React 19 + Vite + `@emailjs/browser`. No backend database or online payment gateway.

## Sample catalogue

Electronics, Study & College Essentials, Sports Equipment, Tools & Equipment,
Travel Accessories and Event & Party Supplies — including the HD Projector
(₹120/day), Tripod Stand (₹50/day), Scientific Calculator (₹30/day), Power
Drill (₹100/day), Sports Kit (₹80/day) and Travel Suitcase (₹90/day).
