/**
 * VYROX runtime audit via Chrome DevTools Protocol.
 * Launches headless Chrome, visits all pages at three widths, and reports
 * console errors, exceptions, failed/4xx requests, and horizontal overflow.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const BASE = 'http://localhost:4173';
const OUT = process.env.AUDIT_OUT || resolve(process.env.TEMP || '.', 'vyrox-browser-audit.json');
const PROFILE = resolve(process.env.TEMP || '.', 'vyrox-cdp-profile');

const pages = [
  'index.html', 'shop.html', 'product-details.html?id=fashion-tee', 'categories.html',
  'cart.html', 'checkout.html', 'login.html', 'register.html', 'forgot-password.html',
  'profile.html?demo=1', 'addresses.html', 'wishlist.html', 'orders.html',
  'tracking.html?order=VYX-2611-8841', 'about.html', 'contact.html', 'faq.html',
  'privacy-policy.html', 'terms.html', 'compare.html', 'confirmation.html',
  'admin/index.html', 'admin/products.html', 'admin/categories.html', 'admin/orders.html',
  'admin/customers.html', 'admin/inventory.html', 'admin/payments.html', 'admin/reviews.html',
  'admin/coupons.html', 'admin/reports.html', 'admin/settings.html', 'admin/users.html'
];

const viewports = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'tablet', width: 768, height: 1024, mobile: true },
  { name: 'mobile', width: 390, height: 844, mobile: true }
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(250);
  }
  throw new Error(`CDP endpoint unavailable: ${url}`);
}

rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-background-networking',
  '--remote-allow-origins=*',
  'about:blank'
], { stdio: 'ignore' });

const cleanup = () => { try { chrome.kill(); } catch {} };
process.on('exit', cleanup);

const list = await fetchJson(`http://127.0.0.1:${PORT}/json/list`);
const target = list.find((t) => t.type === 'page');
if (!target) throw new Error('No page target');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});

let nextId = 0;
const pending = new Map();
const listeners = new Map();

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve: ok, reject: bad } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) bad(new Error(msg.error.message)); else ok(msg.result);
    return;
  }
  if (msg.method) {
    const set = listeners.get(msg.method);
    if (set) for (const fn of [...set]) fn(msg.params);
  }
});

const send = (method, params = {}) => new Promise((ok, bad) => {
  const id = ++nextId;
  pending.set(id, { resolve: ok, reject: bad });
  ws.send(JSON.stringify({ id, method, params }));
});

const on = (method, fn) => {
  if (!listeners.has(method)) listeners.set(method, new Set());
  listeners.get(method).add(fn);
  return () => listeners.get(method).delete(fn);
};

const once = (method, timeout = 15000) => new Promise((ok, bad) => {
  const off = on(method, (params) => { off(); ok(params); });
  setTimeout(() => { off(); bad(new Error(`timeout ${method}`)); }, timeout);
});

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Log.enable');

const results = [];
let current = null;

on('Runtime.consoleAPICalled', (p) => {
  if (!current) return;
  if (p.type !== 'error' && p.type !== 'warning') return;
  const text = p.args.map((a) => a.value ?? a.description ?? a.type).join(' ');
  current.console.push({ level: p.type, text: text.slice(0, 300) });
});
on('Runtime.exceptionThrown', (p) => {
  if (!current) return;
  const d = p.exceptionDetails;
  current.exceptions.push((d.exception?.description || d.text || 'exception').slice(0, 400));
});
on('Log.entryAdded', (p) => {
  if (!current) return;
  if (p.entry.level === 'error') current.logs.push({ source: p.entry.source, text: p.entry.text.slice(0, 300), url: p.entry.url });
});
on('Network.loadingFailed', (p) => {
  if (!current) return;
  const url = p.request?.url || '';
  current.failed.push({ url, error: p.errorText, canceled: !!p.canceled });
});
on('Network.responseReceived', (p) => {
  if (!current) return;
  const r = p.response;
  if (r.status >= 400) current.badStatus.push({ url: r.url, status: r.status });
});

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};

for (const viewport of viewports) {
  await send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.mobile
  });

  for (const page of pages) {
    current = {
      page, viewport: viewport.name,
      console: [], exceptions: [], logs: [], failed: [], badStatus: []
    };
    let nav;
    try {
      const loaded = once('Page.loadEventFired', 20000);
      nav = await send('Page.navigate', { url: `${BASE}/${page}` });
      if (nav.errorText) throw new Error(nav.errorText);
      await loaded;
    } catch (err) {
      current.navError = err.message;
    }
    await sleep(900);

    try {
      const info = await evaluate(`(() => {
        const vw = window.innerWidth;
        const doc = document.documentElement;
        const overflow = doc.scrollWidth > vw + 1;
        const offenders = [];
        if (overflow) {
          for (const el of document.querySelectorAll('body *')) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.position === 'fixed') continue;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            if (r.right > vw + 2 || r.left < -2) {
              offenders.push({
                tag: el.tagName.toLowerCase(),
                cls: (el.className && typeof el.className === 'string') ? el.className.slice(0, 90) : '',
                left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width)
              });
              if (offenders.length >= 8) break;
            }
          }
        }
        return {
          title: document.title,
          href: location.href,
          h1: (document.querySelector('h1')?.textContent || '').trim().slice(0, 100),
          scrollWidth: doc.scrollWidth,
          innerWidth: vw,
          overflow,
          offenders,
          bodyClass: document.body.className
        };
      })()`);
      current.info = info;
    } catch (err) {
      current.evalError = err.message;
    }
    results.push(current);
  }
}

// Keep only localhost URLs for site-owned network failures.
const local = (u) => u && (u.startsWith(BASE) || u.startsWith('/'));
const summary = [];
for (const r of results) {
  const consoleErrors = r.console.filter((c) => c.level === 'error');
  const failedLocal = r.failed.filter((f) => local(f.url));
  const badLocal = r.badStatus.filter((b) => local(b.url));
  const problems = consoleErrors.length + r.exceptions.length + failedLocal.length + badLocal.length + (r.info?.overflow ? 1 : 0) + (r.navError ? 1 : 0);
  if (problems) {
    summary.push({
      page: r.page, viewport: r.viewport, problems,
      navError: r.navError,
      consoleErrors,
      exceptions: r.exceptions,
      failedLocal,
      badLocal,
      overflow: r.info ? { scrollWidth: r.info.scrollWidth, innerWidth: r.info.innerWidth, offenders: r.info.offenders } : null
    });
  }
}

writeFileSync(OUT, JSON.stringify({ results, summary }, null, 2));
console.log(JSON.stringify({
  output: OUT,
  visited: results.length,
  pagesWithProblems: summary.length,
  totalProblems: summary.reduce((n, s) => n + s.problems, 0)
}, null, 2));
for (const s of summary) {
  console.log(`\n${s.viewport} ${s.page} — ${s.problems} problem(s)`);
  if (s.navError) console.log(`  nav: ${s.navError}`);
  for (const c of s.consoleErrors) console.log(`  console.error: ${c.text}`);
  for (const e of s.exceptions) console.log(`  exception: ${e}`);
  for (const f of s.failedLocal) console.log(`  failed: ${f.url} (${f.error})`);
  for (const b of s.badLocal) console.log(`  HTTP ${b.status}: ${b.url}`);
  if (s.overflow) console.log(`  overflow: scrollWidth ${s.overflow.scrollWidth} > ${s.overflow.innerWidth}; ${JSON.stringify(s.overflow.offenders)}`);
}

try { await send('Browser.close'); } catch {}
ws.close();
chrome.kill();
await sleep(300);
process.exit(0);
