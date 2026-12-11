# VYROX Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a customers-only VYROX storefront as an Expo + TypeScript React Native app that runs in Expo Go with local demo data and no backend.

**Architecture:** A new `mobile/` Expo Router app. Domain data and pure business logic live in `lib/` and are unit-tested; a React Context store hydrates from AsyncStorage and exposes cart, wishlist, compare, orders, addresses, account, and theme. Screens are thin route files composed from a small VYROX component library.

**Tech Stack:** Expo SDK 58 (React Native 0.89, React 19.3), Expo Router, strict TypeScript, AsyncStorage, expo-image, expo-image-picker, expo-google-fonts (Anton + Inter), lucide-react-native, react-native-svg, Jest (jest-expo).

**Spec:** `docs/superpowers/specs/2026-12-11-vyrox-mobile-app-design.md`

## Global Constraints

- Expo SDK 58 line; React Native 0.89; React 19.3; TypeScript `strict: true`.
- **Frontend only: no backend, API, database, server, cloud function, environment variable, or network request** except fetching remote product images.
- New code lives only in `mobile/`. Do not modify the existing web app, `src/`, `dist/`, root HTML, or `presentation/`.
- Money is integer Philippine pesos. Format with `₱` + `toLocaleString('en-PH')`, no decimals.
- Coupons: `VYROX10` 10% capped at ₱500; `URBAN500` ₱500 off subtotal ≥ ₱3,000; `FREESHIP` free shipping. One at a time, case-insensitive, trimmed.
- Shipping: ₱99 Metro Manila, ₱149 provincial, free at subtotal ≥ ₱2,500. Express adds a flat ₱150 on top; the free threshold waives only the base fee.
- AsyncStorage keys exactly: `vyrox_cart_v1`, `vyrox_wishlist_v1`, `vyrox_theme_v1`, `vyrox_orders_v1`, `vyrox_addresses_v1`, `vyrox_recently_viewed_v1`, `vyrox_compare_v1`, `vyrox_account_v1`.
- First launch is a guest. Auth is cosmetic: no route guards, no stored passwords, sign-out keeps all data.
- Payment is UI-only. A picked proof image is a local preview and is never uploaded or persisted.
- Must run in Expo Go on iOS and Android via `npx expo start`; no build step for testers.
- Display type uses Anton; body uses Inter. Light and dark themes both supported.
- Commit after every task. Do not commit `node_modules`, `.expo`, or build artifacts.

## Review Focus

- **Hydration race:** opening Bag/Checkout before AsyncStorage finishes must not render an empty cart or overwrite saved data. `useStore().hydrated` gates those screens.
- **Image failure:** an unreachable Unsplash URL must show a fixed-size styled fallback panel; the grid must not collapse or shift.
- **Sign-out safety:** signing out keeps bag, wishlist, compare, orders, and addresses intact; only "Reset demo data" clears them.
- **Coupon edge inputs:** lowercase, surrounding spaces, unknown codes, and under-minimum orders must show a clear reason and never make totals negative.
- **Small-screen text:** long product names and five-digit prices must wrap or shrink without horizontal scrolling at 320pt width.

---

### Task 1: Scaffold the Expo app

**Files:**
- Create: `mobile/` (create-expo-app default template)
- Modify: `mobile/app.json`, `mobile/tsconfig.json`, `mobile/package.json`
- Delete: `mobile/app-example/`, template demo screens

**Interfaces:**
- Consumes: nothing.
- Produces: a runnable Expo Router app with `@/*` path alias, strict TS, and `npm test` / `npm run typecheck` scripts.

- [ ] **Step 1: Scaffold**

Run from the repo root:

```bash
npx create-expo-app@latest mobile --template default
cd mobile
npm run reset-project
```

When prompted by `reset-project`, choose to move the example app, then delete `app-example/`.

- [ ] **Step 2: Install dependencies**

```bash
npx expo install @react-native-async-storage/async-storage expo-image expo-image-picker react-native-svg
npm install @expo-google-fonts/anton @expo-google-fonts/inter lucide-react-native
npm install --save-dev jest-expo jest @types/jest
```

- [ ] **Step 3: Configure `mobile/app.json`**

Set `expo.name` to `VYROX`, `expo.slug` to `vyrox`, `expo.scheme` to `vyrox`, `expo.orientation` to `portrait`, `expo.userInterfaceStyle` to `automatic`, and add:

```json
"experiments": { "typedRoutes": true }
```

Keep the default `expo-router` plugin and splash/icon assets.

- [ ] **Step 4: Configure strict TypeScript and path alias**

In `mobile/tsconfig.json` ensure `compilerOptions.strict` is `true` and add:

```json
"baseUrl": ".",
"paths": { "@/*": ["./*"] }
```

- [ ] **Step 5: Configure Jest and scripts**

In `mobile/package.json` add:

```json
"scripts": {
  "test": "jest --passWithNoTests",
  "typecheck": "tsc --noEmit"
},
"jest": { "preset": "jest-expo" }
```

- [ ] **Step 6: Verify**

```bash
npx tsc --noEmit
npm test
npx expo start
```

Expected: typecheck exits 0, Jest reports no failing tests, and Expo prints a QR code that opens a blank app in Expo Go.

- [ ] **Step 7: Commit**

```bash
git add mobile
git commit -m "chore(mobile): scaffold Expo Router TypeScript app"
```

---

### Task 2: Domain types, demo catalogue, formatting, and queries

**Files:**
- Create: `mobile/types/index.ts`
- Create: `mobile/lib/data/catalog.ts`
- Create: `mobile/lib/format.ts`
- Test: `mobile/__tests__/catalog.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `Product`, `Category`, `ProductColor`, `Review`, `CartLine`, `OrderStatus`, `PaymentState`, `OrderItem`, `TimelineStep`, `Order`, `Address`, `Coupon`, `DeliveryMethod`, `PaymentMethod`, `ThemeMode`.
  - `products: Product[]`, `categories: Category[]`, `reviews: Review[]`, `demoOrders: Order[]`, `regions: string[]`.
  - `findProduct(id: string): Product | null`.
  - `queryProducts(opts?: { q?: string; category?: string; min?: number; max?: number; rating?: number; inStock?: boolean; sale?: boolean; sort?: 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'rating' | 'popular'; page?: number; perPage?: number }): { items: Product[]; total: number; pages: number; page: number }`.
  - `formatPHP(value: number): string`.

- [ ] **Step 1: Write the failing tests**

```ts
import { categories, demoOrders, findProduct, products, queryProducts } from '../lib/data/catalog';
import { formatPHP } from '../lib/format';

