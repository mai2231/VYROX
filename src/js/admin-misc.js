/** Admin growth and system pages: reviews, coupons, reports, settings, users. */
import { $, $$, escapeHtml, icon, money, toast, confirmDialog } from './ui.js';
import { reviews as demoReviews, demoCoupons, demoAdminUsers, products, categories } from './data/catalog.js';
import { getAdminState, setAdminState, resetDemo } from './store.js';
import { effectiveOrders, exportCsv } from './admin.js';

/* ----------------------------------------------------------------- reviews */
const reviewStatus = (review) => getAdminState().reviews?.[review.id] ?? review.status;

const renderReviews = () => {
  const list = $('[data-admin-reviews-list]');
  if (!list) return;
  const query = String($('[data-admin-review-search]')?.value ?? '').trim().toLowerCase();
  const filter = $('[data-admin-review-filter]')?.value ?? 'all';
  const rows = demoReviews.filter((review) => {
    const status = reviewStatus(review);
    if (filter !== 'all' && status !== filter) return false;
    const product = products.find((item) => item.id === review.productId);
    return !query || `${review.name} ${review.title} ${review.body} ${product?.name ?? ''}`.toLowerCase().includes(query);
  });

  list.innerHTML = rows.length ? rows.map((review) => {
    const status = reviewStatus(review);
    const product = products.find((item) => item.id === review.productId);
    return `
      <article class="border border-line bg-surface p-4" data-review-row="${escapeHtml(review.id)}">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-start gap-3">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center bg-ink font-display text-[10px] text-white">${escapeHtml(review.name.slice(0, 2).toUpperCase())}</span>
            <div class="min-w-0">
              <p class="text-xs font-semibold">${escapeHtml(review.name)} ${review.verified ? '<span class="ml-1 text-[9px] text-emerald-600 dark:text-emerald-400">Verified</span>' : ''}</p>
              <p class="text-[10px] text-subtle">${escapeHtml(review.date)} · ${escapeHtml(product?.name ?? review.productId)}</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-amber-600 dark:text-amber-300">${review.rating}★</span>
            <span class="status ${status === 'approved' ? 'status-delivered' : status === 'hidden' || status === 'rejected' ? 'status-cancelled' : 'status-pending'}">${escapeHtml(status)}</span>
          </div>
        </div>
        <p class="mt-3 text-xs font-semibold">${escapeHtml(review.title)}</p>
        <p class="mt-1 text-[11px] leading-relaxed text-subtle">${escapeHtml(review.body)}</p>
        <div class="mt-3 flex flex-wrap justify-end gap-1">
          <button type="button" class="btn btn-outline btn-sm" data-review-status="${escapeHtml(review.id)}" data-status="approved">Approve</button>
          <button type="button" class="btn btn-outline btn-sm" data-review-status="${escapeHtml(review.id)}" data-status="hidden">Hide</button>
          <button type="button" class="btn btn-outline btn-sm" data-admin-reply="${escapeHtml(review.id)}">Reply</button>
        </div>
      </article>`;
  }).join('') : '<p class="border border-line bg-surface px-5 py-10 text-center text-xs text-subtle">No reviews match this filter.</p>';

  $$('[data-admin-reviews-pending]').forEach((node) => { node.textContent = String(demoReviews.filter((review) => reviewStatus(review) === 'pending').length); });
  $$('[data-admin-reviews-approved]').forEach((node) => { node.textContent = String(demoReviews.filter((review) => reviewStatus(review) === 'approved').length); });
};

