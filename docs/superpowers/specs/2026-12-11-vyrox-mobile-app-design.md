# VYROX Mobile App — Design

Date: 2026-12-11
Status: Draft for approval
Owner: VYROX (personal demo)

## Intent and why

Build a native **Expo + TypeScript** version of the VYROX storefront so the owner and friends can test the full shopping experience on their phones — scanning a QR code in Expo Go, no app-store build, no server.

The existing web app is a static, frontend-only Phase 1 demo with fictional sample data. This mobile app inherits the same demo posture: everything is local, nothing is sent anywhere, and no real money, passwords, or payment data are ever collected.

Success looks like: a friend installs Expo Go, opens the app, browses the 24 products, filters, opens a product, adds to bag, applies a coupon, checks out with a demo payment method, places an order, and tracks it — all offline-friendly and in the VYROX black/red identity, in light and dark mode.

## Goals

- Complete customer journey parity with the web storefront: Home, Shop, Product, Bag, Checkout, Confirmation, Orders + Tracking, Wishlist, Compare, Profile, Addresses, demo Auth, and the content pages (About, Contact, FAQ, Privacy, Terms).
- Recreate the VYROX identity natively: black/power red, Anton-style display type, Inter body, uppercase tracking microcopy, sharp 1px borders, editorial spacing.
- Light and dark themes, following the system by default with a manual toggle; persisted.
- Deterministic demo data (24 products, 8 categories, 4 coupons, 8 reviews, 10 demo orders) ported from the web catalogue.
- All state persisted locally so the app survives restarts: cart, wishlist, compare, orders, addresses, recently viewed, theme.
- Strict TypeScript, typed domain models, small reusable component library.
- Runs in Expo Go on both iOS and Android; no environment variables.

## Non-goals and anti-goals

- **No backend, API, database, cloud functions, or server of any kind.**
- **No admin console.** The 12 admin pages are out of scope; this is customers-only.
- No real authentication, passwords, tokens, or sessions. Login/register are demo flows that set a local "demo account" flag.
- No real payments, card data, or payment verification. Payment methods are UI-only. A picked payment-proof image is a local preview only and is never uploaded or persisted.
- Auth is cosmetic. There are no guarded routes, sessions, tokens, or stored passwords.
- No push notifications, no analytics, no ads, no crash reporting.
- No App Store / Play Store submission, no EAS production build (optional later, out of scope now).
- Not a WebView wrapper around the existing site.
- The existing web app, `src/`, `dist/`, root HTML, and `presentation/` stay untouched.

## Users and context

- Owner plus a small group of friends testing on real phones via Expo Go.
- Testers may have either iOS or Android, light or dark system theme.
- Storage can be wiped by clearing the app; the app must behave sanely from a cold start and offer a "Reset demo data" action.
- Testers may be on slow or offline connections; product images may fail to load.
- **First launch starts signed out as a guest.** Auth is cosmetic: guests can browse, add to bag, check out, and see orders/addresses. Signing in only swaps the Account screen to the demo card and enables Sign out. There are no route guards.

## Constraints

- Expo managed workflow, **Expo SDK 58** (`expo 58.x`, React Native 0.89, React 19.3), TypeScript strict.
- **Expo Router** for navigation and typed routes.
- `@react-native-async-storage/async-storage` for persistence.
- Bundled fonts (`@expo-google-fonts/anton`, `@expo-google-fonts/inter`) and bundled icons (`lucide-react-native` + `react-native-svg`) so the chrome works without network. `expo-image` handles remote product photos; a styled fallback panel (category label + red accent) replaces any image that fails to load. `expo-image-picker` is used only for the local proof-of-payment preview.
- Product photos remain remote Unsplash URLs (as in the web catalogue) with a bundled per-category fallback image.
- New code lives in a new `mobile/` directory in this repository; the web project is unaffected.
- No new backend or network calls beyond image fetching.

## Approaches considered

1. **Expo Router, fresh app in `mobile/` (chosen).** File-based routing gives every screen a clear file, typed routes catch broken links, and tabs/stack/modals are first-class. This is the current Expo default and the least custom plumbing for a multi-screen shop.
2. **React Navigation with a manually declared stack/tabs.** Proven and flexible, but it needs explicit navigator configuration and doesn't give file-based routes or typed-link generation. Nothing it does better for this scope.
3. **WebView wrapper around the existing site.** Fastest to ship, but it is not a native app, feels like a mobile website, depends on the deployed site, and loses local AsyncStorage persistence and native navigation. Rejected.

## Architecture

