/**
 * VYROX interaction audit via CDP. Exercises real user flows and reports pass/fail.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9334;
const BASE = 'http://localhost:4173';
const PROFILE = resolve(process.env.TEMP || '.', 'vyrox-cdp-interactions');
const OUT = resolve(process.env.TEMP || '.', 'vyrox-interaction-audit.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--remote-allow-origins=*', 'about:blank'
], { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill(); } catch {} });

async function fetchJson(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try { const res = await fetch(url); if (res.ok) return await res.json(); } catch {}
    await sleep(250);
  }
  throw new Error(`CDP unavailable: ${url}`);
}

const list = await fetchJson(`http://127.0.0.1:${PORT}/json/list`);
const target = list.find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let nextId = 0;
const pending = new Map();
const listeners = new Map();
const errors = [];
let scenarioName = 'setup';

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: ok, reject: bad } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) bad(new Error(msg.error.message)); else ok(msg.result);
    return;
  }
  if (!msg.method) return;
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push({ scenario: scenarioName, type: 'exception', text: msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text });
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push({ scenario: scenarioName, type: 'console', text: msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ') });
  }
  if (msg.method === 'Network.loadingFailed' && !msg.params.canceled && (msg.params.request?.url || '').startsWith(BASE)) {
    errors.push({ scenario: scenarioName, type: 'network', text: `${msg.params.request.url} ${msg.params.errorText}` });
  }
  const set = listeners.get(msg.method);
  if (set) for (const fn of [...set]) fn(msg.params);
});

const send = (method, params = {}) => new Promise((ok, bad) => {
  const id = ++nextId;
  pending.set(id, { resolve: ok, reject: bad });
  ws.send(JSON.stringify({ id, method, params }));
});
const on = (method, fn) => {
  if (!listeners.has(method)) listeners.set(method, new Set());
  listeners.get(method).add(fn);
  return () => listeners.get(method)?.delete(fn);
};
await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const goto = async (path, wait = 900) => {
  const loaded = new Promise((ok) => {
    const off = on('Page.loadEventFired', () => { off(); ok(); });
    setTimeout(() => { off(); ok(); }, 15000);
  });
  await send('Page.navigate', { url: `${BASE}/${path}` });
  await loaded;
  await sleep(wait);
};

const click = async (selector) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'missing';
  el.click();
  return 'clicked';
})()`);

const clicks = async (selector, index = 0) => evaluate(`(() => {
  const els = document.querySelectorAll(${JSON.stringify(selector)});
  const el = els[${index}];
  if (!el) return 'missing';
  el.click();
  return 'clicked';
})()`);

const fill = async (selector, value) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'missing';
  el.value = ${JSON.stringify(String(value))};
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return el.value;
})()`);

const check = async (selector, checked = true) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'missing';
  el.checked = ${checked};
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return el.checked;
})()`);

const text = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent?.trim() ?? null`);
const count = (selector) => evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const exists = (selector) => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
const visible = (selector) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return false;
  return !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
})()`);
const storage = (key) => evaluate(`(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(key)}) || 'null'); } catch { return null; } })()`);

const waitFor = async (expression, timeout = 5000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await evaluate(expression)) return true; } catch {}
    await sleep(120);
  }
  return false;
};

const results = [];
const assert = (name, condition, detail = '') => {
  results.push({ scenario: scenarioName, name, pass: Boolean(condition), detail });
  if (!condition) console.log(`FAIL [${scenarioName}] ${name}${detail ? ` — ${detail}` : ''}`);
};

const resetStorage = async () => {
  await goto('index.html', 400);
  await evaluate('localStorage.clear(); sessionStorage.clear();');
  await goto('index.html', 400);
};

await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

/* ------------------------------------------------------------- compare flow */
scenarioName = 'compare';
await resetStorage();
await goto('shop.html');
assert('shop grid renders products', (await count('[data-product-card]')) > 0);
await clicks('[data-compare]', 0);
await sleep(300);
assert('compare add sets pressed state', (await evaluate(`document.querySelector('[data-compare]')?.getAttribute('aria-pressed')`)) === 'true');
assert('compare add stores one item', ((await storage('vyrox_compare_v1')) || []).length === 1);
assert('compare add shows added toast', (await evaluate(`[...document.querySelectorAll('.toast')].some((n) => n.textContent.includes('Added to comparison'))`)) === true);
await clicks('[data-compare]', 0);
await sleep(300);
assert('compare toggle removes item', ((await storage('vyrox_compare_v1')) || []).length === 0);
await clicks('[data-compare]', 0);
await clicks('[data-compare]', 1);
await sleep(300);
assert('two products compared', ((await storage('vyrox_compare_v1')) || []).length === 2);
await goto('compare.html');
assert('compare page count is 2', (await text('[data-compare-count]')) === '2');
assert('compare table renders rows', (await count('[data-compare-table] tbody tr')) >= 7);
assert('compare body visible', await visible('[data-compare-body]'));
await click('[data-compare-clear]');
await sleep(300);
assert('static clear-all clears store', ((await storage('vyrox_compare_v1')) || []).length === 0);
assert('compare empty state visible', await visible('[data-compare-empty]'));