export const initAdminReviews = () => {
  if (!$('[data-admin-reviews-list]')) return;
  renderReviews();

  const replyModal = () => $('[data-admin-reply-modal]');
  const closeReply = () => replyModal()?.classList.remove('is-open');

  $('[data-admin-review-search]')?.addEventListener('input', renderReviews);
  $('[data-admin-review-filter]')?.addEventListener('change', renderReviews);

  $$('[data-admin-reply-close]').forEach((button) => button.addEventListener('click', closeReply));
  replyModal()?.addEventListener('click', (event) => { if (event.target === replyModal()) closeReply(); });

  document.addEventListener('click', (event) => {
    const reply = event.target.closest('[data-admin-reply]');
    if (reply) {
      const review = demoReviews.find((item) => item.id === reply.dataset.adminReply);
      const product = products.find((item) => item.id === review?.productId);
      const modal = replyModal();
      if (!review || !modal) return;
      modal.classList.add('is-open');
      modal.dataset.reply = review.id;
      $('[data-reply-product]').textContent = product?.name ?? review.productId;
      $('[data-reply-reviewer]').textContent = review.name;
      $('[data-admin-reply-form] [name="reply"]')?.focus();
      return;
    }
    const button = event.target.closest('[data-review-status]');
    if (!button) return;
    const state = getAdminState();
    setAdminState({ reviews: { ...(state.reviews ?? {}), [button.dataset.reviewStatus]: button.dataset.status } });
    renderReviews();
    toast(`Review marked ${button.dataset.status} in the demo console.`, { type: 'info', title: 'Moderation' });
  });

  $('[data-admin-reply-form]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = replyModal()?.dataset.reply;
    const data = new FormData(event.target);
    if (!id || !String(data.get('reply') || '').trim()) return;
    const state = getAdminState();
    setAdminState({ reviews: { ...(state.reviews ?? {}), [id]: 'approved' } });
    closeReply();
    event.target.reset();
    renderReviews();
    toast('Reply saved and review approved in this browser.', { title: 'Reply posted' });
  });
};

/* ----------------------------------------------------------------- coupons */
const couponRows = () => {
  const state = getAdminState();
  const added = state.newCoupons ?? [];
  const statuses = state.couponStatus ?? {};
  return [...demoCoupons, ...added].map((coupon) => ({ ...coupon, status: statuses[coupon.code] ?? coupon.status }));
};

const renderCoupons = () => {
  const body = $('[data-admin-coupons-body]');
  if (!body) return;
  const list = couponRows();

  body.innerHTML = list.map((coupon) => `
    <tr>
      <td>
        <p class="font-mono text-xs font-bold tracking-wide">${escapeHtml(coupon.code)}</p>
        <p class="text-[10px] text-subtle">${escapeHtml(coupon.note || '')}</p>
      </td>
      <td class="text-[11px] capitalize">${escapeHtml(coupon.type)}</td>
      <td class="text-[11px] font-semibold">${coupon.value ? coupon.type === 'percent' ? `${coupon.value}%` : money(coupon.value) : '—'}</td>
      <td class="hidden md:table-cell text-[11px] text-subtle">${coupon.minimum ? money(coupon.minimum) : '—'}${coupon.cap ? ` / ${money(coupon.cap)}` : ''}</td>
      <td class="text-[11px]">${coupon.usage ?? 0} / ${coupon.limit ?? '∞'}</td>
      <td><span class="status ${coupon.status === 'active' ? 'status-delivered' : 'status-cancelled'}">${escapeHtml(coupon.status)}</span></td>
      <td class="hidden lg:table-cell text-[11px] text-subtle">${escapeHtml(coupon.expires || '—')}</td>
      <td class="text-right"><button type="button" class="btn btn-outline btn-sm" data-coupon-toggle="${escapeHtml(coupon.code)}">${coupon.status === 'active' ? 'Pause' : 'Activate'}</button></td>
    </tr>`).join('');

  $$('[data-admin-coupons-count]').forEach((node) => { node.textContent = String(list.length); });
  $$('[data-admin-coupons-active]').forEach((node) => { node.textContent = String(list.filter((coupon) => coupon.status === 'active').length); });
};

