/* ============================================================
   INVOICE PDF  —  Brand invoice (TOPMAN LAUNDRY look)
   ------------------------------------------------------------
   • Koi internet / CDN library nahi (offline-first, PWA safe)
   • Asli .pdf file banati hai (Base-14 Helvetica, WinAnsi)
   • Brand logo ASLI IMAGE ke tor par embed hota hai (JPEG / DCTDecode)
   • A4 portrait: white brand header + logo, colour stripe, cards,
     zebra items table, totals, PAID / PARTLY / UNPAID pill
   • Mobile par Web Share API se WhatsApp ko seedha PDF attach

   PUBLIC API
     InvoicePDF.build(order, customer, settings) -> {blob, filename, bytes}
     InvoicePDF.buildBlob(order, customer, settings) -> Blob
     InvoicePDF.download(order, customer, settings) -> filename
     InvoicePDF.share(order, customer, settings, text) -> Promise<bool>
     InvoicePDF.canShareFiles() -> bool
     InvoicePDF.ensureLogo(settings) -> Promise   (logo ready karta hai)
     InvoicePDF.warmLogo(settings)                (fire & forget)
   ============================================================ */

(function () {

  /* ---------- brand palette (TOPMAN logo se liya gaya) ---------- */
  var C = {
    ink:        [0.106, 0.082, 0.251], // #1B1540
    inkSoft:    [0.404, 0.384, 0.510], // #676282
    brand:      [0.157, 0.094, 0.400], // #281866  deep violet
    brand2:     [0.345, 0.157, 0.663], // #5828A9
    violet:     [0.545, 0.361, 0.965], // #8B5CF6
    coral:      [0.957, 0.247, 0.369], // #F43F5E
    gold:       [0.965, 0.702, 0.102], // #F6B31A
    teal:       [0.051, 0.580, 0.533], // #0D9488
    inkOnTint:  [0.180, 0.137, 0.380],
    line:       [0.902, 0.890, 0.957], // #E6E3F4
    tint:       [0.980, 0.976, 1.000], // zebra row
    panel:      [0.969, 0.961, 0.996], // #F7F5FE
    panelLine:  [0.914, 0.898, 0.984],
    white:      [1, 1, 1],
    green:      [0.055, 0.596, 0.290], // #0E9849
    greenBg:    [0.918, 0.988, 0.949],
    amber:      [0.851, 0.467, 0.024], // #D97706
    amberBg:    [0.996, 0.973, 0.902],
    red:        [0.827, 0.118, 0.239], // #D31E3D
    redBg:      [0.996, 0.945, 0.949]
  };

  var PAGE_W = 595.28, PAGE_H = 841.89;
  var M = 40;                       // page margin
  var CW = PAGE_W - M * 2;          // content width

  /* ---------- Helvetica metrics (widths per 1000 units) ---------- */
  var W_REG = { ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191,
    '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
    ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015,
    '[': 278, '\\': 278, ']': 278, '^': 469, '_': 556, '`': 333, '{': 334, '|': 260, '}': 334, '~': 584 };
  var W_BOLD = { ' ': 278, '!': 333, '"': 474, '#': 556, '$': 556, '%': 889, '&': 722, "'": 238,
    '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
    ':': 333, ';': 333, '<': 584, '=': 584, '>': 611, '?': 611, '@': 975,
    '[': 333, '\\': 278, ']': 333, '^': 584, '_': 556, '`': 333, '{': 389, '|': 280, '}': 389, '~': 584 };

  function fillWidths(tbl, kind) {
    var i, ch;
    for (i = 48; i <= 57; i++) tbl[String.fromCharCode(i)] = 556;           // digits
    var up = [667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
    for (i = 0; i < 26; i++) tbl[String.fromCharCode(65 + i)] = kind === 'bold'
      ? [722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611][i]
      : up[i];
    var low = [556,556,500,557,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500];
    var lowB = [556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500];
    for (i = 0; i < 26; i++) tbl[String.fromCharCode(97 + i)] = kind === 'bold' ? lowB[i] : low[i];
    return tbl;
  }
  var WID = { reg: fillWidths(W_REG, 'reg'), bold: fillWidths(W_BOLD, 'bold') };
  var AVG = { reg: 556, bold: 600 };

  function textWidth(str, size, bold) {
    var tbl = bold ? WID.bold : WID.reg, avg = bold ? AVG.bold : AVG.reg;
    var total = 0, i, ch;
    for (i = 0; i < str.length; i++) {
      ch = str.charAt(i);
      total += (tbl[ch] !== undefined ? tbl[ch] : avg);
    }
    return total * size / 1000;
  }

  /* ---------- text sanitising for WinAnsi / Helvetica ---------- */
  function clean(str) {
    if (str === undefined || str === null) return '';
    return String(str)
      .replace(/[\u2018\u2019\u201B]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2022\u00B7]/g, '-')
      .replace(/\u20B9/g, 'Rs.')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[\u2700-\u27BF\uD800-\uDFFF\u2600-\u26FF\uFE0F]/g, '')
      .replace(/[^\x20-\x7E]/g, '');
  }
  function esc(str) {
    return clean(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
  function money(n) {
    n = Number(n) || 0;
    var neg = n < 0; n = Math.abs(n);
    var s = n.toFixed(2).replace(/\.00$/, '');
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + 'Rs. ' + parts.join('.');
  }
  function num(n) { return String(Number(n) || 0); }
  function prettyDate(v) {
    if (!v) return 'TBD';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v).trim());
    if (m) return shortDate(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00');
    return String(v);
  }
  function shortDate(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return clean(iso);
    var mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return d.getDate() + ' ' + mon[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* ============================================================
     Brand logo (canvas → JPEG → PDF image)
     ============================================================ */
  var LOGO = null;                       // { src, bin, w, h }
  var LOGO_KEY = 'mrInvoiceLogo_v3';

  function b64ToBin(b64) {
    var bin = '';
    try {
      var raw = (typeof atob === 'function') ? atob(b64) : '';
      for (var i = 0; i < raw.length; i++) bin += raw.charAt(i);
    } catch (e) { return ''; }
    return bin;
  }

  function logoFromCache(src) {
    try {
      var raw = localStorage.getItem(LOGO_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || o.src !== src || !o.data) return null;
      return { src: src, bin: b64ToBin(o.data), w: o.w || 240, h: o.h || 240 };
    } catch (e) { return null; }
  }

  function logoToCache(src, data, w, h) {
    try { localStorage.setItem(LOGO_KEY, JSON.stringify({ src: src, data: data, w: w, h: h })); } catch (e) {}
  }

  function logoSrcFor(settings) {
    var s = settings || {};
    if (typeof brandLogoSrc === 'function') {
      try { return brandLogoSrc(s); } catch (e) {}
    }
    return (s.logoImage || 'assets/img/logo-topman.png');
  }

  /* Logo ko PDF ke liye taiyar karo (ek dafa; phir cache) */
  function ensureLogo(settings) {
    var src = logoSrcFor(settings);
    if (LOGO && LOGO.src === src && LOGO.bin) return Promise.resolve(LOGO);
    var cached = logoFromCache(src);
    if (cached && cached.bin) { LOGO = cached; return Promise.resolve(LOGO); }
    if (typeof document === 'undefined' || !document.createElement) return Promise.resolve(null);

    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var SZ = 260;
          var cv = document.createElement('canvas');
          cv.width = SZ; cv.height = SZ;
          var ctx = cv.getContext('2d');
          /* safed background (JPEG mein transparency ka masla na ho) */
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, SZ, SZ);
          var r = Math.min(SZ / img.width, SZ / img.height);
          var w = img.width * r, h = img.height * r;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, (SZ - w) / 2, (SZ - h) / 2, w, h);
          var data = cv.toDataURL('image/jpeg', 0.94).split(',')[1];
          var obj = { src: src, bin: b64ToBin(data), w: SZ, h: SZ };
          if (!obj.bin) return resolve(null);
          LOGO = obj;
          logoToCache(src, data, SZ, SZ);
          resolve(obj);
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }
  function getLogo() { return (LOGO && LOGO.bin) ? LOGO : null; }
  function warmLogo(settings) { try { ensureLogo(settings); } catch (e) {} }

  /* ============================================================
     Minimal PDF writer (single/multi page, colour, Helvetica, images)
     ============================================================ */
  function Doc() {
    this.pages = [];      // array of content-stream strings
    this.cur = null;
    this.images = [];     // JPEG images to embed
  }

  Doc.prototype.newPage = function () {
    this.cur = [];
    this.pages.push(this.cur);
    return this.cur;
  };

  /* top-left origin helpers ------------------------------------ */
  function ty(y) { return +(PAGE_H - y).toFixed(2); }

  Doc.prototype._col = function (c, op) {
    return [c[0].toFixed(3), c[1].toFixed(3), c[2].toFixed(3)].join(' ') + ' ' + op + '\n';
  };

  /* rounded-rect path (no fill) — top-left origin */
  Doc.prototype._rpath = function (x, y, w, h, radius) {
    var r = Math.min(radius, w / 2, h / 2), k = 0.5523 * r;
    var x2 = x + w, y2 = y + h;
    var s = '';
    s += (x + r).toFixed(2) + ' ' + ty(y) + ' m\n';
    s += (x2 - r).toFixed(2) + ' ' + ty(y) + ' l\n';
    s += (x2 - r + k).toFixed(2) + ' ' + ty(y) + ' ' + x2.toFixed(2) + ' ' + ty(y + r - k) + ' ' + x2.toFixed(2) + ' ' + ty(y + r) + ' c\n';
    s += x2.toFixed(2) + ' ' + ty(y2 - r) + ' l\n';
    s += x2.toFixed(2) + ' ' + ty(y2 - r + k) + ' ' + (x2 - r + k).toFixed(2) + ' ' + ty(y2) + ' ' + (x2 - r).toFixed(2) + ' ' + ty(y2) + ' c\n';
    s += (x + r).toFixed(2) + ' ' + ty(y2) + ' l\n';
    s += (x + r - k).toFixed(2) + ' ' + ty(y2) + ' ' + x.toFixed(2) + ' ' + ty(y2 - r + k) + ' ' + x.toFixed(2) + ' ' + ty(y2 - r) + ' c\n';
    s += x.toFixed(2) + ' ' + ty(y + r) + ' l\n';
    s += x.toFixed(2) + ' ' + ty(y + r - k) + ' ' + (x + r - k).toFixed(2) + ' ' + ty(y) + ' ' + (x + r).toFixed(2) + ' ' + ty(y) + ' c\n';
    return s;
  };

  /* filled rectangle: x,y = top-left */
  Doc.prototype.rect = function (x, y, w, h, color, radius) {
    var s = this._col(color || C.ink, 'rg');
    if (radius) s += this._rpath(x, y, w, h, radius) + 'f\n';
    else s += x.toFixed(2) + ' ' + ty(y + h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f\n';
    this.cur.push(s);
  };

  /* outlined rounded rect */
  Doc.prototype.strokeRect = function (x, y, w, h, color, width, radius) {
    var s = this._col(color || C.line, 'RG');
    s += (width || 1).toFixed(2) + ' w\n';
    s += this._rpath(x, y, w, h, radius || 0) + 'S\n';
    this.cur.push(s);
  };

  /* circle */
  Doc.prototype.circle = function (cx, cy, r, color) {
    var k = 0.5523 * r, y = ty(cy);
    var s = this._col(color, 'rg');
    s += (cx + r).toFixed(2) + ' ' + y.toFixed(2) + ' m\n';
    s += (cx + r).toFixed(2) + ' ' + (y + k).toFixed(2) + ' ' + (cx + k).toFixed(2) + ' ' + (y + r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y + r).toFixed(2) + ' c\n';
    s += (cx - k).toFixed(2) + ' ' + (y + r).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + (y + k).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + y.toFixed(2) + ' c\n';
    s += (cx - r).toFixed(2) + ' ' + (y - k).toFixed(2) + ' ' + (cx - k).toFixed(2) + ' ' + (y - r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y - r).toFixed(2) + ' c\n';
    s += (cx + k).toFixed(2) + ' ' + (y - r).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + (y - k).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + y.toFixed(2) + ' c\nf\n';
    this.cur.push(s);
  };

  Doc.prototype.line = function (x1, y1, x2, y2, color, width) {
    var s = this._col(color || C.line, 'RG');
    s += (width || 1).toFixed(2) + ' w\n';
    s += x1.toFixed(2) + ' ' + ty(y1).toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + ty(y2).toFixed(2) + ' l S\n';
    this.cur.push(s);
  };

  /* ---------- image (JPEG) ---------- */
  Doc.prototype.image = function (img, x, y, w, h, radius) {
    if (!img || !img.bin) return false;
    if (this.images.indexOf(img) === -1) this.images.push(img);
    var idx = this.images.indexOf(img);
    var nm = 'Im' + idx;
    var s = 'q\n';
    if (radius) s += this._rpath(x, y, w, h, radius) + 'W n\n';
    s += w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + x.toFixed(2) + ' ' + ty(y + h).toFixed(2) + ' cm\n';
    s += '/' + nm + ' Do\nQ\n';
    this.cur.push(s);
    return true;
  };

  /* text: align = left | right | center ; baseline at y (top-left origin) */
  Doc.prototype.text = function (str, x, y, opt) {
    opt = opt || {};
    var size = opt.size || 10;
    var bold = opt.bold === true;
    var font = bold ? '/F2' : '/F1';
    var txt = clean(str);
    if (!txt) return 0;
    var track = opt.tracking || 0;
    var w = textWidth(txt, size, bold) + (track ? track * size * Math.max(0, txt.length - 1) : 0);
    var px = x;
    if (opt.align === 'right') px = x - w;
    else if (opt.align === 'center') px = x - w / 2;
    /* tracking ko PDF ke Tc (character spacing) se karo — text ek hi
       Tj string rehta hai, is liye copy/search/extract sab theek chalta hai */
    var s = this._col(opt.color || C.ink, 'rg');
    s += 'BT ' + font + ' ' + size + ' Tf ' + (track ? track.toFixed(3) : '0') + ' Tc '
       + px.toFixed(2) + ' ' + ty(y).toFixed(2) + ' Td (' + esc(txt) + ') Tj 0 Tc ET\n';
    this.cur.push(s);
    return w;
  };

  Doc.prototype.fit = function (str, maxW, size, bold) {
    var txt = clean(str);
    if (textWidth(txt, size, bold) <= maxW) return txt;
    while (txt.length > 1 && textWidth(txt + '...', size, bold) > maxW) txt = txt.slice(0, -1);
    return txt + '...';
  };

  Doc.prototype.wrap = function (str, maxW, size, bold) {
    var words = clean(str).split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (textWidth(test, size, bold) > maxW && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  };

  /* ---------- serialise to PDF bytes ---------- */
  Doc.prototype.toBytes = function () {
    var objs = [];
    var pageCount = this.pages.length;
    var firstPage = 5;                                  // 1..4 = catalog/pages/fonts
    var imgs = this.images || [];
    var imgStart = firstPage + pageCount * 2;           // images baad mein
    var kids = [];
    var i;
    for (i = 0; i < pageCount; i++) kids.push((firstPage + i * 2) + ' 0 R');

    objs.push('<< /Type /Catalog /Pages 2 0 R >>');
    objs.push('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pageCount + ' >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    var xobj = '';
    if (imgs.length) {
      var parts = [];
      for (i = 0; i < imgs.length; i++) parts.push('/Im' + i + ' ' + (imgStart + i) + ' 0 R');
      xobj = ' /XObject << ' + parts.join(' ') + ' >>';
    }

    for (i = 0; i < pageCount; i++) {
      var content = this.pages[i].join('');
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + xobj + ' /ProcSet [/PDF /Text /ImageC /ImageB] >> /Contents ' + (firstPage + i * 2 + 1) + ' 0 R >>');
      objs.push('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream');
    }

    /* image XObjects */
    for (i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      objs.push('<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bin.length + ' >>\nstream\n' +
        im.bin + '\nendstream');
    }

    var out = '%PDF-1.4\n';
    var offsets = [];
    for (i = 0; i < objs.length; i++) {
      offsets.push(out.length);
      out += (i + 1) + ' 0 obj\n' + objs[i] + '\nendobj\n';
    }
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    for (i = 0; i < offsets.length; i++) {
      out += ('0000000000' + offsets[i]).slice(-10) + ' 00000 n \n';
    }
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';

    var bytes = new Uint8Array(out.length);
    for (i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
    return bytes;
  };

  /* ============================================================
     THE INVOICE DESIGN
     ============================================================ */
  function initials(name) {
    var parts = clean(name || 'TL').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/);
    if (!parts.length) return 'TL';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  }

  var STRIPE = function () { return [C.brand, C.brand2, C.violet, C.coral, C.gold, C.teal]; };

  function drawStripe(doc, y, h) {
    var cols = STRIPE(), sw = PAGE_W / cols.length;
    for (var i = 0; i < cols.length; i++) doc.rect(i * sw, y, sw + 0.4, h, cols[i]);
  }

  /* ---------- header: white, logo + shop identity + stripe ---------- */
  function renderPageHeader(doc, s, first) {
    var H = first ? 126 : 104;
    doc.rect(0, 0, PAGE_W, H, C.white);

    var LS = first ? 62 : 46;
    var lx = M, ly = first ? 26 : 18;

    var logo = getLogo();
    if (logo && logo.bin) {
      doc.rect(lx, ly, LS, LS, C.white, 12);
      doc.image(logo, lx, ly, LS, LS, 12);
      doc.strokeRect(lx, ly, LS, LS, C.line, 0.8, 12);
    } else {
      /* last-resort monogram (logo load na ho paye to) */
      doc.rect(lx, ly, LS, LS, C.brand, 12);
      doc.text(initials(s.shopName), lx + LS / 2, ly + LS / 2 + 7, { size: first ? 19 : 15, bold: true, color: C.white, align: 'center' });
    }

    var tx = lx + LS + 15;
    doc.text(doc.fit(s.shopName || 'TOPMAN LAUNDRY', CW - LS - 190, first ? 22 : 17, true),
      tx, ly + (first ? 20 : 16), { size: first ? 21 : 15, bold: true, color: C.ink });
    doc.text(doc.fit(s.tagline || 'Laundry & Dry Cleaning', CW - LS - 190, 9, false),
      tx, ly + (first ? 37 : 30), { size: first ? 9.5 : 8, color: C.inkSoft });
    if (first && s.address) {
      var addrLines = doc.wrap(s.address, CW - LS - 205, 7.8, false).slice(0, 2);
      for (var ai = 0; ai < addrLines.length; ai++) {
        doc.text(addrLines[ai], tx, ly + 50 + ai * 9.5, { size: 7.8, color: C.inkSoft });
      }
    }

    /* right column: phone + email/site */
    var rx = PAGE_W - M;
    doc.text(s.phone || '', rx, ly + (first ? 20 : 15), { size: first ? 12 : 9.5, bold: true, color: C.brand, align: 'right' });
    /* Facebook page invoice par nahi dikhana (client request) */
    if (first) doc.text('INVOICE COPY', rx, ly + 37, { size: 7.5, bold: true, color: C.inkSoft, align: 'right', tracking: 1.2 });

    drawStripe(doc, H - 6, 6);
    return H;
  }

  /* ---------- footer: light, brand stripe, no duplicate line ---------- */
  function renderPageFooter(doc, s, pageNo, totalPages) {
    var y = PAGE_H - 46;
    doc.rect(0, y, PAGE_W, 46, C.white);
    drawStripe(doc, y, 4);

    doc.text(s.shopName || 'TOPMAN LAUNDRY', M, y + 20, { size: 9.5, bold: true, color: C.ink });
    doc.text(doc.fit(s.address || 'Laundry & Dry Cleaning', CW - 150, 7.2, false), M, y + 33, { size: 7.2, color: C.inkSoft });

    doc.text((s.phone ? s.phone + '   ·   ' : '') + 'Page ' + pageNo + ' / ' + totalPages,
      PAGE_W - M, y + 20, { size: 8, color: C.inkSoft, align: 'right' });
    doc.line(M, y + 40, PAGE_W - M, y + 40, C.line, 0.6);
  }

  function statusOf(order) {
    var due = Number(order.due) || 0, paid = Number(order.paid) || 0;
    if (due <= 0.009) return { key: 'paid', label: 'PAID', color: C.green, bg: C.greenBg };
    if (paid > 0) return { key: 'partial', label: 'PARTLY PAID', color: C.amber, bg: C.amberBg };
    return { key: 'unpaid', label: 'UNPAID', color: C.red, bg: C.redBg };
  }

  function build(order, customer, settings) {
    var o = order || {}, c = customer || {}, s = settings || {};
    var doc = new Doc();
    doc.newPage();

    var invoiceNo = o.invoiceNo ? 'INV-' + o.invoiceNo : '#' + String(o.id || '').slice(-6).toUpperCase();
    var pcsFn = (typeof window !== 'undefined' && typeof window.itemPcs === 'function') ? window.itemPcs
              : function (it) { return Number(it && it.pcs) > 0 ? Number(it.pcs) : 1; };
    var items = (o.items || []).slice();
    var totalPcs = items.reduce(function (sum, it) {
      return sum + (Number(it.qty) || 0) * (pcsFn(it) || 1);
    }, 0);
    var status = statusOf(o);
    var delType = (o.deliveryType === 'folder' || o.deliveryType === 'fold')
      ? { label: 'FOLD / SHOPPER' }
      : { label: 'HANGER' };

    var headerH = renderPageHeader(doc, s, true);

    /* ---------- title row ---------- */
    var y = headerH + 40;
    var titleW = doc.text('INVOICE', M, y, { size: 24, bold: true, color: C.brand, tracking: 1.4 });

    /* status pill — title ke saath inline (overlap nahi) */
    var pillW = 92, pillH = 21;
    var px = M + titleW + 18;
    doc.rect(px, y - 15, pillW, pillH, status.bg, 11);
    doc.rect(px, y - 15, 4, pillH, status.color, 2);
    doc.text(status.label, px + pillW / 2 + 2, y, { size: 8.6, bold: true, color: status.color, align: 'center', tracking: 0.6 });

    doc.text(invoiceNo, PAGE_W - M, y - 2, { size: 13, bold: true, color: C.ink, align: 'right' });
    doc.text('Date: ' + shortDate(o.createdAt), PAGE_W - M, y + 11, { size: 8.5, color: C.inkSoft, align: 'right' });

    /* ---------- customer + delivery cards ---------- */
    y = headerH + 74;
    var gap = 12;
    var boxW = (CW - gap) / 2, boxH = 74;

    doc.rect(M, y, boxW, boxH, C.panel, 10);
    doc.strokeRect(M, y, boxW, boxH, C.panelLine, 0.8, 10);
    doc.rect(M + 12, y + 14, 3, boxH - 28, C.violet, 1.5);
    doc.text('BILL TO', M + 22, y + 18, { size: 7.5, bold: true, color: C.brand2, tracking: 1 });
    doc.text(doc.fit(c.name || 'Walk-in Customer', boxW - 40, 12, true), M + 22, y + 36, { size: 12, bold: true, color: C.ink });
    doc.text(doc.fit(c.phone || '', boxW - 40, 9, false), M + 22, y + 50, { size: 9, color: C.inkSoft });
    doc.text(doc.fit(c.address || '', boxW - 40, 8.2, false), M + 22, y + 63, { size: 8.2, color: C.inkSoft });

    var bx = M + boxW + gap;
    doc.rect(bx, y, boxW, boxH, C.panel, 10);
    doc.strokeRect(bx, y, boxW, boxH, C.panelLine, 0.8, 10);
    doc.rect(bx + 12, y + 14, 3, boxH - 28, C.teal, 1.5);
    doc.text('DELIVERY', bx + 22, y + 18, { size: 7.5, bold: true, color: C.teal, tracking: 1 });
    doc.text('Expected: ' + prettyDate(o.deliveryDate), bx + 22, y + 36, { size: 10.5, bold: true, color: C.ink });
    doc.text('Packaging: ' + delType.label, bx + 22, y + 50, { size: 8.6, color: C.inkSoft });
    doc.text('Served by: ' + (o.cashierName || s.cashierName || 'Counter'), bx + 22, y + 63, { size: 8.2, color: C.inkSoft });

    /* ---------- stat chips ---------- */
    y += boxH + 14;
    var chipGap = 10, chipW = (CW - chipGap * 2) / 3, chipH = 58;
    var chips = [
      { label: 'TOTAL PIECES', value: String(totalPcs), color: C.brand2, bg: C.panel, valueSize: 19 },
      { label: 'ITEMS', value: String(items.length), color: C.teal, bg: C.panel, valueSize: 19 },
      { label: 'AMOUNT DUE', value: money(o.due), color: Number(o.due) > 0 ? C.red : C.green, bg: Number(o.due) > 0 ? C.redBg : C.greenBg, valueSize: 13 }
    ];
    for (var ci = 0; ci < chips.length; ci++) {
      var ch = chips[ci], cx = M + (chipW + chipGap) * ci;
      doc.rect(cx, y, chipW, chipH, ch.bg, 10);
      doc.strokeRect(cx, y, chipW, chipH, C.panelLine, 0.7, 10);
      doc.text(ch.label, cx + chipW / 2, y + 19, { size: 7.2, bold: true, color: C.inkSoft, align: 'center', tracking: 0.8 });
      doc.text(ch.value, cx + chipW / 2, y + 43, { size: ch.valueSize, bold: true, color: ch.color, align: 'center' });
    }

    /* ---------- items table ---------- */
    var colX = { no: M + 8, name: M + 34, qty: M + 316, pcs: M + 366, rate: M + 458, amt: PAGE_W - M - 10 };
    var rowY = y + chipH + 24;
    var ROW_H = 24, MAX_ROWS = 13;
    var pageNo = 1;

    function tableHead(atY) {
      doc.rect(M, atY, CW, 25, C.brand, 6);
      doc.text('#', colX.no, atY + 16, { size: 7.5, bold: true, color: C.white });
      doc.text('DESCRIPTION', colX.name, atY + 16, { size: 7.5, bold: true, color: C.white, tracking: 0.6 });
      doc.text('QTY', colX.qty, atY + 16, { size: 7.5, bold: true, color: C.white, align: 'right' });
      doc.text('PCS', colX.pcs, atY + 16, { size: 7.5, bold: true, color: C.white, align: 'right' });
      doc.text('RATE', colX.rate, atY + 16, { size: 7.5, bold: true, color: C.white, align: 'right' });
      doc.text('AMOUNT', colX.amt, atY + 16, { size: 7.5, bold: true, color: C.white, align: 'right' });
      return atY + 25;
    }

    rowY = tableHead(rowY);

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var pcsEach = pcsFn(it) || 1;
      var linePcs = (Number(it.qty) || 0) * pcsEach;

      if (i > 0 && i % MAX_ROWS === 0) {
        renderPageFooter(doc, s, pageNo, '…');
        doc.newPage();
        pageNo++;
        var hh = renderPageHeader(doc, s, false);
        doc.text('INVOICE ' + invoiceNo + ' (continued)', M, hh + 26, { size: 10, bold: true, color: C.brand });
        rowY = tableHead(hh + 40);
      }

      var idx = i % MAX_ROWS;
      if (idx % 2 === 1) doc.rect(M, rowY, CW, ROW_H, C.tint);
      doc.text(String(i + 1), colX.no, rowY + 16, { size: 8.5, color: C.inkSoft });
      doc.text(doc.fit(it.name || 'Item', 265, 9.5, true), colX.name, rowY + 16, { size: 9.5, bold: true, color: C.ink });
      doc.text(num(it.qty), colX.qty, rowY + 16, { size: 9.5, color: C.ink, align: 'right' });
      doc.text(pcsEach > 1 ? String(linePcs) : '-', colX.pcs, rowY + 16, { size: 9.5, bold: pcsEach > 1, color: pcsEach > 1 ? C.teal : C.inkSoft, align: 'right' });
      doc.text(money(it.price), colX.rate, rowY + 16, { size: 9.5, color: C.ink, align: 'right' });
      doc.text(money((Number(it.qty) || 0) * (Number(it.price) || 0)), colX.amt, rowY + 16, { size: 9.5, bold: true, color: C.ink, align: 'right' });
      if (idx === MAX_ROWS - 1 || i === items.length - 1) doc.line(M, rowY + ROW_H, PAGE_W - M, rowY + ROW_H, C.line, 0.8);
      rowY += ROW_H;
    }

    if (totalPcs > items.length) {
      rowY += 6;
      doc.text('Pieces counted as Qty x Pcs/unit  (e.g. 2pc Suit x 2 = 4 pcs)', M, rowY + 6, { size: 7.2, color: C.inkSoft });
      rowY += 10;
    }

    /* ---------- totals panel ---------- */
    var panelW = 262;
    var tx = PAGE_W - M - panelW;
    var tyy = rowY + 22;
    var leftX = M;

    doc.rect(tx, tyy - 14, panelW, 10, [1, 1, 1]);   /* anchor */
    function tRow(label, value, opt) {
      opt = opt || {};
      doc.text(label, tx + 4, tyy, { size: 9, color: opt.color || C.inkSoft });
      doc.text(value, PAGE_W - M - 4, tyy, { size: opt.big ? 11 : 9, bold: !!opt.bold, color: opt.color || C.ink, align: 'right' });
      tyy += opt.gap || 17;
    }
    doc.rect(tx, tyy - 16, panelW, 0.8, C.line);
    tRow('Subtotal', money(o.subtotal != null ? o.subtotal : items.reduce(function (a, b) { return a + (b.qty || 0) * (b.price || 0); }, 0)));
    if (Number(o.discount) > 0) tRow('Discount', '- ' + money(o.discount), { color: C.green });
    if (Number(o.tax) > 0) tRow('Tax', money(o.tax));
    if (Number(o.pickupDeliveryCharges) > 0) tRow('Pick Up & Delivery', money(o.pickupDeliveryCharges));

    tyy += 3;
    doc.rect(tx, tyy - 6, panelW, 30, C.brand, 8);
    doc.text('TOTAL', tx + 14, tyy + 13, { size: 10.5, bold: true, color: C.white, tracking: 1.1 });
    doc.text(money(o.total), PAGE_W - M - 14, tyy + 14, { size: 13.5, bold: true, color: C.white, align: 'right' });
    tyy += 42;

    tRow('Amount Paid', money(o.paid));
    doc.rect(tx, tyy - 11, panelW, 0.8, C.line);
    tRow('Balance Due', money(o.due), { bold: true, big: true, color: Number(o.due) > 0 ? C.red : C.green, gap: 22 });

    /* ---------- left side: due note + terms (totals panel se alag) ---------- */
    var noteW = Math.max(150, tx - M - 16);
    var ny = rowY + 22;
    var noteLine1 = Number(o.due) > 0 ? 'Payment pending' : 'Payment complete';
    var noteBody = Number(o.due) > 0
      ? money(o.due) + ' is due at the time of delivery. Please bring this invoice.'
      : 'Thank you! No balance is outstanding on this invoice.';
    var noteCols = Number(o.due) > 0
      ? { bg: C.amberBg, bar: C.amber, ink: [0.478, 0.298, 0.020] }
      : { bg: C.greenBg, bar: C.green, ink: [0.055, 0.400, 0.220] };
    var bodyLines = doc.wrap(noteBody, noteW - 26, 8, true).slice(0, 2);
    var nh = 22 + bodyLines.length * 11;
    doc.rect(leftX, ny, noteW, nh, noteCols.bg, 8);
    doc.rect(leftX, ny, 4, nh, noteCols.bar, 2);
    doc.text(noteLine1, leftX + 12, ny + 14, { size: 7.8, bold: true, color: noteCols.bar, tracking: 0.4 });
    for (var bi = 0; bi < bodyLines.length; bi++) {
      doc.text(bodyLines[bi], leftX + 12, ny + 25 + bi * 10.5, { size: 8, bold: true, color: noteCols.ink });
    }
    ny += nh + 12;

    if (s.invoiceTerms && s.invoiceShowTerms) {
      var tl = doc.wrap(s.invoiceTerms, noteW, 7.2, false).slice(0, 3);
      doc.text('TERMS & CONDITIONS', leftX, ny + 8, { size: 7.2, bold: true, color: C.inkSoft, tracking: 0.6 });
      for (var k = 0; k < tl.length; k++) {
        doc.text('- ' + tl[k], leftX, ny + 21 + k * 9.5, { size: 7.2, color: C.inkSoft });
      }
    }

    /* ---------- bottom brand banner (page ko bharta hai + kaam ki info) ---------- */
    var bannerH = 64;
    var bannerY = PAGE_H - 46 - bannerH - 14;
    var contentEnd = Math.max(ny + 8, tyy + 4);
    if (bannerY > contentEnd + 10) {
      doc.rect(M, bannerY, CW, bannerH, C.panel, 12);
      doc.strokeRect(M, bannerY, CW, bannerH, C.panelLine, 0.8, 12);
      /* chhoti brand stripe card ke ooper */
      var cols = STRIPE(), segW = CW / cols.length;
      for (var si = 0; si < cols.length; si++) doc.rect(M + si * segW, bannerY, segW + 0.4, 3, cols[si]);

      doc.text('NEED HELP WITH YOUR ORDER?', M + 18, bannerY + 22, { size: 7.2, bold: true, color: C.inkSoft, tracking: 0.9 });
      doc.text('Call / WhatsApp ' + (s.phone || ''), M + 18, bannerY + 40, { size: 12, bold: true, color: C.brand });
      doc.text('Quote your invoice number: ' + invoiceNo, M + 18, bannerY + 53, { size: 7.5, color: C.inkSoft });

      var rx2 = PAGE_W - M - 18;
      doc.text('Thank you for your business!', rx2, bannerY + 24, { size: 10, bold: true, color: C.brand, align: 'right' });
      doc.text(doc.fit(s.tagline || 'Laundry & Dry Cleaning', 210, 8, false), rx2, bannerY + 38, { size: 8, color: C.inkSoft, align: 'right' });
      doc.text('Keep this invoice for collection.', rx2, bannerY + 51, { size: 7.5, color: C.inkSoft, align: 'right' });
    }

    renderPageFooter(doc, s, pageNo, pageNo);

    var bytes = doc.toBytes();
    var blob = (typeof Blob !== 'undefined') ? new Blob([bytes], { type: 'application/pdf' }) : null;
    var filename = 'Invoice-' + String(invoiceNo).replace(/[^A-Za-z0-9-]/g, '') + '.pdf';
    return { bytes: bytes, blob: blob, filename: filename, totalPcs: totalPcs, pages: pageNo };
  }

  /* ---------- download helper ---------- */
  function download(order, customer, settings) {
    var out = build(order, customer, settings);
    try {
      var url = URL.createObjectURL(out.blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = out.filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
    } catch (e) {
      console.error('[InvoicePDF] download failed', e);
      throw e;
    }
    return out.filename;
  }

  function canShareFiles() {
    try {
      if (typeof navigator === 'undefined' || !navigator.canShare || !navigator.share) return false;
      var probe = new File([new Uint8Array([1])], 'x.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [probe] });
    } catch (e) { return false; }
  }

  /* ---------- Web Share (real attachment on mobile) ---------- */
  function share(order, customer, settings, text) {
    return ensureLogo(settings).catch(function () { return null; }).then(function () {
      var out = build(order, customer, settings);
      if (!canShareFiles()) return false;
      var file = new File([out.blob], out.filename, { type: 'application/pdf' });
      return navigator.share({
        files: [file],
        title: out.filename,
        text: text || ('Invoice ' + (order.invoiceNo ? 'INV-' + order.invoiceNo : '') + ' - ' + (settings.shopName || 'TOPMAN LAUNDRY'))
      }).then(function () { return true; }).catch(function () { return false; });
    });
  }

  window.InvoicePDF = {
    build: build,
    buildBlob: function (o, c, s) { return build(o, c, s).blob; },
    download: download,
    share: share,
    canShareFiles: canShareFiles,
    ensureLogo: ensureLogo,
    warmLogo: warmLogo,
    _colors: C,
    _logoReady: function () { return !!getLogo(); }
  };

})();