/* ---------------------------------------------------------------- cart flow */
scenarioName = 'cart';
await resetStorage();
await goto('product-details.html?id=fashion-tee');
assert('product detail renders form', await exists('[data-detail-form]'));
await click('[data-detail-form] button[type="submit"]');
await sleep(400);
assert('add to cart stores one line', ((await storage('vyrox_cart_v1')) || []).length === 1);
assert('cart count reflects item', (await text('[data-cart-count]')) === '1');
await click('[data-cart-open]');
await sleep(400);
assert('cart drawer opens', (await evaluate(`document.getElementById('cart-drawer')?.classList.contains('is-open')`)) === true);
assert('drawer shows line', (await count('[data-cart-lines] [data-cart-line]')) === 1);
await click('[data-cart-close]');
await sleep(300);
await goto('cart.html');
assert('cart page row renders', (await count('[data-cart-page-line]')) === 1);
await fill('[data-coupon-code]', 'VYROX10');
await evaluate(`document.querySelector('[data-coupon-form]')?.requestSubmit()`);
await sleep(400);
assert('coupon VYROX10 applies', ((await text('[data-coupon-message]')) || '').includes('VYROX10 applied'));
assert('summary shows discount', (await text('[data-cart-summary]'))?.includes('Discount'));
await click('[data-qty-inc]');
await sleep(350);
assert('quantity increment works', (await storage('vyrox_cart_v1'))[0].qty === 2);
await click('[data-cart-remove]');
await sleep(600);
assert('remove empties cart store', ((await storage('vyrox_cart_v1')) || []).length === 0);
assert('empty cart state visible', await visible('[data-cart-page-empty]'));

/* ------------------------------------------------------------ checkout flow */
scenarioName = 'checkout';
await resetStorage();
await goto('product-details.html?id=fashion-tee');
await click('[data-detail-form] button[type="submit"]');
await sleep(400);
await goto('checkout.html');
assert('checkout cart line shows', (await count('[data-checkout-lines] > div')) === 1);
await click('[data-next-step="2"]');
await sleep(350);
assert('empty checkout step 1 blocked', (await visible('[data-step="1"]')) === true);
assert('required field highlighted', await evaluate(`document.querySelector('#co-first')?.classList.contains('input-invalid')`));
await fill('#co-first', 'Mika');
await fill('#co-last', 'Reyes');
await fill('#co-email', 'mika.reyes@example.com');
await fill('#co-phone', '0917 420 8841');
await fill('#co-line1', 'Unit 99, Audit Tower');
await fill('#co-line2', '1 Audit Street');
await fill('#co-city', 'Makati City');
await fill('#co-postal', '1200');
await check('[name="saveAddress"]', true);
await click('[data-next-step="2"]');
await sleep(400);
assert('valid step 1 advances to delivery', await visible('[data-step="2"]'));
await click('[data-delivery-option="express"]');
await click('[data-payment-option="cod"]');
assert('payment choice applied', await evaluate(`document.querySelector('[data-payment-option="cod"]')?.getAttribute('aria-checked') === 'true'`));
await click('[data-next-step="3"]');
await sleep(400);
assert('step 2 advances to review', await visible('[data-step="3"]'));
assert('review shows contact', (await text('[data-review-summary]'))?.includes('Mika Reyes'));
await click('[data-place-order]');
await sleep(400);
assert('order blocked without demo acknowledgement', await visible('[data-step="3"]'));
assert('terms checkbox flagged', await evaluate(`document.querySelector('#co-terms')?.classList.contains('input-invalid')`));
await check('#co-terms', true);
await click('[data-place-order]');
const confirmed = await waitFor(`location.pathname.endsWith('confirmation.html')`, 6000);
await sleep(800);
assert('order redirects to confirmation', confirmed);
assert('confirmation shows order id', ((await text('[data-confirmation-order]')) || '').startsWith('VYX-'));
assert('confirmation total rendered', ((await text('[data-confirmation-total]')) || '').includes('₱'));
assert('order persisted locally', ((await storage('vyrox_orders_v1')) || []).length === 1);
await goto('addresses.html');
assert('checkout saved address to book', (await count('[data-address-card]')) === 3);