test('catalogue matches the web sample data', () => {
  expect(products).toHaveLength(24);
  expect(categories).toHaveLength(8);
  expect(demoOrders).toHaveLength(10);
  expect(products[0]).toMatchObject({ id: 'fashion-tee', price: 1290, compareAt: 1590, stock: 42, demo: true });
});

test('findProduct returns null for an unknown id', () => {
  expect(findProduct('nope')).toBeNull();
  expect(findProduct('fashion-tee')?.name).toBe('VYROX Oversized Boxy Tee');
});

test('queryProducts filters and sorts', () => {
  const fashion = queryProducts({ category: 'fashion' });
  expect(fashion.total).toBe(4);
  expect(fashion.items.every((p) => p.category === 'fashion')).toBe(true);
  const sale = queryProducts({ sale: true });
  expect(sale.items.every((p) => p.compareAt !== null)).toBe(true);
  const cheap = queryProducts({ sort: 'price-asc' });
  expect(cheap.items[0].price).toBeLessThanOrEqual(cheap.items[1].price);
});

test('queryProducts paginates', () => {
  const page1 = queryProducts({ perPage: 9 });
  expect(page1.pages).toBe(3);
  expect(page1.items).toHaveLength(9);
  expect(queryProducts({ perPage: 9, page: 99 }).page).toBe(3);
});

