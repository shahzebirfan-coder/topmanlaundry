/* ============================================================
   App router with permission-based access
   ============================================================ */
/* ===== FRIENDLY ERROR ====================================================
   Raw "Cannot read properties of undefined" alert ki jagah ek saaf dialog.
   Client ko technical jargon nahi dikhta, aur ek "Repair & reload" button
   milta hai jo data theek kar ke page dobara khol deta hai.
   ====================================================================== */
function showFriendlyError(err, page) {
  const msg = String((err && err.message) || err || 'Unknown error');
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(15,23,42,.55);backdrop-filter:blur(4px);';
  box.innerHTML = `
    <div style="background:#fff;border-radius:18px;max-width:430px;width:100%;padding:22px;box-shadow:0 24px 60px rgba(15,23,42,.3);font-family:inherit;">
      <div style="font-size:34px;line-height:1;margin-bottom:10px;">🛠️</div>
      <h3 style="margin:0 0 8px;font-size:18px;color:#0f172a;">Page load nahi ho saka</h3>
      <p style="margin:0 0 14px;font-size:13.5px;color:#475569;line-height:1.6;">
        Koi purana record data mein kharab hai. Neeche <b>Repair &amp; Reload</b> dabaiye — data theek ho kar
        page khud khul jayega. Aap ka data delete nahi hota.
      </p>
      <div style="background:#f8fafc;border:1px solid #e5e9f2;border-radius:10px;padding:10px;font-size:11.5px;color:#64748b;font-family:ui-monospace,monospace;max-height:90px;overflow:auto;word-break:break-word;">${String(msg).replace(/</g,'&lt;')}</div>
      <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;">
        <button id="__fxRepair" style="flex:1;min-width:150px;padding:13px;border:none;border-radius:12px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;font-weight:800;font-size:14px;cursor:pointer;">🔧 Repair &amp; Reload</button>
        <button id="__fxClose" style="flex:1;min-width:110px;padding:13px;border:1.5px solid #e5e9f2;border-radius:12px;background:#fff;color:#334155;font-weight:800;font-size:14px;cursor:pointer;">Close</button>
      </div>
      <p style="margin:14px 0 0;font-size:11px;color:#94a3b8;">Page: ${String(page || '').replace(/</g,'&lt;')}</p>
    </div>`;
  document.body.appendChild(box);
  box.querySelector('#__fxClose').onclick = () => box.remove();
  box.querySelector('#__fxRepair').onclick = () => {
    try { if (typeof DB !== 'undefined' && DB.repairData) DB.repairData(); } catch (e) {}
    try { location.reload(); } catch (e) { box.remove(); }
  };
}

/* Global safety net: koi bhi unhandled error aaye to data ek dafa repair karo
   (taake agla page load saaf chale) — user ko sirf console mein detail. */
window.addEventListener('error', function (ev) {
  try {
    if (typeof DB !== 'undefined' && DB.repairData) DB.repairData();
  } catch (e) {}
  console.error('[global error]', ev && ev.message);
});