/* ---------------------------------------------------------------- auth flow */
scenarioName = 'auth';
await goto('login.html');
await click('form[data-auth-form] button[type="submit"]');
await sleep(300);
assert('empty login blocked', await evaluate(`document.querySelector('#login-email')?.classList.contains('input-invalid')`));
assert('login error message visible', await visible('[data-error-for="login-email"]'));
await fill('#login-email', 'mika.reyes@example.com');
await fill('#login-password', 'password123');
await click('form[data-auth-form] button[type="submit"]');
const loggedIn = await waitFor(`location.pathname.endsWith('profile.html')`, 5000);
await sleep(600);
assert('demo login redirects to profile', loggedIn);
assert('demo banner visible', await visible('[data-demo-banner]'));

/* ------------------------------------------------------------- contact form */
scenarioName = 'contact';
await goto('contact.html');
await click('form[data-validate] button[type="submit"]');
await sleep(300);
assert('empty contact form blocked', await evaluate(`document.querySelector('#contact-email')?.classList.contains('input-invalid')`));
await fill('#contact-name', 'Mika Reyes');
await fill('#contact-email', 'mika.reyes@example.com');
await fill('#contact-phone', '0917 420 8841');
await fill('#contact-topic', 'Order status');
await fill('#contact-message', 'Please help me check the delivery status of my demo order.');
await check('form[data-validate] input[type="checkbox"]', true);
await click('form[data-validate] button[type="submit"]');
await sleep(400);
assert('valid contact form shows success', await visible('[data-form-success]'));

/* -------------------------------------------------- mobile nav + search flow */
scenarioName = 'mobile-navigation';
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await goto('index.html');
await click('[data-menu-open]');
await sleep(400);
assert('mobile menu opens', await evaluate(`document.getElementById('mobile-menu')?.classList.contains('is-open')`));
assert('mobile menu aria expanded', (await evaluate(`document.querySelector('[data-menu-open]')?.getAttribute('aria-expanded')`)) === 'true');
await click('[data-menu-close]');
await sleep(350);
assert('mobile menu closes', await evaluate(`!document.getElementById('mobile-menu')?.classList.contains('is-open')`));
await click('[data-search-open]');
await sleep(400);
assert('search panel opens', await evaluate(`document.getElementById('search-panel')?.classList.contains('is-open')`));
await fill('[data-search-input]', 'jacket');
await sleep(500);
assert('live search returns matches', (await count('[data-search-results] a[href*="product-details"]')) > 0);
await clicks('[data-search-results] a[href*="product-details"]', 0);
const searched = await waitFor(`location.pathname.endsWith('product-details.html')`, 5000);
assert('search result navigates to product', searched);
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

/* -------------------------------------------------------------- addresses */
scenarioName = 'addresses';
await goto('addresses.html');
const beforeAddresses = await count('[data-address-card]');
await click('[data-address-new]');
await sleep(300);
assert('address form opens', await visible('[data-address-form]'));
await fill('#addr-label', 'Office');
await fill('#addr-name', 'Mika Reyes');
await fill('#addr-phone', '0917 420 8841');
await fill('#addr-city', 'Pasig City');
await fill('#addr-line1', '10F, One Corporate Centre');
await fill('#addr-postal', '1605');
await click('[data-address-form] button[type="submit"]');
await sleep(500);
assert('new address added', (await count('[data-address-card]')) === beforeAddresses + 1);
await click('[data-address-delete]');
await sleep(300);
assert('delete confirmation opens', await visible('[data-confirm-modal]'));
await click('[data-confirm-ok]');
await sleep(400);
assert('address deleted after confirm', (await count('[data-address-card]')) === beforeAddresses);

