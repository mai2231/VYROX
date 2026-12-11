/** Admin inventory: stock levels, adjustments and low-stock view. */
import { $, $$, escapeHtml, money, toast } from './ui.js';
import { products } from './data/catalog.js';
import { getAdminState, setAdminState } from './store.js';
import { exportCsv } from './admin.js';

const LOW = 10;

const stockMap = () => getAdminState().stock ?? {};
const logEntries = () => getAdminState().inventoryLog ?? [];
const stockOf = (product) => Number(stockMap()[product.id] ?? product.stock ?? 0);
const merged = () => products.map((product) => ({ ...product, stock: stockOf(product) }));

const statusFor = (stock) => {
  if (stock <= 0) return { label: 'Out of stock', cls: 'status-cancelled' };
  if (stock <= LOW) return { label: 'Low stock', cls: 'status-pending' };
  return { label: 'Healthy', cls: 'status-delivered' };
};

const renderLog = () => {
  const list = $('[data-admin-inventory-log]');
  if (!list) return;
  const entries = logEntries();
  list.innerHTML = entries.length
    ? entries.slice(0, 12).map((entry) => `
      <li class="flex items-center justify-between gap-3 py-2 text-[11px]">
        <span class="min-w-0"><span class="block truncate font-semibold">${escapeHtml(entry.name)}</span><span class="text-[10px] text-subtle">${escapeHtml(entry.reason)} · ${escapeHtml(entry.time)}</span></span>
        <span class="shrink-0 text-[10px] text-subtle">${entry.from} → <strong class="text-body">${entry.to}</strong></span>
      </li>`).join('')
    : '<li class="py-2 text-[11px] text-subtle">No adjustments in this browser yet.</li>';
};

const render = () => {
  const body = $('[data-admin-inventory-body]');
  if (!body) return;
  const query = String($('[data-admin-inventory-search]')?.value ?? '').trim().toLowerCase();
  const filter = $('[data-admin-inventory-filter]')?.value ?? 'all';
  const list = merged().filter((product) => {
    if (filter === 'low' && !(product.stock > 0 && product.stock <= LOW)) return false;
    if (filter === 'out' && product.stock > 0) return false;
    if (filter === 'healthy' && product.stock <= LOW) return false;
    return !query || `${product.name} ${product.id} ${product.categoryName}`.toLowerCase().includes(query);
  });

  body.innerHTML = list.map((product) => {
    const status = statusFor(product.stock);
    return `
    <tr>
      <td>
        <div class="flex items-center gap-3">
          <span class="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden bg-panel">
            <img src="${escapeHtml(product.images?.[0] ?? '')}" alt="" class="h-full w-full object-cover" loading="lazy" onerror="this.style.opacity=0">
          </span>
          <div class="min-w-0"><p class="truncate text-xs font-semibold">${escapeHtml(product.name)}</p><p class="text-[10px] text-subtle">${escapeHtml(product.categoryName)}</p></div>
        </div>
      </td>
      <td class="hidden sm:table-cell text-[11px] text-subtle">${escapeHtml(product.id)}</td>
      <td class="text-right"><span class="text-xs font-bold ${product.stock <= 0 ? 'text-red' : product.stock <= LOW ? 'text-amber-600 dark:text-amber-300' : ''}">${product.stock}</span></td>
      <td class="hidden md:table-cell"><span class="status ${status.cls}">${status.label}</span></td>
      <td class="hidden lg:table-cell text-right text-[11px]">${money(product.price)}</td>
      <td class="text-right"><button type="button" class="btn btn-outline btn-sm" data-admin-stock-adjust="${escapeHtml(product.id)}">Adjust</button></td>
    </tr>`;
  }).join('');

  const all = merged();
  $$('[data-admin-inventory-units]').forEach((node) => { node.textContent = all.reduce((sum, product) => sum + product.stock, 0).toLocaleString('en-PH'); });
  $$('[data-admin-inventory-low]').forEach((node) => { node.textContent = String(all.filter((product) => product.stock > 0 && product.stock <= LOW).length); });
  renderLog();
};

const modal = () => $('[data-admin-stock-modal]');
const closeModal = () => {
  modal()?.classList.remove('is-open');
  modal()?.removeAttribute('data-editing');
};

const openModal = (id) => {
  const product = merged().find((item) => item.id === id);
  if (!product) return;
  modal()?.classList.add('is-open');
  modal()?.setAttribute('data-editing', id);
  const title = $('[data-admin-stock-title]');
  if (title) title.textContent = 'Adjust stock';
  const name = $('[data-admin-stock-product]');
  if (name) name.textContent = `${product.name} (${product.id})`;
  const input = $('[data-admin-stock-form] [name="stock"]');
  if (input) input.value = String(product.stock);
  input?.focus();
  input?.select?.();
};

const writeStock = (id, value, reason) => {
  const product = merged().find((item) => item.id === id);
  const from = product?.stock ?? 0;
  const to = Math.max(0, Math.round(Number(value) || 0));
  setAdminState({
    stock: { ...stockMap(), [id]: to },
    inventoryLog: [
      { id, name: product?.name ?? id, from, to, reason, time: new Date().toLocaleString('en-PH') },
      ...logEntries()
    ].slice(0, 40)
  });
};

export const initAdminInventory = () => {
  if (!$('[data-admin-inventory-body]')) return;
  render();

  $('[data-admin-inventory-search]')?.addEventListener('input', render);
  $('[data-admin-inventory-filter]')?.addEventListener('change', render);

  $('[data-admin-inventory-export]')?.addEventListener('click', () => {
    exportCsv('vyrox-inventory.csv', [
      ['ID', 'Product', 'Category', 'Price', 'Stock', 'Status'],
      ...merged().map((product) => [product.id, product.name, product.categoryName, product.price, product.stock, product.stock <= 0 ? 'out' : product.stock <= LOW ? 'low' : 'healthy'])
    ]);
  });

  document.addEventListener('click', (event) => {
    const adjust = event.target.closest('[data-admin-stock-adjust]');
    if (adjust) openModal(adjust.dataset.adminStockAdjust);
    if (event.target.closest('[data-admin-stock-close]')) closeModal();
    if (event.target === modal()) closeModal();
  });

  $('[data-admin-stock-form]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = modal()?.dataset.editing;
    if (!id) return;
    const data = new FormData(event.target);
    writeStock(id, data.get('stock'), String(data.get('reason') || 'Stocktake correction'));
    closeModal();
    render();
    toast('Stock level saved to the demo inventory.', { title: 'Inventory' });
  });
};