export const initAdminCoupons = () => {
  if (!$('[data-admin-coupons-body]')) return;
  renderCoupons();

  const modal = () => $('[data-admin-coupon-modal]');
  const closeModal = () => modal()?.classList.remove('is-open');

  $$('[data-admin-coupon-close]').forEach((button) => button.addEventListener('click', closeModal));
  modal()?.addEventListener('click', (event) => { if (event.target === modal()) closeModal(); });

  $('[data-admin-coupon-new]')?.addEventListener('click', () => {
    $('[data-admin-coupon-form]')?.reset();
    modal()?.classList.add('is-open');
    $('[data-admin-coupon-form] [name="code"]')?.focus();
  });

  $('[data-admin-coupon-form]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    const code = String(data.get('code') || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    if (couponRows().some((coupon) => coupon.code === code)) {
      toast('That coupon code already exists in the demo list.', { type: 'error', title: 'Duplicate code' });
      return;
    }
    const type = String(data.get('type') || 'percent');
    const value = Number(data.get('value')) || 0;
    const state = getAdminState();
    const coupon = {
      code,
      type,
      value,
      cap: Number(data.get('cap')) || 0,
      minimum: Number(data.get('minimum')) || 0,
      usage: 0,
      limit: Number(data.get('limit')) || 0,
      status: 'active',
      expires: String(data.get('expires') || ''),
      note: String(data.get('note') || '').trim() || (type === 'percent' ? `${value}% off demo coupon` : type === 'fixed' ? `${money(value)} off demo coupon` : 'Free shipping demo coupon'),
      demo: true
    };
    setAdminState({ newCoupons: [...(state.newCoupons ?? []), coupon] });
    closeModal();
    event.target.reset();
    renderCoupons();
    toast(`${code} created in the demo console.`, { title: 'Coupon created' });
  });

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-coupon-toggle]');
    if (!toggle) return;
    const state = getAdminState();
    const statuses = { ...(state.couponStatus ?? {}) };
    const current = couponRows().find((coupon) => coupon.code === toggle.dataset.couponToggle);
    statuses[toggle.dataset.couponToggle] = current?.status === 'active' ? 'paused' : 'active';
    setAdminState({ couponStatus: statuses });
    renderCoupons();
  });
};

/* ----------------------------------------------------------------- reports */
const rangeState = { days: 30 };

const reportSeries = (days) => {
  const base = { 7: [38, 52, 44, 61, 58, 77, 84], 30: [42, 58, 47, 72, 65, 88, 96], 90: [30, 44, 52, 48, 66, 74, 89] }[days] ?? [42, 58, 47, 72, 65, 88, 96];
  return base.map((value, index) => Math.round(value * 1000 + days * (index + 1) * 90));
};

const inRange = (order, from, to) => {
  const time = Date.parse(order.date);
  if (Number.isNaN(time)) return true;
  if (from && time < Date.parse(from)) return false;
  if (to && time > Date.parse(to) + 86399999) return false;
  return true;
};

export const initAdminReports = () => {
  if (!$('[data-admin-report-revenue]')) return;

  const draw = () => {
    const from = $('[data-admin-report-from]')?.value ?? '';
    const to = $('[data-admin-report-to]')?.value ?? '';
    const all = effectiveOrders().filter((order) => inRange(order, from, to));
    const paid = all.filter((order) => order.payment === 'paid');
    const revenue = paid.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const units = all.reduce((sum, order) => sum + (order.items ?? []).reduce((n, item) => n + Number(item.qty || 0), 0), 0);
    const set = (selector, value) => $$(selector).forEach((node) => { node.textContent = value; });
    set('[data-admin-report-revenue]', money(revenue));
    set('[data-admin-report-orders]', String(all.length));
    set('[data-admin-report-aov]', money(Math.round(revenue / Math.max(1, paid.length))));
    set('[data-admin-report-units]', String(units));

    const body = $('[data-admin-reports-body]');
    if (body) {
      const totals = categories.map((category) => {
        const categoryProducts = products.filter((product) => product.category === category.slug);
        const value = categoryProducts.reduce((sum, product) => sum + product.price * (product.sold ?? 0), 0);
        return { name: category.name, value };
      }).sort((a, b) => b.value - a.value);
      const grand = totals.reduce((sum, item) => sum + item.value, 0) || 1;
      body.innerHTML = totals.map((item) => `
        <tr>
          <td class="text-xs font-semibold">${escapeHtml(item.name)}</td>
          <td class="text-[11px] text-subtle">${Math.round((item.value / grand) * 100)}%</td>
          <td class="text-right font-semibold">${money(item.value)}</td>
        </tr>`).join('');
    }

    const payments = $('[data-admin-report-payments]');
    if (payments) {
      const counts = {};
      all.forEach((order) => { counts[order.payment] = (counts[order.payment] || 0) + 1; });
      payments.innerHTML = Object.entries(counts).map(([payment, count]) => `
        <li class="flex items-center justify-between gap-3 border-b border-line py-2 text-[11px]">
          <span class="capitalize">${escapeHtml(payment)}</span>
          <span class="text-subtle">${count} order${count === 1 ? '' : 's'}</span>
        </li>`).join('') || '<li class="py-2 text-[11px] text-subtle">No orders in this window.</li>';
    }
    return rangeState.days;
  };

  draw();

  $$('[data-admin-report-range]').forEach((button) => button.addEventListener('click', () => {
    rangeState.days = Number(button.dataset.adminReportRange) || 30;
    $('[data-admin-report-from]').value = '';
    $('[data-admin-report-to]').value = '';
    draw();
  }));
  $('[data-admin-report-apply]')?.addEventListener('click', draw);
  $('[data-admin-reports-export]')?.addEventListener('click', () => {
    exportCsv('vyrox-report.csv', [
      ['Order', 'Date', 'Customer', 'Total', 'Status', 'Payment'],
      ...effectiveOrders().map((order) => [order.id, order.date, order.customer, order.total, order.status, order.payment])
    ]);
  });
};