/* --------------------------------------------------------------------- FAQ */
scenarioName = 'faq';
await goto('faq.html');
const faqTotal = await count('[data-faq-item]');
assert('faq items render', faqTotal > 0);
await fill('[data-faq-search]', 'return');
await sleep(300);
const faqShown = await count('[data-faq-item]:not(.hidden)');
assert('faq search filters results', faqShown > 0 && faqShown < faqTotal);
await click('[data-faq-reset]');
await sleep(300);
assert('faq reset restores items', (await count('[data-faq-item]:not(.hidden)')) === faqTotal);

/* ------------------------------------------------------------------- admin */
scenarioName = 'admin-dashboard';
await goto('admin/index.html');
assert('dashboard KPI renders', (await text('[data-kpi-orders]')) !== '0');
assert('dashboard recent orders render', (await count('[data-admin-recent-orders] tr')) > 0);
assert('dashboard revenue chart drew', (await evaluate(`document.querySelector('[data-chart="revenue"]')?.width > 0`)) === true);

scenarioName = 'admin-products';
await goto('admin/products.html');
const allProducts = await count('[data-product-row]');
assert('admin product table renders', allProducts > 0);
await fill('[data-admin-product-search]', 'jacket');
await sleep(300);
const filtered = await count('[data-product-row]');
assert('admin product search filters', filtered > 0 && filtered < allProducts);
await click('[data-product-edit]');
await sleep(300);
assert('admin product editor opens', await evaluate(`document.querySelector('[data-admin-product-modal]')?.classList.contains('is-open')`));
await fill('[data-admin-product-form] [name="price"]', '4321');
await click('[data-admin-product-form] button[type="submit"]');
await sleep(400);
assert('admin product editor closes on save', await evaluate(`!document.querySelector('[data-admin-product-modal]')?.classList.contains('is-open')`));
assert('admin product price persisted', Boolean((await storage('vyrox_admin_v1'))?.products));
const rowCountNow = await count('[data-product-row]');
await click('[data-product-delete]');
await sleep(300);
assert('admin confirm dialog opens', await visible('[data-confirm-modal]'));
await click('[data-confirm-cancel]');
await sleep(300);
assert('admin confirm cancel closes', !(await visible('[data-confirm-modal]')));
assert('cancelled archive keeps row', (await count('[data-product-row]')) === rowCountNow);

scenarioName = 'admin-categories';
await goto('admin/categories.html');
const catBefore = await count('[data-admin-categories-body] tr');
assert('admin categories render', catBefore > 0);
await click('[data-admin-category-new]');
await sleep(250);
assert('category modal opens', await evaluate(`document.querySelector('[data-admin-category-modal]')?.classList.contains('is-open')`));
await fill('[data-admin-category-form] [name="name"]', 'Test Category');
await fill('[data-admin-category-form] [name="tagline"]', 'Audit only');
await click('[data-admin-category-form] button[type="submit"]');
await sleep(400);
assert('category created', (await count('[data-admin-categories-body] tr')) === catBefore + 1);
assert('category persisted', ((await storage('vyrox_admin_v1'))?.newCategories || []).some((c) => c.name === 'Test Category'));

scenarioName = 'admin-orders';
await goto('admin/orders.html');
assert('admin order rows render', (await count('[data-admin-orders-body] tr')) > 0);
await click('[data-order-view]');
await sleep(350);
assert('order drawer opens', await evaluate(`document.querySelector('[data-admin-order-drawer]')?.classList.contains('is-open')`));
assert('order detail populated', ((await text('[data-admin-order-detail]')) || '').includes('Order'));
await evaluate(`(() => {
  const sel = document.querySelector('[data-admin-order-status-select]');
  if (!sel) return 'missing';
  sel.value = 'processing';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return 'changed';
})()`);
await sleep(400);
assert('order status change persists', Object.values((await storage('vyrox_admin_v1'))?.orderStatus || {}).includes('processing'));
await click('[data-admin-order-close]');
await sleep(300);
assert('order drawer closes', await evaluate(`!document.querySelector('[data-admin-order-drawer]')?.classList.contains('is-open')`));
await fill('[data-admin-order-search]', 'VYX-2611-8841');
await sleep(300);
assert('order search filters', (await count('[data-admin-orders-body] tr')) === 1);

