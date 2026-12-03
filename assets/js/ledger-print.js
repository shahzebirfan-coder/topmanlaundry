/* ============================================================
   LEDGER PRINT — Payment Ledger / Customer Ledger ka print
   ------------------------------------------------------------
   Client ki request:
     • "Payment Ledger ka print (Thermal Printer) ki setting kardo —
        invoice number, total amount aur details"
     • "Customer Ledger print mein sab invoices aa rahe hain (paid +
        unpaid). Custom dates ki ledger print kar sakyn, ya sirf
        unpaid invoices print kar lein."

   Do paper modes:
     • Thermal 80mm / 58mm  → line-by-line receipt (shop printers)
     • A4                   → table ke saath proper statement

   Public API
     LedgerPrint.filterOrders(orders, opts)   → array (pure, testable)
     LedgerPrint.summarise(orders)            → {count, pcs, billed, paid, due}
     LedgerPrint.buildThermal(ctx)            → HTML string (80/58mm)
     LedgerPrint.buildA4(ctx)                 → HTML string (A4)
     LedgerPrint.print(ctx)                   → print window kholta hai
     LedgerPrint.openOptions(opts)            → options modal → print
   ============================================================ */

window.LedgerPrint = (function () {

  /* ---------- helpers ---------- */
  function money(n) {
    const v = Number(n) || 0;
    const neg = v < 0; const a = Math.abs(v);
    let s = a.toFixed(2).replace(/\.00$/, '');
    const parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + 'Rs. ' + parts.join('.');
  }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function dShort(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return dd + '-' + mm + '-' + d.getFullYear();
  }
  function dStamp(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    let h = d.getHours(); const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return dShort(d.toISOString()) + ' ' + h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ap;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function invNo(o) {
    return o.invoiceNo ? 'INV-' + o.invoiceNo : '#' + String(o.id || '').slice(-6).toUpperCase();
  }
  function pcs(o) {
    if (typeof orderPcs === 'function') { try { return orderPcs(o); } catch (e) {} }
    return (o.items || []).reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.pcs) > 0 ? Number(i.pcs) : 1), 0);
  }

  /* ============================================================
     1. FILTER — date range + kaunse invoices (all / unpaid / paid)
     ============================================================ */
  function filterOrders(orders, opts) {
    opts = opts || {};
    const from = opts.from ? new Date(opts.from + 'T00:00:00') : null;
    const to = opts.to ? new Date(opts.to + 'T23:59:59') : null;
    const which = opts.which || 'all';
    const out = (orders || []).filter(o => {
      if (!o) return false;
      const when = new Date(o.createdAt || o.deliveryDate || 0);
      if (from && !isNaN(when.getTime()) && when < from) return false;
      if (to && !isNaN(when.getTime()) && when > to) return false;
      const due = Number(o.due) || 0;
      const paid = Number(o.paid) || 0;
      if (which === 'unpaid' && due <= 0.009) return false;
      if (which === 'paid' && !(due <= 0.009 && paid > 0)) return false;
      return true;
    });
    return out.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  }

  function summarise(orders) {
    const list = orders || [];
    return {
      count: list.length,
      pcs: list.reduce((s, o) => s + pcs(o), 0),
      billed: list.reduce((s, o) => s + (Number(o.total) || 0), 0),
      paid: list.reduce((s, o) => s + (Number(o.paid) || 0), 0),
      due: list.reduce((s, o) => s + (Number(o.due) || 0), 0)
    };
  }

  function whichLabel(which) {
    return which === 'unpaid' ? 'SIRF UNPAID (BAQI) INVOICES'
         : which === 'paid' ? 'SIRF PAID INVOICES'
         : 'SAB INVOICES (PAID + UNPAID)';
  }

  /* ============================================================
     2. THERMAL RECEIPT (80mm / 58mm)
     ============================================================ */
  function buildThermal(ctx) {
    const s = ctx.settings || {};
    const c = ctx.customer || null;
    const rows = ctx.orders || [];
    const t = summarise(rows);
    const period = (ctx.from || ctx.to)
      ? (ctx.from ? dShort(ctx.from + 'T00:00:00') : 'start') + ' to ' + (ctx.to ? dShort(ctx.to + 'T00:00:00') : 'today')
      : 'All dates';
    const line = '<div class="hr"></div>';
    const compact = !!ctx.compact;

    const rowHtml = rows.map(o => `
      <div class="row">
        <div class="inv">${esc(invNo(o))}</div>
        <div class="r2"><span>${dShort(o.createdAt)}</span><span class="amt">${money(o.total)}</span></div>
        <div class="r2 small"><span>Paid: ${money(o.paid)}</span><span>${(Number(o.due) || 0) > 0 ? 'DUE: ' + money(o.due) : 'CLEAR'}</span></div>
        ${ctx.showItems !== false ? `<div class="small dim">${(o.items || []).length} item(s) / ${pcs(o)} pcs${o.deliveryDate ? ' • delivery ' + esc(String(o.deliveryDate).slice(0, 10)) : ''}</div>` : ''}
      </div>
    `).join('');

    return `
    <div class="ledger-slip">
      <div class="center">
        <div class="shop">${esc(s.shopName || 'Mr Laundry')}</div>
        ${s.tagline ? `<div class="small">${esc(s.tagline)}</div>` : ''}
        ${s.phone ? `<div class="small">${esc(s.phone)}</div>` : ''}
        ${s.address && !compact ? `<div class="tiny">${esc(s.address)}</div>` : ''}
      </div>
      ${line}
      <div class="center title">${esc(ctx.title || (c ? 'CUSTOMER LEDGER' : 'PAYMENT LEDGER'))}</div>
      ${c ? `<div class="cust">${esc(c.name)}${c.phone ? ' • ' + esc(c.phone) : ''}</div>` : ''}
      <div class="small">Period: ${esc(period)}</div>
      <div class="small">Printed: ${dStamp(ctx.printedAt)}</div>
      ${line}
      <div class="small center bold">${esc(whichLabel(ctx.which))}</div>
      ${line}
      ${rows.length ? rowHtml : '<div class="center small">Koi invoice nahi mili</div>'}
      ${line}
      <div class="r2"><span>Invoices</span><b>${t.count}</b></div>
      <div class="r2"><span>Pieces</span><b>${t.pcs}</b></div>
      ${line}
      <div class="r2"><span>TOTAL BILLED</span><b>${money(t.billed)}</b></div>
      <div class="r2"><span>PAID</span><b>${money(t.paid)}</b></div>
      <div class="r2 big"><span>OUTSTANDING</span><b>${money(t.due)}</b></div>
      ${line}
      ${t.due > 0
        ? '<div class="center small bold">Baqi raqam delivery par wasool ki jayegi.</div>'
        : '<div class="center small bold">Sab invoices clear hain — koi baqi nahi.</div>'}
      ${ctx.note ? `<div class="center tiny" style="margin-top:4px;">${esc(ctx.note)}</div>` : ''}
      <div class="sign">Signature: ____________________</div>
      <div class="center tiny" style="margin-top:6px;">${esc(s.invoiceFooter || 'Thank you!')}</div>
    </div>`;
  }

  /* ============================================================
     3. A4 STATEMENT
     ============================================================ */
  function buildA4(ctx) {
    const s = ctx.settings || {};
    const c = ctx.customer || null;
    const rows = ctx.orders || [];
    const t = summarise(rows);
    const period = (ctx.from || ctx.to)
      ? (ctx.from ? dShort(ctx.from + 'T00:00:00') : 'start') + ' to ' + (ctx.to ? dShort(ctx.to + 'T00:00:00') : 'today')
      : 'All dates';
    const body = rows.map((o, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${dShort(o.createdAt)}</td>
        <td><b>${esc(invNo(o))}</b></td>
        <td>${(o.items || []).length} item(s) / ${pcs(o)} pcs</td>
        <td>${esc(o.status || '-')}</td>
        <td class="r">${money(o.total)}</td>
        <td class="r">${money(o.paid)}</td>
        <td class="r ${(Number(o.due) || 0) > 0 ? 'due' : 'ok'}">${money(o.due)}</td>
      </tr>`).join('');

    return `
    <div class="ledger-a4">
      <div class="head">
        <div>
          <div class="shop">${esc(s.shopName || 'Mr Laundry')}</div>
          <div class="small">${esc(s.tagline || '')}</div>
          <div class="small">${esc(s.phone || '')}</div>
          <div class="small">${esc(s.address || '')}</div>
        </div>
        <div class="meta">
          <div class="doc">${esc(ctx.title || 'CUSTOMER LEDGER')}</div>
          <div class="small">Period: ${esc(period)}</div>
          <div class="small">Printed: ${dStamp(ctx.printedAt)}</div>
        </div>
      </div>
      ${c ? `<div class="custbox">
        <div><span class="lbl">Customer</span><b>${esc(c.name)}</b></div>
        <div><span class="lbl">Phone</span>${esc(c.phone || '-')}</div>
        ${c.address ? `<div><span class="lbl">Address</span>${esc(c.address)}</div>` : ''}
        <div><span class="lbl">Filter</span>${esc(whichLabel(ctx.which))}</div>
      </div>` : `<div class="custbox"><div><span class="lbl">Filter</span>${esc(whichLabel(ctx.which))}</div></div>`}
      <table>
        <thead><tr>
          <th>#</th><th>Date</th><th>Invoice</th><th>Items</th><th>Status</th>
          <th class="r">Billed</th><th class="r">Paid</th><th class="r">Due</th>
        </tr></thead>
        <tbody>${body || '<tr><td colspan="8" class="center">Koi invoice nahi mili</td></tr>'}</tbody>
      </table>
      <div class="totals">
        <div class="trow"><span>Invoices</span><b>${t.count}</b></div>
        <div class="trow"><span>Pieces</span><b>${num(t.pcs)}</b></div>
        <div class="trow"><span>Total Billed</span><b>${money(t.billed)}</b></div>
        <div class="trow"><span>Total Paid</span><b>${money(t.paid)}</b></div>
        <div class="trow grand"><span>Outstanding Due</span><b>${money(t.due)}</b></div>
      </div>
      <div class="foot">
        ${ctx.note ? `<div class="small">${esc(ctx.note)}</div>` : ''}
        <div class="sign">Authorised Signature: ____________________</div>
        <div class="small center" style="margin-top:6px;">${esc(s.invoiceFooter || 'Thank you for your business!')}</div>
      </div>
    </div>`;
  }

  /* ============================================================
     4. PRINT-WINDOW CSS (thermal vs A4)
     ============================================================ */
  function cssFor(kind, paper) {
    if (kind !== 'thermal') {
      return `
      .ledger-a4 { font-family: Arial, Helvetica, sans-serif; color:#000; }
      .ledger-a4 .head { display:flex; justify-content:space-between; gap:16px; border-bottom:3px solid #000; padding-bottom:8px; margin-bottom:10px; }
      .ledger-a4 .shop { font-size:19px; font-weight:900; letter-spacing:.4px; }
      .ledger-a4 .meta { text-align:right; }
      .ledger-a4 .doc { font-size:14px; font-weight:900; letter-spacing:1px; }
      .ledger-a4 .small { font-size:11px; color:#222; }
      .ledger-a4 .custbox { display:flex; flex-wrap:wrap; gap:6px 24px; font-size:12px; border:1px solid #000; border-radius:6px; padding:8px 10px; margin-bottom:10px; }
      .ledger-a4 .custbox .lbl { display:block; font-size:9px; text-transform:uppercase; color:#444; letter-spacing:.5px; }
      .ledger-a4 table { width:100%; border-collapse:collapse; font-size:11.5px; }
      .ledger-a4 th { background:#000; color:#fff; text-align:left; padding:6px 6px; font-size:10.5px; }
      .ledger-a4 td { padding:5px 6px; border-bottom:1px solid #bbb; }
      .ledger-a4 tr:nth-child(even) td { background:#f2f2f2; }
      .ledger-a4 .r { text-align:right; }
      .ledger-a4 .due { font-weight:900; }
      .ledger-a4 .ok { }
      .ledger-a4 .totals { margin-top:10px; margin-left:auto; width:300px; }
      .ledger-a4 .trow { display:flex; justify-content:space-between; padding:3px 0; font-size:12px; border-bottom:1px dotted #999; }
      .ledger-a4 .trow.grand { border:0; border-top:2px solid #000; margin-top:4px; padding-top:6px; font-size:14px; font-weight:900; }
      .ledger-a4 .foot { margin-top:22px; }
      .ledger-a4 .sign { margin-top:26px; font-size:11px; }
      .ledger-a4 .center { text-align:center; }
      `;
    }
    const w = paper === '58' ? 44 : 70;   /* printable chars — 58mm vs 80mm */
    return `
      .ledger-slip { font-family: 'Courier New', ui-monospace, monospace; color:#000; font-weight:700; width:100%; }
      .ledger-slip .center { text-align:center; }
      .ledger-slip .shop { font-size:15px; font-weight:900; text-transform:uppercase; letter-spacing:.5px; }
      .ledger-slip .title { font-size:12px; font-weight:900; letter-spacing:.5px; margin:2px 0; }
      .ledger-slip .small { font-size:10.5px; }
      .ledger-slip .tiny { font-size:9.5px; }
      .ledger-slip .dim { color:#333; }
      .ledger-slip .bold { font-weight:900; }
      .ledger-slip .hr { border-top:1px dashed #000; margin:4px 0; }
      .ledger-slip .cust { font-size:12px; font-weight:900; text-align:center; }
      .ledger-slip .row { margin-bottom:3px; }
      .ledger-slip .inv { font-size:11.5px; font-weight:900; }
      .ledger-slip .r2 { display:flex; justify-content:space-between; font-size:11px; }
      .ledger-slip .r2.big { font-size:12.5px; font-weight:900; border-top:1px solid #000; border-bottom:1px solid #000; padding:2px 0; margin-top:2px; }
      .ledger-slip .amt { font-weight:900; }
      .ledger-slip .sign { margin-top:14px; font-size:10.5px; }
      .ledger-slip { max-width:${w}mm; margin:0 auto; }
    `;
  }

  /* ============================================================
     5. PRINT
     ============================================================ */
  function print(ctx) {
    ctx = ctx || {};
    const paper = ctx.paper || '80';            /* '80' | '58' | 'a4' */
    const kind = paper === 'a4' ? 'a4' : 'thermal';
    const html = kind === 'a4' ? buildA4(ctx) : buildThermal(ctx);
    const wrap = document.createElement('div');
    wrap.className = 'ledger-print-root';
    wrap.innerHTML = `<style>${cssFor(kind, paper)}</style>` + html;
    document.body.appendChild(wrap);

    const opts = { title: (ctx.title || 'Ledger') + (ctx.customer ? ' — ' + ctx.customer.name : '') };
    if (kind === 'a4') opts.paper = 'laser';

    try {
      if (typeof printElement === 'function') {
        printElement(wrap, opts).then(() => {
          setTimeout(() => { try { wrap.remove(); } catch (e) {} }, 60000);
        }).catch(() => { try { wrap.remove(); } catch (e) {} });
      } else {
        window.print();
        setTimeout(() => wrap.remove(), 2000);
      }
    } catch (e) {
      console.error('[LedgerPrint] print failed', e);
      try { wrap.remove(); } catch (e2) {}
    }
    return { html, kind, paper };
  }

  /* ============================================================
     6. OPTIONS MODAL (range + unpaid-only + paper)
     ============================================================ */
  function openOptions(opts) {
    opts = opts || {};
    const s = (typeof DB !== 'undefined') ? DB.settings() : {};
    const isCustomer = !!opts.customerId;
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = today.slice(0, 8) + '01';
    if (typeof openModal !== 'function') { console.warn('openModal missing'); return; }

    openModal(`
      <h3>🖨️ Print Ledger${opts.customerName ? ' — ' + escapeHtml(opts.customerName) : ''}</h3>
      <p class="sub">Date range chunein aur decide karein ke sirf unpaid invoices print karni hain ya sab.</p>

      <div class="form-row">
        <div class="field"><label>From date</label><input type="date" id="lpFrom" value="${opts.from || ''}"/></div>
        <div class="field"><label>To date</label><input type="date" id="lpTo" value="${opts.to || ''}"/></div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:-6px 0 12px;">
        <button type="button" class="btn btn-secondary btn-sm" data-range="today">Today</button>
        <button type="button" class="btn btn-secondary btn-sm" data-range="week">Last 7 days</button>
        <button type="button" class="btn btn-secondary btn-sm" data-range="month">This month</button>
        <button type="button" class="btn btn-secondary btn-sm" data-range="all">All dates</button>
      </div>

      <div class="field">
        <label>Kaunsi invoices?</label>
        <select id="lpWhich">
          <option value="unpaid" selected>🔴 Sirf UNPAID (baqi) invoices</option>
          <option value="paid">✅ Sirf paid invoices</option>
          <option value="all">📋 Sab invoices (paid + unpaid)</option>
        </select>
      </div>

      <div class="field">
        <label>Printer / Paper</label>
        <select id="lpPaper">
          <option value="80" ${(s.invoicePaper !== '58' && s.invoicePaper !== 'laser') ? 'selected' : ''}>🧾 Thermal 80mm (receipt)</option>
          <option value="58" ${s.invoicePaper === '58' ? 'selected' : ''}>🧾 Thermal 58mm (chhota receipt)</option>
          <option value="a4" ${s.invoicePaper === 'laser' ? 'selected' : ''}>📄 A4 / Letter (full statement)</option>
        </select>
      </div>

      <div class="field">
        <label>Note (optional, print par chhapega)</label>
        <input type="text" id="lpNote" placeholder="e.g. Baqi raqam 5 din mein wasool karein" value="${escapeHtml(opts.note || '')}"/>
      </div>

      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" id="lpPrint">🖨️ Print</button>
      </div>
    `, { onOpen(m) {
      const fromEl = m.querySelector('#lpFrom');
      const toEl = m.querySelector('#lpTo');
      m.querySelectorAll('[data-range]').forEach(b => {
        b.onclick = () => {
          const r = b.dataset.range;
          const now = new Date();
          if (r === 'today') { fromEl.value = today; toEl.value = today; }
          else if (r === 'week') { const d = new Date(now.getTime() - 6 * 86400000); fromEl.value = d.toISOString().slice(0, 10); toEl.value = today; }
          else if (r === 'month') { fromEl.value = monthStart; toEl.value = today; }
          else { fromEl.value = ''; toEl.value = ''; }
        };
      });
      m.querySelector('#lpPrint').onclick = () => {
        const paper = m.querySelector('#lpPaper').value;
        const which = m.querySelector('#lpWhich').value;
        const note = m.querySelector('#lpNote').value.trim();
        closeModal();
        setTimeout(() => {
          const all = isCustomer
            ? (typeof DB !== 'undefined' ? DB.all('orders').filter(o => o.customerId === opts.customerId) : [])
            : (typeof DB !== 'undefined' ? DB.all('orders') : []);
          const list = filterOrders(all, { from: fromEl.value, to: toEl.value, which });
          print({
            orders: list,
            customer: isCustomer ? (DB.get('customers', opts.customerId) || null) : null,
            settings: s,
            from: fromEl.value, to: toEl.value, which, paper, note,
            title: isCustomer ? 'CUSTOMER LEDGER' : 'PAYMENT LEDGER',
            compact: paper === '58'
          });
        }, 120);
      };
    }});
  }

  return {
    filterOrders, summarise, whichLabel,
    buildThermal, buildA4, print, openOptions,
    _money: money, _pcs: pcs, _dShort: dShort
  };
})();
