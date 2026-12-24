/* ===================== ORDERS / INVOICES ===================== */
let ordersFilter = { status:'all', search:'', dateFrom:'', dateTo:'', payment:'all' };

/* ===== SUMMARY PERIOD (client request) ==============================
   Pehle summary cards ALL-TIME totals dikhate thay (939 invoices…), jo client
   ke liye confusing tha. Ab default CURRENT MONTH hai, aur side ke dropdown se
   Today / This Month / Last Month / Last 6 Months / This Year / Custom / All
   Time chuna ja sakta hai — summary cards aur neeche ki list dono usi period
   par chalti hain.
   ================================================================== */
const ORDERS_PERIOD_KEY = 'mrOrdersPeriod';
function ordersPeriodGet() {
  try { return localStorage.getItem(ORDERS_PERIOD_KEY) || 'month'; } catch (e) { return 'month'; }
}
function ordersPeriodSet(v) {
  try { localStorage.setItem(ORDERS_PERIOD_KEY, v); } catch (e) {}
}

/* local (device) date → YYYY-MM-DD — UTC shift se bachne ke liye */
function localDay(d = new Date()) {
  const p2 = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
function monthStart(d = new Date(), back = 0) {
  return new Date(d.getFullYear(), d.getMonth() - back, 1);
}

/* period key → { from, to, label }  ('' = no bound) */
function ordersPeriodRange(key) {
  const now = new Date();
  const t = localDay(now);
  switch (key) {
    case 'today':     return { from: t, to: t, label: 'Today' };
    case 'month':     return { from: localDay(monthStart(now, 0)), to: t, label: 'This Month' };
    case 'lastMonth': {
      const s = monthStart(now, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: localDay(s), to: localDay(e), label: 'Last Month' };
    }
    case '6m':        return { from: localDay(monthStart(now, 5)), to: t, label: 'Last 6 Months' };
    case 'year':      return { from: `${now.getFullYear()}-01-01`, to: t, label: 'This Year ' + now.getFullYear() };
    case 'all':       return { from: '', to: '', label: 'All Time' };
    default:          return null;   /* custom */
  }
}

/* preset lagao (custom chhod kar) */
function applyOrdersPeriod(key, rerender) {
  ordersPeriodSet(key);
  const r = ordersPeriodRange(key);
  if (r) { ordersFilter.dateFrom = r.from; ordersFilter.dateTo = r.to; }
  if (rerender) renderOrders();
}

/* dropdown + range text */
function ordersPeriodLabel() {
  const key = ordersPeriodGet();
  const r = ordersPeriodRange(key);
  if (!r) {
    const f = ordersFilter.dateFrom ? fmtDateShort(ordersFilter.dateFrom) : '…';
    const t2 = ordersFilter.dateTo ? fmtDateShort(ordersFilter.dateTo) : '…';
    return `Custom · ${f} – ${t2}`;
  }
  if (key === 'all') return 'All Time';
  const f = ordersFilter.dateFrom ? fmtDateShort(ordersFilter.dateFrom) : '';
  const t2 = ordersFilter.dateTo ? fmtDateShort(ordersFilter.dateTo) : '';
  return `${r.label} · ${f} – ${t2}`;
}

function ordersPeriodBarHTML() {
  const key = ordersPeriodGet();
  const opt = (v, label) => `<option value="${v}"${key === v ? ' selected' : ''}>${label}</option>`;
  return `
    <div class="period-bar">
      <div class="period-chip">🗓️ <b>Summary period</b></div>
      <select id="oPeriod" title="Summary aur list ka period">
        ${opt('today', 'Today')}
        ${opt('month', 'This Month')}
        ${opt('lastMonth', 'Last Month')}
        ${opt('6m', 'Last 6 Months')}
        ${opt('year', 'This Year')}
        ${opt('all', 'All Time')}
        ${opt('custom', 'Custom dates (neeche From/To)')}
      </select>
      <span class="period-range" id="oPeriodRange">${escapeHtml(ordersPeriodLabel())}</span>
    </div>`;
}

/* ------------------------------------------------------------
   AMOUNT PRIVACY on Orders page
   Total / Collected / Due amounts default par BLUR rehte hain.
   Page header ke 🔒 / 👁️ button (PRIV.masterBtn) se show/hide.
   Values bilkul wahi rehti hain — sirf dikhawa chhupta hai.
   ------------------------------------------------------------ */
function pcCard(html) {
  /* stat card ka amount (chhota chip) */
  if (typeof PRIV === 'undefined') return html;
  return `<span class="priv-block priv-compact" data-priv><span class="priv-target">${html}</span></span>`;
}
function pq(html) {
  /* table row ka amount — sirf blur, koi chip nahi */
  if (typeof PRIV === 'undefined') return html;
  return `<span class="priv-block priv-quiet" data-priv><span class="priv-target">${html}</span></span>`;
}

function renderOrders() {
  /* preset period → date bounds set karo (custom ho to user ke dates rakho) */
  const _pr = ordersPeriodRange(ordersPeriodGet());
  if (_pr) { ordersFilter.dateFrom = _pr.from; ordersFilter.dateTo = _pr.to; }

  const content = `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <h1 class="page-title" style="margin:0;">📦 ${t('ord.title')}</h1>
      ${(typeof PRIV !== 'undefined') ? PRIV.masterBtn() : ''}
    </div>
    <p class="page-sub">Search, view, and ${DB.currentUser().role==='admin'?'edit':'track'} all invoices.</p>

    <div class="card" style="margin-bottom:14px;padding:14px;">
      <div style="font-weight:700;margin-bottom:10px;">${t('ord.findInvoice')}</div>
      <div class="filter-bar" style="margin-bottom:8px;">
        <input id="oSearch" placeholder="${t('ord.searchPlaceholder')}" style="flex:1;min-width:280px;" value="${escapeHtml(ordersFilter.search)}"/>
        <select id="oStatus">
          <option value="all">${t('ord.allStatus')}</option>
          <option value="pending">⏳ ${t('status.pending')}</option>
          <option value="washing">🌀 ${t('status.washing')}</option>
          <option value="press">👔 ${t('status.press')}</option>
          <option value="ready">✅ ${t('status.ready')}</option>
          <option value="delivered">📦 ${t('status.delivered')}</option>
          <option value="cancelled">❌ ${t('status.cancelled')}</option>
        </select>
        <select id="oPayment">
          <option value="all">${t('ord.allPayments')}</option>
          <option value="paid">${t('ord.fullyPaid')}</option>
          <option value="credit">${t('ord.credit')}</option>
          <option value="advance">${t('ord.advance')}</option>
          <option value="partial">${t('ord.partial')}</option>
        </select>
      </div>
      <div class="filter-bar">
        <label style="display:flex;align-items:center;gap:6px;">${t('ord.from')} <input type="date" id="oFrom" value="${ordersFilter.dateFrom}"/></label>
        <label style="display:flex;align-items:center;gap:6px;">${t('ord.to')} <input type="date" id="oTo" value="${ordersFilter.dateTo}"/></label>
        <button class="btn btn-ghost btn-sm" id="oClear">${t('ord.clearAll')}</button>
        <button class="btn btn-success" id="oQuickPay" style="margin-left:auto;">${t('ord.quickReceive')}</button>
        <button class="btn btn-primary" data-page="pos">${t('ord.newSale')}</button>
      </div>
    </div>

    ${ordersPeriodBarHTML()}

    <div id="ordersSummary"></div>

    <div class="card" style="padding:0;overflow-x:auto;">
      <table class="tbl">
        <thead><tr>
          <th>${t('ord.invoice')}</th><th>${t('ord.customer')}</th><th>${t('ord.items')}</th><th>${t('ord.total')}</th><th>${t('ord.paid')}</th>
          <th title="Paisa actually kab mila">💵 ${t('ord.payDate')}</th>
          <th>${t('ord.status')}</th><th>${t('ord.booked')}</th><th>${t('ord.delivery')}</th>
          <th title="Order customer ko actually kab diya gaya">✅ ${t('ord.deliveredOn')}</th>
          <th>${t('ord.actions')}</th>
        </tr></thead>
        <tbody id="ordersBody"></tbody>
      </table>
    </div>
  `;
  $('#app').innerHTML = renderLayout('orders', content);
  bindLayout();

  $('#oSearch').oninput  = e => { ordersFilter.search = e.target.value; renderOrdersBody(); };
  $('#oStatus').onchange = e => { ordersFilter.status = e.target.value; renderOrdersBody(); };
  $('#oPayment').onchange= e => { ordersFilter.payment = e.target.value; renderOrdersBody(); };
  /* From/To manually badla → period "Custom" */
  $('#oFrom').onchange   = e => { ordersFilter.dateFrom = e.target.value; ordersPeriodSet('custom'); renderOrders(); };
  $('#oTo').onchange     = e => { ordersFilter.dateTo = e.target.value; ordersPeriodSet('custom'); renderOrders(); };
  const per = $('#oPeriod');
  if (per) per.onchange = e => applyOrdersPeriod(e.target.value, true);
  $('#oClear').onclick   = () => {
    ordersPeriodSet('month');
    ordersFilter = { status:'all', search:'', dateFrom:'', dateTo:'', payment:'all' };
    const r = ordersPeriodRange('month');
    ordersFilter.dateFrom = r.from; ordersFilter.dateTo = r.to;
    renderOrders();
  };
  $('#oQuickPay').onclick = () => openQuickPay();

  // Set status/payment dropdowns to current value
  $('#oStatus').value = ordersFilter.status;
  $('#oPayment').value = ordersFilter.payment;
  renderOrdersBody();
}

function filteredOrders() {
  const orders = [...DB.all('orders')].sort((a,b)=>SDS(b.createdAt).localeCompare(SDS(a.createdAt)));
  return orders.filter(o => {
    if (ordersFilter.status !== 'all' && o.status !== ordersFilter.status) return false;
    if (ordersFilter.payment === 'paid'    && o.due > 0) return false;
    if (ordersFilter.payment === 'credit'  && o.paid > 0) return false;
    if (ordersFilter.payment === 'advance' && o.paymentType !== 'advance') return false;
    if (ordersFilter.payment === 'partial' && (o.paid === 0 || o.due === 0 || o.paymentType === 'advance')) return false;
    const d = o.createdAt.slice(0,10);
    if (ordersFilter.dateFrom && d < ordersFilter.dateFrom) return false;
    if (ordersFilter.dateTo && d > ordersFilter.dateTo) return false;
    if (ordersFilter.search) {
      const q = ordersFilter.search.toLowerCase();
      const c = DB.get('customers', o.customerId) || {};
      const invStr = String(o.invoiceNo || o.id);
      if (!invStr.toLowerCase().includes(q)
        && !(c.name||'').toLowerCase().includes(q)
        && !(c.phone||'').includes(q)
        && !(c.loyaltyNo||'').toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

/* ===== PAYMENT DATE & DELIVERED ON cells (Orders table) =====
   Client orders kafi mahino baad collect karta hai — is liye dono ACTUAL
   dates list me nazar aani chahiye. Hover karne par poora waqt bhi dikhta hai.
   `~` = exact record nahi tha, promised delivery date se estimate (purane orders). */
function payDateCell(o) {
  const iso = orderPaymentAt(o);
  if (!iso) return '<span style="color:var(--text-soft);">—</span>';
  const full = fmtDateTimeShort(iso) || fmtDateShort(iso);
  const part = Number(o.due) > 0
    ? ' <span class="badge due" style="font-size:10px;" title="Poora payment nahi hua — ye date aakhri payment ki hai">part</span>'
    : '';
  return `<span title="${escapeHtml(full)}" style="font-size:12.5px;font-weight:700;">${fmtDateShort(iso)}</span>${part}`;
}

function deliveredCell(o) {
  const d = orderDeliveredOn(o);
  if (!d.iso) {
    return o.status === 'delivered'
      ? '<span style="color:var(--text-soft);">—</span>'
      : '<span style="color:var(--text-soft);font-size:11.5px;">not delivered</span>';
  }
  const full = fmtDateTimeShort(d.iso) || fmtDateShort(d.iso);
  const estTitle = d.estimated
    ? ' title="Purana order — actual delivery date record nahi tha, is liye promised delivery date dikhayi gayi hai"'
    : ` title="${escapeHtml(full)}"`;
  const est = d.estimated ? '<span style="color:#b45309;font-weight:900;">~</span>' : '';
  return `<span${estTitle} style="font-size:12.5px;font-weight:700;${d.estimated ? 'color:#b45309;' : ''}">${est}${fmtDateShort(d.iso)}</span>`;
}

function renderOrdersBody() {
  const filtered = filteredOrders();

  // Summary
  const totalRevenue = filtered.reduce((s,o)=>s+(o.total||0),0);
  const totalPaid = filtered.reduce((s,o)=>s+(o.paid||0),0);
  const totalDue = filtered.reduce((s,o)=>s+(o.due||0),0);
  const _periodKey = ordersPeriodGet();
  const _periodLbl = (_periodKey === 'all') ? 'All Time'
    : ordersPeriodRange(_periodKey) ? ordersPeriodRange(_periodKey).label : 'Custom';
  const _sub = (_periodKey === 'all') ? 'all records'
    : `${ordersFilter.dateFrom ? fmtDateShort(ordersFilter.dateFrom) : '…'} – ${ordersFilter.dateTo ? fmtDateShort(ordersFilter.dateTo) : '…'}`;
  const rangeEl = document.getElementById('oPeriodRange');
  if (rangeEl) rangeEl.textContent = ordersPeriodLabel();

  $('#ordersSummary').innerHTML = `
    <div class="grid-stats" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:14px;">
      <div class="stat-card"><div class="ic b1">🧾</div><div><div class="lbl">Showing · ${escapeHtml(_periodLbl)}</div><div class="val">${filtered.length} invoices</div><div class="lbl" style="font-size:10.5px;margin-top:2px;color:var(--text-soft);text-transform:none;letter-spacing:0;">${_sub}</div></div></div>
      <div class="stat-card"><div class="ic b2">💰</div><div><div class="lbl">${t('ord.total')}</div><div class="val">${pcCard(fmtMoney(totalRevenue))}</div></div></div>
      <div class="stat-card"><div class="ic b3">✅</div><div><div class="lbl">${t('ord.collected')}</div><div class="val">${pcCard(fmtMoney(totalPaid))}</div></div></div>
      <div class="stat-card"><div class="ic b4">⏰</div><div><div class="lbl">${t('ord.outstandingDue')}</div><div class="val" style="color:var(--danger);">${pcCard(fmtMoney(totalDue))}</div></div></div>
    </div>
  `;
  /* amounts ko privacy-blur par lagao (default: hidden) */
  if (typeof PRIV !== 'undefined') PRIV.refresh();

  if (!filtered.length) {
    $('#ordersBody').innerHTML = `<tr><td colspan="11"><div class="empty"><div class="emoji">📦</div><h4>${t('ord.noOrders')}</h4><p>${t('ord.tryClearing')}</p></div></td></tr>`;
    if (typeof PRIV !== 'undefined') PRIV.refresh();
    return;
  }

  $('#ordersBody').innerHTML = filtered.map(o => {
    const c = DB.get('customers', o.customerId) || { name: 'Walk-in' };
    const invNo = o.invoiceNo ? `INV-${o.invoiceNo}` : '#' + o.id.slice(-6).toUpperCase();
    return `<tr>
      <td><b>${escapeHtml(invNo)}</b>${o.isCredit?`<br><span class="badge due">CREDIT</span>`:''}${o.paymentType==='advance'?`<br><span class="badge" style="background:#dcfce7;color:#065f46;">🟢 ADVANCE</span>`:''}</td>
      <td><b>${escapeHtml(c.name)}</b><br><small style="color:var(--text-soft);">${escapeHtml(c.phone||'')}</small></td>
      <td>${o.items.length} items<br><b style='color:var(--primary);'>${(typeof orderPcs==='function')?orderPcs(o):o.items.reduce((s,i)=>s+(i.qty||0),0)} pcs</b>${o.deliveryType?` <span class='badge' style='background:#f3f4f6;color:#374151;'>${o.deliveryType==='hanger'?'🧥':o.deliveryType==='fold'?'📦':'🧺'} ${o.deliveryType==='hanger'?'Hanger':o.deliveryType==='fold'?'Fold':'Hanger / Fold'}</span>`:''}</td>
      <td><b>${pq(fmtMoney(o.total))}</b></td>
      <td>${pq(fmtMoney(o.paid))} ${o.due>0?`<br><span class="badge due">Due ${pq(fmtMoney(o.due))}</span>`:`<br><span class="badge paid">Paid</span>`}</td>
      <td style="white-space:nowrap;">${payDateCell(o)}</td>
      <td>
        <span class="badge ${o.status}">${o.status}</span>
        ${(o.status === 'ready' && o.location) ? `<br><span style="font-size:10px;font-weight:700;color:#000;background:#fef08a;padding:2px 6px;border-radius:6px;border:1px solid #f59e0b;margin-top:4px;display:inline-block;">📍 ${escapeHtml(o.location)}</span>` : ''}
      </td>
      <td>${fmtDateShort(o.createdAt)}</td>
      <td>${escapeHtml(o.deliveryDate || '-')}</td>
      <td style="white-space:nowrap;">${deliveredCell(o)}</td>
      <td>
        <button class="btn btn-secondary btn-sm" data-act="view" data-id="${o.id}" title="${t('ord.viewInv')}">👁️</button>
        <button class="btn btn-secondary btn-sm" data-act="status" data-id="${o.id}" title="${t('ord.updateStatus')}">🔄</button>
        <button class="btn btn-secondary btn-sm" data-act="partial" data-id="${o.id}" title="Partial Delivery">🛍️</button>
        ${(o.due||0) > 0 ? `<button class="btn btn-success btn-sm" data-act="receive" data-id="${o.id}" title="${t('rcv.title')}">💰</button>` : ''}
        ${c.phone ? `<button class="btn btn-success btn-sm" data-act="wa" data-id="${o.id}" title="${t('ord.sendWa')}">📱${(o.whatsappLog && o.whatsappLog.length) ? ` ${o.whatsappLog.length}` : ""}</button>` : ''}
        <button class="btn btn-secondary btn-sm" data-act="photos" data-id="${o.id}" title="${t('ord.photos')}">📷${(o.photos&&o.photos.length)?` ${o.photos.length}`:''}</button>
        <button class="btn btn-secondary btn-sm" data-act="print" data-id="${o.id}" title="${t('ord.printInv')}">🖨️</button>
        ${c.isB2B ? `<button class="btn btn-secondary btn-sm" data-act="challan" data-id="${o.id}" title="Print Delivery Challan" style="border-color:#1e40af;color:#1e40af;background:#eff6ff;">📄 Challan</button>` : ''}
        ${DB.currentUser().role==='admin' && !(typeof isAppExpired === 'function' && isAppExpired()) ? `<button class="btn btn-warning btn-sm" data-act="edit" data-id="${o.id}" title="${t('ord.edit')}">✏️</button><button class="btn btn-danger btn-sm" data-act="del" data-id="${o.id}" title="${t('ord.delete')}">🗑️</button>` : ''}
      </td>
    </tr>`;
  }).join('');

  if (typeof PRIV !== 'undefined') PRIV.refresh();

  $$('[data-act]').forEach(b => b.onclick = () => {
    const id = b.dataset.id;
    if (b.dataset.act === 'view' || b.dataset.act === 'print') openInvoice(id, b.dataset.act === 'print');
    else if (b.dataset.act === 'challan') printChallan(id);
    else if (b.dataset.act === 'status') openStatusChange(id);
    else if (b.dataset.act === 'partial') openPartialDelivery(id);
    else if (b.dataset.act === 'receive') openReceivePayment(id);
    else if (b.dataset.act === 'wa') openWhatsAppPicker(id);
    else if (b.dataset.act === 'edit') openEditInvoice(id);
    else if (b.dataset.act === 'photos') openOrderPhotos(id);
    else if (b.dataset.act === 'del') {
      if (typeof confirmVoidWithReason === 'function') {
        confirmVoidWithReason(id, 'delete', () => {
          const orderToDel = DB.get('orders', id);
          if (orderToDel && typeof restoreInventory === 'function') restoreInventory(orderToDel);
          DB.remove('orders', id);
          renderOrdersBody();
        });
      } else {
        confirmDialog('Delete this invoice permanently?', () => {
          if (typeof logAction === 'function') logAction('order.delete', `Order ${id.slice(-6)}`);
          const orderToDel = DB.get('orders', id);
          if (orderToDel && typeof restoreInventory === 'function') restoreInventory(orderToDel);
          DB.remove('orders', id); toast('Deleted','success'); renderOrdersBody();
        });
      }
    }
  });
}

function openStatusChange(orderId) {
  const o = DB.get('orders', orderId);
  if (!o) return;
  const c = DB.get('customers', o.customerId) || {};
  const html = `
    <h3>🔄 Update Order — INV-${o.invoiceNo || o.id.slice(-6).toUpperCase()}</h3>
    <p class="sub">Customer: ${escapeHtml(c.name)} • ${escapeHtml(c.phone||'')}</p>
    <div class="form-row cols-1">
      <div class="field">
        <label>Order Status</label>
        <select id="newStatus">
          <option value="pending"   ${o.status==='pending'?'selected':''}>⏳ Pending</option>
          <option value="washing"   ${o.status==='washing'?'selected':''}>🌀 Washing</option>
          <option value="press"     ${o.status==='press'?'selected':''}>👔 Press</option>
          <option value="ready"     ${o.status==='ready'?'selected':''}>✅ Ready for Pickup</option>
          <option value="delivered" ${o.status==='delivered'?'selected':''}>📦 Delivered</option>
          <option value="cancelled" ${o.status==='cancelled'?'selected':''}>❌ Cancelled</option>
        </select>
      </div>
      <div class="field" id="rackField" style="display:${o.status==='ready'?'block':'none'};">
        <label>📍 Rack/Shelf Location (Optional)</label>
        <input type="text" id="newRack" placeholder="e.g. Rack A1, Shelf 3" value="${escapeHtml(o.location||'')}"/>
        <small style="color:var(--text-soft);">Helps you find clothes instantly when customer arrives.</small>
      </div>
      <div class="field" style="background:var(--surface-alt);padding:10px;border-radius:8px;">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;">
          <input type="checkbox" id="statusPayToggle"/>
          💵 Customer ne ABHI payment di hai? <span style="font-weight:400;color:var(--text-soft);">(optional)</span>
        </label>
        <div style="font-size:11px;color:var(--text-soft);margin:6px 0 8px;">
          Status badalne ke liye payment zaroori nahi. Agar payment nahi mili to ye <b>OFF</b> aur field
          <b>khaali</b> chhod dein — Save par <b>sirf status</b> update hoga.
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input type="number" id="addPay" value="" min="0" max="${o.due}" step="any" placeholder="0 — payment milne par likhein"
            autocomplete="off" disabled style="width:190px;padding:8px;border:1px solid var(--border);border-radius:6px;"/>
          <select id="statusPayMethod" disabled style="padding:8px;border:1px solid var(--border);border-radius:6px;">
            <option value="cash">💵 Cash</option>
            <option value="jazzcash">📱 JazzCash</option>
            <option value="easypaisa">📱 Easypaisa</option>
            <option value="bank">🏦 Bank</option>
            <option value="card">💳 Card</option>
            <option value="cheque">🧾 Cheque</option>
          </select>
        </div>
        <small style="color:var(--text-soft);">Current Paid: <b>${fmtMoney(o.paid)}</b> • Remaining Due: <b style="color:var(--danger);">${fmtMoney(o.due)}</b></small>
        <div id="statusPayWarn" style="display:none;margin-top:8px;font-size:11px;color:#b45309;background:#fffbeb;padding:8px;border-radius:6px;">
          ⚠️ Ye amount <b>payment ke tor par record</b> hoga (paymentsLog + ledger). Sirf tab likhein jab paisa
          haath mein ya account mein aa gaya ho.
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancelBtn">Cancel</button>
      <button class="btn btn-primary" id="saveBtn">💾 Save</button>
    </div>
  `;
  openModal(html, { onOpen(m){
    $('#newStatus', m).onchange = (e) => {
      $('#rackField', m).style.display = e.target.value === 'ready' ? 'block' : 'none';
      if (e.target.value === 'ready') setTimeout(()=>$('#newRack', m).focus(), 100);
    };

    /* PAYMENT GATE — no amount is ever pre-filled. The field stays disabled
       until the cashier explicitly confirms that money was ACTUALLY received.
       This stops the old bug where o.due was pre-filled and a quick "Save"
       silently marked the order as paid. */
    const payToggle  = $('#statusPayToggle', m);
    const addPayInp  = $('#addPay', m);
    const payMethod  = $('#statusPayMethod', m);
    const payWarn    = $('#statusPayWarn', m);
    const setPayState = () => {
      const on = !!payToggle.checked;
      addPayInp.disabled = !on;
      payMethod.disabled = !on;
      payWarn.style.display = on ? 'block' : 'none';
      if (!on) addPayInp.value = '';       // never keep a stale amount
      else setTimeout(() => { try { addPayInp.focus({ preventScroll:true }); } catch(e){} }, 0);
    };
    payToggle.onchange = setPayState;
    setPayState();

    $('#cancelBtn', m).onclick = closeModal;
    $('#saveBtn', m).onclick = () => {
      const newStatus = $('#newStatus', m).value;
      const oldStatus = o.status;
      const fresh = DB.get('orders', orderId) || o;   // avoid stale cloud values
      const payOn = !!payToggle.checked;
      const rawAmt = payOn ? (parseFloat(addPayInp.value) || 0) : 0;
      const addPay = Math.max(0, Math.min(Math.max(0, fresh.due || 0), rawAmt));

      const nowIso = new Date().toISOString();

      /* Default path: ONLY status (and rack when Ready). paid / due /
         paymentsLog are deliberately NOT touched. */
      const patch = { status: newStatus };
      if (newStatus === 'ready') patch.location = $('#newRack', m).value.trim();

      /* DELIVERED ON — pehli dafa "Delivered" hote waqt actual date stamp
         karein (Orders page ka column isi se bharta hai). */
      if (newStatus === 'delivered' && oldStatus !== 'delivered') {
        patch.deliveredAt = nowIso;
        patch.deliveredAtEstimated = false;
        patch.deliveredBy = DB.currentUser()?.username || 'unknown';
      }

      if (addPay > 0) {
        const msg = `${fmtMoney(addPay)} ki payment ABHI receive hui hai?\n\n` +
          `Ye amount payment ke tor par record ho jayegi. Cancel dabane par sirf status update hoga.`;
        if (typeof confirm === 'function' && !confirm(msg)) return;

        const method = payMethod.value || 'cash';
        const paid = Math.min(fresh.total || 0, (fresh.paid || 0) + addPay);
        const due = (fresh.total || 0) - paid;
        const paymentsLog = Array.isArray(fresh.paymentsLog) ? [...fresh.paymentsLog] : [];
        paymentsLog.push({
          id: 'pay_' + Date.now().toString(36) + Math.floor(Math.random()*1000),
          amount: addPay,
          method,
          note: 'Received while updating order status',
          by: DB.currentUser()?.username || 'unknown',
          byName: DB.currentUser()?.name || '',
          at: new Date().toISOString()
        });
        Object.assign(patch, {
          paid, due, isCredit: due > 0,
          paymentMethod: method,
          paymentsLog,
          paymentReceivedAt: nowIso
        });
        if (due === 0) patch.fullyPaidAt = nowIso;
        if (typeof logAction === 'function') {
          logAction('payment.receive', `INV-${fresh.invoiceNo||orderId.slice(-6)}: ${fmtMoney(addPay)} via ${method} (status update)`);
        }
        if (typeof SoundFX !== 'undefined') { try { SoundFX.play('cash'); } catch(e){} }
      }

      DB.update('orders', orderId, patch);
      const waPaused = !!sessionStorage.getItem('mrLaundryWaPause');
      /* Press notification must never be silently skipped by "don't ask today". */
      if (typeof maybePromptWhatsAppOnStatus === 'function' && oldStatus !== newStatus && (!waPaused || newStatus === 'press')) {
        setTimeout(() => maybePromptWhatsAppOnStatus(orderId, newStatus, oldStatus), 300);
      }
      closeModal();
      toast(addPay > 0 ? `Status updated + ${fmtMoney(addPay)} received` : 'Order updated','success');
      renderOrdersBody();
    };
  }});
}

/* ===== EDIT INVOICE — Admin only ===== */
function openEditInvoice(orderId) {
  if (DB.currentUser().role !== 'admin') { toast('Admin access only','error'); return; }
  const o = DB.get('orders', orderId);
  if (!o) return;
  const c = DB.get('customers', o.customerId) || {};

  const itemsHtml = (items) => items.map((it,i) => `
    <tr data-i="${i}">
      <td><input type="text" value="${escapeHtml(it.name)}" data-fld="name" style="width:100%;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
      <td><input type="number" value="${it.price}" min="0" data-fld="price" style="width:90px;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
      <td><input type="number" value="${it.qty}" min="1" data-fld="qty" style="width:70px;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
      <td style="text-align:center;"><span class="badge" style="background:#dcfce7;color:#15803d;" title="Pieces per unit">${(typeof itemPcs==='function')?itemPcs(it):(it.pcs||1)}</span></td>
      <td class="line-total"><b>${fmtMoney(it.price*it.qty)}</b></td>
      <td><button class="btn btn-danger btn-sm" data-rm="${i}">🗑️</button></td>
    </tr>
  `).join('');

  const html = `
    <h3>✏️ Edit Invoice — INV-${o.invoiceNo || o.id.slice(-6).toUpperCase()}</h3>
    <p class="sub">⚠️ Admin-only. Changes are logged with your username.</p>

    <div style="padding:10px;background:var(--surface-alt);border-radius:8px;margin-bottom:14px;font-size:13px;">
      Customer: <b>${escapeHtml(c.name)}</b> • ${escapeHtml(c.phone||'')} • Booked: ${fmtDate(o.createdAt)}
    </div>

    <div style="font-weight:700;margin-bottom:8px;">Items</div>
    <table class="tbl" style="margin-bottom:12px;">
      <thead><tr><th>Item</th><th>Price</th><th>Qty</th><th>Pcs</th><th>Line Total</th><th></th></tr></thead>
      <tbody id="editItems">${itemsHtml(o.items)}</tbody>
    </table>
    <button class="btn btn-secondary btn-sm" id="addRowBtn">+ Add Item Row</button>

    <div class="form-row" style="margin-top:14px;">
      <div class="field">
        <label>Discount Type</label>
        <select id="eDiscType">
          <option value="fixed" ${(o.discountType||'fixed')==='fixed'?'selected':''}>Fixed</option>
          <option value="percent" ${o.discountType==='percent'?'selected':''}>Percent (%)</option>
        </select>
      </div>
      <div class="field">
        <label>Discount Value</label>
        <input type="number" id="eDiscVal" value="${o.discountValue||0}" min="0"/>
      </div>
    </div>
    <div class="form-row">
      <div class="field">
        <label>🚚 Pick Up &amp; Delivery Charges <span style="font-weight:normal;color:var(--text-soft);">(after discount)</span></label>
        <input type="number" id="ePdCharges" value="${(typeof pdChargesOf==='function')?pdChargesOf(o):(Number(o.pickupDeliveryCharges)||0)}" min="0" step="any"/>
      </div>
      <div class="field">
        <label>Tax</label>
        <input type="number" id="eTax" value="${o.tax||0}" min="0" step="any"/>
      </div>
    </div>
    <div class="form-row">
      <div class="field">
        <label>Paid Amount</label>
        <input type="number" id="ePaid" value="${o.paid}" min="0"/>
      </div>
      <div class="field">
        <label>Status</label>
        <select id="eStatus">
          ${[['pending','⏳ Pending'],['washing','🌀 Washing'],['press','👔 Press'],['ready','✅ Ready for Pickup'],['delivered','📦 Delivered'],['cancelled','❌ Cancelled']].map(([v,l])=>`<option value="${v}" ${o.status===v?'selected':''}>${l}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="form-row">
      <div class="field">
        <label>Delivery Date <span style="font-weight:normal;color:var(--text-soft);">(promised)</span></label>
        <input type="date" id="eDelivery" value="${o.deliveryDate||''}"/>
      </div>
      <div class="field">
        <label>Payment Method</label>
        <select id="ePayMethod">
          ${['cash','card','bank','online','credit'].map(p=>`<option value="${p}" ${o.paymentMethod===p?'selected':''}>${p}</option>`).join('')}
        </select>
      </div>
    </div>

    <!-- ACTUAL dates (Orders page ke naye columns). Purane orders ki date
         yahan se theek ki ja sakti hai. -->
    <div class="form-row">
      <div class="field">
        <label>💵 Payment Received On <span style="font-weight:normal;color:var(--text-soft);">(actual)</span></label>
        <input type="date" id="ePayDate" value="${(function(){const d=orderPaymentAt(o);return d?String(d).slice(0,10):'';})()}"/>
        <small style="color:var(--text-soft);">Khali chhoren to paymentsLog / booking date se li jayegi.</small>
      </div>
      <div class="field">
        <label>✅ Delivered On <span style="font-weight:normal;color:var(--text-soft);">(actual)</span></label>
        <input type="date" id="eDeliveredOn" value="${(function(){const d=orderDeliveredOn(o);return (d.iso && !d.estimated)?String(d.iso).slice(0,10):(o.deliveryDate||'');})()}"/>
        <small style="color:var(--text-soft);">Status Delivered par set karein. Khali = record nahi.</small>
      </div>
    </div>

    <div id="eTotals" style="background:var(--primary-light);padding:12px;border-radius:8px;margin:10px 0;font-weight:600;"></div>

    <div class="modal-footer">
      <button class="btn btn-ghost" id="cancelBtn">Cancel</button>
      <button class="btn btn-success" id="saveBtn">💾 Save Changes</button>
    </div>
  `;
  openModal(html, { large: true, onOpen(m) {
    const calcAndShow = () => {
      const rows = $$('#editItems tr', m);
      let subtotal = 0;
      rows.forEach(tr => {
        const price = +tr.querySelector('[data-fld="price"]').value || 0;
        const qty = +tr.querySelector('[data-fld="qty"]').value || 0;
        const line = price * qty;
        tr.querySelector('.line-total').innerHTML = `<b>${fmtMoney(line)}</b>`;
        subtotal += line;
      });
      const discType = $('#eDiscType', m).value;
      const discVal = +$('#eDiscVal', m).value || 0;
      const disc = discType === 'percent' ? Math.round(subtotal * discVal / 100) : discVal;
      const tax = Math.max(0, +$('#eTax', m).value || 0);
      const charges = Math.max(0, +$('#ePdCharges', m).value || 0);
      /* Charges are applied AFTER discount — never part of the discount base. */
      const total = Math.max(0, subtotal - disc) + tax + charges;
      const paid = Math.min(total, +$('#ePaid', m).value || 0);
      const due = total - paid;
      $('#eTotals', m).innerHTML = `
        Subtotal: ${fmtMoney(subtotal)} •
        Discount: − ${fmtMoney(disc)} •
        Tax: + ${fmtMoney(tax)} •
        🚚 Pick Up &amp; Delivery (after discount): + ${fmtMoney(charges)} •
        <b>Total: ${fmtMoney(total)}</b> •
        Paid: ${fmtMoney(paid)} •
        ${due>0?`<span style="color:var(--danger);">Due: ${fmtMoney(due)}</span>`:'<span style="color:var(--success);">Paid in Full ✅</span>'}
      `;
    };

    const bindRow = (tr) => {
      tr.querySelectorAll('input').forEach(i => i.oninput = calcAndShow);
      const rm = tr.querySelector('[data-rm]'); if (rm) rm.onclick = () => { tr.remove(); calcAndShow(); };
    };
    $$('#editItems tr', m).forEach(bindRow);

    $('#addRowBtn', m).onclick = () => {
      const tr = document.createElement('tr');
      const i = $$('#editItems tr', m).length;
      tr.dataset.i = i;
      tr.innerHTML = `
        <td><input type="text" value="Custom Item" data-fld="name" style="width:100%;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
        <td><input type="number" value="100" min="0" data-fld="price" style="width:90px;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
        <td><input type="number" value="1" min="1" data-fld="qty" style="width:70px;padding:6px;border:1px solid var(--border);border-radius:6px;"/></td>
        <td style="text-align:center;"><span class="badge" style="background:#dcfce7;color:#15803d;">1</span></td>
        <td class="line-total"><b>${fmtMoney(100)}</b></td>
        <td><button class="btn btn-danger btn-sm" data-rm="${i}">🗑️</button></td>
      `;
      $('#editItems', m).appendChild(tr);
      bindRow(tr);
      calcAndShow();
    };

    [$('#eDiscType', m), $('#eDiscVal', m), $('#ePaid', m), $('#ePdCharges', m), $('#eTax', m)].forEach(el => { if (el) el.oninput = calcAndShow; });
    $('#eDiscType', m).onchange = calcAndShow;
    calcAndShow();

    $('#cancelBtn', m).onclick = closeModal;
    $('#saveBtn', m).onclick = () => {
      const rows = $$('#editItems tr', m);
      const items = rows.map(tr => {
        const name = tr.querySelector('[data-fld="name"]').value.trim();
        const price = +tr.querySelector('[data-fld="price"]').value || 0;
        const qty = +tr.querySelector('[data-fld="qty"]').value || 0;
        /* pcs per unit preserve karein: pehle same naam ka item, warna product
           rate-list, warna 1 (taake "2pc Suit" ka piece count na toote). */
        const oldItem = (o.items || []).find(x => String(x.name).toLowerCase() === name.toLowerCase());
        let pcs = oldItem ? (typeof itemPcs === 'function' ? itemPcs(oldItem) : (oldItem.pcs || 1)) : 0;
        if (!pcs) {
          const prod = DB.all('products').find(p => String(p.name).toLowerCase() === name.toLowerCase());
          pcs = prod ? ((typeof productPcs === 'function') ? productPcs(prod) : (prod.pcs || 1)) : 1;
        }
        return { name, price, qty, pcs, lineTotal: price * qty, image: '🧺' };
      }).filter(i => i.name && i.price > 0 && i.qty > 0);
      if (!items.length) { toast('At least one item required','error'); return; }

      const subtotal = items.reduce((s,i)=>s+i.lineTotal,0);
      const discType = $('#eDiscType', m).value;
      const discVal = +$('#eDiscVal', m).value || 0;
      const disc = discType === 'percent' ? Math.round(subtotal * discVal / 100) : Math.min(subtotal, discVal);
      const tax = Math.max(0, +$('#eTax', m).value || 0);
      const charges = Math.max(0, +$('#ePdCharges', m).value || 0);
      const total = Math.max(0, subtotal - disc) + tax + charges;
      const paid = Math.min(total, +$('#ePaid', m).value || 0);
      const due = total - paid;

      const editLog = o.editLog || [];
      editLog.push({ by: DB.currentUser().username, at: new Date().toISOString() });

      /* ACTUAL payment / delivery dates — admin yahan se theek kar sakta hai.
         Time preserve karte hain agar date wohi hai, warna us din 12:00 baje. */
      const _dateStamp = (inpId, existingIso) => {
        const el = $(inpId, m);
        const v = el ? String(el.value || '').trim() : '';
        if (!v) return '';
        if (existingIso && String(existingIso).slice(0, 10) === v) return existingIso;
        const d = new Date(v + 'T12:00:00');
        return isNaN(d.getTime()) ? '' : d.toISOString();
      };
      const newPayDate = _dateStamp('#ePayDate', orderPaymentAt(o));
      const newDeliveredOn = _dateStamp('#eDeliveredOn', o.deliveredAt || '');
      const newStatusVal = $('#eStatus', m).value;
      const datesPatch = {};
      if (newPayDate) datesPatch.paymentReceivedAt = newPayDate;
      if (newDeliveredOn) {
        datesPatch.deliveredAt = newDeliveredOn;
        datesPatch.deliveredAtEstimated = false;
      } else if (newStatusVal === 'delivered' && !o.deliveredAt) {
        datesPatch.deliveredAt = new Date().toISOString();
        datesPatch.deliveredAtEstimated = false;
      }

      if (typeof logAction === 'function') logAction('order.edit', `INV-${o.invoiceNo||orderId.slice(-6)}: items changed`);
      const _oldStatus = o.status;
      DB.update('orders', orderId, Object.assign({
        items, subtotal, discountType: discType, discountValue: discVal,
        discount: disc, manualDiscount: disc, loyaltyDiscount: 0, loyaltyPercent: 0,
        tax, pickupDeliveryCharges: charges, total, paid, due, isCredit: due > 0,
        status: newStatusVal,
        deliveryDate: $('#eDelivery', m).value,
        paymentMethod: $('#ePayMethod', m).value,
        editLog
      }, datesPatch));
      closeModal(); toast('Invoice updated','success'); renderOrdersBody();
      const _newStatus = $('#eStatus', m).value;
      if (typeof maybePromptWhatsAppOnStatus === 'function' && _oldStatus !== _newStatus) {
        setTimeout(() => maybePromptWhatsAppOnStatus(orderId, _newStatus, _oldStatus), 300);
      }
    };
  }});
}

/* ===================== DEDICATED RECEIVE PAYMENT ===================== */
/* Customer ek invoice slip lekar shop pe aaya, payment deni hai
   - Search by invoice OR phone
   - Choose payment method (Cash / Card / Bank / JazzCash / Easypaisa / Cheque)
   - Optionally mark as Delivered (auto if fully paid + status is "ready")
   - Log to paymentsLog[] for audit trail
   - Print payment receipt option
*/

function openReceivePayment(orderId) {
  const o = DB.get('orders', orderId);
  if (!o) { toast('Order not found', 'error'); return; }
  if ((o.due || 0) <= 0) { toast(t('rcv.noDue') + ' ✅', 'success'); return; }

  const c = DB.get('customers', o.customerId) || { name: 'Walk-in', phone: '' };
  const invNo = o.invoiceNo ? `INV-${o.invoiceNo}` : '#' + o.id.slice(-6).toUpperCase();
  const s = DB.settings();

  const html = `
    <h3>💰 ${t('rcv.title')} — ${escapeHtml(invNo)}</h3>
    <div style="background:#f0f9ff;border-left:4px solid #0ea5e9;padding:12px;border-radius:8px;margin-bottom:14px;">
      <div style="font-size:14px;"><b>${escapeHtml(c.name)}</b> ${c.phone?`• ${escapeHtml(c.phone)}`:''}</div>
      <div style="display:flex;gap:18px;margin-top:8px;flex-wrap:wrap;font-size:13px;">
        <div>${t('rcv.total')}: <b>${fmtMoney(o.total)}</b></div>
        <div>${t('rcv.paidSoFar')}: <b style="color:var(--success);">${fmtMoney(o.paid)}</b></div>
        <div>${t('rcv.due')}: <b style="color:var(--danger);font-size:18px;">${fmtMoney(o.due)}</b></div>
      </div>
    </div>

    <div class="form-row cols-2">
      <div class="field">
        <label>💵 ${t('rcv.amountNow')}</label>
        <input type="number" id="rcvAmt" value="${o.due}" min="0" max="${o.due}" style="font-size:18px;font-weight:700;"/>
        <small style="color:var(--text-soft);">Max: ${fmtMoney(o.due)}</small>
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-quick="full">${t('rcv.full')} ${fmtMoney(o.due)}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-quick="half">${t('rcv.half')} ${fmtMoney(Math.round(o.due/2))}</button>
        </div>
      </div>
      <div class="field">
        <label>💳 ${t('rcv.method')}</label>
        <select id="rcvMethod" style="font-size:15px;font-weight:600;">
          <option value="cash">${t('rcv.cash')}</option>
          <option value="card">${t('rcv.card')}</option>
          <option value="bank">${t('rcv.bank')}</option>
          <option value="jazzcash">${t('rcv.jazzcash')}</option>
          <option value="easypaisa">${t('rcv.easypaisa')}</option>
          <option value="cheque">${t('rcv.cheque')}</option>
        </select>
      </div>
    </div>

    <div class="form-row cols-1">
      <div class="field">
        <label>📝 ${t('rcv.refNote')}</label>
        <input type="text" id="rcvNote" placeholder="${t('rcv.refPlaceholder')}"/>
      </div>
    </div>

    <div class="field" style="background:#f8fafc;padding:10px;border-radius:8px;">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" id="rcvDeliver" ${o.status === 'ready' ? 'checked' : ''}/>
        📦 ${t('rcv.markDelivered')}
      </label>
      <small style="color:var(--text-soft);">Auto-checked if order is Ready for Pickup</small>
    </div>

    <div class="field" style="background:#fffbeb;padding:10px;border-radius:8px;">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" id="rcvPrint"/>
        🖨️ ${t('rcv.printReceipt')}
      </label>
    </div>

    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-success btn-lg" id="rcvSave">${t('rcv.confirmBtn')}</button>
    </div>
  `;

  openModal(html, { large: true, onOpen(m) {
    $$('[data-quick]', m).forEach(b => b.onclick = () => {
      const v = b.dataset.quick;
      $('#rcvAmt', m).value = v === 'full' ? o.due : Math.round(o.due/2);
    });

    $('#rcvSave', m).onclick = () => {
      const amt = Math.max(0, Math.min(o.due, +$('#rcvAmt', m).value || 0));
      if (amt <= 0) { toast('Enter a valid amount', 'error'); return; }

      const method = $('#rcvMethod', m).value;
      const note = $('#rcvNote', m).value.trim();
      const alsoDeliver = $('#rcvDeliver', m).checked;
      const wantPrint = $('#rcvPrint', m).checked;

      const newPaid = (o.paid || 0) + amt;
      const newDue = Math.max(0, o.total - newPaid);
      const oldStatus = o.status;
      const newStatus = (alsoDeliver || (newDue === 0 && o.status === 'ready')) ? 'delivered' : o.status;

      // Append to paymentsLog
      const paymentsLog = Array.isArray(o.paymentsLog) ? [...o.paymentsLog] : [];
      const payRecord = {
        id: 'pay_' + Date.now().toString(36) + Math.floor(Math.random()*1000),
        amount: amt,
        method,
        note,
        by: DB.currentUser()?.username || 'unknown',
        byName: DB.currentUser()?.name || '',
        at: new Date().toISOString()
      };
      paymentsLog.push(payRecord);

      const _patch = {
        paid: newPaid,
        due: newDue,
        isCredit: newDue > 0,
        paymentMethod: method, // latest method
        status: newStatus,
        paymentsLog,
        paymentReceivedAt: payRecord.at      // ← Orders page: Payment Received date
      };
      if (newDue === 0) _patch.fullyPaidAt = payRecord.at;
      if (newStatus === 'delivered' && oldStatus !== 'delivered') {
        _patch.deliveredAt = payRecord.at;    // ← Orders page: Delivered On date
        _patch.deliveredAtEstimated = false;
        _patch.deliveredBy = DB.currentUser()?.username || 'unknown';
      }
      DB.update('orders', orderId, _patch);

      if (typeof logAction === 'function') {
        logAction('payment.receive', `${invNo}: ${fmtMoney(amt)} via ${method}${note?' ('+note+')':''}`);
      }

      // Sound + toast
      if (typeof SoundFX !== 'undefined') try { SoundFX.play('cash'); } catch(e){}
      toast(`✅ ${t('rcv.received')} ${fmtMoney(amt)} ${t('rcv.via')} ${method}`, 'success');

      // WhatsApp prompt if status changed
      if (newStatus !== oldStatus && typeof maybePromptWhatsAppOnStatus === 'function' && !sessionStorage.getItem('mrLaundryWaPause')) {
        setTimeout(() => maybePromptWhatsAppOnStatus(orderId, newStatus, oldStatus), 400);
      }

      closeModal();
      if (typeof renderOrdersBody === 'function' && document.querySelector('#ordersBody')) renderOrdersBody();
      if (typeof app !== 'undefined' && app.current === 'dashboard') app.go('dashboard');

      if (wantPrint) {
        setTimeout(() => printPaymentReceipt(orderId, payRecord), 300);
      }
    };

    // Focus amount field
    setTimeout(() => $('#rcvAmt', m)?.focus(), 100);
  }});
}

/* Print a small payment receipt slip */
function printPaymentReceipt(orderId, payRecord) {
  const o = DB.get('orders', orderId);
  if (!o) return;
  const c = DB.get('customers', o.customerId) || { name: 'Walk-in', phone: '' };
  const s = DB.settings();
  const invNo = o.invoiceNo ? `INV-${o.invoiceNo}` : '#' + o.id.slice(-6).toUpperCase();
  const width = s.invoiceWidth || 360;

  const div = document.createElement('div');
  div.id = '__payReceipt__';
  div.style.cssText = `position:fixed;left:-9999px;top:0;width:${width}px;font-family:Arial,sans-serif;font-size:13px;color:#000;background:#fff;padding:12px;`;
  div.innerHTML = `
    <div style="text-align:center;border-bottom:2px dashed #000;padding-bottom:8px;margin-bottom:8px;">
      ${s.logoImage ? `<img src="${s.logoImage}" style="max-width:80px;max-height:60px;background:#000;padding:4px;border-radius:6px;"/>` : ''}
      <div style="font-size:18px;font-weight:800;margin-top:6px;">${escapeHtml(s.shopName || 'Laundry POS')}</div>
      <div style="font-size:11px;">${escapeHtml(s.address || '')}</div>
      <div style="font-size:11px;">${escapeHtml(s.phone || '')}</div>
    </div>
    <div style="text-align:center;font-size:16px;font-weight:800;margin:6px 0;padding:6px;background:#000;color:#fff;">PAYMENT RECEIPT</div>
    <table style="width:100%;font-size:12px;border-collapse:collapse;">
      <tr><td>Receipt #:</td><td style="text-align:right;"><b>${payRecord.id.slice(-8).toUpperCase()}</b></td></tr>
      <tr><td>Invoice:</td><td style="text-align:right;"><b>${escapeHtml(invNo)}</b></td></tr>
      <tr><td>Date:</td><td style="text-align:right;">${new Date(payRecord.at).toLocaleString()}</td></tr>
      <tr><td>Customer:</td><td style="text-align:right;"><b>${escapeHtml(c.name)}</b></td></tr>
      ${c.phone?`<tr><td>Phone:</td><td style="text-align:right;">${escapeHtml(c.phone)}</td></tr>`:''}
      <tr><td>Cashier:</td><td style="text-align:right;">${escapeHtml(payRecord.byName || payRecord.by)}</td></tr>
    </table>
    <div style="border-top:1px dashed #000;margin:8px 0;"></div>
    <table style="width:100%;font-size:13px;">
      <tr><td>Bill Total:</td><td style="text-align:right;">${fmtMoney(o.total)}</td></tr>
      <tr><td>Previously Paid:</td><td style="text-align:right;">${fmtMoney(o.paid - payRecord.amount)}</td></tr>
      <tr style="font-size:16px;font-weight:800;background:#dcfce7;"><td style="padding:6px;">RECEIVED NOW:</td><td style="text-align:right;padding:6px;">${fmtMoney(payRecord.amount)}</td></tr>
      <tr><td>Method:</td><td style="text-align:right;text-transform:uppercase;"><b>${escapeHtml(payRecord.method)}</b></td></tr>
      ${payRecord.note?`<tr><td>Note:</td><td style="text-align:right;">${escapeHtml(payRecord.note)}</td></tr>`:''}
      <tr style="font-size:14px;font-weight:800;${o.due > 0 ? 'background:#fee2e2;color:#991b1b;':'background:#dbeafe;color:#1e3a8a;'}"><td style="padding:6px;">${o.due > 0 ? 'STILL DUE:' : 'STATUS:'}</td><td style="text-align:right;padding:6px;">${o.due > 0 ? fmtMoney(o.due) : 'FULLY PAID ✅'}</td></tr>
    </table>
    <div style="text-align:center;margin-top:10px;font-size:11px;border-top:2px dashed #000;padding-top:8px;">
      Thank you! 🙏<br>
      ${escapeHtml(s.shopName || 'Laundry POS')}
    </div>
  `;
  document.body.appendChild(div);
  if (typeof printElement === 'function') {
    printElement(div, { title: 'Payment Receipt' }).finally(() => div.remove());
  } else {
    window.print();
    setTimeout(() => div.remove(), 500);
  }
}

/* ===================== QUICK PAY DIALOG ===================== */
/* Customer aata hai slip lekar — invoice # ya phone se search karo, fast pay screen kholo */
function openQuickPay() {
  const html = `
    <h3>💰 ${t('qp.title')}</h3>
    <p class="sub">${t('qp.searchHint')}</p>

    <div class="field">
      <label>🔍 Search by Invoice # or Phone</label>
      <input id="qpSearch" placeholder="${t('qp.placeholder')}" autocomplete="off" style="font-size:16px;padding:14px;" autofocus/>
    </div>

    <div id="qpResults" style="min-height:200px;"></div>

    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">Close</button>
    </div>
  `;
  openModal(html, { large: true, onOpen(m) {
    const inp = $('#qpSearch', m);
    const out = $('#qpResults', m);

    function renderResults() {
      const q = inp.value.trim().toLowerCase();
      if (!q) {
        // Show all orders with due > 0
        const dueOrders = DB.all('orders').filter(o => (o.due||0) > 0).sort((a,b) => SDS(b.createdAt).localeCompare(SDS(a.createdAt))).slice(0, 20);
        if (!dueOrders.length) {
          out.innerHTML = '<div class="empty" style="padding:30px;"><div class="emoji">✅</div><h4>' + t('qp.noOutstanding') + '</h4><p>' + t('qp.allPaid') + '</p></div>';
          return;
        }
        out.innerHTML = `<div style="font-size:12px;color:var(--text-soft);margin-bottom:8px;">${t('qp.recentUnpaid')}</div>` + renderRows(dueOrders);
        return;
      }
      const digits = q.replace(/\D/g, '');
      const orders = DB.all('orders').filter(o => {
        const inv = String(o.invoiceNo || '');
        const c = DB.get('customers', o.customerId) || {};
        const phone = String(c.phone || '').replace(/\D/g, '');
        return inv.includes(digits) || phone.includes(digits) || (c.name||'').toLowerCase().includes(q);
      }).sort((a,b) => SDS(b.createdAt).localeCompare(SDS(a.createdAt))).slice(0, 30);

      if (!orders.length) {
        out.innerHTML = '<div class="empty" style="padding:30px;"><div class="emoji">🔍</div><h4>' + t('qp.noMatches') + '</h4><p>' + t('qp.tryDifferent') + '</p></div>';
        return;
      }
      out.innerHTML = renderRows(orders);
    }

    function renderRows(orders) {
      return `<table class="tbl" style="margin-top:6px;"><thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody>` +
        orders.map(o => {
          const c = DB.get('customers', o.customerId) || { name:'Walk-in', phone:'' };
          const inv = o.invoiceNo ? `INV-${o.invoiceNo}` : '#'+o.id.slice(-6).toUpperCase();
          const due = o.due || 0;
          return `<tr>
            <td><b>${escapeHtml(inv)}</b></td>
            <td>${escapeHtml(c.name)}<br><small>${escapeHtml(c.phone||'')}</small></td>
            <td>${fmtMoney(o.total)}</td>
            <td style="color:var(--success);">${fmtMoney(o.paid)}</td>
            <td style="color:${due>0?'var(--danger)':'var(--success)'};font-weight:700;">${fmtMoney(due)}</td>
            <td>
        <span class="badge ${o.status}">${o.status}</span>
        ${(o.status === 'ready' && o.location) ? `<br><span style="font-size:10px;font-weight:700;color:#000;background:#fef08a;padding:2px 6px;border-radius:6px;border:1px solid #f59e0b;margin-top:4px;display:inline-block;">📍 ${escapeHtml(o.location)}</span>` : ''}
      </td>
            <td>
              ${due > 0
                ? `<button class="btn btn-success btn-sm" data-qpay="${o.id}">💰 ${t('rcv.title')}</button>`
                : `<span style="color:var(--success);font-weight:700;">✅ ${t('ord.paid')}</span>`
              }
              <button class="btn btn-secondary btn-sm" data-qview="${o.id}">👁️</button>
            </td>
          </tr>`;
        }).join('') + '</tbody></table>';
    }

    inp.oninput = renderResults;
    out.addEventListener('click', (e) => {
      const payBtn = e.target.closest('[data-qpay]');
      const viewBtn = e.target.closest('[data-qview]');
      if (payBtn) { closeModal(); setTimeout(() => openReceivePayment(payBtn.dataset.qpay), 150); }
      if (viewBtn) { closeModal(); setTimeout(() => openInvoice(viewBtn.dataset.qview), 150); }
    });

    renderResults();
  }});
}

/* Make globally available */
window.openReceivePayment = openReceivePayment;
window.openQuickPay = openQuickPay;
window.printPaymentReceipt = printPaymentReceipt;

function openPartialDelivery(orderId) {
  const o = DB.get('orders', orderId);
  if (!o) return;
  const c = DB.get('customers', o.customerId) || {};
  
  const items = o.items || [];
  // Migrate old data on the fly
  items.forEach(it => {
    if (typeof it.deliveredQty === 'undefined') {
      it.deliveredQty = it.delivered ? it.qty : 0;
    }
    if (typeof it.rewashQty === 'undefined') {
      it.rewashQty = (!it.delivered && it.redryclean) ? it.qty : 0;
    }
  });

  const html = `
    <h3>🛍️ Partial Delivery — INV-${o.invoiceNo || o.id.slice(-6).toUpperCase()}</h3>
    <p class="sub">Customer: ${escapeHtml(c.name)}</p>
    <div style="background:var(--surface-alt);padding:14px;border-radius:10px;margin-bottom:14px;">
      <p style="margin:0 0 10px 0;font-size:13px;color:var(--text-soft);">Enter the exact quantity being delivered or sent for free re-wash today.</p>
      <table class="tbl" style="width:100%;font-size:13px;">
        <thead><tr><th>Item</th><th style="text-align:center;">Delivered</th><th style="text-align:center;">Re-Wash</th></tr></thead>
        <tbody>
          ${items.map((it, idx) => `
            <tr>
              <td style="padding:8px 4px;"><b>${escapeHtml(it.name)}</b><br><small style="color:var(--text-soft);">Total Qty: ${it.qty}</small></td>
              <td style="text-align:center;padding:8px 4px;">
                <input type="number" id="pd_del_${idx}" value="${it.deliveredQty}" min="0" max="${it.qty}" style="width:60px;text-align:center;padding:6px;border:1px solid var(--border);border-radius:6px;font-weight:bold;" onchange="const max=${it.qty}; let v=parseInt(this.value)||0; if(v>max)this.value=max; else if(v<0)this.value=0;"/>
              </td>
              <td style="text-align:center;padding:8px 4px;">
                <input type="number" id="pd_rewash_${idx}" value="${it.rewashQty}" min="0" max="${it.qty}" style="width:60px;text-align:center;padding:6px;border:1px solid var(--border);border-radius:6px;font-weight:bold;" onchange="const max=${it.qty}; let v=parseInt(this.value)||0; if(v>max)this.value=max; else if(v<0)this.value=0;"/>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="form-row cols-1" id="pdPaySec">
      <div class="field">
        <label>Receive Payment (Remaining Due: <b style="color:var(--danger);">${fmtMoney(o.due)}</b>)</label>
        <input type="number" id="pdAddPay" value="0" min="0" max="${o.due}"/>
      </div>
    </div>
    
    <div class="modal-footer">
      <button class="btn btn-ghost" id="pdCancelBtn">Cancel</button>
      <button class="btn btn-warning" id="pdPrintBtn">🖨️ Print Partial Slip</button>
      <button class="btn btn-primary" id="pdSaveBtn">💾 Save Delivery</button>
    </div>
  `;

  openModal(html, { onOpen(m) {
    if (o.due === 0) $('#pdPaySec', m).style.display = 'none';

    $('#pdCancelBtn', m).onclick = closeModal;
    
    const collectData = () => {
      let totalDelivered = 0;
      let totalQty = 0;
      
      items.forEach((it, idx) => {
        totalQty += it.qty;
        let dQty = parseInt($('#pd_del_' + idx, m).value) || 0;
        let rQty = parseInt($('#pd_rewash_' + idx, m).value) || 0;
        
        // Prevent exceeding total quantity
        if (dQty + rQty > it.qty) {
          rQty = it.qty - dQty; // prioritize delivered, clamp rewash
        }
        
        it.deliveredQty = dQty;
        it.rewashQty = rQty;
        // Keep legacy flags synced for backward compatibility
        it.delivered = (dQty === it.qty);
        it.redryclean = (rQty > 0);
        
        totalDelivered += dQty;
      });
      
      let newStatus = o.status;
      if (totalDelivered === 0) newStatus = 'ready';
      else if (totalDelivered === totalQty) newStatus = 'delivered';
      else newStatus = 'partial'; // custom status

      const addPay = Math.max(0, +$('#pdAddPay', m)?.value || 0);
      const paid = Math.min(o.total, o.paid + addPay);
      const due = o.total - paid;
      const nowIso = new Date().toISOString();
      const patch = { status: newStatus, items, paid, due, isCredit: due > 0 };

      /* Payment mila to date + ledger entry; poora deliver hua to Delivered On. */
      if (addPay > 0) {
        const paymentsLog = Array.isArray(o.paymentsLog) ? [...o.paymentsLog] : [];
        paymentsLog.push({
          id: 'pay_' + Date.now().toString(36) + Math.floor(Math.random()*1000),
          amount: addPay,
          method: o.paymentMethod || 'cash',
          note: 'Received with partial delivery',
          by: DB.currentUser()?.username || 'unknown',
          byName: DB.currentUser()?.name || '',
          at: nowIso
        });
        patch.paymentsLog = paymentsLog;
        patch.paymentReceivedAt = nowIso;
      }
      if (due === 0 && paid > 0) patch.fullyPaidAt = nowIso;
      if (newStatus === 'delivered' && o.status !== 'delivered') {
        patch.deliveredAt = nowIso;
        patch.deliveredAtEstimated = false;
        patch.deliveredBy = DB.currentUser()?.username || 'unknown';
      }
      return patch;
    };

    $('#pdSaveBtn', m).onclick = () => {
      const patch = collectData();
      DB.update('orders', orderId, patch);
      closeModal(); toast('Partial delivery saved','success'); renderOrdersBody();
    };

    $('#pdPrintBtn', m).onclick = () => {
      const patch = collectData();
      DB.update('orders', orderId, patch);
      closeModal();
      printPartialSlip(orderId);
      renderOrdersBody();
    };
  }});
}

function printPartialSlip(orderId) {
  const o = DB.get('orders', orderId);
  const c = DB.get('customers', o.customerId) || { name: 'Customer' };
  const s = DB.settings();
  const invoiceNo = o.invoiceNo ? `INV-${o.invoiceNo}` : '#' + o.id.slice(-6).toUpperCase();
  
  const deliveredItems = [];
  const pendingItems = [];
  const redryItems = [];

  o.items.forEach(it => {
    const dQty = it.deliveredQty || 0;
    const rQty = it.rewashQty || 0;
    const pQty = it.qty - dQty - rQty;
    
    if (dQty > 0) deliveredItems.push({ name: it.name, qty: dQty });
    if (pQty > 0) pendingItems.push({ name: it.name, qty: pQty });
    if (rQty > 0) redryItems.push({ name: it.name, qty: rQty });
  });

  const html = `
    <div style="font-family:sans-serif;width:280px;padding:10px;color:#000;">
      <h2 style="text-align:center;margin:0;font-size:20px;">${escapeHtml(s.shopName)}</h2>
      <div style="text-align:center;font-size:12px;font-weight:bold;margin:4px 0 10px;border-bottom:2px dashed #000;padding-bottom:4px;">
        PARTIAL DELIVERY SLIP
      </div>
      <div style="margin-bottom:12px; line-height:1.5;">
        <div style="font-size:20px;font-weight:900;">INV: ${invoiceNo}</div>
        <div style="font-size:18px;font-weight:bold;">${escapeHtml(c.name)}</div>
        <div style="font-size:16px;font-weight:bold;color:#333;">${new Date().toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' })}</div>
      </div>
      
      ${deliveredItems.length ? `
        <div style="border:1px solid #000;padding:4px;margin-bottom:8px;">
          <b style="font-size:12px;">✅ GIVEN TO CUSTOMER:</b>
          <div style="font-size:14px;margin-top:4px;font-weight:bold;">
            ${deliveredItems.map(it => `• ${escapeHtml(it.name)} ×${it.qty}`).join('<br>')}
          </div>
        </div>
      ` : ''}
      
      ${pendingItems.length ? `
        <div style="border:1px dashed #000;padding:4px;margin-bottom:8px;">
          <b style="font-size:12px;">⏳ PENDING (Still in shop):</b>
          <div style="font-size:14px;margin-top:4px;">
            ${pendingItems.map(it => `• ${escapeHtml(it.name)} ×${it.qty}`).join('<br>')}
          </div>
        </div>
      ` : ''}

      ${redryItems.length ? `
        <div style="border:2px solid #000;padding:4px;margin-bottom:8px;">
          <b style="font-size:12px;">🌀 RE-WASH (Free):</b>
          <div style="font-size:14px;margin-top:4px;">
            ${redryItems.map(it => `• ${escapeHtml(it.name)} ×${it.qty}`).join('<br>')}
          </div>
        </div>
      ` : ''}

      <div style="text-align:center;margin-top:10px;font-size:14px;font-weight:bold;border-top:1px dashed #000;padding-top:6px;">
        Remaining Balance: ${fmtMoney(o.due)}
      </div>
    </div>
  `;
  
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  if (typeof printElement === 'function') printElement(wrap, { title: 'Partial Delivery' });
}