test('formatPHP uses peso sign and separators', () => {
  expect(formatPHP(1290)).toBe('₱1,290');
  expect(formatPHP(24990)).toBe('₱24,990');
  expect(formatPHP(0)).toBe('₱0');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd mobile && npx jest __tests__/catalog.test.ts`
Expected: FAIL because `../lib/data/catalog` does not exist.

- [ ] **Step 3: Port the catalogue and implement the helpers**

Copy the values from `../src/js/data/catalog.js` unchanged into `mobile/lib/data/catalog.ts`: the `img()` helper, the 8 categories, the 24-product `seed`, dates, gallery logic, specs, `reviews`, `demoOrders`, and `regions`. Add explicit types from `types/index.ts`. Keep `demo: true` on demo records.

Implement:

```ts
export const findProduct = (id: string): Product | null => products.find((p) => p.id === id) ?? null;

export const formatPHP = (value: number): string =>
  `₱${Math.round(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString('en-PH')}`;
```

`queryProducts` mirrors the web implementation: filter by category, trimmed lowercase search over name/categoryName/brand, min/max, rating, inStock (stock ≥ 1), sale (compareAt non-null); sorters `featured` (featured, then sold desc), `newest`, `price-asc`, `price-desc`, `rating`, `popular`; pagination clamped to `1..pages`.

`demoOrders` must produce the exact shape used by the web: `{ id, customer, email, date, status, payment, method, region, total, shipping, items, timeline, demo: true }`, with timeline steps as `{ label, date, done }`. Seed orders have no delivery choice — add `delivery: 'standard'` when mapping them so the `Order` type stays total.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx jest __tests__/catalog.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Typecheck and commit**

```bash
npx tsc --noEmit
git add mobile/types mobile/lib mobile/__tests__
git commit -m "feat(mobile): add typed demo catalogue and queries"
```

---

### Task 3: Pricing, coupons, shipping, and express delivery

**Files:**
- Create: `mobile/lib/pricing.ts`
- Test: `mobile/__tests__/pricing.test.ts`

**Interfaces:**
- Consumes: types from Task 2.
- Produces:
  - `FREE_SHIPPING_THRESHOLD = 2500`, `SHIPPING_RATES = { metro: 99, provincial: 149 }`, `EXPRESS_FEE = 150`.
  - `COUPONS: Record<string, Coupon>`.
  - `lineTotal(item: { price: number; qty: number }): number`.
  - `subtotal(items: Array<{ price: number; qty: number }>): number`.
  - `couponFor(code?: string | null): Coupon | null`.
  - `discountFor(coupon: Coupon | null, sub: number): number`.
  - `isMetro(region: string): boolean`.
  - `shippingFor(region: string, sub: number, coupon: Coupon | null): number`.
  - `totals(args: { items: Array<{ price: number; qty: number }>; coupon?: Coupon | null; region?: string; delivery?: DeliveryMethod }): { subtotal: number; discount: number; shipping: number; express: number; total: number; itemCount: number }`.

- [ ] **Step 1: Write the failing tests**

```ts
import { couponFor, discountFor, shippingFor, totals } from '../lib/pricing';

test('VYROX10 takes ten percent with a 500 cap', () => {
  expect(discountFor(couponFor('vyrox10'), 1290)).toBe(129);
  expect(discountFor(couponFor('  VYROX10 '), 6000)).toBe(500);
});

test('URBAN500 needs a 3000 minimum', () => {
  expect(discountFor(couponFor('URBAN500'), 2999)).toBe(0);
  expect(discountFor(couponFor('URBAN500'), 3000)).toBe(500);
});

test('unknown coupons resolve to null', () => {
  expect(couponFor('DROP20')).toBeNull();
  expect(couponFor('')).toBeNull();
});

test('shipping is metro 99, provincial 149, free at 2500', () => {
  expect(shippingFor('Metro Manila', 1000, null)).toBe(99);
  expect(shippingFor('Cebu', 1000, null)).toBe(149);
  expect(shippingFor('Cebu', 2500, null)).toBe(0);
  expect(shippingFor('Cebu', 1000, couponFor('FREESHIP'))).toBe(0);
  expect(shippingFor('Cebu', 0, null)).toBe(0);
});

test('totals add express on top of base shipping', () => {
  const items = [{ price: 1000, qty: 2 }];
  const standard = totals({ items, region: 'Cebu' });
  expect(standard).toMatchObject({ subtotal: 2000, discount: 0, shipping: 149, express: 0, total: 2149, itemCount: 2 });
  const express = totals({ items, region: 'Cebu', delivery: 'express' });
  expect(express).toMatchObject({ shipping: 149, express: 150, total: 2299 });
  const freeExpress = totals({ items: [{ price: 3000, qty: 1 }], region: 'Cebu', delivery: 'express' });
  expect(freeExpress).toMatchObject({ shipping: 0, express: 150, total: 3150 });
});

test('totals never go negative and apply coupons', () => {
  const result = totals({ items: [{ price: 1000, qty: 1 }], coupon: couponFor('URBAN500'), region: 'Metro Manila' });
  expect(result.total).toBe(1099);
  expect(totals({ items: [], coupon: couponFor('VYROX10') }).total).toBe(0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd mobile && npx jest __tests__/pricing.test.ts`
Expected: FAIL because `../lib/pricing` does not exist.

- [ ] **Step 3: Implement `pricing.ts`**

Port the web rules exactly, adding express:

```ts
export const totals = ({ items = [], coupon = null, region = 'Metro Manila', delivery = 'standard' }) => {
  const sub = subtotal(items);
  const discount = discountFor(coupon, sub);
  const shipping = shippingFor(region, sub, coupon);
  const express = delivery === 'express' && sub > 0 ? EXPRESS_FEE : 0;
  const total = Math.max(0, sub - discount + shipping + express);
  return { subtotal: sub, discount, shipping, express, total, itemCount: items.reduce((n, i) => n + Number(i.qty), 0) };
};
```

Use the same `METRO_MANILA` substring list as `src/js/pricing.js`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx jest __tests__/pricing.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Typecheck and commit**

```bash
npx tsc --noEmit
git add mobile/lib/pricing.ts mobile/__tests__/pricing.test.ts
git commit -m "feat(mobile): port pricing, coupons, shipping, express"
```

---

### Task 4: Cart, wishlist, compare, and recently viewed logic

**Files:**
- Create: `mobile/lib/store/cart.ts`
- Create: `mobile/lib/store/wishlist.ts`
- Create: `mobile/lib/store/compare.ts`
- Create: `mobile/lib/store/recently.ts`
- Test: `mobile/__tests__/store-lists.test.ts`

**Interfaces:**
- Consumes: `Product`, `CartLine` from Task 2.
- Produces:
  - `lineKey(id: string, color?: string, size?: string): string`.
  - `addToCart(lines: CartLine[], product: Product | null, opts?: { qty?: number; color?: string; size?: string }): { ok: boolean; lines: CartLine[]; reason?: 'missing' | 'stock'; available?: number }`.
  - `updateQty(lines: CartLine[], key: string, qty: number, stock: number): CartLine[]`.
  - `removeLine(lines: CartLine[], key: string): CartLine[]`.
  - `cartCount(lines: CartLine[]): number`.
  - `toggleWishlist(ids: string[], id: string): string[]`, `removeWishlist(ids: string[], id: string): string[]`.
  - `COMPARE_MAX = 4`, `addCompared(ids: string[], id: string): { ids: string[]; added: boolean; reason?: 'max' | 'exists' }`, `removeCompared(ids: string[], id: string): string[]`.
  - `addRecentlyViewed(ids: string[], id: string, max?: number): string[]`.

- [ ] **Step 1: Write the failing tests**

```ts
import { addToCart, cartCount, lineKey, removeLine, updateQty } from '../lib/store/cart';
import { addCompared, COMPARE_MAX, removeCompared } from '../lib/store/compare';
import { products } from '../lib/data/catalog';
import { toggleWishlist } from '../lib/store/wishlist';

const tee = products.find((p) => p.id === 'fashion-tee')!;

test('addToCart merges variants and guards stock', () => {
  const small = addToCart([], tee, { qty: 2, color: 'Black', size: 'M' });
  expect(small.ok).toBe(true);
  expect(small.lines).toEqual([{ key: lineKey('fashion-tee', 'Black', 'M'), id: 'fashion-tee', qty: 2, color: 'Black', size: 'M' }]);
  const merged = addToCart(small.lines, tee, { qty: 1, color: 'Black', size: 'M' });
  expect(merged.lines[0].qty).toBe(3);
  const blocked = addToCart(merged.lines, tee, { qty: 100, color: 'Black', size: 'M' });
  expect(blocked.ok).toBe(false);
  expect(blocked.reason).toBe('stock');
  expect(blocked.available).toBe(tee.stock);
});

test('addToCart rejects unknown and out-of-stock products', () => {
  expect(addToCart([], null).reason).toBe('missing');
  const soldOut = { ...tee, stock: 0 };
  expect(addToCart([], soldOut).reason).toBe('stock');
});

test('updateQty clamps and removes at zero', () => {
  const lines = addToCart([], tee, { qty: 2 }).lines;
  const key = lines[0].key;
  expect(updateQty(lines, key, 900, tee.stock)[0].qty).toBe(tee.stock);
  expect(updateQty(lines, key, 0, tee.stock)).toEqual([]);
  expect(removeLine(lines, key)).toEqual([]);
  expect(cartCount(lines)).toBe(2);
});

test('wishlist toggles', () => {
  expect(toggleWishlist([], 'a')).toEqual(['a']);
  expect(toggleWishlist(['a'], 'a')).toEqual([]);
});

test('compare caps at four and ignores duplicates', () => {
  const added = ['a', 'b', 'c', 'd'].reduce((ids, id) => addCompared(ids, id).ids, [] as string[]);
  expect(added).toHaveLength(COMPARE_MAX);
  expect(addCompared(added, 'e').reason).toBe('max');
  expect(addCompared(added, 'a').reason).toBe('exists');
  expect(removeCompared(added, 'a')).toEqual(['b', 'c', 'd']);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd mobile && npx jest __tests__/store-lists.test.ts`
Expected: FAIL because the store modules do not exist.

- [ ] **Step 3: Implement the pure reducers**

Port `store.js` behaviour exactly: default the variant to the product's first colour/size; reject missing/zero-stock products; cap quantity at stock; treat `qty <= 0` as removal; wishlist prepends new ids; compare returns reasons `max` and `exists`; recently viewed keeps the newest 8 unique ids.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx jest __tests__/store-lists.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Typecheck and commit**

```bash
npx tsc --noEmit
git add mobile/lib/store mobile/__tests__/store-lists.test.ts
git commit -m "feat(mobile): add cart, wishlist, compare reducers"
```

---

### Task 5: Orders, addresses, account, storage, providers, and theme

**Files:**
- Create: `mobile/lib/store/orders.ts`
- Create: `mobile/lib/store/addresses.ts`
- Create: `mobile/lib/store/account.ts`
- Create: `mobile/lib/store/storage.ts`
- Create: `mobile/lib/store/StoreProvider.tsx`
- Create: `mobile/lib/theme/tokens.ts`
- Create: `mobile/lib/theme/ThemeProvider.tsx`
- Test: `mobile/__tests__/store-records.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4 plus `AsyncStorage`.
- Produces:
  - `createOrder(input: { items: OrderItem[]; totals: ReturnType<typeof totals>; customer: string; email: string; phone?: string; address: string; region: string; delivery: DeliveryMethod; payment: PaymentMethod; reference?: string; coupon?: string | null; now?: Date }): Order`.
  - `mergeOrders(seed: Order[], local: Order[]): Order[]`.
  - `defaultAddresses: Address[]`, `upsertAddress(list: Address[], address: Address): Address[]`, `removeAddress(list: Address[], id: string): Address[]`, `setDefaultAddress(list: Address[], id: string): Address[]`.
  - `isSignedIn(value: unknown): boolean`.
  - `getDemoAccount(): { firstName: string; lastName: string; email: string; phone: string; since: string; tier: string; points: number; demo: true }` — Mika Reyes, `mika.reyes@example.com`, `+63 917 420 8841`, `March 2025`, `VYROX Red`, `1840`.
  - `KEYS` constant, `storage.get<T>(key, fallback): Promise<T>`, `storage.set(key, value): Promise<void>`, `storage.clearDemo(): Promise<void>`.
  - `useStore(): { hydrated: boolean; cart: CartLine[]; cartCount: number; addToCart(id: string, opts?): { ok: boolean; reason?: string }; setQty(key, qty): void; removeFromCart(key): void; clearCart(): void; wishlist: string[]; toggleWishlist(id): void; compared: string[]; addCompared(id): { added: boolean; reason?: string }; removeCompared(id): void; recent: string[]; addRecent(id): void; orders: Order[]; addOrder(order): void; addresses: Address[]; saveAddress(address): void; deleteAddress(id): void; makeDefaultAddress(id): void; signedIn: boolean; signIn(): void; signOut(): void; resetDemo(): Promise<void> }`.
  - `useTheme(): { mode: ThemeMode; colors: ThemeColors; toggle(): void; setMode(mode: ThemeMode): void }`.
  - `ThemeColors` keys: `bg, surface, panel, line, text, subtle, muted, red, redDark, redBright, white, ink`.

- [ ] **Step 1: Write the failing record tests**

```ts
import { createOrder, mergeOrders } from '../lib/store/orders';
import { defaultAddresses, removeAddress, setDefaultAddress, upsertAddress } from '../lib/store/addresses';
import { isSignedIn } from '../lib/store/account';
import { demoOrders } from '../lib/data/catalog';

const totals = { subtotal: 2000, discount: 0, shipping: 149, express: 0, total: 2149, itemCount: 1 };

test('createOrder snapshots items and starts pending', () => {
  const order = createOrder({
    items: [{ id: 'fashion-tee', name: 'Tee', qty: 2, price: 1000, color: 'Black', size: 'M' }],
    totals,
    customer: 'Mika Reyes',
    email: 'mika@example.com',
    address: 'Makati',
    region: 'Metro Manila',
    delivery: 'standard',
    payment: 'cod',
    now: new Date('2026-12-11T10:00:00Z')
  });
  expect(order.id).toMatch(/^VYX-\d{4}-\d{4}$/);
  expect(order.status).toBe('pending');
  expect(order.payment).toBe('unpaid');
  expect(order.method).toBe('COD');
  expect(order.items[0]).toMatchObject({ id: 'fashion-tee', qty: 2 });
  expect(order.timeline[0]).toMatchObject({ label: 'Order placed', done: true });
  expect(order.timeline.slice(1).every((s) => !s.done)).toBe(true);
  expect(order.demo).toBe(true);
});

test('createOrder marks non-COD payments pending', () => {
  const order = createOrder({
    items: [], totals, customer: 'A', email: 'a@b.c', address: 'Cebu', region: 'Cebu',
    delivery: 'express', payment: 'gcash', now: new Date('2026-12-11T10:00:00Z')
  });
  expect(order.payment).toBe('pending');
  expect(order.method).toBe('GCash');
  expect(order.delivery).toBe('express');
});

test('mergeOrders puts local orders first without duplicates', () => {
  const local = [{ ...demoOrders[0], id: 'VYX-2612-0001' }];
  const merged = mergeOrders(demoOrders, local);
  expect(merged[0].id).toBe('VYX-2612-0001');
  expect(merged).toHaveLength(11);
  expect(mergeOrders(demoOrders, [demoOrders[0]])).toHaveLength(10);
});

test('addresses upsert, default, and remove', () => {
  const list = [{ ...defaultAddresses[0] }];
  const added = upsertAddress(list, { ...defaultAddresses[1], id: 'ADR-3' });
  expect(added).toHaveLength(2);
  const defaulted = setDefaultAddress(added, 'ADR-3');
  expect(defaulted.find((a) => a.id === 'ADR-3')?.isDefault).toBe(true);
  expect(defaulted.find((a) => a.id !== 'ADR-3')?.isDefault).toBe(false);
  expect(removeAddress(defaulted, 'ADR-3')).toHaveLength(1);
});

test('account flag accepts only true', () => {
  expect(isSignedIn({ signedIn: true })).toBe(true);
  expect(isSignedIn({ signedIn: false })).toBe(false);
  expect(isSignedIn(null)).toBe(false);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd mobile && npx jest __tests__/store-records.test.ts`
Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement records, storage, and providers**

- `orders.ts`: id `${YY}${MM}-${4 random digits}` prefixed `VYX-`; method mapping `gcash → GCash`, `maya → Maya`, `cod → COD`, `bank → Bank Transfer`; payment `cod ? 'unpaid' : 'pending'`; timeline `Order placed` done with ISO date, then `Payment verification`, `Processing`, `Ready to ship`, `Shipped`, `Delivered` all not done. `mergeOrders` dedupes by id, local first.
- `addresses.ts`: seed `Home` (`ADR-1`, default) and `Studio` (`ADR-2`) exactly as the web. Upsert by id, default is exclusive.
- `account.ts`: `isSignedIn(value)` returns `value?.signedIn === true`.
- `storage.ts`: generic AsyncStorage JSON read/write with try/catch fallback; `clearDemo` removes all eight keys.
- `StoreProvider.tsx`: load all keys on mount, set `hydrated` only after every key resolves, write through on each mutation, expose the exact API above. Account state is `{ signedIn: boolean }` in `vyrox_account_v1`. Wrap children in `ToastProvider` later (Task 6 wires it).
- `tokens.ts` exact values — light: `bg #FFFFFF`, `surface #FFFFFF`, `panel #F5F5F5`, `line #E1E1E4`, `text #111111`, `subtle #52525B`, `muted #A1A1AA`; dark: `bg #111111`, `surface #161618`, `panel #1C1C1F`, `line #2A2A2E`, `text #FAFAFA`, `subtle #A1A1AA`, `muted #71717A`; both: `red #E31B32`, `redDark #C4162B`, `redBright #F0354B`, `white #FFFFFF`, `ink #111111`.
- `ThemeProvider.tsx`: default to `Appearance.getColorScheme()`, persist `vyrox_theme_v1` as `'light' | 'dark'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx jest __tests__/store-records.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Typecheck and commit**

```bash
npx tsc --noEmit
git add mobile/lib/store mobile/lib/theme mobile/__tests__/store-records.test.ts
git commit -m "feat(mobile): add orders, addresses, account, persistence and theme"
```

---

### Task 6: VYROX component library

**Files:**
- Create: `mobile/components/Button.tsx`, `Input.tsx`, `Badge.tsx`, `Price.tsx`, `RatingStars.tsx`, `QtyStepper.tsx`, `EmptyState.tsx`, `Sheet.tsx`, `ScreenHeader.tsx`, `ProductCard.tsx`, `CategoryTile.tsx`, `ProductImage.tsx`, `Toast.tsx`, `SectionTitle.tsx`
- Create: `mobile/lib/useReducedMotion.ts`

**Interfaces:**
- Consumes: `useTheme`, `formatPHP`, `Product`, `Category`.
- Produces: the components used by every screen, with these props:
  - `Button { label: string; onPress: () => void; variant?: 'primary' | 'outline' | 'dark' | 'ghost'; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode; disabled?: boolean; loading?: boolean; fullWidth?: boolean }`
  - `Input` extends `TextInputProps` with `label: string; error?: string`.
  - `Badge { label: string; tone?: 'red' | 'neutral' | 'success' }`
  - `Price { amount: number; compareAt?: number | null; size?: 'sm' | 'md' | 'lg' }`
  - `RatingStars { rating: number; count?: number }`
  - `QtyStepper { qty: number; onChange: (qty: number) => void; max?: number; disabled?: boolean }`
  - `ProductCard { product: Product }`, `CategoryTile { category: Category }`
  - `ProductImage { uri: string; label: string; style?: StyleProp<ImageStyle> }` — renders `expo-image`, and on error shows a fixed `panel` block with the category label and a red slash.
  - `EmptyState { title: string; body?: string; actionLabel?: string; onAction?: () => void }`
  - `Sheet { visible: boolean; onClose: () => void; title?: string; children: ReactNode }`
  - `ScreenHeader { title: string; subtitle?: string; back?: boolean; right?: ReactNode }`
  - `SectionTitle { eyebrow?: string; title: string; action?: { label: string; onPress: () => void } }`
  - `ToastProvider`, `useToast(): { show(message: string, opts?: { title?: string }) => void }`
  - `useReducedMotion(): boolean`
  - `useTheme()` from Task 5.

- [ ] **Step 1: Implement the components**

Rules: display text uses the Anton font family loaded in Task 7; labels use Inter; primary button is red with white text and shades to `redDark` on press; outline uses a 1px `line` border and fills with ink/white depending on mode; all buttons have a minimum height of 44; card borders are 1px `line`; uppercase microcopy uses `letterSpacing: 2` if `wide` or `3` if `brand`.

- [ ] **Step 2: Implement motion and toast**

`useReducedMotion` reads `AccessibilityInfo.isReduceMotionEnabled()` and subscribes to changes. Toast renders a bottom-anchored ink panel with red accent, auto-dismisses after 2.6s, and exposes `show`.

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: typecheck passes; temporarily importing a couple of components into the root screen renders them without redbox. Remove the temporary usage before committing.

- [ ] **Step 4: Commit**

```bash
git add mobile/components mobile/lib/useReducedMotion.ts
git commit -m "feat(mobile): add VYROX component library"
```

---

### Task 7: App shell, fonts, providers, and tabs

**Files:**
- Modify: `mobile/app/_layout.tsx`
- Create: `mobile/app/(tabs)/_layout.tsx`
- Create: `mobile/app/(tabs)/index.tsx` (placeholder Home), `shop.tsx`, `saved.tsx`, `bag.tsx`, `account.tsx` (placeholders for now)
- Create: `mobile/lib/fonts.ts`

**Interfaces:**
- Consumes: `StoreProvider`, `ThemeProvider`, `ToastProvider`, `useStore`, `useTheme`.
- Produces: a five-tab app (Home, Shop, Saved, Bag, Account) with themed chrome and a bag count badge.

- [ ] **Step 1: Load fonts and gate the splash**

`lib/fonts.ts` exports `useAppFonts()` using `useFonts` with `Anton_400Regular`, `Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`. In `app/_layout.tsx`: `SplashScreen.preventAutoHideAsync()`, render `null` until fonts are loaded **and** the store is hydrated, then `SplashScreen.hideAsync()`. Order providers: `ThemeProvider → StoreProvider → ToastProvider → Stack`. Set `Stack` screens `headerShown: false` and the app background from theme.

- [ ] **Step 2: Build the tab bar**

Tabs: `index` (Home), `shop` (Shop), `saved` (Saved), `bag` (Bag), `account` (Account). Use lucide icons (`House`, `Search`/`Store`, `Heart`, `ShoppingBag`, `User`). Active tint `#E31B32`, inactive tint from theme `subtle`. Bag tab shows a red count badge when `cartCount > 0`. Tab bar background `surface`, top border `line`.

- [ ] **Step 3: Placeholder screens**

Each tab renders `ScreenHeader` + `EmptyState`/`Text` so navigation is testable.

- [ ] **Step 4: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: app opens to Home with five tabs in both light and dark mode; bag badge appears after adding a test line (manually seed AsyncStorage or skip, covered in Task 11).

- [ ] **Step 5: Commit**

```bash
git add mobile/app mobile/lib/fonts.ts
git commit -m "feat(mobile): add app shell, fonts and tab navigation"
```

---

### Task 8: Home screen

**Files:**
- Modify: `mobile/app/(tabs)/index.tsx`
- Create: `mobile/components/Hero.tsx`, `mobile/components/AnnouncementStrip.tsx`
- Create: `mobile/components/ProductRail.tsx`

**Interfaces:**
- Consumes: `categories`, `products`, `queryProducts`, `ProductCard`, `CategoryTile`, `Button`, `useTheme`.
- Produces: the Home screen.

- [ ] **Step 1: Implement Home**

Sections in order: announcement strip (Free shipping over ₱2,500 · COD nationwide · GCash/Maya/Bank), hero with eyebrow `New season / Vol. 04` and display headline `YOUR WORLD. YOUR RULES.` (last line red), two CTAs — **Shop the edit** (primary, pushes `/shop`) and **New arrivals** (outline, pushes `/shop?sort=newest`) — a three-stat row (Pieces 24+ · Rating 4.8 · Shipping PH), a horizontal category rail using `CategoryTile` (push `/category/[slug]`), **Featured** and **Best sellers** product rails (`ProductRail` uses horizontal `FlatList`, push `/product/[id]`), and an editorial band with a red CTA to About.

Use `ScrollView` with safe-area padding, `contentContainerStyle` bottom padding for the tab bar.

- [ ] **Step 2: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: Home scrolls smoothly; every CTA and card navigates to a real route (placeholder screens acceptable); layout holds in light and dark.

- [ ] **Step 3: Commit**

```bash
git add mobile/app/(tabs)/index.tsx mobile/components/Hero.tsx mobile/components/AnnouncementStrip.tsx mobile/components/ProductRail.tsx
git commit -m "feat(mobile): build themed home screen"
```

---

### Task 9: Shop, search, filters, sort, and category

**Files:**
- Modify: `mobile/app/(tabs)/shop.tsx`
- Create: `mobile/app/search.tsx`
- Create: `mobile/app/category/[slug].tsx`
- Create: `mobile/components/FilterSheet.tsx`, `mobile/components/SortSheet.tsx`, `mobile/components/ProductGrid.tsx`

**Interfaces:**
- Consumes: `queryProducts`, `categories`, `ScreenHeader`, `ProductCard`, `Sheet`, `Input`, `EmptyState`, `useTheme`.
- Produces: shop browsing with URL-independent local state.

- [ ] **Step 1: Build Shop**

Header `SHOP ALL`, result count, search field that pushes `/search`, a horizontal category chip row (`All` + 8 categories), Sort button opening `SortSheet` (Featured, Newest, Best selling, Top rated, Price low→high, Price high→low), Filter button opening `FilterSheet` (min/max price numeric inputs, minimum rating chips 4+/4.5+, in-stock switch, on-sale switch, Apply/Clear). Two-column `ProductGrid` with `numColumns={2}`, 8px gutter, `onEndReached` load-more via `perPage: 9`, bottom loader, empty state with Clear filters.

- [ ] **Step 2: Build Search**

`/search` screen with autofocus input, debounced 200ms query, suggestions from `queryProducts({ q, perPage: 6 })`, and a results grid when a query exists. Empty query shows recent searches? No — show "Try: headphones, jacket, serum" chips.

- [ ] **Step 3: Build Category**

`/category/[slug]` resolves the category by slug; unknown slug shows `EmptyState` with a back action. Shows tagline, count, and a filtered `ProductGrid` for that category with the same sort sheet.

- [ ] **Step 4: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: filtering, sorting, search, load-more, and category drill-in all update results; no horizontal scroll on a 320pt width.

- [ ] **Step 5: Commit**

```bash
git add mobile/app/\(tabs\)/shop.tsx mobile/app/search.tsx mobile/app/category mobile/components/FilterSheet.tsx mobile/components/SortSheet.tsx mobile/components/ProductGrid.tsx
git commit -m "feat(mobile): add shop, search, filters and category screens"
```

---

### Task 10: Product detail

**Files:**
- Create: `mobile/app/product/[id].tsx`
- Create: `mobile/components/Gallery.tsx`, `mobile/components/VariantPicker.tsx`, `mobile/components/ReviewList.tsx`

**Interfaces:**
- Consumes: `findProduct`, `reviews`, `useStore`, `useToast`, `Price`, `RatingStars`, `QtyStepper`, `Button`, `Badge`, `ProductImage`.
- Produces: the product screen and its purchase actions.

- [ ] **Step 1: Implement the screen**

If `findProduct(id)` is `null`, render a not-found `EmptyState` with a "Back to shop" action. Otherwise: horizontal paged gallery with dots, badge, brand, name, rating + review count, `Price`, stock message ("Only N left" when stock ≤ 10, "Sold out" at 0), colour chips and size chips (only when `sizes.length > 0`), `QtyStepper` capped at stock, **Add to bag** (toast + stays on screen) and **Buy now** (adds then pushes `/checkout`), wishlist heart and compare action in the header. Below: description, specs table, reviews for this product (approved only), related products (same category, max 4, excluding current).

On mount call `addRecent(id)`.

Add-to-bag failure reasons: `missing` → "Product unavailable", `stock` → "Only N in stock".

- [ ] **Step 2: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: variants change the cart key; sold-out product cannot be added; unknown id shows not-found; wishlist/compare reflect in Saved tab.

- [ ] **Step 3: Commit**

```bash
git add mobile/app/product mobile/components/Gallery.tsx mobile/components/VariantPicker.tsx mobile/components/ReviewList.tsx
git commit -m "feat(mobile): add product detail with variants and reviews"
```

---

### Task 11: Bag and coupon

**Files:**
- Modify: `mobile/app/(tabs)/bag.tsx`
- Create: `mobile/components/CouponField.tsx`, `mobile/components/SummaryRows.tsx`

**Interfaces:**
- Consumes: `useStore`, `totals`, `couponFor`, `formatPHP`, `Price`, `QtyStepper`, `ProductImage`, `Button`, `useToast`.
- Produces: the Bag screen with local coupon state.

- [ ] **Step 1: Implement Bag**

Show a loading state until `useStore().hydrated`. Lines show image, name, variant (`colour · size`), `Price`, `QtyStepper` (max = stock), remove (with toast). `CouponField`: uppercase input, Apply/Clear; on apply, `couponFor` must resolve, then show `VYROX10 applied` or reason: "Code not recognised", "Minimum ₱3,000 not met". `SummaryRows` shows Subtotal, Discount (red, only when > 0), Shipping (or "Free"), and Total. Checkout CTA disabled and labelled "Bag is empty" when empty; otherwise pushes `/checkout`. Empty state with "Shop the edit".

- [ ] **Step 2: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: qty clamps to stock; removing the last line shows the empty state; coupon totals match `pricing.ts`; bag badge updates.

- [ ] **Step 3: Commit**

```bash
git add mobile/app/\(tabs\)/bag.tsx mobile/components/CouponField.tsx mobile/components/SummaryRows.tsx
git commit -m "feat(mobile): add bag with coupons and totals"
```

---

### Task 12: Three-step checkout and confirmation

**Files:**
- Create: `mobile/app/checkout/index.tsx`
- Create: `mobile/app/confirmation/[orderId].tsx`
- Create: `mobile/components/CheckoutSteps.tsx`, `mobile/components/PaymentOption.tsx`, `mobile/components/DeliveryOption.tsx`

**Interfaces:**
- Consumes: `useStore`, `totals`, `createOrder`, `regions`, `getDemoAccount`, `formatPHP`, `Input`, `Button`, `Sheet`, `useToast`.
- Produces: order placement and confirmation.

- [ ] **Step 1: Build step 1 — contact and address**

Fields: first name, last name, email, phone, line 1, line 2 (optional), city, region (`regions` selector), postal. Prefill from the default address and demo account when present. Validate required fields and email format; inline errors. A "Save to address book" switch saves the address via `saveAddress` before continuing.

- [ ] **Step 2: Build step 2 — delivery and payment**

Delivery radio: Standard (3–5 days, computed shipping) and Express (1–2 days, +₱150). Payment radio: GCash, Maya, Cash on delivery, Bank transfer, each with a one-line note. For non-COD, show an optional reference input and a "Add proof of payment" button using `expo-image-picker` (`launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 })`); on pick, show a local preview and filename only. Display the live total for the selected delivery.

- [ ] **Step 3: Build step 3 — review and place order**

Summarise contact, address, delivery, payment, items, and totals. Place order builds the order via `createOrder`, calls `addOrder`, `clearCart`, shows the toast "Demo order created. Payment is not captured.", then `router.replace('/confirmation/' + order.id)`.

Step header shows `1 Details · 2 Delivery · 3 Review`; Back moves one step; leaving checkout keeps the cart.

- [ ] **Step 4: Build confirmation**

Resolve the order by id from `useStore().orders`; unknown id shows not-found. Show order id, `Order placed`, payment wording ("Awaiting verification" for pending, "Unpaid · on delivery" for COD), item summary, total, and CTAs **Track order** (`/orders/[id]`) and **Continue shopping** (`/shop`).

- [ ] **Step 5: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: validation blocks empty required fields; standard vs express changes the total by ₱150; placing an order clears the bag, adds an order, and confirmation shows the right payment wording; the picked proof image is not persisted after leaving.

- [ ] **Step 6: Commit**

```bash
git add mobile/app/checkout mobile/app/confirmation mobile/components/CheckoutSteps.tsx mobile/components/PaymentOption.tsx mobile/components/DeliveryOption.tsx
git commit -m "feat(mobile): add checkout flow and order confirmation"
```

---

### Task 13: Orders list and tracking detail

**Files:**
- Create: `mobile/app/orders/index.tsx`
- Create: `mobile/app/orders/[id].tsx`
- Create: `mobile/components/OrderCard.tsx`, `mobile/components/Timeline.tsx`, `mobile/components/StatusBadge.tsx`

**Interfaces:**
- Consumes: `useStore().orders`, `formatPHP`, `ScreenHeader`, `EmptyState`, `Timeline`.
- Produces: order history and tracking.

- [ ] **Step 1: Build the list**

Status filter chips: All, Pending, Processing, Ready, Shipped, Delivered, Cancelled. `OrderCard` shows id, date, item count, total, status badge, payment badge. Empty state when the filter has no matches. Tapping opens `/orders/[id]`.

- [ ] **Step 2: Build detail**

Show status + payment badges, timeline (done steps red/ink, pending muted), shipping address, delivery method, payment method and reference (or "—"), items with image/name/qty/price, and totals (subtotal, discount, shipping, express when > 0, total). Unknown id shows not-found.

Payment wording: `paid` → "Paid · verified (sample)", `pending` → "Awaiting verification", `refunded` → "Refunded (sample)", otherwise "Unpaid · on delivery".

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: the 10 seeded orders plus the newly placed order appear; filters work; the new order's first timeline step is done and the rest pending.

- [ ] **Step 4: Commit**

```bash
git add mobile/app/orders mobile/components/OrderCard.tsx mobile/components/Timeline.tsx mobile/components/StatusBadge.tsx
git commit -m "feat(mobile): add order history and tracking"
```

---

### Task 14: Wishlist and compare

**Files:**
- Modify: `mobile/app/(tabs)/saved.tsx`
- Create: `mobile/app/compare.tsx`
- Create: `mobile/components/CompareRow.tsx`

**Interfaces:**
- Consumes: `useStore`, `findProduct`, `ProductGrid`/`ProductCard`, `EmptyState`, `Button`, `Price`.
- Produces: Saved tab with two segments (Wishlist / Compare).

- [ ] **Step 1: Build Wishlist**

Segment control at top. Wishlist grid using the saved ids mapped through `findProduct` (skip missing). Each card has the standard product tap plus a remove action; an empty state links to Shop. A "Move all to bag" action adds each available product and toasts with the count, skipping sold-out products.

- [ ] **Step 2: Build Compare**

Compare list up to 4. A horizontally scrollable table: rows for Image, Price, Rating, Stock, Category, and the first three specs. A sticky first column of labels. Each product column has a remove button. Empty state explains the 4-item limit and links to Shop. Adding the 5th product on the Product screen toasts "Compare holds up to 4 items".

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: wishlist and compare persist across restart; removing updates both the Saved tab and product screen; compare never exceeds 4.

- [ ] **Step 4: Commit**

```bash
git add mobile/app/\(tabs\)/saved.tsx mobile/app/compare.tsx mobile/components/CompareRow.tsx
git commit -m "feat(mobile): add wishlist and compare"
```

---

### Task 15: Account, addresses, and demo auth

**Files:**
- Modify: `mobile/app/(tabs)/account.tsx`
- Create: `mobile/app/profile/addresses.tsx`
- Create: `mobile/app/auth/login.tsx`, `register.tsx`, `forgot-password.tsx`
- Create: `mobile/components/AddressForm.tsx`

**Interfaces:**
- Consumes: `useStore`, `useTheme`, `getDemoAccount`, `Input`, `Button`, `Sheet`, `useToast`.
- Produces: guest/signed-in account, address CRUD, cosmetic auth.

- [ ] **Step 1: Build Account**

Guest state: `SIGN IN (DEMO)` button, note "Demo only — nothing is stored", links to Orders, Addresses, Wishlist, Compare, About, Contact, FAQ, Privacy, Terms; theme toggle; `Reset demo data` with a confirm dialog that calls `resetDemo()`.
Signed-in state: Mika Reyes card (`mika.reyes@example.com`, `VYROX Red`, `1,840 pts`, `DEMO ACCOUNT` badge), Sign out (does not clear data), same links/toggle/reset.

- [ ] **Step 2: Build Addresses**

List saved addresses with a default badge; actions: Set default, Edit, Delete (confirm). Add/Edit uses `AddressForm` with the same required validation as checkout; `label` is free text (Home, Studio, etc.). Guard against deleting the last address? Allow it; checkout then requires inline entry.

- [ ] **Step 3: Build Auth**

Login: email + password fields, demo note, Sign in → `signIn()` then `router.replace('/(tabs)/account')`. Register: first/last name, email, password, confirm password, validation → `signIn()`. Forgot: email → local success message. Never store or log passwords.

- [ ] **Step 4: Verify**

```bash
npx tsc --noEmit
npx expo start
```
Expected: guest checkout works; signing in swaps the Account card; signing out keeps bag, wishlist, orders, addresses; reset returns to guest and clears data; address CRUD updates checkout prefill.

- [ ] **Step 5: Commit**

```bash
git add mobile/app/\(tabs\)/account.tsx mobile/app/profile mobile/app/auth mobile/components/AddressForm.tsx
git commit -m "feat(mobile): add account, addresses and demo auth"
```

---

### Task 16: Content screens, accessibility, and release QA

**Files:**
- Create: `mobile/app/content/[slug].tsx`
- Create: `mobile/components/Accordion.tsx`
- Create: `mobile/README.md`
- Modify: screens as needed for accessibility fixes

**Interfaces:**
- Consumes: everything prior.
- Produces: the five content screens, a tester README, and a green verification run.

- [ ] **Step 1: Build content**

`content/[slug]` supports `about`, `contact`, `faq`, `privacy`, `terms`; unknown slug shows not-found.
- About: manifesto, three value blocks, a short brand timeline.
- Contact: studio details + validated local form (name, email, message) that only shows a success state.
- FAQ: searchable accordion with at least 8 questions (shipping, coupons, returns, payment, stock, tracking, sizing, demo data).
- Privacy/Terms: concise demo policy copy stating no data leaves the device.

- [ ] **Step 2: Accessibility and polish pass**

Check every icon-only button has `accessibilityLabel`; touch targets ≥ 44; text scales with font size; safe-area insets on all screens; keyboard dismissal on scroll; light/dark contrast; reduce-motion respected; no horizontal overflow at 320pt; remote image failures show the fallback panel.

- [ ] **Step 3: Write the tester README**

Document: what the app is, demo-only warning, `cd mobile && npm install && npx expo start`, scanning with Expo Go, available demo actions (coupons, payment methods, reset), and known limits (no backend, remote images need network, no admin).

- [ ] **Step 4: Full verification**

```bash
cd mobile
npx tsc --noEmit
npm test
npx expo-doctor
npx expo start
```

Expected: typecheck 0 errors; all Jest tests pass; expo-doctor reports no blocking issues; manual smoke checklist from the spec passes in both themes on iOS and Android.

- [ ] **Step 5: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add content screens, accessibility and tester docs"
```

---

## Self-Review

**Spec coverage:** every screen in the spec maps to Tasks 8–16; business rules to Tasks 3–5; persistence/theme to Task 5; design system to Task 6; Expo Go run path to Tasks 1 and 16; no-backend/no-admin constraints to Global Constraints.

**Review Focus coverage:** hydration race (Task 5 `hydrated` + Task 11 gating); image failure (Task 6 `ProductImage` + Task 16 checklist); sign-out safety (Task 5 account test + Task 15 verification); coupon edges (Task 3 tests); small-screen text (Task 16 checklist).

**Type consistency:** `CartLine`, `Order`, `Address`, and `totals` return shapes are defined once in Tasks 2, 3, and 5 and reused by name in every later task.
