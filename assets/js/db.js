/* ============================================================
   Laundry POS POS — Database (localStorage abstraction)
   Swap functions in this file later to use real backend (PHP/MySQL).
   ============================================================ */

/* Safe string for comparators: kabhi bhi undefined.localeCompare crash na ho.
   (Client ke cloud/legacy records mein createdAt missing ho sakta hai.) */
function SDS(v) { return v == null ? '' : String(v); }

const DB_KEY = 'mrLaundryDB';
const SESSION_KEY = 'mrLaundrySession';

/* Every number series starts here. Counters must never move backwards. */
const COUNTER_DEFAULTS = { loyalty: 1000, invoice: 1000, po: 1000, claim: 1000, voucher: 1000, expense: 1000 };

/* Pull the trailing numeric part out of a document number.
   Handles 5241, "5241", "INV-5241", "EXP/2026/5241", "MRL-1234", "PO-77". */
function parseSeriesNumber(value) {
  if (value == null) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : 0;
  const m = String(value).match(/(\d+)\s*$/);
  return m ? parseInt(m[1], 10) : 0;
}

const DB = {
  _data: null,

  load() {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      try { this._data = JSON.parse(raw); }
      catch(e){ this._data = this._seed(); this.save(); }
      if (!this._data || typeof this._data !== 'object' || Array.isArray(this._data)) {
        this._data = this._seed(); this.save();
      }
      // Migration: ensure every top-level table exists (old/partial backups)
      const seed = this._seed();
      for (const k of Object.keys(seed)) {
        if (this._data[k] == null) {
          this._data[k] = Array.isArray(seed[k]) ? seed[k].slice() : Object.assign({}, seed[k]);
        }
      }
      // Ensure default Hanger & Shopper inventory items exist (auto-add if missing)
      const inv = this._data.inventory;
      if (!inv.find(i => i.autoDeduct === 'hanger')) {
        inv.push({ id: 'inv_hanger', name: 'Hangers', unit: 'pcs', stock: 100, minStock: 20, unitCost: 5, autoDeduct: 'hanger', createdAt: '2024-01-01T00:00:00.000Z' });
      }
      if (!inv.find(i => i.autoDeduct === 'shopper')) {
        inv.push({ id: 'inv_shopper', name: 'Shoppers (Plastic Bags)', unit: 'pcs', stock: 100, minStock: 20, unitCost: 3, autoDeduct: 'shopper', createdAt: '2024-01-01T00:00:00.000Z' });
      }
      ['vendors_dummy_skip'].forEach(t => { if (!this._data[t]) this._data[t] = seed[t]; });
      this._data.settings = Object.assign({}, seed.settings, this._data.settings);
      // Smart fill: if payment fields are empty/missing, copy defaults from seed
      ['jazzcashName','jazzcashNumber','easypaisaName','easypaisaNumber','portalTerms'].forEach(k => {
        if (!this._data.settings[k] || this._data.settings[k] === '') {
          this._data.settings[k] = seed.settings[k];
        }
      });
      // Reconcile ALL number series from the actual records on every load.
      // This is the safety net for old/partial backups and cloud merges.
      this.normalizeCounters();
      this.normalizeRecords();
      if (!this._data.branches || !this._data.branches.length) {
        this._data.branches = [{ id: 'main', name: 'Main Branch', address: '', phone: '', color: '#4f7cff', isActive: true, createdAt: '2024-01-01T00:00:00.000Z' }];
      }
      
      
      /* Client bootstrap runs ONCE and only on an untouched default install.
         Previously this reset the admin username/password on EVERY page load,
         which broke the login ID a client had set himself or restored from a
         backup. Fresh installs already get these values from _seed(). */
      if (!this._data._clientBootstrapDone) {
        if (Array.isArray(this._data.users) && typeof CLIENT_CONFIG !== 'undefined') {
          /* "Untouched" = still on a shipped default pair. Ye list purane
             defaults bhi cover karti hai, magar client ke apne set kiye hue
             credentials ko kabhi nahi chhedti. */
          const cfgPair = [String(CLIENT_CONFIG.adminUsername || ''), String(CLIENT_CONFIG.adminPassword || '')];
          const SEED_PAIRS = [['demo', '123456'], ['admin', 'password'], ['admin', '123456'], ['demo', 'demo']];
          const untouched = this._data.users.find(u =>
            u.role === 'admin'
            && !(u.username === cfgPair[0] && u.password === cfgPair[1])
            && SEED_PAIRS.some(([un, pw]) => u.username === un && u.password === pw));
          if (untouched) {
            untouched.username = CLIENT_CONFIG.adminUsername;
            untouched.password = CLIENT_CONFIG.adminPassword;
            untouched.name     = CLIENT_CONFIG.adminName;
          }
        }
        this._data._clientBootstrapDone = 1;
        this.save();
      }


      // Expense categories became editable — seed the table for older installs
      if (!Array.isArray(this._data.expenseCategories) || !this._data.expenseCategories.length) {
        this._data.expenseCategories = [
          { id:'rent',        label:'🏠 Rent',                        color:'#ef4444', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'salary',      label:'👤 Salary / Wages',              color:'#f59e0b', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'utilities',   label:'💡 Utilities (Bills)',           color:'#3b82f6', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'supplies',    label:'🧴 Supplies (Detergent, etc.)',  color:'#06b6d4', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'maintenance', label:'🔧 Maintenance / Repair',        color:'#8b5cf6', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'transport',   label:'🚚 Transport / Fuel',            color:'#ec4899', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'marketing',   label:'📢 Marketing / Ads',             color:'#10b981', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'tax',         label:'🧾 Tax / Govt Fee',              color:'#dc2626', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'food',        label:'🍵 Food / Tea for Staff',        color:'#eab308', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'rawmaterial', label:'🧺 Raw Material',                color:'#0ea5e9', createdAt:'2024-01-01T00:00:00.000Z' },
          { id:'other',       label:'📦 Other',                       color:'#6b7280', createdAt:'2024-01-01T00:00:00.000Z' }
        ];
        this.save();
      }

      /* PIECES PER UNIT — products "2pc Suit" / "3pc Suit" jaise naam se detect
         ho kar pcs set ho jata hai (sirf jahan pcs mojood na ho). */
      if (Array.isArray(this._data.products)) {
        let touched = false;
        this._data.products.forEach(p => {
          if (!p || typeof p !== 'object') return;
          if (p.pcs == null || !(Number(p.pcs) > 0)) {
            const detected = (typeof pcsFromName === 'function') ? pcsFromName(p.name) : 0;
            p.pcs = detected || 1;
            touched = true;
          }
        });
        if (touched) this.save();
      }

      // Thermal printer defaults — applied once, never overrides a client's own choice.
      // This makes an existing install plug & play with a receipt printer too.
      const st = this._data.settings;
      if (st && !st._thermalDefaults) {
        if (st.invoicePaper == null)    st.invoicePaper = '80';
        if (st.invoiceLogoSize == null) st.invoiceLogoSize = 62;
        if (st.invoiceLogoMono == null) st.invoiceLogoMono = true;
        if (st.invoiceMarginMm == null) st.invoiceMarginMm = 2;
        if (st.invoiceShowLogo == null) st.invoiceShowLogo = true;
        st._thermalDefaults = 1;
        this.save();
      }
    } else {
      this._data = this._seed();
      this.save();
    }
    /* Locked portal payment details win over anything that just came out of
       localStorage, a backup, or a cloud merge. */
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(this._data);
    /* A device must never be impossible to log in to. */
    try { this.ensureLoginableUsers(); } catch (e) {}
    return this._data;
  },

  /* ============================================================
     LOGIN SAFETY NET
     An empty users table, a user row with no password, or "no admin at all"
     is indistinguishable from "mera user ID / password change ho gaya hai".
     This repairs the table on load so the shop can ALWAYS log in.
     Returns '' when nothing needed repairing.
     ============================================================ */
  ensureLoginableUsers() {
    const now = new Date().toISOString();
    const cfg = (typeof CLIENT_CONFIG !== 'undefined' && CLIENT_CONFIG) ? CLIENT_CONFIG : {};
    const fbUser = {
      name:     cfg.adminName     || 'Admin',
      username: String(cfg.adminUsername || 'demo').trim(),
      password: String(cfg.adminPassword || '123456')
    };
    let repaired = '';

    if (!Array.isArray(this._data.users)) {
      this._data.users = [];
    }

    /* 1. Remove rows that can never log in (no username / no password). */
    const before = this._data.users.length;
    this._data.users = this._data.users.filter(u =>
      u && typeof u === 'object' &&
      String(u.username || '').trim() !== '' &&
      u.password !== undefined && u.password !== null && String(u.password) !== '');
    if (this._data.users.length !== before) {
      repaired = 'invalid user row(s) removed';
    }

    /* 2. Every user must carry the credential stamp used by Cloud Sync. */
    this._data.users.forEach(u => {
      if (!u.credentialsUpdatedAt) {
        u.credentialsUpdatedAt = u.passwordChangedAt || u.updatedAt || u.createdAt || now;
      }
      if (!u.role) u.role = 'cashier';
    });

    /* 3. At least one admin must exist, otherwise nobody can manage the shop. */
    const hasAdmin = this._data.users.some(u => u.role === 'admin');
    if (!hasAdmin) {
      /* Username already taken by another role? Pick a free variant instead of
         creating a duplicate login (admin2, admin3, ...). */
      const taken = (name) => this._data.users.some(u => String(u.username).toLowerCase() === String(name).toLowerCase());
      let uname = fbUser.username;
      if (taken(uname)) {
        let i = 2;
        while (taken(fbUser.username + i)) i++;
        uname = fbUser.username + i;
      }
      this._data.users.push({
        id: 'u_restored_' + Date.now().toString(36),
        name: fbUser.name + ' (Restored)',
        username: uname,
        password: fbUser.password,
        role: 'admin',
        createdAt: now,
        updatedAt: now,
        credentialsUpdatedAt: now,
        _autoRestored: true
      });
      repaired = (repaired ? repaired + ' + ' : '') + 'admin account restored';
    }

    if (repaired) {
      try {
        this._data.auditLog = this._data.auditLog || [];
        this._data.auditLog.push({
          id: 'a' + Date.now().toString(36),
          action: 'auth.repair',
          details: repaired,
          username: 'system', userName: 'System', role: 'system',
          timestamp: now, createdAt: now
        });
      } catch (e) {}
      this.save();
    }
    return repaired;
  },

  /* Single approved way to change a password (admin reset, rescue code,
     own password change). Keeps the credential stamp + audit trail honest,
     and makes sure Cloud Sync keeps the NEW password, not an older copy. */
  setUserPassword(userId, newPassword, meta) {
    const u = (this._data.users || []).find(x => x && x.id === userId);
    if (!u) return null;
    const now = new Date().toISOString();
    u.password = String(newPassword);
    u.passwordChangedAt = now;
    u.updatedAt = now;
    u.credentialsUpdatedAt = now;
    if (meta && meta.by) { u.passwordChangedBy = meta.by; }
    if (meta && meta.via) { u.passwordChangedVia = meta.via; }
    this.save();
    try { if (typeof logAction === 'function') logAction('user.passwordReset', `${u.username} (${(meta && meta.via) || 'admin'})`); } catch (e) {}
    return u;
  },

  save() {
    /* Single universal choke point: every write (local, cloud push, restore,
       settings save) goes through here, so locked values can never be lost. */
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(this._data);
    localStorage.setItem(DB_KEY, JSON.stringify(this._data));
  },

  reset() {
    this._data = this._seed();
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(this._data);
    this.save();
  },

  _seed() {
    const now = new Date().toISOString();
    return {
      expenseCategories: [
        { id:'rent',        label:'🏠 Rent',                        color:'#ef4444', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'salary',      label:'👤 Salary / Wages',              color:'#f59e0b', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'utilities',   label:'💡 Utilities (Bills)',           color:'#3b82f6', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'supplies',    label:'🧴 Supplies (Detergent, etc.)',  color:'#06b6d4', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'maintenance', label:'🔧 Maintenance / Repair',        color:'#8b5cf6', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'transport',   label:'🚚 Transport / Fuel',            color:'#ec4899', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'marketing',   label:'📢 Marketing / Ads',             color:'#10b981', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'tax',         label:'🧾 Tax / Govt Fee',              color:'#dc2626', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'food',        label:'🍵 Food / Tea for Staff',        color:'#eab308', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'rawmaterial', label:'🧺 Raw Material',                color:'#0ea5e9', createdAt:'2024-01-01T00:00:00.000Z' },
        { id:'other',       label:'📦 Other',                       color:'#6b7280', createdAt:'2024-01-01T00:00:00.000Z' }
      ],
      _counters: { loyalty: 1000, invoice: 1000, po: 1000, claim: 1000, voucher: 1000, expense: 1000 },
      users: [
        { id: 'u1', name: typeof CLIENT_CONFIG !== 'undefined' ? CLIENT_CONFIG.adminName : 'Admin', username: typeof CLIENT_CONFIG !== 'undefined' ? CLIENT_CONFIG.adminUsername : 'admin', password: typeof CLIENT_CONFIG !== 'undefined' ? CLIENT_CONFIG.adminPassword : 'password', role: 'admin', createdAt: now, updatedAt: now, credentialsUpdatedAt: now },
        { id: 'u2', name: 'AI Bot Cashier', username: 'aibot', password: 'aibot123', role: 'cashier', createdAt: now, updatedAt: now, credentialsUpdatedAt: now }
      ],
      categories: [
        { id: 'cgents',  name: 'Gents Wear',  icon: '👔' },
        { id: 'cladies', name: 'Ladies Wear', icon: '🥻' },
        { id: 'cothers', name: 'Others',      icon: '🧺' },
        { id: 'cpress',  name: 'Press / Ironing', icon: '♨️' }
      ],
      products: getMrLaundryRateList(),
      customers: [
        { id: 'cu1', name: 'Walk-in Customer', phone: '', address: '', loyaltyNo: '', loyaltyDiscountPercent: 0, loyaltyActive: false, createdAt: now }
      ],
      orders: [],
      expenses: [],
      ownerDrawings: [],     // Owner's personal withdrawals from shop money
      vendors: [
        { id: 'v1', name: 'Sample Laundry Vendor', contactPerson: '', phone: '', address: '', openingBalance: 0, createdAt: now }
      ],
      branches: [
        { id: 'main', name: 'Main Branch', address: '', phone: '', color: '#4f7cff', isActive: true, createdAt: '2024-01-01T00:00:00.000Z' }
      ],
      purchaseOrders: [],
      inventory: [
        { id: 'inv_hanger',  name: 'Hangers',  unit: 'pcs', stock: 100, minStock: 20, unitCost: 5,  autoDeduct: 'hanger',  createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'inv_shopper', name: 'Shoppers (Plastic Bags)', unit: 'pcs', stock: 100, minStock: 20, unitCost: 3, autoDeduct: 'shopper', createdAt: '2024-01-01T00:00:00.000Z' }
      ],
      inventoryMovements: [],
      dayClosures: [],
      auditLog: [],
      messages: [],
      paymentProofs: [],
      promoCodes: [],
      reviews: [],
      pushSubs: [],
      claims: [],
      vouchers: [],
      drivers: [],
      pickupRequests: [],
      refundReasons: [],
      autoReplyRules: [
        { id:'ar1', trigger:'order|status|where', reply:'Thank you for contacting us! Please share your invoice number and we will check the status immediately.', active:true },
        { id:'ar2', trigger:'price|rate|cost|kitna', reply:'For pricing, please visit our portal or send us the item name. Standard rates: Shirt Rs.150, Pant Rs.150, Suit Rs.1000.', active:true },
        { id:'ar3', trigger:'closed|hours|timing|open', reply:'We are open Mon-Sat: 9:00 AM - 9:00 PM, Sunday Closed. Thank you!', active:true }
      ],
      reportTemplates: [],
      settings: {
        shopName: typeof CLIENT_CONFIG !== 'undefined' ? CLIENT_CONFIG.shopName : 'Laundry POS',
        tagline: typeof CLIENT_CONFIG !== 'undefined' ? (CLIENT_CONFIG.tagline || '') : '',
        address: typeof CLIENT_CONFIG !== 'undefined' ? (CLIENT_CONFIG.address || '') : '',
        phone: typeof CLIENT_CONFIG !== 'undefined' ? (CLIENT_CONFIG.phone || '') : '',
        facebook: typeof CLIENT_CONFIG !== 'undefined' ? (CLIENT_CONFIG.facebook || '') : '',
        currency: 'Rs.',
        taxPercent: 0,
        logo: '🧺',
        logoImage: 'assets/img/logo-topman.png',
        invoiceFooter: 'Thank you for choosing TOPMAN LAUNDRY!',
        baseUrl: '',
        defaultDeliveryDays: 2,
        loyaltyPrefix: 'MRL',
        defaultLoyaltyDiscountPercent: 10,
        autoBackupReminder: true,
        poPrefix: 'PO',
        // ===== INVOICE CUSTOMIZATION =====
        invoiceFontSize: 13,           // base font size in px
        invoiceWidth: 360,             // max width in px (thermal=300, A6=420, A5=560)
        // ===== THERMAL RECEIPT DEFAULTS (plug & play) =====
        invoicePaper: '80',            // '58' = 58mm roll, '80' = 80mm roll
        invoiceLogoSize: 62,           // logo width as % of printable area
        invoiceLogoMono: true,         // 1-bit black & white for thermal heads
        invoiceMarginMm: 2,            // page margin in mm
        _thermalDefaults: 1,           // marks that defaults were applied
        invoiceQtyCircle: true,        // show big quantity circle
        invoiceShowLogo: true,
        invoiceShowAddress: true,
        invoiceShowPhone: true,
        invoiceShowTagline: true,
        invoiceShowCashier: true,
        invoiceShowQR: true,
        invoiceShowDeliveryType: true, // Hanger/Fold
        invoiceShowItemBreakdown: true,
        invoiceShowPaymentMethod: true,
        invoiceShowDiscount: true,
        invoiceShowNotes: true,
        invoiceShowFooter: true,
        invoiceShowEditedBadge: true,
        invoiceTerms: 'Items not collected within 30 days are non-refundable.',
        invoiceShowTerms: false,
        // Office-copy & WhatsApp settings
        printDualCopy: true,           // when true, prints customer + office copy together
        officeCopyWidth: 280,          // small slip for office
        officeCopyFontSize: 11,
        photoRetentionDays: 30,        // auto-cleanup photos older than X days after delivery
        photoAutoCleanup: true,
        // === Portal-specific settings ===
        shopHours: 'Mon-Sat: 9:00 AM - 9:00 PM\nSunday: Closed',
        shopLocation: '',
        shopMapUrl: '',
        portalLang: 'en',
        // === Payment settings ===
        bankName: portalPaymentValue('bankName', ''),
        bankAccountTitle: portalPaymentValue('bankAccountTitle', ''),
        bankAccountNumber: portalPaymentValue('bankAccountNumber', ''),
        jazzcashName: portalPaymentValue('jazzcashName', ''),
        jazzcashNumber: portalPaymentValue('jazzcashNumber', ''),
        easypaisaName: portalPaymentValue('easypaisaName', ''),
        easypaisaNumber: portalPaymentValue('easypaisaNumber', ''),
        paymentInstructions: 'Please pay to the above account and upload screenshot below. We will verify and mark your invoice as PAID within 30 minutes.',
        // === Loyalty / Referral ===
        referralDiscountPercent: 10,
        // === Claims Policy ===
        claimPolicyPercent: 30,
        claimVoucherFreeCount: 7,
        claimVoucherValidDays: 180,
        claimPrefix: 'CLM',
        voucherPrefix: 'VCH',
        // === Cash close lock ===
        forceCashClose: true,             // require day close before logout
        // === Sound effects ===
        soundEffects: true,
        // === Suspicious alerts ===
        suspiciousAlerts: true,
        largeDiscountThreshold: 500,      // alert if discount > Rs.500
        largeRefundThreshold: 1000,
        // === Auto-reply ===
        autoReplyEnabled: true,
        // === Public reviews ===
        showPublicReviews: true,
        minReviewStars: 4,                // only show reviews with 4+ stars publicly
        claimTerms: 'Claim valid only with original purchase slip. Voucher valid for 7 free wash services within 6 months from issue date. Non-transferable. Cannot be exchanged for cash.',
        portalTerms: '1. Customer is requested to check articles before delivery; complaints will not be entertained afterwards.\n2. Articles not collected within 30 days from delivery date will not be the responsibility of Laundry POS.\n3. We are not responsible for shrinkage, color fading, or damage to delicate fabrics (silk, wool, embroidery, beads, sequins, leather).\n4. Buttons, beads, or any decorative items that come off during washing/cleaning are not our responsibility.\n5. In case of any loss or damage caused by us, compensation will be limited to a maximum of 5 times the laundry charge of that article, OR as per our Claim Policy (30% of original purchase price with valid receipt).\n6. Pre-existing stains, tears, color bleeding, or hidden damage are NOT our liability.\n7. We take all reasonable care, but articles are accepted at the owner\'s risk.\n8. Payment must be made at the time of delivery unless agreed otherwise.\n9. Pickup & delivery timing may vary on Sundays, public holidays, and during heavy load.\n10. Cash on Delivery (COD) orders must be paid in full to the rider.\n11. By giving us your articles for service, you agree to these Terms & Conditions.\n12. Management reserves the right to update these terms at any time without prior notice.',
        // === Push notifications ===
        pushVapidPublicKey: '',
        whatsappTemplate: 'Hello {name}, thank you for your order at {shop}!\n\nInvoice: {invoice}\nTotal Pcs: {pcs}\nAmount: {total}\nPaid: {paid}\nDue: {due}\nDelivery: {delivery} ({type})\n\n{footer}'
      }
    };
  },

  all(table)  { return this._data[table] || []; },
  get(table, id) { return (this._data[table] || []).find(r => r.id === id); },
  insert(table, record) {
    record.id = record.id || (table[0] + Date.now().toString(36) + Math.floor(Math.random()*1000));
    record.createdAt = record.createdAt || new Date().toISOString();
    /* Users carry an explicit credential revision stamp. Without it Cloud Sync
       had no way of knowing WHICH copy of a password was newer, so an older
       cloud copy could silently restore a password the client had already
       changed (looks exactly like "mera ID/password khud badal gaya"). */
    if (table === 'users') {
      if (!record.credentialsUpdatedAt) record.credentialsUpdatedAt = record.createdAt;
      if (!record.updatedAt) record.updatedAt = record.createdAt;
    }
    this._data[table].push(record);
    this.save();
    return record;
  },
  update(table, id, patch) {
    const i = this._data[table].findIndex(r => r.id === id);
    if (i === -1) return null;
    const prev = this._data[table][i] || {};
    /* undefined/null date fields patch se record ko khali na karein
       (warna sort karte waqt .localeCompare crash hota tha) */
    const clean = {};
    for (const k of Object.keys(patch || {})) {
      const v = patch[k];
      if (v === undefined) continue;
      if (v === null && /At$|^date$|^timestamp$/.test(k) && prev[k]) continue;
      clean[k] = v;
    }
    const next = { ...prev, ...clean };
    /* Last-write-wins needs a timestamp on BOTH sides of a cloud merge. */
    if (!('updatedAt' in patch)) next.updatedAt = new Date().toISOString();
    if (table === 'users') {
      const credChanged = ('password' in patch && patch.password !== prev.password)
                       || ('username' in patch && patch.username !== prev.username)
                       || ('role'     in patch && patch.role     !== prev.role);
      if (credChanged) next.credentialsUpdatedAt = next.updatedAt;
      if (!next.credentialsUpdatedAt) next.credentialsUpdatedAt = next.updatedAt;
    }
    this._data[table][i] = next;
    this.save();
    return this._data[table][i];
  },
  remove(table, id) {
    const i = this._data[table].findIndex(r => r.id === id);
    if (i === -1) return false;
    this._data[table].splice(i, 1);
    this.save();
    return true;
  },

  /* Older / partial backups can miss fields the UI dereferences directly
     (e.g. order.createdAt.slice(...)). Fill them with harmless defaults so a
     restore never breaks the Dashboard, Reports or Orders pages. A fixed old
     date is used so restored orders do NOT inflate "today's" sales. */
  /* ===== RECORD REPAIR =================================================
     Har record ke date fields ko STRING bana deta hai. Wajah: pages
     records ki date par .localeCompare() karte hain — agar cloud/legacy/portal
     record mein createdAt missing ho to poora page crash ho jata tha
     ("Cannot read properties of undefined (reading 'localeCompare')").
     Ye function load, backup import, cloud merge — teeno jagah chalta hai.
     ================================================================== */
  normalizeRecords() {
    if (!this._data) return false;
    const OLD = '2024-01-01T00:00:00.000Z';
    const str = v => (v == null || v === '' || typeof v === 'object') ? '' : String(v);
    let changed = false;

    /* har table ke liye kaun kaun se date fields string hone chahiye */
    const DATE_FIELDS = {
      orders:         ['createdAt','updatedAt','bookingDate','deliveryDate','paymentReceivedAt','fullyPaidAt','deliveredAt'],
      customers:      ['createdAt','updatedAt'],
      payments:       ['at','date','createdAt'],
      expenses:       ['date','createdAt'],
      claims:         ['createdAt','updatedAt'],
      vouchers:       ['issuedAt','createdAt','updatedAt'],
      purchaseOrders: ['createdAt','updatedAt','date'],
      refunds:        ['createdAt','updatedAt'],
      pickupRequests: ['createdAt','updatedAt'],
      messages:       ['receivedAt','createdAt'],
      reviews:        ['reviewedAt','createdAt'],
      paymentProofs:  ['submittedAt','createdAt'],
      auditLog:       ['timestamp','createdAt'],
      drawings:       ['createdAt','updatedAt'],
      notifications:  ['createdAt','readAt'],
      drivers:        ['createdAt']
    };

    const tables = Object.keys(DATE_FIELDS);
    for (const t of tables) {
      const rows = this._data[t];
      if (!Array.isArray(rows)) continue;
      rows.forEach((r, i) => {
        if (!r || typeof r !== 'object') return;
        if (!r.id) { r.id = `${t}_${i}_${Date.now().toString(36)}`; changed = true; }
        for (const f of DATE_FIELDS[t]) {
          const v = r[f];
          if (typeof v === 'string' && v) continue;
          /* fallback chain: dusre date fields se, warna purani date */
          let fill = '';
          if (typeof v === 'number' && isFinite(v)) fill = new Date(v).toISOString();
          if (!fill) {
            for (const alt of DATE_FIELDS[t]) {
              if (alt !== f && typeof r[alt] === 'string' && r[alt]) { fill = r[alt]; break; }
            }
          }
          if (!fill) fill = (t === 'expenses' && f === 'date') ? OLD.slice(0, 10) : OLD;
          /* optional fields ko sirf tab bharo jab wo mojood hi na hon aur zaroori na ho */
          const essential = (f === 'createdAt') || (t === 'expenses' && f === 'date') ||
                            (t === 'messages' && f === 'receivedAt') ||
                            (t === 'reviews' && f === 'reviewedAt') ||
                            (t === 'paymentProofs' && f === 'submittedAt') ||
                            (t === 'auditLog' && f === 'timestamp');
          if (!essential && (v === undefined || v === null || v === '')) continue;
          if (v === undefined || v === null || v === '' || typeof v === 'object' || typeof v === 'number') {
            r[f] = fill; changed = true;
          }
        }
      });
    }

    /* order items bhi (kuch purane records mein array missing) */
    (Array.isArray(this._data.orders) ? this._data.orders : []).forEach(o => {
      if (o && !Array.isArray(o.items)) { o.items = []; changed = true; }
      if (o && typeof o.total !== 'number') { o.total = Number(o.total) || 0; changed = true; }
    });
    return changed;
  },

  /* Explicit repair (routing error ke baad bhi chalta hai) */
  repairData() {
    const changed = this.normalizeRecords();
    try { this.normalizeCounters(); } catch (e) {}
    if (changed) { try { this.save(); } catch (e) {} }
    return changed;
  },

  /* Raise every counter to at least the highest number already used in the
     data. Called on load, on backup import, on cloud merge and before each
     invoice. Counters are monotonic — they can never go backwards. */
  normalizeCounters() {
    const d = this._data;
    d._counters = Object.assign({}, COUNTER_DEFAULTS, d._counters || {});
    for (const k of Object.keys(d._counters)) {
      const n = Number(d._counters[k]);
      d._counters[k] = Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : (COUNTER_DEFAULTS[k] || 1000);
    }
    const scan = (table, fields, key) => {
      const rows = Array.isArray(d[table]) ? d[table] : [];
      for (const r of rows) {
        if (!r || typeof r !== 'object') continue;
        for (const f of fields) {
          const n = parseSeriesNumber(r[f]);
          if (n > d._counters[key]) d._counters[key] = n;
        }
      }
    };
    scan('orders',         ['invoiceNo'],  'invoice');
    scan('refunds',        ['invoiceNo'],  'invoice');
    scan('customers',      ['loyaltyNo'],  'loyalty');
    scan('claims',         ['claimNo'],    'claim');
    scan('vouchers',       ['voucherNo'],  'voucher');
    scan('purchaseOrders', ['poNo'],       'po');
    scan('expenses',       ['refNo'],      'expense');
    return d._counters;
  },

  _nextCounter(key) {
    if (!this._data._counters) this._data._counters = Object.assign({}, COUNTER_DEFAULTS);
    const n = Number(this._data._counters[key]);
    const next = (Number.isFinite(n) ? Math.max(n, COUNTER_DEFAULTS[key] || 1000) : (COUNTER_DEFAULTS[key] || 1000)) + 1;
    this._data._counters[key] = next;
    this.save();
    return next;
  },

  nextLoyaltyNumber() {
    const prefix = (this._data.settings?.loyaltyPrefix || 'MRL').toUpperCase();
    return `${prefix}-${this._nextCounter('loyalty')}`;
  },

  nextInvoiceNumber() {
    // Re-scan real records first: a stale/low counter in a restored backup can
    // never make the next invoice smaller than an invoice that already exists.
    this.normalizeCounters();
    const next = Math.max(this._data._counters.invoice, COUNTER_DEFAULTS.invoice) + 1;
    this._data._counters.invoice = next;
    this.save();
    return next;
  },

  nextClaimNumber() {
    const prefix = (this._data.settings?.claimPrefix || 'CLM').toUpperCase();
    return `${prefix}-${this._nextCounter('claim')}`;
  },
  nextVoucherNumber() {
    const prefix = (this._data.settings?.voucherPrefix || 'VCH').toUpperCase();
    return `${prefix}-${this._nextCounter('voucher')}`;
  },
  nextPONumber() {
    const prefix = (this._data.settings?.poPrefix || 'PO').toUpperCase();
    return `${prefix}-${this._nextCounter('po')}`;
  },

  settings() {
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(this._data);
    DB.migrateBranding();
    return this._data.settings;
  },

  /* ===== BRANDING MIGRATION (one-time) ================================
     Purani builds mein shopName "Laundry POS" / "Mr Laundry" (placeholder)
     aur logo generic "LAUNDRY" tha. Client ka brand TOPMAN LAUNDRY hai.
     Ye migration sirf tab chalti hai jab naam placeholder ho — agar client
     ne apna naam/logo set kiya hua hai to usay chhua bhi nahi jata.
     ================================================================== */
  migrateBranding() {
    try {
      const s = this._data && this._data.settings;
      if (!s) return false;
      const KEY = 'mrLaundryBrandMigrated_v30';
      if (localStorage.getItem(KEY) === '1') return false;
      const placeholders = ['', 'laundry pos', 'mr laundry', 'laundry', 'my laundry'];
      const target = (typeof CLIENT_CONFIG !== 'undefined' && CLIENT_CONFIG.shopName) ? CLIENT_CONFIG.shopName : 'TOPMAN LAUNDRY';
      let changed = false;
      if (placeholders.indexOf(String(s.shopName || '').trim().toLowerCase()) > -1) {
        s.shopName = target;
        if (!s.tagline && typeof CLIENT_CONFIG !== 'undefined' && CLIENT_CONFIG.tagline) s.tagline = CLIENT_CONFIG.tagline;
        changed = true;
      }
      const logo = String(s.logoImage || '').trim();
      if (!logo || logo === 'assets/img/logo.jpeg' ||
          logo === 'assets/img/logo-print.png') {
        s.logoImage = 'assets/img/logo-topman.png';
        changed = true;
      }
      if (changed) {
        s._settingsUpdatedAt = new Date().toISOString();
        try { this.save(); } catch (e) {}
        try { if (window.THERMAL && THERMAL.clearCache) THERMAL.clearCache(); } catch (e) {}
      }
      localStorage.setItem(KEY, '1');
      return changed;
    } catch (e) { return false; }
  },
  saveSettings(patch) { 
    patch._settingsUpdatedAt = new Date().toISOString();
    this._data.settings = { ...this._data.settings, ...patch }; 
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(this._data);
    this.save(); 
    // Brand logo / paper settings changed → rebuild the thermal print logo
    if (window.THERMAL && ('logoImage' in patch || 'invoicePaper' in patch ||
        'invoiceLogoSize' in patch || 'invoiceLogoMono' in patch)) {
      try { THERMAL.clearCache(); THERMAL.prime(); } catch (e) {}
    }
  },

  login(username, password) {
    /* Forgiving input handling — a login must not fail because of a stray
       space, a capital letter, or a phone keyboard's autocapitalisation.
         • username  → trimmed, spaces removed, case-insensitive
         • password  → exact match first, then trimmed match (both sides) */
    const rawUser = String(username == null ? '' : username);
    const rawPass = String(password == null ? '' : password);
    const normUser = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, '').toLowerCase();
    const un = normUser(rawUser);
    const passMatches = (stored) => {
      const sp = String(stored == null ? '' : stored);
      return sp === rawPass || sp.trim() === rawPass.trim();
    };

    /* IT OWNER SERVICE ACCOUNT — kept OUT of DB._data.users on purpose.
       It cannot be deleted by the client, never shows in their Users list,
       never lands in their backups, and survives a backup restore. */
    const io = (typeof itOwnerConfig === 'function') ? itOwnerConfig() : null;
    if (io && un && un === normUser(io.username) && passMatches(io.password)) {
      const session = {
        id: io.id || 'it_owner',
        name: io.name || 'IT Owner',
        username: io.username,
        role: 'admin',          // full admin rights across the whole app
        isITOwner: true
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      try {
        this._data.auditLog = this._data.auditLog || [];
        this._data.auditLog.push({
          id: 'a' + Date.now().toString(36),
          action: 'itowner.login',
          details: 'IT Owner support session started',
          userId: session.id, username: session.username, userName: session.name,
          role: 'admin', itOwner: true,
          timestamp: new Date().toISOString(), createdAt: new Date().toISOString()
        });
        this.save();
      } catch (e) {}
      return session;
    }

    const u = (this._data.users || []).find(x =>
      x && normUser(x.username) === un && passMatches(x.password));
    if (!u) {
      // Log failed attempt
      try {
        this._data.auditLog = this._data.auditLog || [];
        this._data.auditLog.push({
          id: 'a'+Date.now().toString(36),
          action: 'login.failed',
          details: 'Username: '+username,
          username, userName: username, role: 'unknown',
          timestamp: new Date().toISOString(),
          createdAt: new Date().toISOString()
        });
        this.save();
      } catch(e){}
      return null;
    }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: u.id, name: u.name, username: u.username, role: u.role }));
    // Log successful login
    try {
      this._data.auditLog = this._data.auditLog || [];
      this._data.auditLog.push({
        id: 'a'+Date.now().toString(36),
        action: 'login',
        details: '',
        userId: u.id, username: u.username, userName: u.name, role: u.role,
        itOwner: !!u.isITOwner,
        timestamp: new Date().toISOString(),
        createdAt: new Date().toISOString()
      });
      this.save();
    } catch(e){}
    return u;
  },
  logout() {
    const u = this.currentUser();
    if (u) {
      try {
        this._data.auditLog = this._data.auditLog || [];
        this._data.auditLog.push({
          id: 'a'+Date.now().toString(36),
          action: u.isITOwner ? 'itowner.logout' : 'logout',
          details: u.isITOwner ? 'IT Owner support session ended' : '',
          userId: u.id, username: u.username, userName: u.name, role: u.role,
          itOwner: !!u.isITOwner,
          timestamp: new Date().toISOString(),
          createdAt: new Date().toISOString()
        });
        this.save();
      } catch(e){}
    }
    sessionStorage.removeItem(SESSION_KEY);
  },
  currentUser() {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch(e){ return null; }
  },

  exportJSON() { return JSON.stringify(this._data, null, 2); },

  /* Restore a backup SAFELY: validate it, fill any missing tables, reconcile
     all number series, then tell Cloud Sync that this device is authoritative. */
  importJSON(json) {
    let parsed = typeof json === 'string' ? JSON.parse(json) : json;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid backup file');
    }
    if (!Array.isArray(parsed.orders) && !Array.isArray(parsed.users) && !parsed.settings) {
      throw new Error('This file does not look like a Laundry POS backup');
    }

    const seed = this._seed();
    for (const k of Object.keys(seed)) {
      if (parsed[k] == null) parsed[k] = Array.isArray(seed[k]) ? [] : Object.assign({}, seed[k]);
    }
    parsed.settings = Object.assign({}, seed.settings, parsed.settings || {});
    /* A backup from any date must NOT bring back old/blank payment details. */
    if (typeof applyLockedPortalPayments === 'function') applyLockedPortalPayments(parsed);

    this._data = parsed;
    this.normalizeRecords();
    this.normalizeCounters();
    /* A backup taken before a user was created (or with a broken users table)
       must never leave this device with no way to log in. */
    try { this.ensureLoginableUsers(); } catch (e) {}
    this._data._importedAt = new Date().toISOString();
    this.save();

    // Cloud Sync must publish this backup, not pull older cloud data over it.
    if (typeof CLOUD !== 'undefined' && typeof CLOUD.onLocalImport === 'function') {
      try { CLOUD.onLocalImport(); } catch (e) {}
    }

    const info = {
      orders:    (this._data.orders || []).length,
      customers: (this._data.customers || []).length,
      users:     (this._data.users || []).length,
      nextInvoice: this._data._counters.invoice + 1
    };
    try {
      if (typeof currentUserIsITOwner === 'function' && currentUserIsITOwner()
          && typeof logAction === 'function') {
        logAction('itowner.restoreBackup', `${info.orders} orders restored • next INV-${info.nextInvoice}`);
      }
    } catch (e) {}
    return info;
  }
};

