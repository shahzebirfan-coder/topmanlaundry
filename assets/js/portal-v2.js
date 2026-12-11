/* ============================================================================
   PORTAL V2 — visual enhancer (koi logic change nahi)
   ----------------------------------------------------------------------------
   Gemini design se 2 ideas liye:
     1) 2 bade tabs: "Check Order Status" / "Book Free Pickup"
     2) har order card par bara, rang wala STATUS PILL
   Dono cheezein purane portal ke upar se "decorate" ki jati hain — data,
   cloud sync, invoice PDF, payment, pickup request sab waisa hi chalta hai.
   ========================================================================== */
(function () {
  'use strict';

  var STEP_KEYS = ['pending', 'washing', 'press', 'ready', 'delivered'];

  /* ---------------- 1. status pill -------------------------------- */
  function cardStatusKey(card) {
    if (!card.querySelector('.timeline')) return 'cancelled';
    var done = card.querySelectorAll('.step.done').length;
    var hasCurrent = !!card.querySelector('.step.current');
    var idx = hasCurrent ? done : STEP_KEYS.length - 1;
    return STEP_KEYS[Math.min(idx, STEP_KEYS.length - 1)] || 'pending';
  }

  function decorateCard(card) {
    if (!card || card.getAttribute('data-pv2') === '1') return;
    card.setAttribute('data-pv2', '1');

    var key = cardStatusKey(card);
    var currentLabel = card.querySelector('.step.current .label');
    var label = currentLabel ? currentLabel.textContent.trim() : '';
    if (!label) label = key.charAt(0).toUpperCase() + key.slice(1);

    var pill = document.createElement('span');
    pill.className = 'pv2-pill s-' + key;
    pill.innerHTML = '<span class="dot"></span>' + label;

    var leftCol = card.querySelector('.tracker-header > div');
    if (leftCol) leftCol.appendChild(pill);

    /* READY banner ke saath neeche wali same message line duplicate lagti hai — chhupa dein */
    if (key === 'ready') {
      card.classList.add('pv2-ready');
      var lines = card.children;
      for (var k = 0; k < lines.length; k++) {
        var el = lines[k];
        if (el.tagName === 'DIV' && el.style && el.style.textAlign === 'center' &&
            /ready/i.test(el.textContent || '') && el.querySelector('i, b, strong')) { /* noop */ }
        if (el.tagName === 'DIV' && el.style && el.style.textAlign === 'center' &&
            /ready/i.test(el.textContent || '')) {
          el.style.display = 'none';
        }
      }
    }
    if (key === 'cancelled') card.classList.add('pv2-cancelled');
  }

  function decorateAll() {
    var nodes = document.querySelectorAll('#result .tracker');
    for (var i = 0; i < nodes.length; i++) decorateCard(nodes[i]);
  }

  /* ---------------- 2. do bade tabs ------------------------------- */
  function selectTab(which) {
    var bar = document.querySelector('.pv2-tabs');
    if (!bar) return;
    var btns = bar.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-selected', btns[i].getAttribute('data-tab') === which ? 'true' : 'false');
    }
  }

  function buildTabs() {
    if (document.querySelector('.pv2-tabs')) return;

    var searchInput = document.getElementById('searchInp');
    if (!searchInput) return;
    var searchCard = searchInput.closest('.portal-card');
    if (!searchCard || !searchCard.parentNode) return;

    /* labels i18n se — Urdu/Roman/Sindhi sab par sahi zaban mein */
    function tr(key, fallback) {
      try {
        if (typeof window.pt === 'function') {
          var v = window.pt(key);
          if (v && v !== key) return v;
        }
      } catch (e) {}
      return fallback;
    }

    var bar = document.createElement('div');
    bar.className = 'pv2-tabs';
    bar.setAttribute('role', 'tablist');
    bar.innerHTML =
      '<button type="button" role="tab" data-tab="track" aria-selected="true">' +
        '<span class="ic">🔍</span><span>' + tr('track_btn', 'Check Order Status') + '</span>' +
      '</button>' +
      '<button type="button" role="tab" data-tab="pickup" aria-selected="false">' +
        '<span class="ic">🚚</span><span>' + tr('request_pickup', 'Book Free Pickup') + '</span>' +
      '</button>';
    searchCard.parentNode.insertBefore(bar, searchCard);

    var trackBtn = bar.querySelector('[data-tab="track"]');
    var pickupBtn = bar.querySelector('[data-tab="pickup"]');

    trackBtn.addEventListener('click', function () {
      selectTab('track');
      searchCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try { searchInput.focus({ preventScroll: true }); } catch (e) { searchInput.focus(); }
    });

    pickupBtn.addEventListener('click', function () {
      selectTab('pickup');
      if (typeof window.openPickupRequestPortal === 'function') {
        window.openPickupRequestPortal();
      } else {
        selectTab('track');
        return;
      }
      /* modal band hote hi wapas "Check Order Status" active ho jaye
         (portal ke modals #modal-root ke bajaye body mein lagte hain) */
      var obs = new MutationObserver(function () {
        if (!document.querySelector('.portal-modal-backdrop, .portal-modal, .modal')) {
          selectTab('track');
          obs.disconnect();
        }
      });
      obs.observe(document.body, { childList: true });
    });
  }

  /* ---------------- 3. wiring ------------------------------------- */
  function boot() {
    buildTabs();
    decorateAll();

    var result = document.getElementById('result');
    if (result && !result.__pv2Obs) {
      var mo = new MutationObserver(function () { decorateAll(); });
      mo.observe(result, { childList: true, subtree: true });
      result.__pv2Obs = mo;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  } else {
    setTimeout(boot, 60);
  }

  window.PortalV2 = { boot: boot, decorateAll: decorateAll, selectTab: selectTab };
})();