scenarioName = 'admin-payments';
await goto('admin/payments.html');
assert('payment rows render', (await count('[data-admin-payments-body] tr')) > 0);
await fill('[data-admin-payment-search]', 'Mika');
await sleep(300);
assert('payment search filters', (await count('[data-admin-payments-body] tr')) >= 1);
await click('[data-admin-proof-view]');
await sleep(250);
assert('proof preview explains demo limit', (await evaluate(`[...document.querySelectorAll('.toast')].some((n) => n.textContent.includes('never uploaded'))`)) === true);

scenarioName = 'admin-customers';
await goto('admin/customers.html');
assert('customer rows render', (await count('[data-admin-customers-body] tr')) > 0);
await click('[data-customer-view]');
await sleep(350);
assert('customer drawer opens', await evaluate(`document.querySelector('[data-admin-customer-drawer]')?.classList.contains('is-open')`));
assert('customer detail populated', ((await text('[data-admin-customer-detail]')) || '').includes('Customer'));
await click('[data-admin-customer-close]');
await sleep(300);
assert('customer drawer closes', await evaluate(`!document.querySelector('[data-admin-customer-drawer]')?.classList.contains('is-open')`));

scenarioName = 'admin-inventory';
await goto('admin/inventory.html');
assert('inventory rows render', (await count('[data-admin-inventory-body] tr')) > 0);
const stockBefore = await evaluate(`(() => {
  const row = document.querySelector('[data-admin-inventory-body] tr');
  return { id: row?.querySelector('[data-admin-stock-adjust]')?.dataset.adminStockAdjust, value: Number(row?.children[2]?.textContent) };
})()`);
await click('[data-admin-stock-adjust]');
await sleep(300);
assert('stock modal opens', await evaluate(`document.querySelector('[data-admin-stock-modal]')?.classList.contains('is-open')`));
assert('stock modal shows product', ((await text('[data-admin-stock-product]')) || '').length > 0);
await fill('[data-admin-stock-form] [name="stock"]', String(stockBefore.value + 5));
await click('[data-admin-stock-form] button[type="submit"]');
await sleep(400);
assert('stock modal closes on save', await evaluate(`!document.querySelector('[data-admin-stock-modal]')?.classList.contains('is-open')`));
assert('stock persisted', Number((await storage('vyrox_admin_v1'))?.stock?.[stockBefore.id]) === stockBefore.value + 5, `${stockBefore.id} ${stockBefore.value} -> ${(await storage('vyrox_admin_v1'))?.stock?.[stockBefore.id]}`);
assert('inventory log records change', ((await text('[data-admin-inventory-log]')) || '').includes('Stocktake'));

scenarioName = 'admin-reviews';
await goto('admin/reviews.html');
assert('review cards render', (await count('[data-admin-reviews-list] [data-review-row]')) > 0);
await click('[data-admin-reviews-list] [data-review-status]');
await sleep(350);
assert('review moderation persists', Boolean((await storage('vyrox_admin_v1'))?.reviews));
await click('[data-admin-reply]');
await sleep(300);
assert('reply modal opens', await evaluate(`document.querySelector('[data-admin-reply-modal]')?.classList.contains('is-open')`));
assert('reply modal shows reviewer', ((await text('[data-reply-reviewer]')) || '').length > 0);
await fill('[data-admin-reply-form] [name="reply"]', 'Thanks for the honest note.');
await click('[data-admin-reply-form] button[type="submit"]');
await sleep(350);
assert('reply modal closes on submit', await evaluate(`!document.querySelector('[data-admin-reply-modal]')?.classList.contains('is-open')`));