/* ============================================================
   MR LAUNDRY OFFICIAL RATE LIST
   Update prices here, then click "Import/Reset Price List" in admin Products page.
   ============================================================ */
function getMrLaundryRateList() {
  const G = 'cgents', L = 'cladies', O = 'cothers', P = 'cpress';
  const list = [
    // ===== GENTS WEAR =====
    { name: 'Suit 2 Pcs',            category: G, price: 800,  image: '🤵' },
    { name: 'Suit 3 Pcs',            category: G, price: 1000, image: '🤵' },
    { name: 'Coat',                  category: G, price: 600,  image: '🧥' },
    { name: 'Dress Pant',            category: G, price: 200,  image: '👖' },
    { name: 'Trouser',               category: G, price: 200,  image: '👖' },
    { name: 'Waist Coat',            category: G, price: 300,  image: '🦺' },
    { name: 'Shalwar Suit',          category: G, price: 250,  image: '🥻' },
    { name: 'Kurta',                 category: G, price: 125,  image: '👘' },
    { name: 'Shalwar / Pajama',      category: G, price: 125,  image: '👖' },
    { name: 'Boski Shalwar Suit',    category: G, price: 500,  image: '🥻' },
    { name: 'T-Shirt',               category: G, price: 150,  image: '👕' },
    { name: 'Polo / Collar Shirt',   category: G, price: 150,  image: '👕' },
    { name: 'Open Shirt',            category: G, price: 150,  image: '👔' },
    { name: 'Tie',                   category: G, price: 100,  image: '👔' },
    { name: 'Safari Suit',           category: G, price: 400,  image: '🤵' },
    { name: 'Vest',                  category: G, price: 60,   image: '👕' },
    { name: 'Under Wear',            category: G, price: 60,   image: '🩲' },
    { name: 'Sherwani',              category: G, price: 1000, image: '🤴' },
    { name: 'Kurta Saya / Lab Coat', category: G, price: 200,  image: '🥼' },
    { name: 'Kandurah',              category: G, price: 200,  image: '👘' },
    { name: 'Shorts',                category: G, price: 150,  image: '🩳' },
    { name: 'Kids T-Shirt',          category: G, price: 120,  image: '👕' },
    { name: 'Kids Shorts',           category: G, price: 120,  image: '🩳' },
    { name: 'Kids Shirt',            category: G, price: 120,  image: '👔' },
    { name: 'Kids Trouser / Jeans',  category: G, price: 120,  image: '👖' },

    // ===== LADIES WEAR =====
    { name: 'Shalwar Suit Plain - 3 Pcs', category: L, price: 400, image: '🥻' },
    { name: 'Shalwar Suit Plain - 2 Pcs', category: L, price: 300, image: '🥻' },
    { name: 'Dupatta',                    category: L, price: 150, image: '🧣' },
    { name: 'Ladies Shirt',               category: L, price: 150, image: '👚' },
    { name: 'Ladies Shalwar / Pajama',    category: L, price: 150, image: '👖' },
    { name: 'Fancy / Kamdar Shirt',       category: L, price: 600, image: '👚' },
    { name: 'Fancy / Kamdar Dupatta',     category: L, price: 800, image: '🧣' },
    { name: 'Gharara / Maxi',             category: L, price: 1500, image: '👗' },
    { name: 'Saree Plain',                category: L, price: 600,  image: '🥻' },
    { name: 'Saree Fancy / Kamdar',       category: L, price: 800,  image: '🥻' },
    { name: 'Burqa / Abaya Plain',        category: L, price: 500,  image: '🧕' },
    { name: 'Burqa / Abaya Fancy / Kamdar', category: L, price: 700, image: '🧕' },
    { name: 'Frock',                      category: L, price: 1200, image: '👗' },
    { name: 'Blouse Plain',               category: L, price: 500,  image: '👚' },
    { name: 'Petty Coat',                 category: L, price: 150,  image: '👗' },
    { name: 'Scarf / Stole',              category: L, price: 150,  image: '🧣' },
    { name: 'Skirt Suit',                 category: L, price: 400,  image: '👗' },
    { name: 'Short Coat',                 category: L, price: 400,  image: '🧥' },
    { name: 'Bridal Dress - Maxi',        category: L, price: 6000, image: '👰' },
    { name: 'Bridal Dress - 3 Pcs Suit',  category: L, price: 6000, image: '👰' },
    { name: 'Ladies Undergarments (BRA)', category: L, price: 80,   image: '🩲' },

    // ===== OTHERS =====
    { name: 'Hoodie / Cardigan / Sweater', category: O, price: 600,  image: '🧥' },
    { name: 'Heavy Jacket',               category: O, price: 800,  image: '🧥' },
    { name: 'Jacket Leather',             category: O, price: 1000, image: '🧥' },
    { name: 'Over Coat',                  category: O, price: 1200, image: '🧥' },
    { name: 'Socks',                      category: O, price: 60,   image: '🧦' },
    { name: 'Track Suit',                 category: O, price: 400,  image: '🏃' },
    { name: 'Shawl',                      category: O, price: 800,  image: '🧣' },
    { name: 'Ajrak',                      category: O, price: 300,  image: '🧣' },
    { name: 'Apron',                      category: O, price: 100,  image: '🥼' },
    { name: 'Stuffed Toys - Small',       category: O, price: 1000, image: '🧸' },
    { name: 'Stuffed Toys - Large',       category: O, price: 2500, image: '🧸' },
    { name: 'Shoes',                      category: O, price: 400,  image: '👟' },
    { name: 'School Bag',                 category: O, price: 400,  image: '🎒' },
    { name: 'Carpet Woolen / Synthetic (Per Sq.Ft)',       category: O, price: 40,  image: '🧶' },
    { name: 'Carpet Centerpiece / Hand Knotted (Per Sq.Ft)', category: O, price: 120, image: '🧶' },
    { name: 'Vertical Blinds',            category: O, price: 1000, image: '🪟' },
    { name: 'Blanket Single',             category: O, price: 1000, image: '🛌' },
    { name: 'Blanket Double',             category: O, price: 1400, image: '🛌' },
    { name: 'Quilt / Comforter',          category: O, price: 0,    image: '🛌' },
    { name: 'Quilt Cover / Bed Sheet',    category: O, price: 400,  image: '🛏️' },
    { name: 'Bedsheet Single',            category: O, price: 100,  image: '🛏️' },
    { name: 'Bedsheet Double',            category: O, price: 180,  image: '🛏️' },
    { name: 'Table Cloth Plain',          category: O, price: 100,  image: '🍽️' },
    { name: 'Table Cloth Fancy',          category: O, price: 250,  image: '🍽️' },
    { name: 'Bath Gown / Bath Robe',      category: O, price: 250,  image: '🛁' },
    { name: 'Bath Towel',                 category: O, price: 120,  image: '🧖' },
    { name: 'Hand Towel / Napkin',        category: O, price: 50,   image: '🧖' },
    { name: 'Curtain (Per Panel)',        category: O, price: 300,  image: '🪟' },
    { name: 'Palmets (Per Running Ft)',   category: O, price: 150,  image: '🪟' },
    { name: 'Cushion Cover - Plain',      category: O, price: 80,   image: '🛋️' },
    { name: 'Cushion Cover - Fancy',      category: O, price: 120,  image: '🛋️' },
    { name: 'Door Mat',                   category: O, price: 200,  image: '🚪' },
    { name: 'Ja Namaz',                   category: O, price: 0,    image: '🕌' },
    { name: 'Daree Small',                category: O, price: 600,  image: '🧶' },
    { name: 'Daree Large',                category: O, price: 800,  image: '🧶' },
    { name: 'Sweater Full Sleeve',        category: O, price: 300,  image: '🧶' },
    { name: 'Sleeveless Sweater',         category: O, price: 200,  image: '🧶' },
    { name: 'Membership Card',            category: O, price: 1000, image: '💳' },
    { name: 'Pillow Cover',               category: O, price: 120,  image: '🛏️' },
    { name: 'Rafooh',                     category: O, price: 0,    image: '🧵' },
    { name: 'Sofa',                       category: O, price: 0,    image: '🛋️' },

    // ===== PRESS / IRONING ONLY (rates can be set later) =====
    { name: 'Suit 2 Pcs (Press)',           category: P, price: 0, image: '🤵' },
    { name: 'Suit 3 Pcs (Press)',           category: P, price: 0, image: '🤵' },
    { name: 'Coat (Press)',                 category: P, price: 0, image: '🧥' },
    { name: 'Dress Pant (Press)',           category: P, price: 0, image: '👖' },
    { name: 'Trouser (Press)',              category: P, price: 0, image: '👖' },
    { name: 'Waist Coat (Press)',           category: P, price: 0, image: '🦺' },
    { name: 'Shalwar Suit (Press)',         category: P, price: 0, image: '🥻' },
    { name: 'Kurta (Press)',                category: P, price: 0, image: '👘' },
    { name: 'Shalwar / Pajama (Press)',     category: P, price: 0, image: '👖' },
    { name: 'Boski Shalwar Suit (Press)',   category: P, price: 0, image: '🥻' },
    { name: 'T-Shirt (Press)',              category: P, price: 0, image: '👕' },
    { name: 'Polo / Collar Shirt (Press)',  category: P, price: 0, image: '👕' },
    { name: 'Open Shirt (Press)',           category: P, price: 0, image: '👔' },
    { name: 'Tie (Press)',                  category: P, price: 0, image: '👔' },
    { name: 'Safari Suit (Press)',          category: P, price: 0, image: '🤵' },
    { name: 'Sherwani (Press)',             category: P, price: 0, image: '🤴' },
    { name: 'Kurta Saya / Lab Coat (Press)',category: P, price: 0, image: '🥼' },
    { name: 'Kandurah (Press)',             category: P, price: 0, image: '👘' },
    { name: 'Vest (Press)',                 category: P, price: 0, image: '👕' },
    { name: 'Scarf / Stole (Press)',        category: P, price: 0, image: '🧣' },
    { name: 'Skirt Suit (Press)',           category: P, price: 0, image: '👗' },
    { name: 'Ladies Short Coat (Press)',    category: P, price: 0, image: '🧥' },
    { name: 'Bridal Dress - Maxi (Press)',  category: P, price: 0, image: '👰' },
    { name: 'Bridal Dress - 3 Pcs Suit (Press)', category: P, price: 0, image: '👰' },
    { name: 'Ladies Shalwar Suit Plain - 3 Pcs (Press)', category: P, price: 0, image: '🥻' },
    { name: 'Ladies Shalwar Suit Plain - 2 Pcs (Press)', category: P, price: 0, image: '🥻' },
    { name: 'Ladies Dupatta (Press)',       category: P, price: 0, image: '🧣' },
    { name: 'Ladies Shirt (Press)',         category: P, price: 0, image: '👚' },
    { name: 'Ladies Shalwar / Pajama (Press)', category: P, price: 0, image: '👖' },
    { name: 'Ladies Fancy / Kamdar Shirt (Press)', category: P, price: 0, image: '👚' },
    { name: 'Ladies Fancy / Kamdar Dupatta (Press)', category: P, price: 0, image: '🧣' },
    { name: 'Ladies Gharara / Maxi (Press)',category: P, price: 0, image: '👗' },
    { name: 'Ladies Saree Plain (Press)',   category: P, price: 0, image: '🥻' },
    { name: 'Ladies Saree Fancy / Kamdar (Press)', category: P, price: 0, image: '🥻' },
    { name: 'Burqa / Abaya Plain (Press)',  category: P, price: 0, image: '🧕' },
    { name: 'Burqa / Abaya Fancy / Kamdar (Press)', category: P, price: 0, image: '🧕' },
    { name: 'Frock (Press)',                category: P, price: 0, image: '👗' },
    { name: 'Blouse Plain (Press)',         category: P, price: 0, image: '👚' }
  ];
  return list.map((p, idx) => ({
    id: 'p' + (idx + 1),
    ...p,
    active: true
  }));
}
DB.load();