```
mobile/
  app/                      # Expo Router routes
    _layout.tsx             # fonts, providers, splash, theme
    (tabs)/_layout.tsx      # bottom tabs
    (tabs)/index.tsx        # Home
    (tabs)/shop.tsx         # Shop + filters + search entry
    (tabs)/saved.tsx        # Wishlist (+ Compare entry)
    (tabs)/bag.tsx          # Cart
    (tabs)/account.tsx      # Profile / demo account
    product/[id].tsx
    category/[slug].tsx
    search.tsx
    compare.tsx
    checkout/index.tsx      # 3-step wizard
    confirmation/[orderId].tsx
    orders/index.tsx
    orders/[id].tsx         # tracking timeline + summary
    profile/addresses.tsx
    auth/login.tsx
    auth/register.tsx
    auth/forgot-password.tsx
    content/[slug].tsx      # about, contact, faq, privacy, terms
  components/               # Button, Input, Badge, Price, RatingStars,
                            # ProductCard, CategoryTile, EmptyState, Toast,
                            # Sheet, QtyStepper, ScreenHeader, SectionTitle
  lib/
    data/catalog.ts         # typed demo data (products, categories, reviews,
                            # demo orders, regions)
    pricing.ts              # pure money math
    store/                  # cart, wishlist, compare, orders, addresses,
                            # recently viewed, theme, demo account
    theme.ts                # light/dark tokens
    format.ts               # PHP formatting, dates
  hooks/                    # useTheme, useCart, useWishlist, etc.
  constants/                # brand tokens, config
  assets/                   # icons/splash/adaptive icon + fallback images
  types/                    # shared domain types
```

### State

A single `StoreProvider` exposes domain slices backed by AsyncStorage keys that mirror the web names:

`vyrox_cart_v1`, `vyrox_wishlist_v1`, `vyrox_theme_v1`, `vyrox_orders_v1`, `vyrox_addresses_v1`, `vyrox_recently_viewed_v1`, `vyrox_compare_v1`, plus `vyrox_account_v1` for the optional demo session flag. Missing/absent account data means "guest"; this is not an authentication system.

- Hydrate all keys once at startup; keep the splash visible until hydration finishes.
- Each mutation writes through to AsyncStorage immediately (fire-and-forget is acceptable for a demo, but errors must not crash the UI).
- Derived values (cart count, totals, stock guards) are pure functions, unit-testable without React.
- No global state library; React Context + reducers keep dependencies small.

### Domain types

`Product`, `Category`, `ProductColor`, `CartLine`, `Order`, `OrderItem`, `TimelineStep`, `Address`, `Review`, `Coupon`, `PaymentMethod`, `ThemeMode`, `DemoAccount`.

Money is integer pesos (as on web). Cart lines are keyed `${productId}|${color}|${size}`.

### Business rules (ported exactly)

- `formatPHP`: `₱` + rounded thousands separators, no decimals.
- Coupons: `VYROX10` 10% capped at ₱500; `URBAN500` ₱500 off orders ≥ ₱3,000; `FREESHIP` free shipping. One coupon at a time; case-insensitive; whitespace-trimmed.
- Shipping: ₱99 Metro Manila, ₱149 provincial, free at subtotal ≥ ₱2,500. Orders with no items charge ₱0. Express delivery adds a flat ₱150 on top of the base fee; the free-shipping threshold waives only the base fee.
- Stock: never add beyond `product.stock`; out-of-stock products cannot be added.
- Checkout: creates an order with `status: 'pending'`, payment `pending` (or `unpaid` for COD), a timeline with "Order placed" done and the rest pending, then clears the cart and navigates to confirmation.
- Orders list merges the 10 seeded demo orders with locally placed orders.

## Navigation and screens

**Tabs:** Home · Shop · Saved · Bag · Account. Bag tab shows a count badge.