const app = {
  current: 'login',
  go(page) {
    const user0 = (typeof DB !== 'undefined' && DB.currentUser) ? DB.currentUser() : null;
    const tStart = performance.now();
    const basePage = String(page || '').split('?')[0];
    // Only wrappers that actually navigate (not the login screen) get timed.
    const timed = !!user0 && basePage !== 'login';

    // Pre-emptively show the compact brand loader ONLY for pages that have
    // historically been slow on this device. Fast pages are never interrupted.
    if (timed && window.BOOT && typeof BOOT.pageIsSlow === 'function' && BOOT.pageIsSlow(basePage)) {
      BOOT.quick({ status: BOOT.pageLabel(basePage), min: 420 });
    }

    try {
      return this._go(page);
    } finally {
      if (timed) {
        const ms = performance.now() - tStart;
        if (window.BOOT && typeof BOOT.pageMeasured === 'function') BOOT.pageMeasured(basePage, ms);
        if (window.BOOT && BOOT.quickHide) BOOT.quickHide(420);
      }
    }
  },

  _go(page) {
    console.log('Router: app.go called with page =', page);
    const user = DB.currentUser();
    if (page !== 'login' && !user) { this.current = 'login'; renderLogin(); return; }

    // Support "page?param=value" routing
    let param = null;
    if (page && page.includes('?')) {
      const [p, qs] = page.split('?');
      page = p;
      param = Object.fromEntries(new URLSearchParams(qs));
    }

    // Admin-only pages (no override possible)
    const adminOnly = ['users','settings','inbox','promoAdmin','marketing','delivery','reportBuilder','refundLog'];

    if (page !== 'login' && user.role !== 'admin') {
      if (adminOnly.includes(page)) {
        toast('Admin access only', 'error');
        // Redirect to first allowed page
        const allowed = (typeof getUserPermissions === 'function') ? getUserPermissions(user) : ['pos'];
        page = allowed[0] || 'pos';
      } else if (typeof hasPermission === 'function' && !hasPermission(page)) {
        toast('You don\u2019t have permission for this page. Contact admin.', 'error');
        const allowed = getUserPermissions(user);
        page = allowed[0] || 'pos';
      }
    }

    
    const itOwnerSession = (typeof currentUserIsITOwner === 'function') && currentUserIsITOwner();
    if (!itOwnerSession && typeof isAppExpired === 'function' && isAppExpired()) {
      const blocked = ['pos'];
      if (blocked.includes(page)) {
        toast('Subscription Expired. Read-only mode active.', 'error');
        if (!this.current || this.current === 'login') page = 'dashboard';
        else return;
      }
    }
    
    this.current = page;
        try {
      switch(page) {
        case 'login':           return renderLogin();
        case 'dashboard':       return renderDashboard();
        case 'taskboard':       return renderTaskBoard();
        case 'pos':             return renderPOS();
        case 'orders':          return renderOrders();
        case 'customers':       return renderCustomers();
        case 'products':        return renderProducts();
        case 'expenses':        return renderExpenses();
        case 'reports':         return renderReports();
        case 'users':           return renderUsers();
        case 'settings':        return renderSettings();
        case 'vendors':         return renderVendors();
        case 'purchaseOrders':  return renderPurchaseOrders(param?.vendor);
        case 'ledger':          return renderLedger();
        case 'inventory':       return renderInventory();
        case 'cashbook':        return renderCashbook();
        case 'auditLog':        return renderAuditLog();
        case 'branches':        return renderBranches();
        case 'inbox':           return renderInbox();
        case 'promoAdmin':      return renderPromoAdmin();
        case 'marketing':       return renderMarketing();
        case 'claims':          return renderClaims();
        case 'delivery':        return renderDelivery();
        case 'drawings':        return renderDrawings();
        case 'reportBuilder':   return renderReportBuilder();
        default:                return renderDashboard();
      }
    } catch(err) {
      console.error('Routing error:', err, err && err.stack);

      /* ---- AUTO-REPAIR + RETRY (client ka "localeCompare" crash) --------
         Bohat baar wajah data hoti hai: kisi purane / cloud / portal order
         ya customer record mein createdAt missing. Page render karte waqt
         sort crash ho jata tha aur har page par alert aata tha.
         Yahan hum data repair kar ke page ek dafa dobara render karte hain,
         is liye client ko error nazar hi nahi aata. */
      if (!window.__repairRetry) {
        window.__repairRetry = true;
        try {
          var repaired = (typeof DB !== 'undefined' && DB.repairData) ? DB.repairData() : false;
          if (repaired) console.warn('[auto-repair] data normalized, retrying page:', page);
          var out = this._go(page);
          window.__repairRetry = false;
          return out;
        } catch (err2) {
          window.__repairRetry = false;
          console.error('Routing error (after repair):', err2);
          err = err2;
        }
      }

      if (typeof showFriendlyError === 'function') return showFriendlyError(err, page);
      alert('Error loading page: ' + (err && err.message ? err.message : err));
    }

  }
};

// Boot