/* === Auto-cleanup photos from delivered orders older than X days === */
function cleanupOldPhotos(force) {
  const s = DB.settings();
  if (!force && s.photoAutoCleanup === false) return { removed: 0, freed: 0 };
  const retentionDays = +s.photoRetentionDays || 30;
  const cutoff = new Date(Date.now() - retentionDays * 86400000);
  let removed = 0, freed = 0;
  DB.all('orders').forEach(o => {
    if (o.status !== 'delivered') return;
    if (!o.photos || !o.photos.length) return;
    const d = new Date(o.createdAt);
    if (d < cutoff) {
      freed += (o.photos || []).reduce((s,p) => s + (p.size||0), 0);
      removed += o.photos.length;
      DB.update('orders', o.id, { photos: [], photoCleanupAt: new Date().toISOString() });
    }
  });
  return { removed, freed };
}

/* Run auto-cleanup once per day */
(function autoCleanupCheck() {
  const lastRun = localStorage.getItem('mrLaundryLastPhotoCleanup');
  if (lastRun && Date.now() - new Date(lastRun).getTime() < 24*60*60*1000) return;
  const result = cleanupOldPhotos(false);
  if (result.removed > 0) console.log(`[Laundry POS] Auto-cleanup: removed ${result.removed} old photos (${Math.round(result.freed/1024)} KB freed)`);
  localStorage.setItem('mrLaundryLastPhotoCleanup', new Date().toISOString());
})();