- **Home** — hero headline "YOUR WORLD. YOUR RULES.", CTAs to Shop and New Arrivals, category rail, featured/best-seller product sections, editorial band, free-shipping marquee-style strip.
- **Shop** — search bar, category chips, sort sheet (featured/newest/price/rating/popular), filter sheet (price range, rating, in-stock, sale), two-column product grid, load-more, result count, empty state.
- **Product** — swipeable image gallery with dots, badge, rating, price/compare-at, colour and size chips, quantity stepper, Add to bag and Buy now, stock messaging, specs, reviews, related products, wishlist/compare actions, recently viewed tracking.
- **Bag** — lines with image/name/variant/qty stepper/remove, coupon input with validation feedback, subtotal/discount/shipping/total, checkout CTA, empty state.
- **Checkout** — 3 steps: (1) contact details plus inline shipping address fields (line 1, line 2, city, region, postal) prefilled from the default address, a "Save to address book" option, and validation; (2) delivery method (Standard 3–5 days / Express 1–2 days, +₱150) and payment method (GCash/Maya/COD/Bank, UI-only) with optional reference and, for non-COD methods, an optional local-only proof-of-payment preview using the image picker (never uploaded or persisted); (3) review items, address, delivery, payment, totals, then Place order. This mirrors the web flow.
- **Confirmation** — order reference, status "Awaiting verification" wording, item summary, CTA to track order and continue shopping.
- **Orders** — always available to guests and signed-in testers. Filter chips by status, cards with reference/date/status badges/total, link to detail. The list merges the 10 seeded demo orders with locally placed orders; signing out never hides or deletes them.
- **Order detail / Tracking** — status badges, timeline steps, shipping address, items, payment wording that never claims automatic payment, printable/shareable summary is optional and local.
- **Wishlist** — grid/list, remove, move to bag, empty state, entry to Compare.
- **Compare** — up to 4 products side by side (scrollable columns): image, price, rating, stock, category, key specs; add/remove.
- **Account** — two states. As a guest: a "Sign in (demo)" prompt plus every link (Orders, Addresses, Wishlist, Compare, content pages), theme toggle, and Reset demo data. Signed in: the Mika Reyes demo card with a `DEMO ACCOUNT` label and a Sign out action. Theme toggle, links, and Reset stay available in both states. Reset clears every `vyrox_*` key and returns to guest.
- **Addresses** — list, set default, add/edit form with validation, delete; seeded with Home and Studio addresses. Reachable without signing in.
- **Auth (demo)** — login, register, forgot password. Validate input, show a clear "demo only, nothing stored" note, then set the demo account flag. No password is ever persisted. These screens are cosmetic: no guards, no redirects, no sessions.
- **Content** — About (manifesto, values, timeline), Contact (validated form that shows a success state only), FAQ (searchable accordion), Privacy, Terms.

## Design system

- **Colour tokens:** ink `#111111`, red `#E31B32`, red-dark `#C4162B`, red-bright `#F0354B`, charcoal `#1C1C1F`, plus theme-aware surface, panel, line, body, subtle, muted. Light: white surfaces, `#F5F5F5` panels, `#E1E1E4` lines. Dark: `#111111` background, `#1C1C1F` panels, white text.
- **Type:** Anton for display/headlines, Inter for body and UI, uppercase + wide tracking for eyebrows, labels, and badges.
- **Components:** shared Button variants (primary, outline, dark, ghost), Input with error text, Badge/chip, Price (with compare-at strike), RatingStars, ProductCard, CategoryTile, QtyStepper, EmptyState, Toast, bottom Sheet/Modal, ScreenHeader.
- **Motion:** a small set built on React Native's `Animated` (screen fades, card reveals, sheet slide, bag badge pop), honouring the OS "Reduce Motion" setting. No extra animation dependency.
- **Accessibility:** labelled controls, minimum 44pt touch targets, sufficient contrast in both themes, screen-reader labels on icon-only buttons.

## Edge cases and states

- Empty cart, wishlist, orders, and search results each get a purposeful empty state.
- Unknown product id shows a not-found screen instead of crashing.
- Out-of-stock and low-stock products are clearly marked and blocked from adding.
- Invalid or under-minimum coupons show the exact reason; totals never go negative. Express adds ₱150 even when base shipping is free.
- Missing/unreachable product images show a styled fallback panel instead of collapsing the grid.
- Long product names wrap without breaking the grid.
- Keyboard avoids covering form inputs; safe-area insets respected on all screens.
- Guest state works end to end; signing out leaves orders, addresses, bag, and wishlist intact.
- Cold start with no stored state loads the seeded defaults and starts as guest; reset clears every `vyrox_*` key.

## Testing and QA

- Unit tests for pricing (coupons, base shipping, express, free-shipping threshold, totals) and store reducers (add/qty/remove/stock guard/wishlist/compare/orders/addresses) using Jest with the Expo preset.
- Type check with `tsc --noEmit`; lint with the Expo ESLint config.
- Manual smoke checklist on Expo Go for one iOS and one Android device, in both themes: the full purchase journey as guest and signed in, express vs standard, coupon cases, stock guard, wishlist, compare, address CRUD, reset, and cold restart.
- No device-farm E2E automation in this scope.

## How testers run it

```bash
cd mobile
npm install
npx expo start
```

Scan the QR with Expo Go. No environment variables, no server, no build step for testers.

## Milestones (to be expanded into the implementation plan)

1. Scaffold Expo SDK 58 + Expo Router + strict TS, theme, fonts, icons, types, demo data, pricing, store with AsyncStorage hydration, tests.
2. Home, Shop (search/filter/sort/grid), Product detail.
3. Bag, coupon, 3-step Checkout (standard/express, demo payment, local proof preview), Confirmation, Orders + Tracking.
4. Wishlist, Compare, Account, Addresses, demo Auth.
5. Content screens, motion polish, accessibility pass, unit tests green, manual Expo Go QA, README for testers.

## Decisions left to the builder

- Exact dependency versions pinned at scaffold time (SDK 58 line).
- Whether to add `expo-haptics` for subtle feedback (optional; skip if it complicates Expo Go).
- Image caching policy and fallback asset set.
- Whether to add an optional EAS preview build later (out of scope now).