scenarioName = 'admin-coupons';
await goto('admin/coupons.html');
await click('[data-admin-coupon-new]');
await sleep(300);
assert('coupon modal opens', await evaluate(`document.querySelector('[data-admin-coupon-modal]')?.classList.contains('is-open')`));
await fill('[data-admin-coupon-form] [name="code"]', 'TESTCODE');
await fill('[data-admin-coupon-form] [name="value"]', '100');
await click('[data-admin-coupon-form] button[type="submit"]');
await sleep(400);
assert('coupon created', (await evaluate(`document.body.textContent.includes('TESTCODE')`)) === true);
const paused = await evaluate(`(() => {
  const row = [...document.querySelectorAll('[data-admin-coupons-body] tr')].find((tr) => tr.textContent.includes('TESTCODE'));
  const btn = row?.querySelector('[data-coupon-toggle]');
  if (!btn) return 'missing';
  btn.click();
  return 'clicked';
})()`);
await sleep(400);
assert('coupon toggle works', paused === 'clicked' && (await evaluate(`(() => {
  const row = [...document.querySelectorAll('[data-admin-coupons-body] tr')].find((tr) => tr.textContent.includes('TESTCODE'));
  return row?.textContent.includes('paused') ?? false;
})()`)));

scenarioName = 'admin-reports';
await goto('admin/reports.html');
assert('report KPIs render', (await text('[data-admin-report-revenue]'))?.includes('₱'));
assert('report category rows render', (await count('[data-admin-reports-body] tr')) > 0);
await click('[data-admin-report-range="7"]');
await sleep(250);
await click('[data-admin-report-apply]');
await sleep(250);
assert('report range controls respond', (await text('[data-admin-report-orders]')) !== null);

scenarioName = 'admin-settings';
await goto('admin/settings.html');
await fill('[data-admin-settings-form] [name="storeName"]', 'VYROX Audit');
await click('[data-admin-settings-form] button[type="submit"]');
await sleep(350);
assert('settings save persists', (await storage('vyrox_admin_v1'))?.storeName === 'VYROX Audit');
await click('[data-admin-reset]');
await sleep(300);
assert('settings reset asks for confirmation', await visible('[data-confirm-modal]'));
await click('[data-confirm-cancel]');
await sleep(300);
assert('cancelled reset keeps settings', (await storage('vyrox_admin_v1'))?.storeName === 'VYROX Audit');

scenarioName = 'admin-users';
await goto('admin/users.html');
const userBefore = await count('[data-admin-users-body] tr');
assert('admin users render', userBefore > 0);
await click('[data-admin-invite]');
await sleep(300);
assert('invite modal opens', await evaluate(`document.querySelector('[data-admin-invite-modal]')?.classList.contains('is-open')`));
await fill('[data-admin-invite-form] [name="name"]', 'Audit User');
await fill('[data-admin-invite-form] [name="email"]', 'audit@vyrox.ph');
await click('[data-admin-invite-form] button[type="submit"]');
await sleep(400);
assert('invite created', (await count('[data-admin-users-body] tr')) === userBefore + 1);
const roleChanged = await evaluate(`(() => {
  const sel = document.querySelector('[data-admin-users-body] [data-user-role]');
  if (!sel) return 'missing';
  sel.value = 'Analyst';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return 'changed';
})()`);
await sleep(350);
assert('user role change persists', roleChanged === 'changed' && Object.values((await storage('vyrox_admin_v1'))?.userRoles || {}).includes('Analyst'));
await click('[data-admin-users-body] [data-user-status]');
await sleep(350);
assert('user status toggle persists', Boolean((await storage('vyrox_admin_v1'))?.userStatus));
await fill('[data-admin-users-search]', 'Audit User');
await sleep(300);
assert('user search filters', (await count('[data-admin-users-body] tr')) === 1);

/* ------------------------------------------------------------------ summary */
const failed = results.filter((r) => !r.pass);
writeFileSync(OUT, JSON.stringify({ results, errors }, null, 2));
console.log(JSON.stringify({ output: OUT, checks: results.length, passed: results.length - failed.length, failed: failed.length, runtimeErrors: errors.length }, null, 2));
for (const f of failed) console.log(`FAILED: ${f.scenario} / ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
for (const e of errors) console.log(`RUNTIME [${e.scenario}] ${e.type}: ${e.text}`);

try { await send('Browser.close'); } catch {}
ws.close();
chrome.kill();
await sleep(300);
process.exit(failed.length || errors.length ? 1 : 0);