/* ===== BRAND LOGO — single source of truth ==========================
   Client ne Settings se apna logo upload kiya  → wahi sab jagah.
   Warna bundled TOPMAN LAUNDRY brand:
     • screen / portal / invoice screen  → logo-topman.png (rangila)
     • thermal / print                  → logo-print.png  (mono, saaf)
   ================================================================== */
var BRAND_LOGO        = 'assets/img/logo-topman.png';
var BRAND_LOGO_PRINT  = 'assets/img/logo-print.png';
var BRAND_LOGO_LEGACY = 'assets/img/logo.jpeg';

function isBundledLogo(img) {
  img = String(img || '').trim();
  return !img || img === BRAND_LOGO || img === BRAND_LOGO_PRINT || img === BRAND_LOGO_LEGACY;
}

function brandLogoSrc(settings, opts) {
  opts = opts || {};
  var img = String((settings && settings.logoImage) || '').trim();
  if (img && !isBundledLogo(img)) return img;      // client ka apna logo
  return opts.print ? BRAND_LOGO_PRINT : BRAND_LOGO;
}

function brandLogoHTML(size = 40, rounded = true) {
  const s = DB.settings();
  const radius = Math.max(10, Math.round(size * 0.2));
  const logoSrc = (typeof brandLogoSrc === 'function') ? brandLogoSrc(s) : (s.logoImage || BRAND_LOGO);
  if (logoSrc) {
    return `<img class="logo" src="${logoSrc}" alt="logo" style="width:${size}px;height:${size}px;object-fit:contain;${rounded?'border-radius:'+radius+'px;':''}background:transparent;padding:${Math.round(size*0.05)}px;box-shadow:0 6px 18px rgba(11,37,69,0.18);" onerror="this.outerHTML='<div class=\\'logo\\' style=\\'width:${size}px;height:${size}px;border-radius:${radius}px;background:linear-gradient(135deg,#4f7cff,#6a5cff);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${Math.round(size*0.55)}px;\\'>${s.logo||'🧺'}</div>'"/>`;
  }
  return `<div class="logo" style="width:${size}px;height:${size}px;border-radius:${radius}px;background:#0b2545;color:#fff;display:flex;align-items:center;justify-content:center;font-size:${Math.round(size*0.55)}px;">${s.logo||'🧺'}</div>`;
}