/* ---------------------------------------------------------------- settings */
export const initAdminSettings = () => {
  const form = $('[data-admin-settings-form]');
  if (!form) return;
  const state = getAdminState();
  const set = (name, value) => {
    const field = form.querySelector(`[name="${name}"]`);
    if (!field) return;
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = value ?? '';
  };
  set('storeName', state.storeName);
  set('supportEmail', state.supportEmail);
  set('shippingFee', state.shippingFee);
  set('provincialFee', state.provincialFee);
  set('freeShipping', state.freeShipping);
  ['codEnabled', 'gcashEnabled', 'mayaEnabled', 'bankEnabled', 'maintenance'].forEach((key) => set(key, state[key]));

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    setAdminState({
      storeName: String(data.get('storeName') || 'VYROX').trim(),
      supportEmail: String(data.get('supportEmail') || '').trim(),
      shippingFee: Math.max(0, Number(data.get('shippingFee')) || 0),
      provincialFee: Math.max(0, Number(data.get('provincialFee')) || 0),
      freeShipping: Math.max(0, Number(data.get('freeShipping')) || 0),
      codEnabled: data.get('codEnabled') === 'on',
      gcashEnabled: data.get('gcashEnabled') === 'on',
      mayaEnabled: data.get('mayaEnabled') === 'on',
      bankEnabled: data.get('bankEnabled') === 'on',
      maintenance: data.get('maintenance') === 'on'
    });
    toast('Demo settings saved in this browser.', { title: 'Settings' });
  });

  $('[data-admin-reset]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Reset demo data?', body: 'Cart, wishlist, addresses, orders and admin changes stored in this browser will be cleared.', confirmLabel: 'Reset', danger: true });
    if (!ok) return;
    resetDemo();
    toast('Demo data cleared. Reloading…', { type: 'info', title: 'Reset' });
    window.setTimeout(() => window.location.reload(), 600);
  });

  void icon;
};

/* ------------------------------------------------------------------- users */
const userRows = () => {
  const state = getAdminState();
  const added = state.newUsers ?? [];
  const statuses = state.userStatus ?? {};
  const roles = state.userRoles ?? {};
  return [...demoAdminUsers, ...added].map((user) => ({
    ...user,
    role: roles[user.id] ?? user.role,
    status: statuses[user.id] ?? user.status
  }));
};