// Boot
/* Invoice PDF ke liye brand logo pehle se taiyar rakho (canvas → JPEG cache).
   Is se pehli dafa PDF bhejte waqt bhi logo andar hota hai. */
function warmInvoiceLogo() {
  try {
    if (typeof InvoicePDF !== 'undefined' && InvoicePDF && typeof InvoicePDF.warmLogo === 'function') {
      InvoicePDF.warmLogo(DB.settings());
    }
  } catch (e) {}
}

window.addEventListener('DOMContentLoaded', () => {
  setTimeout(warmInvoiceLogo, 800);
  const saved = localStorage.getItem('mrLaundryTheme') || 'light';
  document.documentElement.dataset.theme = saved;

  const u = DB.currentUser();
  if (typeof initShortcuts === 'function') initShortcuts();

  // Pre-render the thermal invoice logo so printing is instant
  if (window.THERMAL) { try { THERMAL.prime(); } catch (e) {} }
  if (u && window.BOOT) {
    // returning user — show the brand boot while the workspace mounts
    BOOT.show({ min: 1200, status: 'Restoring your session' });
    setTimeout(() => { if (window.BOOT) BOOT.hide(); }, 120);
  }
  if (u) {
    // Land on first allowed page
    if (u.role === 'admin') {
      app.go('dashboard');
    } else {
      const allowed = (typeof getUserPermissions === 'function') ? getUserPermissions(u) : ['pos'];
      // Prefer dashboard > pos > first allowed
      if (allowed.includes('dashboard')) app.go('dashboard');
      else if (allowed.includes('pos')) app.go('pos');
      else app.go(allowed[0] || 'pos');
    }
  } else {
    app.go('login');
  }
});

/* TRIAL & SUBSCRIPTION MANAGEMENT */
const IT_ADMIN_PASSWORD = window._IT_BRAND.pwd;

function initTrialCheck() {
  let s = DB.settings();
  if (!s.trialStartDate) {
    s.trialStartDate = Date.now();
    // Default 15 days
    let tDays = typeof CLIENT_CONFIG !== 'undefined' ? CLIENT_CONFIG.trialDays : 15;
    s.subscriptionExpiry = s.trialStartDate + (tDays * 24 * 60 * 60 * 1000);
    /* Do NOT use saveSettings() here: it stamps _settingsUpdatedAt = now,
       which makes this browser's seed settings look NEWER than the cloud's
       real shop settings and silently discards them during the auto pull. */
    DB.save();
  }
  
  checkExpiry(true);
  
  // Periodically check expiry every hour
  setInterval(() => checkExpiry(false), 60 * 60 * 1000);
}


function checkExpiry(onLoad) {
  let s = DB.settings();
  if (s.lifetimeLicense === true) return;
  const expiry = Number(s.subscriptionExpiry) || 0;
  if (!expiry) {                       // no licence at all → expired, not unlimited
    if (app.current === 'pos') app.go('dashboard');
    return;
  }
  
  let now = Date.now();
  let timeDiff = s.subscriptionExpiry - now;
  let daysLeft = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
  
  if (timeDiff <= 0) {
    if (app.current === 'pos') app.go('dashboard');
  } else if (daysLeft <= 7 && onLoad) {
    setTimeout(() => {
      openModal(`
        <h3 style="color:#b91c1c;">⚠️ Subscription Expiring Soon</h3>
        <p>Your POS subscription will expire in <b>${daysLeft} days</b>.</p>
        <p>Please contact <b>${window._IT_BRAND.n}</b> and pay your maintenance fees to continue using the software uninterrupted.</p>
        <div class="modal-footer"><button class="btn btn-primary" onclick="closeModal()">Dismiss</button></div>
      `);
    }, 2000);
  }
}

function openExtensionModal() {
  app.go('settings');
  setTimeout(() => {
    if(document.getElementById('openSubBtnTop')) document.getElementById('openSubBtnTop').click();
  }, 300);
}

initTrialCheck();

window.addEventListener('hashchange', () => {
  const hash = window.location.hash.slice(1);
  if (hash && hash !== app.current) {
    app.go(hash);
  }
});
