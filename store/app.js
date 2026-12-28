/* مكتبة أونلاين — منطق المتجر (من غير أي مكتبات خارجية) */
(function () {
  'use strict';

  var KEY = {
    cart: 'mkt_cart_v1',
    orders: 'mkt_orders_v1',
    custom: 'mkt_custom_v1',
    edits: 'mkt_edits_v1',
    admin: 'mkt_admin_v1',
    promo: 'mkt_promo_v1'
  };

  function read(k, d) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  }
  function write(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { }
  }

  /* أقل سعر كاش يسمح بالتقسيط — غيّر الرقم ده بس */
  var MIN_INSTALL = 500;
  var MIN_DEPOSIT_PCT = 0.20;   /* أقل مقدم 20% من سعر الكاش */
  var MAX_DEPOSIT_PCT = 0.70;   /* أكبر مقدم 70% من سعر الكاش */
  var ADMIN_HASH = 'c83bb3635c61c57cc9f86a20d9b5f29bc42ce4e62cf210ff036f90d22c3bbf11';

  var FB = { ready: false, db: null, auth: null, error: '' };

  function initFirebase() {
    try {
      if (typeof firebase === 'undefined' || !firebase.initializeApp) { FB.error = 'مكتبة فايربيز مش محملة'; return; }
      if (!firebase.apps || !firebase.apps.length) {
        firebase.initializeApp({
          apiKey: 'AIzaSyCbkToRfjHJs9ZHloHkblWouQx81HzynPA',
          authDomain: 'samir-online-library.firebaseapp.com',
          projectId: 'samir-online-library',
          appId: '1:890604158095:web:9fc8601ba53c68e1af44fa'
        });
      }
      FB.db = firebase.firestore();
      FB.auth = firebase.auth();
      FB.ready = true;
    } catch (e) { FB.error = e.message || 'خطأ في التهيئة'; FB.ready = false; }
  }

  var DATA = null;
  var cart = read(KEY.cart, {});
  var promo = read(KEY.promo, null);
  var orders = read(KEY.orders, []);
  var view = document.getElementById('view');

  /* ============ أدوات ============ */
  function nf(n) {
    var v = Number(n) || 0;
    var frac = Math.round(v * 100) / 100 !== Math.round(v);
    return v.toLocaleString('en-US', { maximumFractionDigits: frac ? 2 : 0, minimumFractionDigits: 0 });
  }
  function egp(n) { return nf(n) + ' ج.م'; }

  /* ============ واتساب: بعت الطلب لسمير ============ */
  function waNumber() {
    var n = String((DATA && DATA.shop && DATA.shop.whatsapp) || '01019940041').replace(/[^0-9]/g, '');
    if (n.charAt(0) === '0') n = '20' + n.slice(1);
    return n;
  }

  function waOrderText(o) {
    var L = [];
    L.push('طلب جديد من المتجر — رقم ' + String(o.no));
    L.push('');
    (o.items || []).forEach(function (it) {
      var opt = [it.size, it.color].filter(Boolean).join(' · ');
      L.push('• ' + it.name + (opt ? ' (' + opt + ')' : '') + ' — ' + nf(it.q) + ' × ' + nf(it.cash) + ' ج.م');
    });
    L.push('');
    L.push('الإجمالي: ' + nf(o.total) + ' ج.م');
    if (o.payName) L.push('الدفع: ' + o.payName + (o.deposit ? ' — ' + o.deposit : ''));
    L.push('الاسم: ' + (o.name || ''));
    L.push('الموبايل: ' + (o.phone || ''));
    if (o.gov) L.push('المحافظة: ' + o.gov);
    if (o.addr) L.push('العنوان: ' + o.addr);
    if (o.notes) L.push('ملاحظات: ' + o.notes);
    return L.join('\n');
  }

  function waLink(o) {
    return 'https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(waOrderText(o));
  }

  function waBtnHTML(o, cls, label) {
    return '<a class="btn wa-send ' + (cls || 'btn-block') + '" href="' + waLink(o) + '" target="_blank" rel="noopener">' +
      ICON.whatsapp + ' ' + (label || 'ابعت الطلب على واتساب') + '</a>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var ICON = {
    book: '<svg viewBox="0 0 24 24"><path d="M5 4h5a3 3 0 0 1 2 1 3 3 0 0 1 2-1h5v15h-5a3 3 0 0 0-2 1 3 3 0 0 0-2-1H5z"/><path d="M12 5v15"/></svg>',
    plug: '<svg viewBox="0 0 24 24"><path d="M9 3v5M15 3v5"/><path d="M6 8h12v2a6 6 0 0 1-12 0z"/><path d="M12 16v5"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>',
    toy: '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="5"/><path d="M9 13.5 7 21l5-3 5 3-2-7.5"/></svg>',
    shirt: '<svg viewBox="0 0 24 24"><path d="M9 3 4 6l2 4 2-1v12h8V9l2 1 2-4-5-3a4 4 0 0 1-6 0z"/></svg>',
    truck: '<svg viewBox="0 0 24 24"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    cash: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v6M18 9v6"/></svg>',
    calc: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h.01M8 16h2M12 16h2M16 16h.01"/></svg>',
    cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.4a2 2 0 0 0 2-1.6L21 7H6"/><circle cx="9.5" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2 1a12 12 0 0 0 5 5l1-2 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 13 4 4L19 7"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M12 17V5M7 10l5-5 5 5"/><path d="M4 19h16"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M3 8l9-5 9 5v9l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v9"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 8h.01"/></svg>',
    tag: '<svg viewBox="0 0 24 24"><path d="M20.5 13.5 13 21l-9-9V4h8l8.5 8.5a1.4 1.4 0 0 1 0 1z"/><circle cx="8" cy="8" r="1.6"/></svg>',
    fridge: '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12"/><path d="M9 6v2M9 12.5v2.5"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2m0 1.67c2.2 0 4.27.86 5.83 2.42a8.2 8.2 0 0 1 2.41 5.82c0 4.54-3.7 8.24-8.25 8.24-1.5 0-2.97-.4-4.25-1.16l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.37c0-4.54 3.7-8.24 8.24-8.24m-3.53 4.4c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1s.9 2.43 1.03 2.6c.13.16 1.75 2.8 4.24 3.81 2.07.84 2.5.67 2.95.63.45-.04 1.45-.59 1.65-1.16.2-.57.2-1.06.14-1.16-.06-.1-.23-.16-.48-.29-.25-.12-1.45-.71-1.67-.79-.22-.08-.39-.12-.55.13-.16.25-.63.79-.77.95-.14.16-.28.18-.53.06-.25-.12-1.03-.38-1.96-1.21-.72-.65-1.21-1.45-1.35-1.7-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.16.04-.31-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.42-.55-.42z"/></svg>'
  };

  var ARW = '<svg class="arw" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';

  function toast(msg, isErr) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.className = 'toast'; }, 2600);
  }

  /* ============ البيانات ============ */
  function baseProducts() { return (DATA && DATA.products) || []; }

  function allProducts() {
    var edits = read(KEY.edits, {});
    var custom = read(KEY.custom, []);
    return baseProducts().map(function (p) {
      return edits[p.id] ? Object.assign({}, p, edits[p.id]) : p;
    }).concat(custom);
  }

  function liveProducts() {
    return allProducts().filter(function (p) { return Number(p.qty) > 0; });
  }

  function findP(id) {
    var list = allProducts();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }

  var VIRTUAL_CATS = {
    toys: { id: 'toys', name: 'أطفال وألعاب', icon: 'toy', subs: [] }
  };

  function catOf(id) {
    if (VIRTUAL_CATS[id]) return VIRTUAL_CATS[id];
    var cs = (DATA && DATA.categories) || [];
    for (var i = 0; i < cs.length; i++) { if (cs[i].id === id) return cs[i]; }
    return null;
  }

  function catName(id) { var c = catOf(id); return c ? c.name : 'منتجات'; }

  function canInstall(p) {
    return !!(p && p.install && p.months && Number(p.cash) >= MIN_INSTALL);
  }

  function depositLimits(p) {
    var cash = Number(p.cash) || 0;
    return { min: Math.round(cash * MIN_DEPOSIT_PCT), max: Math.round(cash * MAX_DEPOSIT_PCT) };
  }

  /* إجمالي التقسيط بيزيد مع عدد الشهور — وعند شهور المنتج الأصلية يساوي سعر التقسيط */
  function instTotal(p, months) {
    var base = Number(p.months) || 1;
    var cash = Number(p.cash) || 0;
    var inst = Number(p.install) || cash;
    return Math.round(cash + (inst - cash) * (Number(months) / base));
  }

  function instMonthly(p, months, deposit) {
    var total = instTotal(p, months);
    var rest = Math.max(0, total - Number(deposit || 0));
    return Math.round(rest / (Number(months) || 1));
  }

  function monthlyOf(p) {
    if (!p.install || !p.months) return 0;
    return Math.ceil(Number(p.install) / Number(p.months));
  }

  function isLow(p) { return Number(p.qty) <= Number(p.low || 3); }

  /* ============ السلة ============ */
  function variantKey(id, opts) {
    opts = opts || {};
    return [id, opts.size || '', opts.color || ''].join('|');
  }

  function parseKey(k) {
    var a = String(k).split('|');
    return { id: a[0], size: a[1] || '', color: a[2] || '' };
  }

  function cartItems() {
    var out = [];
    Object.keys(cart).forEach(function (k) {
      var v = parseKey(k);
      var p = findP(v.id);
      if (p && Number(p.qty) > 0) {
        out.push({
          key: k, p: p, size: v.size, color: v.color,
          q: Math.min(Number(cart[k]) || 1, Number(p.qty))
        });
      }
    });
    return out;
  }

  function cartQty() {
    return cartItems().reduce(function (s, it) { return s + it.q; }, 0);
  }

  function cartSubtotal() {
    return cartItems().reduce(function (s, it) { return s + Number(it.p.cash) * it.q; }, 0);
  }

  function saveCart() { write(KEY.cart, cart); syncBadge(); }

  function syncBadge() {
    var el = document.getElementById('cartCount');
    if (el) el.textContent = nf(cartQty());
  }

  function addToCart(id, qty, opts) {
    var p = findP(id);
    if (!p) return;
    var k = variantKey(id, opts);
    var q = Number(qty) || 1;
    var cur = Number(cart[k]) || 0;
    var max = Number(p.qty);
    if (cur + q > max) {
      cart[k] = max;
      saveCart();
      toast('الكمية المتاحة ' + nf(max) + ' بس');
      return;
    }
    cart[k] = cur + q;
    saveCart();
    toast('اتضاف للسلة: ' + p.name);
  }

  function setQty(k, q) {
    var v = parseKey(k);
    var p = findP(v.id);
    if (!p) return;
    q = Math.max(0, Math.min(Number(q), Number(p.qty)));
    if (q === 0) delete cart[k]; else cart[k] = q;
    saveCart();
  }

  function discountAmount(sub) {
    if (!promo) return 0;
    if (promo.type === 'percent') {
      var v = Math.round(sub * promo.value / 100);
      if (promo.max) v = Math.min(v, promo.max);
      return Math.min(v, sub);
    }
    return Math.min(promo.value, sub);
  }

  /* ============ الشحن ============ */
  function govZone(govName) {
    var gs = (DATA && DATA.governorates) || [];
    for (var i = 0; i < gs.length; i++) { if (gs[i].name === govName) return gs[i].zone; }
    return 0;
  }

  function shipFee(govName, carrierId) {
    var z = govZone(govName);
    if (!z || !carrierId) return 0;
    var t = (DATA.shipping || {})[String(z)] || {};
    return Number(t[carrierId]) || 0;
  }

  function carrierName(id) {
    var cs = (DATA && DATA.carriers) || [];
    for (var i = 0; i < cs.length; i++) { if (cs[i].id === id) return cs[i].name; }
    return '';
  }

  function hasHeavy() {
    return cartItems().some(function (it) { return !!it.p.heavy; });
  }

  function allHeavy() {
    var its = cartItems();
    return its.length > 0 && its.every(function (it) { return !!it.p.heavy; });
  }

  /* ============ واجهات مساعدة ============ */
  function setView(html) { view.innerHTML = html; }
  function setNav(key) {
    $$('.bottomnav a').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-nav') === key);
    });
  }

  function photoSrc(p) {
    if (p.image && String(p.image).indexOf('data:') === 0) return p.image;
    if (p.photo) return p.photo;
    if (p.image && /\.(jpe?g|png|webp|gif|avif)$/i.test(String(p.image))) return p.image;
    return '';
  }

  function thumbHTML(p, extra) {
    var c = catOf(p.cat);
    var ico = ICON[(c && c.icon) || 'box'] || ICON.box;
    var src = photoSrc(p);
    return '<span class="thw ' + (extra || '') + '">' +
      '<span class="ph ' + (extra || '') + '">' + ico + (src ? '' : '<em class="ph-note">الصورة هتتضاف قريب</em>') + '</span>' +
      (src ? '<img class="thi" src="' + src + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async" onerror="this.remove()">' : '') +
      '</span>';
  }

  function cardHTML(p) {
    var low = isLow(p) && !p.used;
    var badges = '';
    if (p.used) badges += '<span class="badge used">مستعمل</span>';
    if (low) badges += '<span class="badge low">آخر كمية</span>';
    var inst = '';
    if (canInstall(p)) {
      var m = monthlyOf(p);
      if (m) inst = '<a class="pcard-inst" href="#/p/' + p.id + '">أو ' + nf(m) + ' ج.م × ' + nf(p.months) + ' شهر</a>';
    }
    return '<article class="pcard">' +
      '<a class="pcard-media" href="#/p/' + p.id + '">' + badges + thumbHTML(p, 'ph-card') + '</a>' +
      '<div class="pcard-body">' +
      '<a class="pcard-name" href="#/p/' + p.id + '">' + esc(p.name) + '</a>' +
      '<div class="pcard-price"><b>' + nf(p.cash) + '</b><span>ج.م</span></div>' +
      inst +
      '<div class="pcard-acts"><button class="pcard-buy" data-add="' + p.id + '">' + ICON.plus + 'ضيف للسلة</button></div>' +
      '</div></article>';
  }

  function gridHTML(list) {
    return '<div class="grid">' + list.map(cardHTML).join('') + '</div>';
  }

  function hrowHTML(list) {
    return '<div class="hrow">' + list.map(cardHTML).join('') + '</div>';
  }

  function catTileHTML(c) {
    return '<a class="cat-tile" href="#/c/' + c.id + '">' +
      '<span class="cat-ico">' + (ICON[c.icon] || ICON.box) + '</span>' +
      '<span><b>' + esc(c.name) + '</b><small>' + nf(allProducts().filter(function (p) { return p.cat === c.id && p.qty > 0; }).length) + ' منتج</small></span>' +
      '</a>';
  }

  function soonHTML() {
    return '<div class="empty">' + ICON.box + '<b>القسم ده لسه فاضي</b><small>هيتضاف قريب إن شاء الله — تابعنا، بنضيف أصناف جديدة كل فترة.</small></div>';
  }

  function emptyHTML(title, sub, btnHref, btnText) {
    return '<div class="empty">' + ICON.box + '<b>' + esc(title) + '</b>' + esc(sub || '') +
      (btnHref ? '<div style="margin-top:12px"><a class="btn btn-navy btn-sm" href="' + btnHref + '">' + esc(btnText) + '</a></div>' : '') +
      '</div>';
  }

  /* ============ الرئيسية ============ */
  function homeCatsList() {
    return [
      { id: 'library', name: 'مكتبة' },
      { id: 'devices', name: 'أجهزة' },
      { id: 'clothes', name: 'ملابس' },
      { id: 'used', name: 'مستعمل' }
    ];
  }

  function homeListFor(cat) {
    var ps = liveProducts();
    if (!cat || cat === 'all') {
      var best = ps.filter(function (p) { return p.bestseller; });
      if (best.length < 6) {
        best = best.concat(ps.filter(function (p) { return !p.bestseller; }));
      }
      return best.slice(0, 12);
    }
    var list = catProducts(cat).filter(function (p) { return Number(p.qty) > 0; });
    return list.slice(0, 12);
  }

  function homePillsHTML(active) {
    var all = homeListFor('all').length;
    var pills = '<button type="button" class="pill' + (!active || active === 'all' ? ' on' : '') + '" data-hcat="all">الكل<i>' + nf(all) + '</i></button>';
    pills += homeCatsList().map(function (c) {
      var n = homeListFor(c.id).length;
      return '<button type="button" class="pill' + (active === c.id ? ' on' : '') + '" data-hcat="' + c.id + '">' + esc(c.name) +
        (n ? '<i>' + nf(n) + '</i>' : '') + '</button>';
    }).join('');
    return '<div class="pills" id="homePills">' + pills + '</div>';
  }

  function homeCatCard(c) {
    var ico = { library: 'book', devices: 'plug', clothes: 'shirt', used: 'tag' }[c.id] || 'box';
    var n = catProducts(c.id).filter(function (p) { return Number(p.qty) > 0; }).length;
    return '<a class="hcat2" href="#/c/' + c.id + '">' +
      '<span class="hcat2-ico">' + (ICON[ico] || ICON.box) + '</span>' +
      '<b>' + esc(c.name) + '</b>' +
      '<small>' + (n ? nf(n) + ' منتج' : 'قريبًا') + '</small>' +
      '<span class="hcat2-go">اتفرج<svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg></span></a>';
  }

  function heroBars() {
    var hs = [30, 42, 36, 52, 46, 60, 55, 72, 66, 80, 74, 88, 84, 96], out = '';
    for (var i = 0; i < hs.length; i++) {
      out += '<i class="' + (i % 2 ? 'n' : '') + '" style="--h:' + hs[i] + '%"></i>';
    }
    return out;
  }

  function featureChipsHTML() {
    var items = [
      ['توصيل لكل المحافظات', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.7"/><circle cx="17" cy="18" r="1.7"/></svg>'],
      ['أسعار واضحة', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.5 13 21l-9-9V4h8z"/><circle cx="8.5" cy="8.5" r="1.4"/></svg>'],
      ['استبدال 14 يوم', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4h-4"/></svg>'],
      ['دعم على واتساب', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8.5 8.5 0 0 1-12.6 7.5L4 21l1.6-4.3A8.5 8.5 0 1 1 21 12z"/></svg>']
    ];
    return '<div class="hero2-feat">' + items.map(function (it) {
      return '<span class="fchip">' + it[1] + '<em>' + esc(it[0]) + '</em></span>';
    }).join('') + '</div>';
  }

  function renderHome() {
    var ps = liveProducts();
    var best = ps.filter(function (p) { return p.bestseller; }).slice(0, 6);
    var tiles = [
      { id: 'library', name: 'مكتبة وأدوات', short: 'مكتبة', img: 'assets/photos/p01.jpg' },
      { id: 'electric', name: 'أجهزة كهربائية', short: 'كهربائية', img: 'assets/photos/p05.jpg' },
      { id: 'home', name: 'أجهزة منزلية', short: 'منزلية', img: 'assets/photos/p07.jpg' },
      { id: 'toys', name: 'أطفال وألعاب', short: 'أطفال', img: 'assets/photos/p12.jpg' },
      { id: 'clothes', name: 'ملابس', short: 'ملابس', img: 'assets/photos/p19.jpg' },
      { id: 'used', name: 'مستعمل', short: 'مستعمل', img: 'assets/photos/u01.jpg' }
    ];
    var html = '';

    html += '<section class="hhero">' +
      '<div class="hhero-txt">' +
      '<span class="hpill">تقسيط لحد 12 شهر</span>' +
      '<h1>جهّز بيتك من مكان واحد</h1>' +
      '<p>تلاجة · بوتاجاز · غسالة — كاش أو تقسيط، وتوصيل لكل المحافظات</p>' +
      '<a class="hhero-btn" href="#/c/devices">اتفرج على الأجهزة</a>' +
      '</div>' +
      '<img class="hhero-img" src="assets/photos/p07.jpg" alt="" loading="eager" decoding="async" onerror="this.style.display=\'none\'">' +
      '</section>';

    html += '<div class="hhead"><h2>الأقسام</h2><a href="#/cats">شوف الكل ›</a></div>' +
      '<section class="hcats">' + tiles.map(function (c) {
        var n = catProducts(c.id).length;
        return '<a class="hcat" href="#/c/' + c.id + '" title="' + esc(c.name) + ' — ' + nf(n) + ' منتج">' +
          '<img src="' + c.img + '" alt="' + esc(c.name) + '" loading="lazy" decoding="async" onerror="this.remove()">' +
          '<b>' + esc(c.short) + '</b></a>';
      }).join('') + '</section>';

    if (best.length) {
      html += '<div class="hhead"><h2>الأكثر مبيعاً</h2><a href="#/cats">شوف الكل ›</a></div>' + gridHTML(best);
    }

    html += '<a class="hused" href="#/c/used">' +
      '<img src="assets/photos/u01.jpg" alt="" loading="lazy" decoding="async" onerror="this.remove()">' +
      '<span class="hused-t"><b>مستعمل بحالة كويسة</b><span>أجهزة وأدوات مستعملة، كاش فقط، والكمية قطعة واحدة.</span></span>' +
      '<span class="hused-a">شوف</span></a>';

    html += '<section class="hfeats">' +
      '<div class="hfeat"><svg viewBox="0 0 24 24"><path d="M3 7h11v10H3z"/><path d="M14 10h4l3 3v4h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg><b>توصيل لكل مصر</b><span>أرامكس · بوسطة · البريد</span></div>' +
      '<div class="hfeat"><svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M2.5 10h19"/></svg><b>كاش أو تقسيط</b><span>لحد 12 شهر</span></div>' +
      '<div class="hfeat"><svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v6c0 4 3.2 7.6 7.5 9 4.3-1.4 7.5-5 7.5-9V6z"/><path d="m9 12 2 2 4-4"/></svg><b>ضمان مضمون</b><span>على كل جهاز</span></div>' +
      '</section>';

    setView(html);
    setNav('home');
  }

  /* ============ الأقسام ============ */
  function renderCats() {
    var shown = ['library', 'electric', 'home', 'toys', 'clothes', 'used'];
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / الأقسام</div>' +
      '<h1 class="page-title">أقسام المتجر</h1>' +
      '<p class="page-sub">ستة أقسام: مكتبة وأدوات، أجهزة كهربائية، أجهزة منزلية، أطفال وألعاب، ملابس، ومستعمل.</p>';
    shown.forEach(function (id) {
      var c = catOf(id);
      if (!c) return;
      var ps = catProducts(id);
      html += '<section class="sec"><div class="sec-head"><h2>' + esc(c.name) + '</h2>' +
        '<a href="#/c/' + id + '">' + (ps.length ? nf(ps.length) + ' منتج' : 'قريبًا إن شاء الله') + '</a></div>' +
        (ps.length ? gridHTML(ps) : soonHTML()) + '</section>';
    });
    setView(html);
    setNav('cats');
  }

  /* ============ قسم ============ */
  function isToyProduct(p) {
    return p.cat === 'toys' || p.sub === 'ألعاب وأطفال';
  }

  function catProducts(catId) {
    var ps = liveProducts();
    if (catId === 'devices') {
      return ps.filter(function (p) { return p.cat === 'electric' || p.cat === 'home'; });
    }
    if (catId === 'toys') {
      return ps.filter(isToyProduct);
    }
    return ps.filter(function (p) { return p.cat === catId; });
  }

  function renderCategory(catId, sub, sub2) {
    var c = catOf(catId);
    var isDevices = (catId === 'devices');
    if (!c && !isDevices) { renderNotFound(); return; }
    var title = isDevices ? 'أجهزة' : c.name;
    var ps = catProducts(catId);
    var subs = isDevices ? [] : (c.subs || []).filter(function (s) {
      return ps.some(function (p) { return p.sub === s; });
    });
    var subs2 = (!isDevices && c.subs2 && sub) ? (c.subs2[sub] || []) : [];
    if (sub) ps = ps.filter(function (p) { return p.sub === sub; });
    if (sub2) ps = ps.filter(function (p) { return p.sub2 === sub2; });

    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / <a href="#/cats">الأقسام</a> / ' + esc(title) + '</div>' +
      '<div class="lhead"><h1 class="page-title">' + esc(title) + '</h1>' + (ps.length ? '<span class="lcount">' + nf(ps.length) + ' منتج</span>' : '') + '</div>' +
      (catId === 'used' ? '<p class="lnote">مستعمل — كاش فقط، والكمية قطعة واحدة.</p>' : '');

    if (catId === 'used' && FB.auth && FB.auth.currentUser) {
      html += '<div class="admin-bar"><a class="btn btn-gold btn-sm" href="#/admin">' + ICON.plus + ' أضف حاجة مستعملة</a></div>';
    }

    if (subs.length) {
      html += '<div class="chips">' +
        '<a class="chip' + (!sub ? ' on' : '') + '" href="#/c/' + catId + '">الكل</a>' +
        subs.map(function (s) {
          return '<a class="chip' + (sub === s ? ' on' : '') + '" href="#/c/' + catId + '/' + encodeURIComponent(s) + '">' + esc(s) + '</a>';
        }).join('') + '</div>';
    }

    if (subs2.length) {
      html += '<div class="chips chips-sub">' +
        '<a class="chip' + (!sub2 ? ' on' : '') + '" href="#/c/' + catId + '/' + encodeURIComponent(sub) + '">كل ' + esc(sub) + '</a>' +
        subs2.map(function (s2) {
          return '<a class="chip' + (sub2 === s2 ? ' on' : '') + '" href="#/c/' + catId + '/' + encodeURIComponent(sub) + '/' + encodeURIComponent(s2) + '">' + esc(s2) + '</a>';
        }).join('') + '</div>';
    }

    var leaf = sub2 || sub;
    html += ps.length ? gridHTML(ps) : (leaf
      ? emptyHTML('لسه مفيش منتجات في «' + leaf + '»', 'هتتضاف قريب إن شاء الله. بص على باقي القسم دلوقتي.', '#/c/' + catId, 'كل ' + catName(catId))
      : soonHTML());
    setView(html);
    setNav('cats');
  }

  /* ============ البحث ============ */
  function renderSearch(q) {
    q = (q || '').trim();
    var ps = liveProducts();
    var norm = function (s) { return String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'); };
    var nq = norm(q);
    if (nq) {
      ps = ps.filter(function (p) {
        var hay = norm([p.name, p.brand, p.sub, p.sub2, catName(p.cat), p.desc, p.sku].join(' '));
        return hay.indexOf(nq) !== -1;
      });
    }
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / بحث</div>' +
      '<div class="lhead"><h1 class="page-title">نتيجة البحث</h1><span class="lcount">' + nf(ps.length) + ' منتج</span></div>' +
      '<p class="lnote">' + (q ? 'عن: «' + esc(q) + '»' : 'اكتب اسم المنتج في خانة البحث فوق.') + '</p>';
    html += ps.length ? gridHTML(ps) : emptyHTML('مفيش نتيجة للبحث', 'جرّب كلمة تانية زي «مكواة» أو «كشكول».', '#/cats', 'اتفرج على الأقسام');
    setView(html);
    setNav('');
  }

  function renderNotFound() {
    setView(emptyHTML('الصفحة مش موجودة', 'الرابط ده مش صح أو المنتج اتشال.', '#/', 'الرئيسية'));
    setNav('');
  }

  /* ============ صفحة المنتج ============ */
  function renderProduct(id, dep, months) {
    var p = findP(id);
    if (!p || Number(p.qty) <= 0) { renderNotFound(); return; }
    var c = catOf(p.cat);
    var low = isLow(p);
    var sizes = p.sizes || [], colors = p.colors || [];
    var rel = liveProducts().filter(function (x) { return x.cat === p.cat && x.id !== p.id; }).slice(0, 4);

    var tags = '';
    if (c) tags += '<span class="tag">' + esc(c.name) + '</span>';
    if (p.sub) tags += '<span class="tag">' + esc(p.sub) + '</span>';
    if (p.sku) tags += '<span class="tag">كود الصنف: ' + esc(p.sku) + '</span>';
    if (p.brand) tags += '<span class="tag">' + esc(p.brand) + '</span>';
    if (p.warranty) tags += '<span class="tag green">' + esc(p.warranty) + '</span>';
    if (p.used) tags += '<span class="tag used">مستعمل</span>';
    if (low) tags += '<span class="tag gold">آخر كمية</span>';

    var priceBlock = '<div class="price-box"><div class="row1"><span class="cash">' + nf(p.cash) + ' <span>ج.م</span></span>' +
      '<span class="tag">سعر الكاش</span></div>';
    if (canInstall(p)) {
      priceBlock += '<div class="inst">سعر التقسيط <b>' + nf(p.install) + ' ج.م</b> على ' + nf(p.months) + ' شهور</div>' +
        '<div class="month">القسط الشهري من ' + nf(monthlyOf(p)) + ' ج.م</div>';
    } else {
      priceBlock += '<div class="inst">المنتج ده كاش فقط</div>';
    }
    priceBlock += '<div class="stock"><span class="dot' + (low ? ' low' : '') + '"></span> متاح ' + nf(p.qty) + ' قطعة' +
      (p.weight ? ' · الوزن التقريبي ' + esc(p.weight) : '') + '</div></div>';

    var optsHTML = '';
    if (sizes.length) {
      optsHTML += '<div class="opt-block"><h4>المقاس</h4><div class="opt-row" data-opt="size">' +
        sizes.map(function (s, i) { return '<button class="opt' + (i === 0 ? ' on' : '') + '" data-val="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
        '</div></div>';
    }
    if (colors.length) {
      optsHTML += '<div class="opt-block"><h4>اللون</h4><div class="opt-row" data-opt="color">' +
        colors.map(function (s, i) { return '<button class="opt' + (i === 0 ? ' on' : '') + '" data-val="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
        '</div></div>';
    }

    var calcHTML = canInstall(p) ? calcBoxHTML(p, dep, months) : '';

    var specRows = '';
    if (p.brand) specRows += '<div><dt>الماركة</dt><dd>' + esc(p.brand) + '</dd></div>';
    if (p.warranty) specRows += '<div><dt>الضمان</dt><dd>' + esc(p.warranty) + '</dd></div>';
    if (p.weight) specRows += '<div><dt>الوزن التقريبي</dt><dd>' + esc(p.weight) + '</dd></div>';
    if (sizes.length) specRows += '<div><dt>المقاسات</dt><dd>' + sizes.map(esc).join(' · ') + '</dd></div>';
    if (colors.length) specRows += '<div><dt>الألوان</dt><dd>' + colors.map(esc).join(' · ') + '</dd></div>';
    (p.specs || []).forEach(function (s, i) { specRows += '<div><dt>مواصفة ' + nf(i + 1) + '</dt><dd>' + esc(s) + '</dd></div>'; });

    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / <a href="#/c/' + p.cat + '">' + esc(catName(p.cat)) + '</a> / ' + esc(p.name) + '</div>' +
      '<div class="pdp">' +
      '<div class="gal' + (photoSrc(p) ? '' : ' gal-empty') + '">' + thumbHTML(p, 'ph-lg') + '</div>' +
      '<div class="pdp-info">' +
      '<div class="pdp-head"><h1>' + esc(p.name) + '</h1><div class="pdp-meta">' + tags + '</div></div>' +
      priceBlock + optsHTML +
      '<div class="qty-row"><span class="lbl">الكمية</span>' +
      '<div class="stepper"><button data-pq="1" aria-label="أكتر">+</button><span id="pQty">1</span><button data-pq="-1" aria-label="أقل">−</button></div></div>' +
      '<div style="display:flex;gap:8px;margin-top:11px">' +
      '<button class="btn btn-gold btn-block" id="pAdd">' + ICON.cart + ' أضف للسلة</button>' +
      '<a class="btn btn-line" href="#/cart">السلة</a></div>' +
      calcHTML +
      '<div class="panel"><h3>تفاصيل المنتج</h3><p>' + esc(p.desc) + '</p></div>' +
      (specRows ? '<div class="panel"><h3>المواصفات</h3><div class="spec-list">' + specRows + '</div></div>' : '') +
      '<div class="panel"><h3>الشحن والاستبدال</h3><p>التوصيل من 3 إلى 10 أيام عمل حسب المحافظة، وسعر الشحن بيظهر عند إتمام الطلب.' +
      (p.heavy ? ' المنتج ده من الأجهزة الثقيلة وبيتوصّل محليًا بالاتفاق مع المكتبة.' : '') +
      ' الاستبدال أو الاسترجاع خلال 14 يوم بشرط الحالة والتغليف — <a href="#/policy" style="color:#8a6a0d;font-weight:700">اقرأ السياسة</a>.</p></div>' +
      '</div></div>' +
      (rel.length ? '<section class="sec"><div class="sec-head"><h2>منتجات مشابهة</h2></div>' + gridHTML(rel) + '</section>' : '');

    setView(html);
    setNav('');
    bindProduct(p);
  }

  function calcBoxHTML(p, preDep, preMonths) {
    var lim = depositLimits(p);
    var opts = [3, 6, 12].filter(function (m) { return m <= Number(p.months); });
    if (!opts.length) opts = [Number(p.months)];
    var mSel = preMonths && opts.indexOf(Number(preMonths)) >= 0 ? Number(preMonths) : opts[opts.length - 1];
    var dep = (preDep !== undefined && preDep !== '' && preDep !== null) ? Number(preDep) : lim.min;
    return '<div class="calc"><h3>' + ICON.calc + ' حاسبة التقسيط</h3>' +
      '<p class="hint">المقدم من ' + nf(lim.min) + ' إلى ' + nf(lim.max) + ' جنيه — يعني من 20% لـ 70% من سعر الكاش.</p>' +
      '<div class="calc-grid">' +
      '<div class="fld"><label>المقدم (ج.م)</label>' +
      '<input type="number" id="calcDown" min="' + lim.min + '" max="' + lim.max + '" step="10" value="' + dep + '">' +
      '<div class="err" id="calcErr">المقدم لازم يكون بين ' + nf(lim.min) + ' و' + nf(lim.max) + ' جنيه</div></div>' +
      '<div class="fld"><label>عدد الشهور</label><select id="calcMonths">' +
      opts.map(function (m) { return '<option value="' + m + '"' + (m === mSel ? ' selected' : '') + '>' + nf(m) + ' شهور</option>'; }).join('') +
      '</select></div></div>' +
      '<div class="calc-out"><div><small>القسط الشهري</small><b id="calcOut">—</b></div>' +
      '<div style="text-align:left"><small>إجمالي التقسيط</small><div id="calcTotal" style="font-weight:800;font-size:15px">—</div></div></div>' +
      '<p class="hint" style="margin-top:8px">إجمالي التقسيط بيزيد مع عدد الشهور. التقسيط بيتم في المكتبة بالبطاقة والضامن.</p></div>';
  }

  function bindCalc(p) {
    var dEl = $('#calcDown', view), mEl = $('#calcMonths', view);
    if (!dEl || !mEl) return;
    var oEl = $('#calcOut', view), tEl = $('#calcTotal', view), eEl = $('#calcErr', view);
    function calc() {
      var lim = depositLimits(p);
      var dep = Number(dEl.value);
      var m = Number(mEl.value) || 1;
      var bad = !(dep >= lim.min && dep <= lim.max);
      if (eEl) eEl.style.display = bad ? 'block' : 'none';
      if (bad) { oEl.textContent = '—'; tEl.textContent = '—'; return; }
      var total = instTotal(p, m);
      tEl.textContent = nf(total) + ' ج.م';
      oEl.textContent = nf(Math.round((total - dep) / m)) + ' ج.م';
    }
    dEl.addEventListener('input', calc);
    mEl.addEventListener('change', calc);
    calc();
  }

  function bindProduct(p) {
    var qty = 1;
    var chosen = { size: (p.sizes || [])[0] || '', color: (p.colors || [])[0] || '' };

    $$('.opt-row', view).forEach(function (row) {
      var key = row.getAttribute('data-opt');
      row.addEventListener('click', function (e) {
        var b = e.target.closest('.opt');
        if (!b) return;
        $$('.opt', row).forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        chosen[key] = b.getAttribute('data-val');
      });
    });

    var qtyEl = $('#pQty', view);
    $$('[data-pq]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        qty = Math.max(1, Math.min(Number(p.qty), qty + Number(b.getAttribute('data-pq'))));
        qtyEl.textContent = nf(qty);
      });
    });

    var addBtn = $('#pAdd', view);
    if (addBtn) addBtn.addEventListener('click', function () { addToCart(p.id, qty, chosen); });

    $$('.gal-thumb', view).forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.gal-thumb', view).forEach(function (x) { x.classList.remove('on'); });
        t.classList.add('on');
        var z = Number(t.getAttribute('data-zoom'));
        var img = $('#galMain', view);
        img.style.transform = 'scale(' + z + ')';
        img.style.transition = 'transform .25s ease';
      });
    });

    bindCalc(p);
  }

  /* ============ السلة ============ */
  function cartItemHTML(it) {
    var p = it.p;
    var opts = [it.size, it.color].filter(Boolean).join(' · ');
    return '<div class="citem">' +
      '<a class="citem-img" href="#/p/' + p.id + '">' + thumbHTML(p) + '</a>' +
      '<div class="citem-main">' +
      '<a href="#/p/' + p.id + '"><b>' + esc(p.name) + '</b></a>' +
      (opts ? '<div class="u">' + esc(opts) + '</div>' : '') +
      '<div class="u">' + nf(p.cash) + ' ج.م للقطعة</div>' +
      '<div class="citem-foot">' +
      '<div class="stepper sm"><button data-inc="' + esc(it.key) + '">+</button><span>' + nf(it.q) + '</span><button data-dec="' + esc(it.key) + '">−</button></div>' +
      '<div class="line">' + nf(p.cash * it.q) + ' <span>ج.م</span></div>' +
      '</div>' +
      '<div style="display:flex;justify-content:flex-start"><button class="del" data-del="' + esc(it.key) + '">' + ICON.trash + ' احذف</button></div>' +
      '</div></div>';
  }

  function renderCart() {
    var items = cartItems();
    if (!items.length) {
      setView('<div class="crumb"><a href="#/">الرئيسية</a> / السلة</div>' +
        emptyHTML('السلة فاضية', 'ضيف منتجات من المتجر وارجع هنا تكمل الطلب.', '#/cats', 'اتفرج على المنتجات'));
      setNav('cart');
      return;
    }
    var sub = cartSubtotal();
    var disc = discountAmount(sub);
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / السلة</div>' +
      '<h1 class="page-title">سلة الطلب</h1>' +
      '<p class="page-sub">' + nf(cartQty()) + ' قطعة في السلة — راجع الكميات وبعدين كمّل بياناتك.</p>' +
      '<div class="cart-wrap"><div>' + items.map(cartItemHTML).join('') + '</div>' +
      '<div class="sum"><h3>ملخص الطلب</h3>' +
      '<div class="r"><span>عدد القطع</span><b>' + nf(cartQty()) + '</b></div>' +
      '<div class="r"><span>إجمالي المنتجات</span><b>' + nf(sub) + ' ج.م</b></div>' +
      (disc ? '<div class="r disc"><span>خصم' + (promo ? ' (' + esc(promo.code) + ')' : '') + '</span><b>− ' + nf(disc) + ' ج.م</b></div>' : '') +
      '<div class="r"><span>الشحن</span><b>بيتحسب في الخطوة الجاية</b></div>' +
      '<div class="r total"><span>الإجمالي</span><b>' + nf(sub - disc) + ' ج.م</b></div>' +
      '<p class="note">الشحن بيتحدد حسب المحافظة وشركة الشحن اللي تختارها.</p>' +
      '<div class="promo-row"><input id="promoIn" placeholder="كود الخصم" value="' + (promo ? esc(promo.code) : '') + '">' +
      '<button id="promoBtn">تطبيق</button></div>' +
      (promo ? '<button class="del" id="promoOff" style="margin-top:6px">' + ICON.trash + ' شيل الكود</button>' : '') +
      '<a class="btn btn-gold btn-block" style="margin-top:11px" href="#/checkout">كمّل الطلب ' + ICON.check + '</a>' +
      '</div></div>';
    setView(html);
    setNav('cart');

    $$('[data-inc]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-inc');
        var it = cartItems().filter(function (x) { return x.key === k; })[0];
        if (!it) return;
        setQty(k, it.q + 1);
        renderCart();
      });
    });
    $$('[data-dec]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-dec');
        var it = cartItems().filter(function (x) { return x.key === k; })[0];
        if (!it) return;
        setQty(k, it.q - 1);
        renderCart();
      });
    });
    $$('[data-del]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        setQty(b.getAttribute('data-del'), 0);
        renderCart();
        toast('اتشال من السلة');
      });
    });
    var pb = $('#promoBtn', view);
    if (pb) pb.addEventListener('click', function () {
      var code = ($('#promoIn', view).value || '').trim();
      applyPromo(code);
    });
    var po = $('#promoOff', view);
    if (po) po.addEventListener('click', function () {
      promo = null; write(KEY.promo, null); renderCart(); toast('اتشال كود الخصم');
    });
  }

  function applyPromo(code) {
    var list = (DATA && DATA.promos) || [];
    var norm = function (s) { return String(s || '').replace(/\s/g, '').toLowerCase(); };
    var found = null;
    for (var i = 0; i < list.length; i++) { if (norm(list[i].code) === norm(code)) { found = list[i]; break; } }
    if (!found) { toast('الكود مش صحيح', true); return; }
    var sub = cartSubtotal();
    if (found.min && sub < found.min) { toast('الكود بيتطبق على طلبات فوق ' + nf(found.min) + ' ج.م', true); return; }
    promo = { code: found.code, type: found.type, value: found.value, max: found.max || 0, min: found.min || 0 };
    write(KEY.promo, promo);
    renderCart();
    toast('اتطبق كود ' + found.code);
  }

  /* ============ إتمام الطلب ============ */
  var co = {
    name: '', phone: '', gov: '', addr: '', notes: '',
    carrier: '', pay: 'cod', deposit: 'full', transfer: null
  };

  var STATUS = {
    new: { label: 'جديد', cls: 'new' },
    ok: { label: 'اتأكد', cls: 'ok' },
    ship: { label: 'اتشحن', cls: 'ship' },
    done: { label: 'وصل', cls: 'done' },
    cancel: { label: 'ملغي', cls: 'cancel' }
  };

  var PAY_NAMES = { cod: 'كاش عند الاستلام', vodafone: 'فودافون كاش', instapay: 'إنستاباي' };

  function depPercent() {
    if (co.pay === 'cod') return 100;
    var ds = (DATA && DATA.deposits) || [];
    for (var i = 0; i < ds.length; i++) { if (ds[i].id === co.deposit) return ds[i].percent; }
    return 100;
  }

  function coTotals() {
    var items = cartItems();
    var sub = cartSubtotal();
    var disc = discountAmount(sub);
    var base = sub - disc;
    var heavyAll = allHeavy();
    var fee = (co.gov && co.carrier && !heavyAll) ? shipFee(co.gov, co.carrier) : 0;
    var total = base + fee;
    var pct = depPercent();
    var depAmt = Math.round(total * pct / 100);
    var paidNow = (co.pay === 'cod') ? 0 : depAmt;
    var rest = total - paidNow;
    return { items: items, sub: sub, disc: disc, base: base, fee: fee, total: total, pct: pct, depAmt: depAmt, paidNow: paidNow, rest: rest, heavyAll: heavyAll, heavyAny: hasHeavy() };
  }

  function carrierOptionsHTML() {
    if (!co.gov) return '<div class="pay-note">اختار المحافظة الأول عشان يظهر سعر الشحن.</div>';
    if (allHeavy()) return '<div class="pay-note"><b>توصيل محلي بالاتفاق:</b> الطلب فيه أجهزة ثقيلة، فالتوصيل بيتم عن طريق المكتبة بالاتفاق معاك على الميعاد والتكلفة.</div>';
    var z = govZone(co.gov);
    var days = (DATA.delivery_days || {})[String(z)] || '5 إلى 10 أيام';
    var cs = (DATA && DATA.carriers) || [];
    return '<div class="opts">' + cs.map(function (c) {
      var f = shipFee(co.gov, c.id);
      return '<div class="opt-card' + (co.carrier === c.id ? ' on' : '') + '" data-carrier="' + c.id + '">' +
        '<span class="radio"></span><span class="txt"><b>' + esc(c.name) + '</b><small>التوصيل ' + esc(days) + '</small></span>' +
        '<span class="amt">' + nf(f) + ' ج.م</span></div>';
    }).join('') + '</div>' +
      '<div class="pay-note">سعر الشحن لمحافظة <b>' + esc(co.gov) + '</b> — التوصيل من ' + esc(days) + ' عمل.</div>';
  }

  function summaryHTML() {
    var t = coTotals();
    var rows = '';
    rows += '<div class="r"><span>عدد القطع</span><b>' + nf(cartQty()) + '</b></div>';
    rows += '<div class="r"><span>إجمالي المنتجات</span><b>' + nf(t.sub) + ' ج.م</b></div>';
    if (t.disc) rows += '<div class="r disc"><span>خصم' + (promo ? ' (' + esc(promo.code) + ')' : '') + '</span><b>− ' + nf(t.disc) + ' ج.م</b></div>';
    if (t.heavyAll) {
      rows += '<div class="r"><span>الشحن</span><b>توصيل محلي بالاتفاق</b></div>';
    } else {
      rows += '<div class="r"><span>الشحن' + (co.carrier ? ' (' + esc(carrierName(co.carrier)) + ')' : '') + '</span><b>' +
        (co.carrier && co.gov ? nf(t.fee) + ' ج.م' : 'لسه مش متحدد') + '</b></div>';
    }
    rows += '<div class="r total"><span>الإجمالي</span><b>' + nf(t.total) + ' ج.م</b></div>';
    if (co.pay === 'cod') {
      rows += '<div class="r"><span>المطلوب دفعه دلوقتي</span><b>0 ج.م</b></div>' +
        '<div class="r"><span>المطلوب عند الاستلام</span><b>' + nf(t.total) + ' ج.م</b></div>';
    } else {
      rows += '<div class="r"><span>المطلوب دفعه دلوقتي (' + (t.pct < 100 ? 'عربون ' + nf(t.pct) + '%' : 'دفع كامل') + ')</span><b>' + nf(t.paidNow) + ' ج.م</b></div>' +
        '<div class="r"><span>الباقي عند الاستلام</span><b>' + nf(t.rest) + ' ج.م</b></div>';
    }
    if (t.heavyAny && !t.heavyAll) {
      rows += '<p class="note">في أجهزة ثقيلة في الطلب — توصيلها بيتم محليًا بالاتفاق، وتكلفة توصيلها مش داخلة في الإجمالي.</p>';
    }
    rows += '<p class="note">الإجمالي = المنتجات + الشحن − الخصم. الشحن بيتحسب حسب المحافظة وشركة الشحن.</p>';
    return rows;
  }

  function renderCheckout() {
    var items = cartItems();
    if (!items.length) {
      setView(emptyHTML('السلة فاضية', 'ضيف منتجات الأول وبعدين كمّل الطلب.', '#/cats', 'اتفرج على المنتجات'));
      setNav('cart');
      return;
    }
    if (!co.gov) { co.gov = ''; co.carrier = ''; }
    var govs = (DATA.governorates || []);
    var ds = (DATA.deposits || []);
    var acc = DATA.payment_accounts || {};

    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / <a href="#/cart">السلة</a> / إتمام الطلب</div>' +
      '<h1 class="page-title">إتمام الطلب</h1>' +
      '<p class="page-sub">اكتب بياناتك، اختار الشحن وطريقة الدفع، وراجع الإجمالي قبل التأكيد.</p>' +
      '<div class="checkout-grid"><div>' +

      '<div class="form-card"><h3>' + ICON.user + ' بيانات المستلم</h3>' +
      '<p class="fc-hint">الاسم ورقم الموبايل والعنوان بالتفصيل عشان المندوب يوصل بسهولة.</p>' +
      '<div class="fgrid">' +
      '<div class="fld" id="fName"><label>الاسم بالكامل</label><input id="coName" value="' + esc(co.name) + '" placeholder="مثال: أحمد محمد" autocomplete="name"><div class="err">اكتب الاسم بالكامل</div></div>' +
      '<div class="fld" id="fPhone"><label>رقم الموبايل</label><input id="coPhone" value="' + esc(co.phone) + '" placeholder="01xxxxxxxxx" inputmode="numeric" autocomplete="tel"><div class="err">اكتب رقم موبايل مصري صحيح (11 رقم)</div></div>' +
      '<div class="fld" id="fGov"><label>المحافظة</label><select id="coGov"><option value="">اختار المحافظة</option>' +
      govs.map(function (g) { return '<option value="' + esc(g.name) + '"' + (co.gov === g.name ? ' selected' : '') + '>' + esc(g.name) + '</option>'; }).join('') +
      '</select><div class="err">اختار المحافظة</div></div>' +
      '<div class="fld" id="fAddr"><label>العنوان بالتفصيل</label><textarea id="coAddr" placeholder="القرية أو الشارع، علامة مميزة، رقم العمارة أو الدور">' + esc(co.addr) + '</textarea><div class="err">اكتب العنوان بالتفصيل</div></div>' +
      '<div class="fld"><label>ملاحظات للطلب (اختياري)</label><input id="coNotes" value="' + esc(co.notes) + '" placeholder="وقت مناسب للتوصيل، أو أي ملاحظة"></div>' +
      '</div></div>' +

      '<div class="form-card" style="margin-top:12px"><h3>' + ICON.truck + ' الشحن</h3>' +
      '<p class="fc-hint">سعر الشحن حسب المحافظة وشركة الشحن. الأجهزة الثقيلة بتتوصّل محليًا بالاتفاق.</p>' +
      '<div id="carrierBox">' + carrierOptionsHTML() + '</div></div>' +

      '<div class="form-card" style="margin-top:12px"><h3>' + ICON.cash + ' الدفع</h3>' +
      '<p class="fc-hint">اختار طريقة الدفع، ولو تحويل ارفع صورة التحويل بعد ما تحوّل.</p>' +
      '<div class="opts" id="payBox">' +
      '<div class="opt-card' + (co.pay === 'cod' ? ' on' : '') + '" data-pay="cod"><span class="radio"></span><span class="txt"><b>كاش عند الاستلام</b><small>تدفع للمندوب لما الطلب يوصل</small></span></div>' +
      '<div class="opt-card' + (co.pay === 'vodafone' ? ' on' : '') + '" data-pay="vodafone"><span class="radio"></span><span class="txt"><b>فودافون كاش</b><small>تحويل على ' + esc(acc.vodafone || '') + '</small></span></div>' +
      '<div class="opt-card' + (co.pay === 'instapay' ? ' on' : '') + '" data-pay="instapay"><span class="radio"></span><span class="txt"><b>إنستاباي</b><small>تحويل على ' + esc(acc.instapay || '') + '</small></span></div>' +
      '</div>' +
      '<div id="depositBox" style="margin-top:12px">' + depositHTML(ds) + '</div>' +
      '<div id="transferBox">' + transferHTML() + '</div>' +
      '</div>' +

      '</div><div class="checkout-side"><div class="sum"><h3>ملخص الطلب</h3><div id="coSummary">' + summaryHTML() + '</div>' +
      '<button class="btn btn-gold btn-block" id="placeBtn" style="margin-top:11px">' + ICON.check + ' تأكيد الطلب</button>' +
      '<p class="note">بالضغط على «تأكيد الطلب» بتوافق على سياسة الاستبدال والاسترجاع.</p></div>' +
      '<div class="panel"><h3>بيانات المكتبة</h3><p>' + esc(DATA.shop.address) + '<br>' + esc(DATA.shop.hours) + '<br>واتساب: ' + esc(DATA.shop.whatsapp) + '</p></div>' +
      '</div></div>';

    setView(html);
    setNav('cart');
    bindCheckout();
  }

  function depositHTML(ds) {
    if (co.pay === 'cod') {
      return '<div class="pay-note">الدفع كامل عند الاستلام. لو عايز تحجز الطلب بعربون، اختار <b>فودافون كاش</b> أو <b>إنستاباي</b>.</div>';
    }
    return '<h4 style="font-size:12px;font-weight:800;margin-bottom:7px;color:var(--navy2)">طريقة السداد</h4>' +
      '<div class="opts">' + ds.map(function (d) {
        var isFull = d.percent >= 100;
        return '<div class="opt-card' + (co.deposit === d.id ? ' on' : '') + '" data-dep="' + d.id + '">' +
          '<span class="radio"></span><span class="txt"><b>' + esc(d.name) + '</b><small>' +
          (isFull ? 'تدفع الإجمالي كله دلوقتي' : 'تدفع ' + nf(d.percent) + '% دلوقتي والباقي عند الاستلام') +
          '</small></span></div>';
      }).join('') + '</div>';
  }

  function transferHTML() {
    if (co.pay === 'cod') return '';
    var acc = DATA.payment_accounts || {};
    var to = co.pay === 'vodafone' ? acc.vodafone : acc.instapay;
    var t = coTotals();
    return '<div class="pay-note">حوّل <b>' + nf(t.paidNow) + ' ج.م</b> على ' +
      (co.pay === 'vodafone' ? 'فودافون كاش' : 'إنستاباي') + ': <b>' + esc(to) + '</b><br>' +
      'وبعدها ارفع صورة التحويل هنا عشان نأكد الطلب.</div>' +
      '<div class="upload"><label class="up-btn" for="trFile">' + ICON.up + ' ارفع صورة التحويل</label>' +
      '<input type="file" id="trFile" accept="image/*">' +
      '<small>صورة أو سكرين شوت من تطبيق المحفظة</small>' +
      '<div class="up-prev" id="trPrev"' + (co.transfer ? ' style="display:flex"' : '') + '>' +
      '<img id="trImg" src="' + (co.transfer ? co.transfer.data : '') + '" alt="صورة التحويل">' +
      '<span id="trName">' + (co.transfer ? 'تم رفع صورة التحويل' : '') + '</span></div></div>';
  }

  function bindCheckout() {
    var nameEl = $('#coName', view), phoneEl = $('#coPhone', view), govEl = $('#coGov', view),
      addrEl = $('#coAddr', view), notesEl = $('#coNotes', view);

    function refreshSummary() { var s = $('#coSummary', view); if (s) s.innerHTML = summaryHTML(); }

    nameEl.addEventListener('input', function () { co.name = nameEl.value; });
    phoneEl.addEventListener('input', function () { co.phone = phoneEl.value; });
    addrEl.addEventListener('input', function () { co.addr = addrEl.value; });
    notesEl.addEventListener('input', function () { co.notes = notesEl.value; });

    govEl.addEventListener('change', function () {
      co.gov = govEl.value;
      co.carrier = '';
      $('#carrierBox', view).innerHTML = carrierOptionsHTML();
      bindCarriers();
      refreshSummary();
    });

    function bindCarriers() {
      $$('[data-carrier]', view).forEach(function (el) {
        el.addEventListener('click', function () {
          co.carrier = el.getAttribute('data-carrier');
          $$('[data-carrier]', view).forEach(function (x) { x.classList.remove('on'); });
          el.classList.add('on');
          refreshSummary();
        });
      });
    }
    bindCarriers();

    $$('[data-pay]', view).forEach(function (el) {
      el.addEventListener('click', function () {
        co.pay = el.getAttribute('data-pay');
        $$('[data-pay]', view).forEach(function (x) { x.classList.remove('on'); });
        el.classList.add('on');
        if (co.pay === 'cod') co.deposit = 'full';
        $('#depositBox', view).innerHTML = depositHTML(DATA.deposits || []);
        $('#transferBox', view).innerHTML = transferHTML();
        bindDeposits();
        bindTransfer();
        refreshSummary();
      });
    });

    function bindDeposits() {
      $$('[data-dep]', view).forEach(function (el) {
        el.addEventListener('click', function () {
          co.deposit = el.getAttribute('data-dep');
          $$('[data-dep]', view).forEach(function (x) { x.classList.remove('on'); });
          el.classList.add('on');
          $('#transferBox', view).innerHTML = transferHTML();
          bindTransfer();
          refreshSummary();
        });
      });
    }
    bindDeposits();

    function bindTransfer() {
      var f = $('#trFile', view);
      if (!f) return;
      f.addEventListener('change', function () {
        var file = f.files && f.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var img = new Image();
          img.onload = function () {
            var max = 900;
            var w = img.width, h = img.height;
            if (w > max) { h = Math.round(h * max / w); w = max; }
            var cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0, w, h);
            var data = cv.toDataURL('image/jpeg', 0.72);
            co.transfer = { name: file.name, data: data };
            var prev = $('#trPrev', view);
            if (prev) { prev.style.display = 'flex'; $('#trImg', view).src = data; $('#trName', view).textContent = 'تم رفع صورة التحويل'; }
            toast('اترفعت صورة التحويل');
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }
    bindTransfer();

    $('#placeBtn', view).addEventListener('click', placeOrder);
  }

  function markBad(id, bad) {
    var f = document.getElementById(id);
    if (f) f.classList.toggle('bad', !!bad);
  }

  function placeOrder() {
    var items = cartItems();
    if (!items.length) { toast('السلة فاضية', true); return; }

    var okName = co.name.trim().length >= 3;
    var okPhone = /^01[0125][0-9]{8}$/.test(co.phone.trim());
    var okGov = !!co.gov;
    var okAddr = co.addr.trim().length >= 10;
    var okCarrier = allHeavy() ? true : !!co.carrier;
    var okTransfer = co.pay === 'cod' ? true : !!co.transfer;

    markBad('fName', !okName);
    markBad('fPhone', !okPhone);
    markBad('fGov', !okGov);
    markBad('fAddr', !okAddr);

    if (!okName || !okPhone || !okGov || !okAddr) {
      toast('كمّل بيانات المستلم الأول', true);
      var firstBad = $('.fld.bad', view);
      if (firstBad) firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!okCarrier) {
      toast('اختار شركة الشحن', true);
      var cb = $('#carrierBox', view);
      if (cb) cb.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!okTransfer) {
      toast('ارفع صورة التحويل عشان نأكد الطلب', true);
      var tb = $('#transferBox', view);
      if (tb) tb.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    var t = coTotals();
    var no = 1001;
    orders.forEach(function (o) { if (Number(o.no) >= no) no = Number(o.no) + 1; });

    var order = {
      no: no,
      at: Date.now(),
      name: co.name.trim(),
      phone: co.phone.trim(),
      gov: co.gov,
      addr: co.addr.trim(),
      notes: co.notes.trim(),
      items: items.map(function (it) {
        return { id: it.p.id, name: it.p.name, image: it.p.image, size: it.size, color: it.color, q: it.q, cash: Number(it.p.cash) };
      }),
      sub: t.sub,
      disc: t.disc,
      promoCode: promo ? promo.code : '',
      fee: t.fee,
      feeLabel: t.heavyAll ? 'توصيل محلي بالاتفاق' : (co.carrier ? carrierName(co.carrier) : ''),
      total: t.total,
      pay: co.pay,
      payName: PAY_NAMES[co.pay] || '',
      deposit: co.pay === 'cod' ? 'دفع كامل عند الاستلام' : (t.pct >= 100 ? 'دفع كامل' : 'عربون ' + nf(t.pct) + '%'),
      paidNow: t.paidNow,
      rest: t.rest,
      transfer: co.transfer ? co.transfer.data : null,
      status: 'new',
      history: [{ s: 'new', at: Date.now() }]
    };

    var btn = $('#placeBtn', view);
    if (btn) { btn.disabled = true; btn.textContent = 'بيتم إرسال الطلب…'; }

    function finishLocally(sent) {
      orders.unshift(order);
      write(KEY.orders, orders);
      cart = {};
      promo = null;
      write(KEY.cart, cart);
      write(KEY.promo, null);
      co = { name: '', phone: '', gov: '', addr: '', notes: '', carrier: '', pay: 'cod', deposit: 'full', transfer: null };
      syncBadge();
      go(sent ? '#/confirm/' + order.no : '#/sendfail/' + order.no);
    }

    var doc = {
      number: order.no,
      created_at: (FB.ready && FB.db) ? firebase.firestore.FieldValue.serverTimestamp() : new Date(),
      name: order.name,
      phone: order.phone,
      address: order.addr,
      governorate: order.gov,
      notes: order.notes,
      items: order.items.map(function (it) {
        return { name: it.name, qty: it.q, price: it.cash, options: [it.size, it.color].filter(Boolean).join(' · ') };
      }),
      subtotal: order.sub,
      shipping: order.fee,
      total: order.total,
      payment: order.payName,
      deposit: order.deposit,
      status: 'new'
    };

    if (FB.ready && FB.db) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        finishLocally(false);
      }, 12000);
      FB.db.collection('store_orders').add(doc).then(function () {
        if (settled) return;
        settled = true; clearTimeout(timer);
        order.sent = true;
        finishLocally(true);
      }).catch(function () {
        if (settled) return;
        settled = true; clearTimeout(timer);
        finishLocally(false);
      });
    } else {
      finishLocally(false);
    }
  }

  /* ============ تأكيد الطلب والإيصال ============ */
  function findOrder(no) {
    var n = Number(no);
    for (var i = 0; i < orders.length; i++) { if (Number(orders[i].no) === n) return orders[i]; }
    return null;
  }

  function statusIndex(s) {
    var seq = ['new', 'ok', 'ship', 'done'];
    var i = seq.indexOf(s);
    return i < 0 ? 0 : i;
  }

  function receiptHTML(o, isConfirm) {
    var st = STATUS[o.status] || STATUS.new;
    var itemsHTML = o.items.map(function (it) {
      var opts = [it.size, it.color].filter(Boolean).join(' · ');
      var pp = findP(it.id) || { cat: '' };
      return '<div class="ritem">' + thumbHTML(pp, 'ph-sm') +
        '<div class="t">' + esc(it.name) + (opts ? '<small>' + esc(opts) + '</small>' : '') + '<small>الكمية: ' + nf(it.q) + '</small></div>' +
        '<div class="v">' + nf(it.cash * it.q) + ' ج.م</div></div>';
    }).join('');

    var steps = ['new', 'ok', 'ship', 'done'].map(function (s, i) {
      return '<div class="step' + (i <= statusIndex(o.status) ? ' on' : '') + '">' + STATUS[s].label + '</div>';
    }).join('');

    return '<div class="receipt">' +
      '<div class="receipt-head">' +
      (isConfirm ? '<div class="ok-ico">' + ICON.check + '</div><h2>تم تسجيل طلبك</h2><p>هنكلمك على الرقم اللي كتبته لتأكيد الطلب</p>' : '<h2>طلب رقم ' + String(o.no) + '</h2><p>حالة الطلب: ' + st.label + '</p>') +
      '<div class="order-no">رقم الطلب: ' + String(o.no) + '</div>' +
      '</div>' +
      '<div class="receipt-body">' +
      '<div class="rblock"><h4>' + ICON.truck + ' تتبع الطلب</h4><div class="steps">' + steps + '</div>' +
      '<div class="rline" style="margin-top:6px"><span>الحالة الحالية</span><b>' + st.label + '</b></div>' +
      '<div class="rline"><span>الميعاد المتوقع</span><b>' + esc((DATA.delivery_days || {})[String(govZone(o.gov))] || '5 إلى 10 أيام') + '</b></div></div>' +
      '<div class="rblock"><h4>' + ICON.box + ' المنتجات</h4>' + itemsHTML + '</div>' +
      '<div class="rblock"><h4>' + ICON.cash + ' الحساب</h4>' +
      '<div class="rline"><span>إجمالي المنتجات</span><b>' + nf(o.sub) + ' ج.م</b></div>' +
      (o.disc ? '<div class="rline"><span>خصم' + (o.promoCode ? ' (' + esc(o.promoCode) + ')' : '') + '</span><b>− ' + nf(o.disc) + ' ج.م</b></div>' : '') +
      '<div class="rline"><span>الشحن' + (o.feeLabel ? ' (' + esc(o.feeLabel) + ')' : '') + '</span><b>' + (o.fee ? nf(o.fee) + ' ج.م' : esc(o.feeLabel || '0 ج.م')) + '</b></div>' +
      '<div class="rtotal"><span>الإجمالي</span><b>' + nf(o.total) + ' ج.م</b></div>' +
      '<div class="rline" style="margin-top:6px"><span>طريقة الدفع</span><b>' + esc(o.payName) + ' — ' + esc(o.deposit) + '</b></div>' +
      '<div class="rline"><span>دفعت دلوقتي</span><b>' + nf(o.paidNow) + ' ج.م</b></div>' +
      '<div class="rline"><span>الباقي عند الاستلام</span><b>' + nf(o.rest) + ' ج.م</b></div></div>' +
      '<div class="rblock"><h4>' + ICON.user + ' بيانات التوصيل</h4>' +
      '<div class="rline"><span>الاسم</span><b>' + esc(o.name) + '</b></div>' +
      '<div class="rline"><span>الموبايل</span><b>' + esc(o.phone) + '</b></div>' +
      '<div class="rline"><span>المحافظة</span><b>' + esc(o.gov) + '</b></div>' +
      '<div class="rline"><span>العنوان</span><b>' + esc(o.addr) + '</b></div>' +
      (o.notes ? '<div class="rline"><span>ملاحظات</span><b>' + esc(o.notes) + '</b></div>' : '') +
      '</div>' +
      '<div class="rblock"><h4>' + ICON.info + ' الاستبدال والاسترجاع</h4>' +
      '<p style="font-size:11.5px;color:#334155;line-height:1.8">الاستبدال أو الاسترجاع خلال 14 يوم من الاستلام، بشرط إن المنتج بحالته الأصلية وبكامل تغليفه. <a href="#/policy" style="color:#8a6a0d;font-weight:700">تفاصيل السياسة</a></p></div>' +
      '<div class="rblock"><h4>' + ICON.pin + ' المكتبة</h4>' +
      '<p style="font-size:11.5px;color:#334155;line-height:1.8">' + esc(DATA.shop.name) + ' — ' + esc(DATA.shop.address) +
      '<br>' + esc(DATA.shop.hours) + '<br>واتساب: ' + esc(DATA.shop.whatsapp) + '</p></div>' +
      '</div></div>';
  }

  function renderConfirm(no) {
    var o = findOrder(no);
    if (!o) {
      setView(emptyHTML('الطلب مش موجود', 'تأكد من رقم الطلب أو ابحث عنه في صفحة تتبع الطلب.', '#/track', 'تتبع طلب'));
      setNav('orders');
      return;
    }
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / تأكيد الطلب</div>' +
      '<div style="max-width:640px;margin:0 auto">' +
      '<div class="wa-card no-print" style="margin-top:0;margin-bottom:12px">' +
      '<div class="wa-card-t"><b>ابعت الطلب لسمير على واتساب</b>' +
      '<span>دوس الزرار الأخضر — الرسالة جاهزة فيها رقم الطلب والأصناف والإجمالي والعنوان، مش محتاج تكتب حاجة.</span></div>' +
      waBtnHTML(o) +
      '</div>' +
      receiptHTML(o, true) +
      '<div class="no-print" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
      '<button class="btn btn-line btn-sm" onclick="window.print()">' + ICON.print + ' اطبع الإيصال</button>' +
      '<a class="btn btn-line btn-sm" href="#/track/' + o.no + '">' + ICON.truck + ' تتبع الطلب</a>' +
      '<a class="btn btn-navy btn-sm" href="#/cats">' + ICON.cart + ' كمّل تسوق</a>' +
      '</div>' +
      '<p class="page-sub" style="margin-top:10px;text-align:center">احفظ رقم الطلب <b>' + String(o.no) + '</b> عشان تتابع بيه.</p>' +
      '</div>';
    setView(html);
    setNav('orders');
  }

  function renderSendFail(no) {
    var o = findOrder(no);
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / إرسال الطلب</div>' +
      '<div class="receipt" style="max-width:560px;margin:0 auto">' +
      '<div class="receipt-head" style="background:linear-gradient(150deg,#7f1d1d,#450a0a)">' +
      '<h2>الطلب ما اتبعتش</h2>' +
      '<p>حصلت مشكلة في الإرسال — طلبك محفوظ على جهازك بس، وسمير لسه مش شايفه.</p>' +
      (o ? '<div class="order-no">رقم الطلب عندك: ' + String(o.no) + '</div>' : '') +
      '</div><div class="receipt-body">' +
      '<div class="rblock"><h4>' + ICON.phone + ' كلّم المكتبة على طول</h4>' +
      '<p style="font-size:13px;line-height:1.9">ابعت الطلب على واتساب <b>' + esc(DATA.shop.whatsapp) + '</b> ' +
      'أو كلّمنا في مواعيد العمل: ' + esc(DATA.shop.hours) + '.</p></div>' +
      '<div class="rblock"><h4>' + ICON.info + ' إيه اللي حصل؟</h4>' +
      '<p style="font-size:12.5px;line-height:1.9">الإرسال للسيرفر ماحصلش (النت فصل أو الخدمة مش متاحة). ' +
      'بيانات طلبك محفوظة على الجهاز ده، وتقدر تعرضها من «طلباتي».</p></div>' +
      '</div></div>' +
      '<div style="display:flex;gap:8px;margin-top:12px;justify-content:center;flex-wrap:wrap">' +
      (o ? waBtnHTML(o, 'btn-sm') : '') +
      (o ? '<a class="btn btn-line btn-sm" href="#/track/' + o.no + '">' + ICON.truck + ' اعرض الطلب</a>' : '') +
      '<a class="btn btn-gold btn-sm" href="tel:' + esc(DATA.shop.whatsapp) + '">' + ICON.phone + ' اتصل بالمكتبة</a>' +
      '<a class="btn btn-navy btn-sm" href="#/cats">' + ICON.cart + ' ارجع للمتجر</a>' +
      '</div>';
    setView(html);
    setNav('orders');
  }

  /* ============ تتبع الطلب ============ */
  function renderTrack(no) {
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / تتبع طلب</div>' +
      '<h1 class="page-title">تتبع طلبك</h1>' +
      '<p class="page-sub">اكتب رقم الطلب اللي وصلك بعد التأكيد.</p>' +
      '<div class="form-card" style="max-width:520px;margin:0 auto"><div class="fgrid">' +
      '<div class="fld"><label>رقم الطلب</label><input id="trackNo" inputmode="numeric" placeholder="مثال: 1001" value="' + (no ? esc(no) : '') + '"></div>' +
      '<button class="btn btn-gold btn-block" id="trackBtn">' + ICON.search + ' اعرض الطلب</button>' +
      '</div></div>';
    var o = no ? findOrder(no) : null;
    if (no && o) {
      html += '<div style="max-width:640px;margin:14px auto 0">' + receiptHTML(o, false) + '</div>';
    } else if (no) {
      html += '<div style="max-width:520px;margin:14px auto 0">' + emptyHTML('مفيش طلب بالرقم ده', 'راجع رقم الطلب في رسالة التأكيد.', '#/orders', 'طلباتي') + '</div>';
    }
    setView(html);
    setNav('orders');
    var btn = $('#trackBtn', view);
    if (btn) btn.addEventListener('click', function () {
      var v = ($('#trackNo', view).value || '').trim();
      if (!v) { toast('اكتب رقم الطلب', true); return; }
      go('#/track/' + encodeURIComponent(v));
    });
  }

  /* ============ طلباتي (على الجهاز) ============ */
  function renderOrders() {
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / طلباتي</div>' +
      '<h1 class="page-title">طلباتي</h1>' +
      '<p class="page-sub">الطلبات اللي اتعملت من الجهاز ده.</p>';
    if (!orders.length) {
      html += emptyHTML('مفيش طلبات لسه', 'أول ما تعمل طلب هيظهر هنا مع حالته.', '#/cats', 'اتفرج على المنتجات');
    } else {
      html += '<div>' + orders.map(function (o) {
        var st = STATUS[o.status] || STATUS.new;
        return '<div class="ocard"><div class="ocard-head"><b>طلب رقم ' + String(o.no) + '</b>' +
          '<span class="st ' + st.cls + '">' + st.label + '</span></div>' +
          '<div class="meta">' + esc(o.items.map(function (i) { return i.name; }).join('، ')) + '</div>' +
          '<div class="meta">الإجمالي: <b>' + nf(o.total) + ' ج.م</b> · ' + esc(o.payName) + '</div>' +
          '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
          '<a class="btn btn-line btn-sm" href="#/track/' + o.no + '">تفاصيل وتتبع</a>' +
          waBtnHTML(o, 'btn-sm', 'ابعت على واتساب') +
          '</div></div>';
      }).join('') + '</div>';
    }
    setView(html);
    setNav('orders');
  }

  /* ============ الصفحات التعريفية ============ */
  function renderPolicy() {
    var p = (DATA && DATA.policy) || { title: 'الاستبدال والاسترجاع', items: [] };
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / ' + esc(p.title) + '</div>' +
      '<h1 class="page-title">' + esc(p.title) + '</h1>' +
      '<p class="page-sub">حقك عندنا محفوظ — الشروط دي بتحمي الطرفين.</p>' +
      '<div class="panel" style="max-width:720px"><div class="spec-list">' +
      p.items.map(function (t, i) {
        return '<div style="align-items:flex-start"><dt style="flex:0 0 26px;font-weight:800;color:var(--gold)">' + nf(i + 1) + '</dt>' +
          '<dd style="text-align:right;font-weight:600;color:#334155;line-height:1.85">' + esc(t) + '</dd></div>';
      }).join('') + '</div></div>' +
      '<div class="panel" style="max-width:720px"><h3>محتاج مساعدة؟</h3><p>كلّمنا على واتساب ' + esc(DATA.shop.whatsapp) + ' — ' + esc(DATA.shop.hours) + '.</p></div>';
    setView(html);
    setNav('');
  }

  function renderPage(key) {
    var html = '';
    if (key === 'shipping') {
      var z = { 1: 'القاهرة والجيزة والقليوبية', 2: 'الإسكندرية والدلتا والقناة والفيوم وبني سويف', 3: 'الصعيد ومطروح وسيناء والبحر الأحمر والوادي الجديد' };
      html = '<div class="crumb"><a href="#/">الرئيسية</a> / الشحن والتوصيل</div>' +
        '<h1 class="page-title">الشحن والتوصيل</h1>' +
        '<p class="page-sub">التوصيل لكل محافظات مصر عن طريق أرامكس أو بوسطة أو البريد المصري.</p>' +
        '<div class="panel" style="max-width:720px"><h3>أسعار الشحن</h3><div class="spec-list">' +
        [1, 2, 3].map(function (n) {
          var row = DATA.shipping[String(n)];
          return '<div style="align-items:flex-start"><dt style="flex:1;text-align:right">' + esc(z[n]) + '</dt>' +
            '<dd style="flex:0 0 auto">أرامكس ' + nf(row.aramex) + ' · بوسطة ' + nf(row.bosta) + ' · البريد ' + nf(row.post) + '</dd></div>';
        }).join('') + '</div>' +
        '<p style="margin-top:10px">مدة التوصيل: القاهرة والجيزة 3 إلى 5 أيام، الدلتا 4 إلى 7 أيام، الصعيد والمحافظات البعيدة 5 إلى 10 أيام.</p></div>' +
        '<div class="panel" style="max-width:720px"><h3>الأجهزة الثقيلة</h3><p>الثلاجات والغسالات والبوتاجازات بتتوصّل محليًا بالاتفاق مع المكتبة على الميعاد والتكلفة، ومش بتتشحن مع شركات الطرود.</p></div>';
    } else if (key === 'about') {
      html = '<div class="crumb"><a href="#/">الرئيسية</a> / عن المكتبة</div>' +
        '<h1 class="page-title">عن مكتبة أونلاين</h1>' +
        '<div class="panel" style="max-width:720px"><p>' + esc(DATA.shop.name) + ' — ' + esc(DATA.shop.tagline) + '.</p>' +
        '<p style="margin-top:8px">' + esc(DATA.shop.address) + '</p>' +
        '<p style="margin-top:8px">' + esc(DATA.shop.hours) + '</p>' +
        '<p style="margin-top:8px">واتساب: ' + esc(DATA.shop.whatsapp) + ' — الطباعة والتصوير: ' + esc(DATA.shop.printing_whatsapp) + '</p>' +
        '<p style="margin-top:8px">بنبيع أدوات مكتبية وأجهزة كهربائية ومنزلية وألعاب وملابس، كاش وتقسيط.</p></div>';
    } else {
      renderNotFound(); return;
    }
    setView(html);
    setNav('');
  }

  /* ============ لوحة الإدارة ============ */
  function sha256(str) {
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      });
    }
    /* بديل لو المتصفح مش بيدعم التشفير (لينك غير آمن) */
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return Promise.resolve('fnv-' + h.toString(16));
  }

  function adminOK() {
    try { return sessionStorage.getItem(KEY.admin) === '1'; } catch (e) { return false; }
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    var p2 = function (n) { return n < 10 ? '0' + n : '' + n; };
    return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' — ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  var adminTab = 'orders';
  var editing = null; /* {id, isNew} */

  var adminOrders = [];
  var adminLoading = false;
  var adminErr = '';

  function renderLogin() {
    setView('<div class="admin-login"><div class="form-card"><h3>' + ICON.shield + ' دخول الإدارة</h3>' +
      '<p class="fc-hint">بإيميل وباسورد نفس حساب تطبيق الأقساط.</p>' +
      '<div class="fgrid">' +
      '<div class="fld"><label>الإيميل</label><input id="admEmail" type="email" autocomplete="username" inputmode="email"></div>' +
      '<div class="fld"><label>الباسورد</label><input id="admPass" type="password" autocomplete="current-password">' +
      '<div class="err" id="admErr">الإيميل أو الباسورد غلط</div></div>' +
      '<button class="btn btn-navy btn-block" id="admBtn">دخول</button></div></div></div>');
    setNav('');
    var go = function () {
      var em = $('#admEmail', view).value.trim();
      var pw = $('#admPass', view).value;
      var btn = $('#admBtn', view);
      btn.disabled = true; btn.textContent = 'بيتم الدخول…';
      $('#admErr', view).style.display = 'none';
      FB.auth.signInWithEmailAndPassword(em, pw).catch(function () {
        btn.disabled = false; btn.textContent = 'دخول';
        $('#admErr', view).style.display = 'block';
      });
    };
    $('#admBtn', view).addEventListener('click', go);
    $('#admPass', view).addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  function loadOrders() {
    if (adminLoading) return;
    adminLoading = true; adminErr = '';
    FB.db.collection('store_orders').orderBy('created_at', 'desc').limit(50).get().then(function (snap) {
      adminOrders = [];
      snap.forEach(function (d) {
        var v = d.data() || {};
        v.id = d.id;
        adminOrders.push(v);
      });
      adminLoading = false;
      if (adminTab === 'orders') renderAdmin();
    }).catch(function (e) {
      adminLoading = false;
      adminErr = (e && e.code) ? e.code : 'مش قادر أقرأ الطلبات';
      if (adminTab === 'orders') renderAdmin();
    });
  }

  function ordersHTML() {
    var html = '';
    if (adminLoading) html += '<div class="panel"><p>بيتم تحميل الطلبات…</p></div>';
    if (adminErr) {
      html += '<div class="admin-note">مش قادر أقرأ الطلبات (' + esc(adminErr) + '). ' +
        'لو دي أول مرة، لازم صلاحيات فايربيز (rules) تسمح للمستخدم ده بقراءة وكتابة store_orders.</div>';
    }
    if (!adminOrders.length && !adminLoading && !adminErr) {
      html += emptyHTML('مفيش طلبات لسه', 'أول ما عميل يعمل طلب هيظهر هنا.', '#/', 'الرئيسية');
      return html;
    }
    var newCount = adminOrders.filter(function (o) { return (o.status || 'new') === 'new'; }).length;
    var sales = adminOrders.reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0);
    html += '<div class="ostat"><div><b>' + nf(adminOrders.length) + '</b><small>كل الطلبات</small></div>' +
      '<div><b>' + nf(newCount) + '</b><small>طلبات جديدة</small></div>' +
      '<div><b>' + nf(sales) + '</b><small>إجمالي المبيعات (ج.م)</small></div></div>';
    html += adminOrders.map(function (o) {
      var st = STATUS[o.status] || STATUS.new;
      var items = (o.items || []).map(function (it) {
        return esc(it.name || '') + ' × ' + nf(it.qty || it.q || 1);
      }).join('، ');
      var when = o.created_at && o.created_at.toDate ? fmtDate(o.created_at.toDate().getTime()) : '';
      return '<div class="ocard"><div class="ocard-head"><b>طلب رقم ' + esc(String(o.number || '')) +
        ' <span style="font-weight:600;color:#64748b;font-size:11px">' + esc(when) + '</span></b>' +
        '<span class="st ' + st.cls + '">' + st.label + '</span></div>' +
        '<div class="meta"><b>' + esc(o.name || '') + '</b> · ' + esc(o.phone || '') + '<br>' +
        esc(o.governorate || '') + ' — ' + esc(o.address || '') + '</div>' +
        '<div class="meta">' + items + '</div>' +
        '<div class="meta">الإجمالي: <b>' + nf(o.total || 0) + ' ج.م</b> · ' + esc(o.payment || '') +
        ' · ' + esc(o.deposit || '') + '</div>' +
        (o.notes ? '<div class="meta">ملاحظات: ' + esc(o.notes) + '</div>' : '') +
        '<select data-fost="' + esc(o.id) + '">' +
        ['new', 'ok', 'ship', 'done'].map(function (k) {
          return '<option value="' + k + '"' + ((o.status || 'new') === k ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
        }).join('') + '</select></div>';
    }).join('');
    return html;
  }

  function renderAdmin(tab) {
    if (tab) adminTab = tab;
    if (!FB.ready) {
      setView(emptyHTML('خدمة الطلبات مش متاحة', FB.error || 'مش قادر أوصل لفايربيز. اتأكد من النت.', '#/', 'الرئيسية'));
      setNav('');
      return;
    }
    if (!FB.auth.currentUser) { renderLogin(); return; }

    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / لوحة الطلبات</div>' +
      '<div class="admin-bar"><h1 class="page-title" style="margin:0;flex:1">لوحة الطلبات</h1>' +
      '<button class="btn btn-line btn-sm" id="admOut">خروج</button></div>' +
      '<div class="admin-tabs">' +
      '<button class="' + (adminTab === 'orders' ? 'on' : '') + '" data-tab="orders">الطلبات</button>' +
      '<button class="' + (adminTab === 'products' ? 'on' : '') + '" data-tab="products">المنتجات</button>' +
      '</div>';

    if (adminTab === 'orders') {
      html += ordersHTML();
    } else {
      html += '<div class="admin-note">المنتجات اللي تضيفها أو تعدلها هنا محفوظة على الجهاز ده بس.</div>';
      html += '<div class="admin-bar"><button class="btn btn-gold btn-sm" id="newProd">' + ICON.plus + ' إضافة منتج</button></div>';
      if (editing) html += productFormHTML();
      var list = allProducts();
      html += '<div style="margin-top:12px">' + list.map(function (p) {
        return '<div class="ocard"><div class="ocard-head"><b>' + esc(p.name) + '</b>' +
          '<span class="st ' + (Number(p.qty) > 0 ? 'ok' : 'cancel') + '">' + (Number(p.qty) > 0 ? 'متاح ' + nf(p.qty) : 'خلص') + '</span></div>' +
          '<div class="meta">' + esc(catName(p.cat)) + ' · كود ' + esc(p.sku || '—') + ' · كاش ' + nf(p.cash) + ' ج.م' +
          (p.install ? ' · تقسيط ' + nf(p.install) + ' ج.م' : '') + '</div>' +
          '<div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-line btn-sm" data-edit="' + esc(p.id) + '">تعديل</button>' +
          '<a class="btn btn-line btn-sm" href="#/p/' + p.id + '">عرض</a></div></div>';
      }).join('') + '</div>';
    }

    setView(html);
    setNav('');

    var out = $('#admOut', view);
    if (out) out.addEventListener('click', function () {
      FB.auth.signOut().then(function () { renderAdmin(); toast('خرجت من لوحة الطلبات'); });
    });

    $$('[data-tab]', view).forEach(function (b) {
      b.addEventListener('click', function () { editing = null; renderAdmin(b.getAttribute('data-tab')); });
    });

    $$('[data-fost]', view).forEach(function (sel) {
      sel.addEventListener('change', function () {
        var id = sel.getAttribute('data-fost');
        var v = sel.value;
        sel.disabled = true;
        FB.db.collection('store_orders').doc(id).update({ status: v }).then(function () {
          sel.disabled = false;
          for (var k = 0; k < adminOrders.length; k++) { if (adminOrders[k].id === id) adminOrders[k].status = v; }
          toast('اتغيرت الحالة لـ ' + STATUS[v].label);
        }).catch(function () {
          sel.disabled = false;
          toast('مش قادر أحفظ الحالة — صلاحيات فايربيز', true);
        });
      });
    });

    var np = $('#newProd', view);
    if (np) np.addEventListener('click', function () {
      editing = { id: 'c' + Date.now(), isNew: true };
      renderAdmin('products');
      var f = $('#pfName', view); if (f) f.focus();
    });

    $$('[data-edit]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        editing = { id: b.getAttribute('data-edit'), isNew: false };
        renderAdmin('products');
        var f = $('#pfName', view); if (f) f.focus();
      });
    });

    if (editing) bindProductForm();
    if (adminTab === 'orders' && !adminLoading && !adminErr && !adminOrders.length) loadOrders();
  }

  function productFormHTML() {
    var p = editing.isNew ? { cat: (DATA.categories[0] || {}).id, qty: 0, cash: 0, months: 0, sizes: [], colors: [], specs: [] } : findP(editing.id);
    if (!p) return '';
    return '<div class="form-card pform"><h3>' + ICON.box + ' ' + (editing.isNew ? 'منتج جديد' : 'تعديل: ' + esc(p.name)) + '</h3>' +
      '<p class="fc-hint">كل الحقول المهمة في مكان واحد. الصورة تتحول لصيغة خفيفة تلقائيًا.</p>' +
      '<div class="fgrid">' +
      '<div class="fld"><label>اسم المنتج</label><input id="pfName" value="' + esc(p.name || '') + '"></div>' +
      '<div class="fld"><label>كود الصنف</label><input id="pfSku" value="' + esc(p.sku || '') + '"></div>' +
      '<div class="fld"><label>القسم الرئيسي</label><select id="pfCat">' +
      (DATA.categories || []).map(function (c) { return '<option value="' + c.id + '"' + (p.cat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="fld"><label>القسم الفرعي</label><input id="pfSub" value="' + esc(p.sub || '') + '" placeholder="مثال: مكاوي"></div>' +
      '<div class="fld"><label>الماركة</label><input id="pfBrand" value="' + esc(p.brand || '') + '"></div>' +
      '<div class="fld"><label>الضمان</label><input id="pfWarranty" value="' + esc(p.warranty || '') + '" placeholder="مثال: ضمان سنة"></div>' +
      '<div class="fld"><label>الوزن التقريبي</label><input id="pfWeight" value="' + esc(p.weight || '') + '" placeholder="مثال: 1.2 كجم"></div>' +
      '<div class="fld"><label>الكمية المتاحة</label><input id="pfQty" type="number" min="0" value="' + nf(p.qty || 0) + '"></div>' +
      '<div class="fld"><label>سعر الكاش</label><input id="pfCash" type="number" min="0" value="' + nf(p.cash || 0) + '"></div>' +
      '<div class="fld"><label>سعر التقسيط</label><input id="pfInstall" type="number" min="0" value="' + (p.install || 0) + '"></div>' +
      '<div class="fld"><label>أقصى عدد شهور</label><input id="pfMonths" type="number" min="0" value="' + (p.months || 0) + '"></div>' +
      '<div class="fld"><label>المقاسات (بفاصلة)</label><input id="pfSizes" value="' + esc((p.sizes || []).join(', ')) + '"></div>' +
      '<div class="fld"><label>الألوان (بفاصلة)</label><input id="pfColors" value="' + esc((p.colors || []).join(', ')) + '"></div>' +
      '<div class="fld"><label>المواصفات (بفاصلة)</label><input id="pfSpecs" value="' + esc((p.specs || []).join(', ')) + '"></div>' +
      '<div class="fld"><label>الوصف (3 سطور)</label><textarea id="pfDesc">' + esc(p.desc || '') + '</textarea></div>' +
      '<div class="fld"><label>مستعمل؟</label><select id="pfUsed"><option value="0"' + (!p.used ? ' selected' : '') + '>لأ — جديد</option><option value="1"' + (p.used ? ' selected' : '') + '>أيوه — يتحط في قسم مستعمل</option></select></div>' +
      '<div class="fld"><label>جهاز ثقيل؟</label><select id="pfHeavy"><option value="0"' + (!p.heavy ? ' selected' : '') + '>لأ</option><option value="1"' + (p.heavy ? ' selected' : '') + '>أيوه — توصيل محلي بالاتفاق</option></select></div>' +
      '<div class="fld"><label>صورة المنتج</label><input id="pfImage" type="file" accept="image/*"><div class="err">مش اتحملت صورة</div></div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:11px">' +
      '<button class="btn btn-gold btn-sm" id="pfSave">' + ICON.check + ' حفظ المنتج</button>' +
      '<button class="btn btn-line btn-sm" id="pfCancel">إلغاء</button></div></div>';
  }

  function bindProductForm() {
    var imgData = null;
    var fileEl = $('#pfImage', view);
    if (fileEl) fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var im = new Image();
        im.onload = function () {
          var max = 700, w = im.width, h = im.height;
          if (w > max) { h = Math.round(h * max / w); w = max; }
          var cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(im, 0, 0, w, h);
          imgData = cv.toDataURL('image/jpeg', 0.7);
          toast('اتحملت الصورة');
        };
        im.src = r.result;
      };
      r.readAsDataURL(f);
    });

    $('#pfCancel', view).addEventListener('click', function () { editing = null; renderAdmin('products'); });

    $('#pfSave', view).addEventListener('click', function () {
      var val = function (id) { var el = $('#' + id, view); return el ? el.value : ''; };
      var name = val('pfName').trim();
      var cash = Number(val('pfCash')) || 0;
      var qty = Number(val('pfQty')) || 0;
      if (name.length < 3) { toast('اكتب اسم المنتج', true); return; }
      if (cash <= 0) { toast('اكتب سعر الكاش', true); return; }

      var list = function (v) { return String(v || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); };
      var old = editing.isNew ? null : findP(editing.id);
      var obj = {
        id: editing.id,
        name: name,
        sku: val('pfSku').trim(),
        cat: val('pfUsed') === '1' ? 'used' : val('pfCat'),
        used: val('pfUsed') === '1',
        sub: val('pfSub').trim(),
        brand: val('pfBrand').trim(),
        warranty: val('pfWarranty').trim(),
        weight: val('pfWeight').trim(),
        qty: qty,
        low: old ? old.low : 3,
        cash: cash,
        install: Number(val('pfInstall')) || null,
        months: Number(val('pfMonths')) || 0,
        heavy: val('pfHeavy') === '1',
        featured: old ? !!old.featured : false,
        bestseller: old ? !!old.bestseller : false,
        image: imgData || (old ? old.image : 'assets/placeholder.svg'),
        sizes: list(val('pfSizes')),
        colors: list(val('pfColors')),
        specs: list(val('pfSpecs')),
        desc: val('pfDesc').trim()
      };

      var custom = read(KEY.custom, []);
      var isCustom = custom.some(function (x) { return x.id === editing.id; });
      if (editing.isNew || isCustom) {
        var idx = custom.map(function (x) { return x.id; }).indexOf(editing.id);
        if (idx >= 0) custom[idx] = obj; else custom.push(obj);
        write(KEY.custom, custom);
      } else {
        var edits = read(KEY.edits, {});
        edits[editing.id] = obj;
        write(KEY.edits, edits);
      }
      editing = null;
      renderAdmin('products');
      toast('اتحفظ المنتج');
    });
  }

  /* ============ حاسبة التقسيط ============ */
  function renderCalc() {
    var ps = liveProducts().filter(function (p) { return canInstall(p); });
    if (!ps.length) {
      setView(emptyHTML('مفيش منتجات بتتقسيط دلوقتي', 'كل المنتجات المتاحة كاش.', '#/cats', 'اتفرج على المنتجات'));
      setNav('');
      return;
    }
    var html = '<div class="crumb"><a href="#/">الرئيسية</a> / حاسبة التقسيط</div>' +
      '<h1 class="page-title">حاسبة التقسيط</h1>' +
      '<p class="page-sub">اختار المنتج، حدد المقدم وعدد الشهور، والقسط الشهري يظهر على طول.</p>' +
      '<div class="calc-page"><div class="calc">' +
      '<div class="fld"><label>المنتج</label><select id="cProd">' +
      ps.map(function (p) {
        return '<option value="' + p.id + '">' + esc(p.name) + ' — تقسيط ' + nf(p.install) + ' ج.م</option>';
      }).join('') + '</select></div>' +
      '<p class="hint" id="cHint"></p>' +
      '<div class="calc-grid">' +
      '<div class="fld"><label>المقدم (ج.م)</label><input type="number" id="cDown" min="0" step="10"><div class="err" id="cErr">المقدم برة المدى المسموح</div></div>' +
      '<div class="fld"><label>عدد الشهور</label><select id="cMonths"></select></div></div>' +
      '<div class="calc-out"><div><small>القسط الشهري التقريبي</small><div class="calc-big" id="cOut">—</div></div>' +
      '<div style="text-align:left"><small>إجمالي التقسيط</small><div id="cPrice" style="font-weight:800;font-size:15px">—</div></div></div>' +
      '<p class="hint" style="margin-top:9px">إجمالي التقسيط بيزيد مع عدد الشهور، والتقسيط بيتم في المكتبة بالبطاقة والضامن.</p>' +
      '<a class="btn btn-gold btn-block" style="margin-top:11px" id="cGo" href="#/p/' + ps[0].id + '">روح لصفحة المنتج</a>' +
      '</div></div>';
    setView(html);
    setNav('');

    var prodEl = $('#cProd', view), downEl = $('#cDown', view), monthsEl = $('#cMonths', view),
      outEl = $('#cOut', view), priceEl = $('#cPrice', view), goEl = $('#cGo', view),
      hintEl = $('#cHint', view), errEl = $('#cErr', view);

    function curP() {
      var p = findP(prodEl.value);
      return p || ps[0];
    }

    function fillMonths() {
      var p = curP();
      var lim = depositLimits(p);
      var opts = [3, 6, 12].filter(function (m) { return m <= Number(p.months); });
      if (!opts.length) opts = [Number(p.months)];
      monthsEl.innerHTML = opts.map(function (m) { return '<option value="' + m + '">' + nf(m) + ' شهور</option>'; }).join('');
      downEl.min = lim.min;
      downEl.max = lim.max;
      downEl.value = lim.min;
      if (hintEl) hintEl.textContent = 'المقدم من ' + nf(lim.min) + ' إلى ' + nf(lim.max) + ' جنيه (20% لـ 70% من سعر الكاش)';
      calc();
    }

    function calc() {
      var p = curP();
      var lim = depositLimits(p);
      var dep = Number(downEl.value);
      var m = Number(monthsEl.value) || 1;
      var bad = !(dep >= lim.min && dep <= lim.max);
      if (errEl) errEl.style.display = bad ? 'block' : 'none';
      goEl.setAttribute('href', '#/p/' + p.id + '/' + (bad ? lim.min : dep) + '/' + m);
      if (bad) {
        outEl.textContent = '—';
        priceEl.textContent = '—';
        return;
      }
      var total = instTotal(p, m);
      priceEl.textContent = nf(total) + ' ج.م';
      outEl.textContent = egp(Math.round((total - dep) / m));
    }

    prodEl.addEventListener('change', fillMonths);
    downEl.addEventListener('input', calc);
    monthsEl.addEventListener('change', calc);
    fillMonths();
  }

  /* ============ الراوتر والتشغيل ============ */
  var HOME_HASH = '#/';

  function isHomeHash(h) {
    var s = String(h || '').replace(/^#/, '');
    return s === '' || s === '/' || s === '/home';
  }

  /* تنقل جوه المتجر: الخطوة كلها تتحسب مرة واحدة، والرجوع من الرئيسية يخرج من المتجر */
  function go(href) {
    if (!href) return;
    if (href.charAt(0) !== '#') { location.href = href; return; }
    if (isHomeHash(href)) {
      if (history.state && history.state.albPage) { history.back(); return; }
      if ((location.hash || '') !== HOME_HASH) history.replaceState({ albBase: true }, '', HOME_HASH);
      route();
      return;
    }
    if (history.state && history.state.albPage) history.replaceState({ albPage: true }, '', href);
    else history.pushState({ albPage: true }, '', href);
    route();
  }

  function route() {
    if (!DATA) return;
    var h = (location.hash || '#/').replace(/^#/, '');
    var parts = h.split('/').filter(function (x) { return x !== ''; });
    var head = parts[0] || '';
    var prev = route._last || '';
    switch (head) {
      case '': case 'home': renderHome(); break;
      case 'cats': renderCats(); break;
      case 'c': renderCategory(parts[1], parts[2] ? decodeURIComponent(parts[2]) : '', parts[3] ? decodeURIComponent(parts[3]) : ''); break;
      case 's': renderSearch(decodeURIComponent(parts[1] || '')); break;
      case 'p': renderProduct(parts[1], parts[2], parts[3]); break;
      case 'cart': renderCart(); break;
      case 'checkout': renderCheckout(); break;
      case 'confirm': renderConfirm(parts[1]); break;
      case 'sendfail': renderSendFail(parts[1]); break;
      case 'track': renderTrack(parts[1]); break;
      case 'orders': renderOrders(); break;
      case 'policy': renderPolicy(); break;
      case 'calc': renderCalc(); break;
      case 'page': renderPage(parts[1]); break;
      case 'admin': renderAdmin(); break;
      default: renderNotFound();
    }
    if (!history.state) history.replaceState({ albBase: true }, '', location.hash || HOME_HASH);
    route._last = head;
    if (!(head === 's' && prev === 's')) window.scrollTo(0, 0);
    syncBadge();
  }

  function bindGlobal() {
    /* أي لينك جوه المتجر يتحسب خطوة واحدة في الهيستوري */
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href^="#/"]') : null;
      if (!a) return;
      if (a.target || a.hasAttribute('download')) return;
      var href = a.getAttribute('href');
      if (!href || href.indexOf('#/') !== 0) return;
      e.preventDefault();
      go(href);
    }, true);

    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-add]');
      if (a) {
        addToCart(a.getAttribute('data-add'), 1, null);
        return;
      }
    });

    var form = document.getElementById('searchForm');
    var input = document.getElementById('searchInput');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = input.value.trim();
      go('#/s/' + encodeURIComponent(q));
    });
    var tmr = null;
    input.addEventListener('input', function () {
      clearTimeout(tmr);
      tmr = setTimeout(function () {
        var q = input.value.trim();
        if (!q) {
          if (location.hash.indexOf('#/s/') === 0) go(HOME_HASH);
          return;
        }
        var surl = '#/s/' + encodeURIComponent(q);
        if (history.state && history.state.albPage) history.replaceState({ albPage: true }, '', surl);
        else history.pushState({ albPage: true }, '', surl);
        renderSearch(q);
      }, 230);
    });

    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);
  }

  function boot() {
    initFirebase();
    if (FB.ready && FB.auth) {
      FB.auth.onAuthStateChanged(function () {
        if ((location.hash || '').indexOf('#/admin') === 0) renderAdmin();
      });
    }
    fetch('products.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (d) {
        DATA = d;
        bindGlobal();
        syncBadge();
        route();
      })
      .catch(function () {
        view.innerHTML = '<div class="empty" style="margin:20px 0"><b>المتجر مش قادر يحمّل بيانات المنتجات</b>' +
          'افتح المتجر من اللينك بتاعه على النت (مش من ملف على الجهاز) وهتشتغل كل حاجة.</div>';
      });
  }

  /* نشيل خلفية التحميل الكحلية بعد ما الصفحة تظهر */
  document.body.style.background = '';

  boot();

  /* نخفي شاشة البداية بعد ما الواجهة تظهر */
  setTimeout(function () { if (window.__hideSplash) window.__hideSplash(); }, 450);

  /* تحويل المتجر لتطبيق على شاشة الموبايل + تحديث تلقائي */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {

        /* أول تحميل: مفيش controller، فمفيش reload أول مرة */
        var hadController = !!navigator.serviceWorker.controller;

        /* لو الـcontroller اتغير بعد كده، الصفحة بتتحدث لوحدها مرة واحدة بس */
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (!hadController) { hadController = true; return; }
          if (sessionStorage.getItem('bagy_reloaded')) return;
          sessionStorage.setItem('bagy_reloaded', '1');
          location.reload();
        });

        /* لو فيه نسخة جديدة مستنية، شريط بدل ما نستنى */
        function watch(worker) {
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBar(worker);
            }
          });
        }
        watch(reg.installing);
        reg.addEventListener('updatefound', function () { watch(reg.installing); });

        setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') reg.update().catch(function () {});
        });

        function showUpdateBar(worker) {
          if (document.getElementById('updbar')) return;
          var bar = document.createElement('div');
          bar.id = 'updbar';
          bar.className = 'updbar';
          bar.innerHTML = '<span>في تحديث جديد للمتجر</span><button type="button">اضغط للتحديث</button>';
          bar.querySelector('button').addEventListener('click', function () {
            bar.querySelector('button').textContent = 'بنحدّث…';
            try { worker.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
            sessionStorage.removeItem('bagy_reloaded');
            setTimeout(function () { location.reload(); }, 1200);
          });
          document.body.appendChild(bar);
        }
      }).catch(function () { /* مفيش أوفلاين لو التسجيل فشل */ });
    });
  }
})();