const renderUsers = () => {
  const body = $('[data-admin-users-body]');
  if (!body) return;
  const query = String($('[data-admin-users-search]')?.value ?? '').trim().toLowerCase();
  const list = userRows().filter((user) => !query || `${user.name} ${user.email} ${user.role}`.toLowerCase().includes(query));
  body.innerHTML = list.map((user) => `
    <tr>
      <td>
        <div class="flex items-center gap-3">
          <span class="flex h-8 w-8 shrink-0 items-center justify-center bg-ink font-display text-[10px] text-white">${escapeHtml(user.name.split(' ').map((part) => part[0]).join('').slice(0, 2))}</span>
          <div class="min-w-0"><p class="truncate text-xs font-semibold">${escapeHtml(user.name)}</p><p class="truncate text-[10px] text-subtle">${escapeHtml(user.email)}</p></div>
        </div>
      </td>
      <td>
        <label class="sr-only" for="role-${escapeHtml(user.id)}">Role for ${escapeHtml(user.name)}</label>
        <select id="role-${escapeHtml(user.id)}" class="input input-sm w-auto min-w-[120px]" data-user-role="${escapeHtml(user.id)}">
          ${['Owner', 'Store Manager', 'Fulfilment', 'Support', 'Analyst'].map((role) => `<option ${role === user.role ? 'selected' : ''}>${role}</option>`).join('')}
        </select>
      </td>
      <td class="hidden sm:table-cell text-[11px] capitalize">${escapeHtml(user.level || 'staff')}</td>
      <td><span class="status ${user.status === 'active' ? 'status-delivered' : user.status === 'invited' ? 'status-pending' : 'status-cancelled'}">${escapeHtml(user.status)}</span></td>
      <td class="hidden md:table-cell text-[10px] text-subtle">${escapeHtml(user.lastActive || '—')}</td>
      <td class="text-right"><button type="button" class="btn btn-outline btn-sm" data-user-status="${escapeHtml(user.id)}">${user.status === 'active' ? 'Suspend' : 'Activate'}</button></td>
    </tr>`).join('');
  $$('[data-admin-users-count]').forEach((node) => { node.textContent = String(userRows().length); });
};

export const initAdminUsers = () => {
  if (!$('[data-admin-users-body]')) return;
  renderUsers();

  const modal = () => $('[data-admin-invite-modal]');
  const closeModal = () => modal()?.classList.remove('is-open');

  $('[data-admin-users-search]')?.addEventListener('input', renderUsers);
  $('[data-admin-invite]')?.addEventListener('click', () => {
    $('[data-admin-invite-form]')?.reset();
    modal()?.classList.add('is-open');
    $('[data-admin-invite-form] [name="name"]')?.focus();
  });
  $$('[data-admin-invite-close]').forEach((button) => button.addEventListener('click', closeModal));
  modal()?.addEventListener('click', (event) => { if (event.target === modal()) closeModal(); });

  $('[data-admin-invite-form]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    const name = String(data.get('name') || '').trim();
    const email = String(data.get('email') || '').trim();
    if (!name || !email) return;
    const state = getAdminState();
    const user = {
      id: `USR-demo-${Date.now()}`,
      name,
      email,
      role: String(data.get('role') || 'Support'),
      level: 'staff',
      status: 'invited',
      lastActive: '—',
      demo: true
    };
    setAdminState({ newUsers: [...(state.newUsers ?? []), user] });
    closeModal();
    event.target.reset();
    renderUsers();
    toast(`Invite prepared for ${name}. No email is sent in Phase 1.`, { title: 'Demo invite' });
  });

  document.addEventListener('change', (event) => {
    const select = event.target.closest('[data-user-role]');
    if (!select) return;
    const state = getAdminState();
    setAdminState({ userRoles: { ...(state.userRoles ?? {}), [select.dataset.userRole]: select.value } });
    toast('Role updated in the demo console.', { type: 'info', title: 'Users' });
  });

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-user-status]');
    if (!toggle) return;
    const state = getAdminState();
    const statuses = { ...(state.userStatus ?? {}) };
    const current = userRows().find((user) => user.id === toggle.dataset.userStatus);
    statuses[toggle.dataset.userStatus] = current?.status === 'active' ? 'suspended' : 'active';
    setAdminState({ userStatus: statuses });
    renderUsers();
  });
};
