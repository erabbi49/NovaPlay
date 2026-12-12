/* NovaReel core: a tiny DOM helper, icons, saved data, the native bridge, toasts, sheets and page navigation.
   Everything else (cards.js, player.js, pages.js, app.js) hangs off the NR object made here. */
(function (G) {
  'use strict';
  var doc = G.document, NR = G.NR = {};

  /* ---------- DOM ---------- */
  NR.$ = function (s, r) { return (r || doc).querySelector(s); };
  NR.$$ = function (s, r) { return [].slice.call((r || doc).querySelectorAll(s)); };
  NR.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function addKid(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) addKid(el, c[i]); return; }
    el.appendChild(c.nodeType ? c : doc.createTextNode(String(c)));
  }
  /** h('div.a.b#id', {attr: value, onclick: fn, html: '<b>x</b>'}, child, [children], 'text') */
  var h = NR.h = function (tag, attrs) {
    var parts = String(tag).split(/(?=[.#])/), name = 'div', cl = [], id = '';
    for (var p = 0; p < parts.length; p++) {
      var c0 = parts[p].charAt(0);
      if (c0 === '.') cl.push(parts[p].slice(1));
      else if (c0 === '#') id = parts[p].slice(1);
      else if (parts[p]) name = parts[p];
    }
    var el = doc.createElement(name), start = 1;
    if (cl.length) el.className = cl.join(' ');
    if (id) el.id = id;
    if (attrs && typeof attrs === 'object' && !attrs.nodeType && !Array.isArray(attrs)) {
      start = 2;
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className += (el.className ? ' ' : '') + v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = start; i < arguments.length; i++) addKid(el, arguments[i]);
    return el;
  };
  NR.empty = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- icons (24x24, drawn with fill) ---------- */
  var IC = {
    search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
    home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    play: 'M8 5v14l11-7z',
    pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
    vol: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
    mute: 'M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
    fs: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
    fsx: 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
    download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
    share: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z',
    add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
    check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    chev: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
    chevl: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
    down: 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z',
    gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
    history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
    mark: 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z',
    markb: 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z',
    explore: 'M12 10.9c-.61 0-1.1.49-1.1 1.1s.49 1.1 1.1 1.1c.61 0 1.1-.49 1.1-1.1s-.49-1.1-1.1-1.1zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm2.19 12.19L6 18l3.81-8.19L18 6l-3.81 8.19z',
    lib: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z',
    info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
    open: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
    refresh: 'M17.65 6.35A7.96 7.96 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
    more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
    next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
    speed: 'M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z',
    pip: 'M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z',
    tag: 'M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z',
    person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
    tv: 'M21 6h-7.59l3.29-3.29L16 2l-4 4-4-4-.71.71L10.59 6H3a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 14H3V8h18v12zM9 10v8l7-4z',
    net: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z',
    copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
    shield: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z',
    list: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
    grid: 'M3 3v8h8V3H3zm6 6H5V5h4v4zm-6 4v8h8v-8H3zm6 6H5v-4h4v4zm4-16v8h8V3h-8zm6 6h-4V5h4v4zm-6 4v8h8v-8h-8zm6 6h-4v-4h4v4z',
    sort: 'M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z',
    trend: 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
    like: 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z',
    clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z',
    lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
    tune: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
    star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
    eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z'
  };
  NR.ic = function (name, cls) {
    return '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (IC[name] || '') + '"/></svg>';
  };
  NR.icons = IC;

  /* ---------- formatting ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  NR.fmtDur = function (s) {
    s = Math.max(0, Math.floor(+s || 0));
    var hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return hh ? hh + ':' + pad(m) + ':' + pad(x) : m + ':' + pad(x);
  };
  function dec1(x) { var r = Math.round(x * 10) / 10; return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)); }
  NR.fmtNum = function (n) {
    n = +n || 0;
    if (n >= 1e9) return dec1(n / 1e9) + 'B';
    if (n >= 1e7) return Math.round(n / 1e6) + 'M';
    if (n >= 1e6) return dec1(n / 1e6) + 'M';
    if (n >= 1e5) return Math.round(n / 1e3) + 'K';
    if (n >= 1e3) return dec1(n / 1e3) + 'K';
    return String(n);
  };
  NR.fmtViews = function (n) { return n ? NR.fmtNum(n) + ' views' : ''; };
  /** "2024-05-01" as "3 weeks ago"; text the site already phrased ("3 days ago") is kept as it is. */
  NR.ago = function (s) {
    s = String(s || '').trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) return s;
    var d = Date.UTC(+m[1], +m[2] - 1, +m[3]), days = Math.floor((Date.now() - d) / 864e5);
    if (isNaN(days) || days < 0) return s.slice(0, 10);
    if (days < 1) return 'today';
    if (days < 2) return 'yesterday';
    if (days < 7) return days + ' days ago';
    if (days < 30) { var w = Math.floor(days / 7); return w + (w > 1 ? ' weeks ago' : ' week ago'); }
    if (days < 365) { var mo = Math.floor(days / 30); return mo + (mo > 1 ? ' months ago' : ' month ago'); }
    var y = Math.floor(days / 365); return y + (y > 1 ? ' years ago' : ' year ago');
  };
  NR.initial = function (s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() : '?'; };
  NR.hue = function (s) { var x = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 360; return x; };

  /* ---------- the native bridge (all calls are safe when the app is opened in a plain browser) ---------- */
  var NN = G.NovaNative || null;
  var N = NR.N = {
    ok: !!NN,
    call: function (fn) {
      try { if (NN && typeof NN[fn] === 'function') return NN[fn].apply(NN, [].slice.call(arguments, 1)); } catch (e) { /* the shell is gone */ }
      return undefined;
    }
  };
  ['setPlaying', 'keepAwake', 'immersive', 'orientation', 'setBars', 'setAutoPip', 'allowMedia', 'logMedia', 'openSite', 'closeSite',
    'sniff', 'sniffStop', 'pip', 'crashSeen', 'crashClear', 'copy', 'share', 'toast', 'exit', 'removeDownload'].forEach(function (f) {
    N[f] = function () { return N.call.apply(N, [f].concat([].slice.call(arguments))); };
  });
  ['proxyUrl', 'mediaLog', 'cookieNames', 'appInfo', 'crashReport', 'download', 'downloads'].forEach(function (f) {
    N[f] = function () { var r = N.call.apply(N, [f].concat([].slice.call(arguments))); return r == null ? '' : r; };
  });
  N.json = function (fn) { try { var r = N[fn](); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
  N.has = function (fn) { return !!(NN && typeof NN[fn] === 'function'); };

  NR.log = function (m) { try { N.logMedia('ui: ' + m); } catch (e) { /* ignore */ } };
  NR.err = function (e, where) {
    var msg = (where ? where + ': ' : '') + (e && e.stack ? String(e.stack).split('\n').slice(0, 3).join(' | ') : String(e));
    try { console.error(msg); } catch (x) { /* ignore */ }
    NR.log(msg);
  };
  G.addEventListener('error', function (ev) { NR.err(ev.error || ev.message, 'window'); });
  G.addEventListener('unhandledrejection', function (ev) { NR.err(ev.reason, 'promise'); });
  function safe(fn, self, a) { if (typeof fn !== 'function') return; try { fn.call(self, a); } catch (e) { NR.err(e, 'page'); } }

  /* ---------- saved data ---------- */
  var KEY = 'nr.data.v1';
  var DEF = {
    set: {
      autoplay: true,      // videos play by themselves in every list while they are in view
      muted: true,         // ... silently, until the sound is switched on
      feedQ: '480',        // quality for the videos that play inside lists
      watchQ: '720',       // quality in the player
      layout: 'big',       // 'big' (one column) or 'grid' (two columns)
      paging: 'pages',     // 'pages' (1 2 3 ...) or 'endless'
      autonext: true,      // play the next video when one ends
      resume: true,        // continue where a video was left
      pip: true,           // small window when leaving the app while a video plays
      bg: false,           // keep playing with the screen off
      adult: false         // the 18+ question was answered
    },
    list: [], follow: [], hist: [], pos: {}, recent: [], dl: {}
  };
  var D;
  try { D = JSON.parse(G.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { D = {}; }
  Object.keys(DEF).forEach(function (k) { if (D[k] == null) D[k] = JSON.parse(JSON.stringify(DEF[k])); });
  Object.keys(DEF.set).forEach(function (k) { if (D.set[k] == null) D.set[k] = DEF.set[k]; });
  NR.D = D;
  var saveT = 0;
  function flush() { saveT = 0; try { G.localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* storage full or blocked */ } }
  NR.save = function (now) { if (now) { clearTimeout(saveT); flush(); return; } if (!saveT) saveT = setTimeout(flush, 600); };
  G.addEventListener('pagehide', function () { flush(); });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) flush(); });

  /* what the page keeps for a video / an entity in My List, History ... (small) */
  function slimEnt(e) { return e ? { type: e.type, prefix: e.prefix, slug: e.slug, name: e.name, path: e.path, thumb: e.thumb || null } : null; }
  NR.slimEnt = slimEnt;
  NR.slim = function (v) {
    return {
      id: v.id, slug: v.slug, path: v.path, title: v.title, thumb: v.thumb || null, dur: v.dur || 0, durText: v.durText || '', views: v.views || 0,
      rating: v.rating == null ? null : v.rating, added: v.added || '', hd: v.hd || '', channel: slimEnt(v.channel), models: (v.models || []).slice(0, 4).map(slimEnt), tags: []
    };
  };
  function indexOfId(list, id) { for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return i; return -1; }
  NR.inList = function (id) { return indexOfId(D.list, id) >= 0; };
  NR.toggleList = function (v) {
    var i = indexOfId(D.list, v.id);
    if (i >= 0) { D.list.splice(i, 1); NR.save(); return false; }
    D.list.unshift(NR.slim(v)); if (D.list.length > 600) D.list.length = 600;
    NR.save(); return true;
  };
  NR.following = function (e) { for (var i = 0; i < D.follow.length; i++) if (D.follow[i].type === e.type && D.follow[i].slug === e.slug) return i; return -1; };
  NR.toggleFollow = function (e) {
    var i = NR.following(e);
    if (i >= 0) { D.follow.splice(i, 1); NR.save(); return false; }
    D.follow.unshift(slimEnt(e)); NR.save(); return true;
  };
  NR.addHistory = function (v) {
    var i = indexOfId(D.hist, v.id);
    if (i >= 0) D.hist.splice(i, 1);
    var rec = NR.slim(v); rec.at = Date.now();
    D.hist.unshift(rec); if (D.hist.length > 300) D.hist.length = 300;
    NR.save();
  };
  NR.addRecent = function (q) {
    q = String(q || '').trim(); if (!q) return;
    D.recent = D.recent.filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    D.recent.unshift(q); if (D.recent.length > 14) D.recent.length = 14;
    NR.save();
  };
  NR.setPos = function (id, t, dur) {
    if (!D.set.resume || !id) return;
    if (!isFinite(t) || t < 8 || (dur && t > dur - 12)) delete D.pos[id]; else D.pos[id] = Math.floor(t);
    var k = Object.keys(D.pos); if (k.length > 500) delete D.pos[k[0]];
    NR.save();
  };

  /* what only lasts while the app is open */
  NR.S = { muted: !!D.set.muted, fs: false };

  /* ---------- toast ---------- */
  var toastT = 0;
  NR.toast = function (msg, ms) {
    var t = NR.$('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, ms || 2400);
  };

  /* ---------- bottom sheet ---------- */
  var Sheet = NR.Sheet = (function () {
    var open = false, onClose = null, box = null;
    function el() { return box || (box = NR.$('#sheetBox')); }
    function close() {
      if (!open) return false;
      open = false;
      var b = el(), cb = onClose; onClose = null;
      b.classList.remove('on');
      doc.body.classList.remove('modal');
      setTimeout(function () { if (!open) { b.hidden = true; NR.empty(b); } }, 220);
      if (cb) safe(cb);
      if (NR.Inline) NR.Inline.sched(500);
      return true;
    }
    function rowEl(r) {
      var b = h('button.row' + (r.danger ? '.danger' : '') + (r.on ? '.cur' : ''), { type: 'button' },
        r.icon ? h('span.ri', { html: NR.ic(r.icon) }) : null,
        h('span.rt', h('b', r.label), r.sub ? h('small', r.sub) : null),
        r.toggle != null ? h('i.sw' + (r.toggle ? '.on' : '')) : (r.value != null ? h('span.rv', String(r.value)) : (r.on ? h('span.rv', { html: NR.ic('check') }) : null)));
      b.addEventListener('click', function () {
        var out;
        try { out = r.fn ? r.fn(b) : undefined; } catch (e) { NR.err(e, 'sheet row'); }
        if (r.toggle != null && typeof out === 'boolean') { var sw = NR.$('.sw', b); if (sw) sw.classList.toggle('on', out); }
        else if (r.value != null && typeof out === 'string') { var rv = NR.$('.rv', b); if (rv) rv.textContent = out; }
        if (!r.keep) close();
      });
      return b;
    }
    /** o: {title, sub, rows: [{icon, label, sub, fn, toggle, value, keep, danger, on}], body: Node, onClose} */
    function show(o) {
      var b = el();
      if (open) { open = false; onClose = null; }
      NR.empty(b);
      var sheet = h('div.sheet', h('div.grab'), o.title ? h('div.st', h('b', o.title), o.sub ? h('small', o.sub) : null) : null);
      if (o.body) sheet.appendChild(o.body);
      if (o.rows && o.rows.length) sheet.appendChild(h('div.rows', o.rows.map(rowEl)));
      b.appendChild(h('div.dim', { onclick: close }));
      b.appendChild(sheet);
      b.hidden = false; open = true; onClose = o.onClose || null;
      doc.body.classList.add('modal');
      void b.offsetWidth; b.classList.add('on');
      if (NR.Inline) NR.Inline.sched(30);
      return sheet;
    }
    /** A list of choices; the chosen one is marked. */
    function choose(title, options, current, cb) {
      show({ title: title, rows: options.map(function (op) { return { label: op.label, sub: op.sub, on: String(op.value) === String(current), fn: function () { cb(op.value); } }; }) });
    }
    /** A number box with a Go button (page jumps). */
    function number(title, o, cb) {
      var inp = h('input.numin', { type: 'number', inputmode: 'numeric', min: o.min || 1, max: o.max || '', value: o.value || '', placeholder: o.placeholder || '' });
      var go = function () {
        var n = parseInt(inp.value, 10);
        if (!n || n < (o.min || 1) || (o.max && n > o.max)) { NR.toast('Enter a number from ' + (o.min || 1) + (o.max ? ' to ' + o.max : '')); return; }
        close(); cb(n);
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      var body = h('div.numrow', inp, h('button.btn', { type: 'button', onclick: go }, 'Go'));
      show({ title: title, sub: o.sub, body: body });
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) { /* no keyboard */ } }, 260);
    }
    /** A text block with Copy and Share buttons (logs, reports). */
    function text(title, txt, copyLabel) {
      var pre = h('pre.rep', txt);
      var bar = h('div.btnrow',
        h('button.btn', { type: 'button', onclick: function () { N.copy(txt); NR.toast('Copied'); } }, copyLabel || 'Copy'),
        h('button.btn.ghost', { type: 'button', onclick: function () { N.share(txt); } }, 'Share'));
      show({ title: title, body: h('div.repbox', pre, bar) });
    }
    return { show: show, close: close, choose: choose, number: number, text: text, isOpen: function () { return open; } };
  })();

  /* ---------- pages and navigation ---------- */
  var Nav = NR.Nav = {
    tab: 'home', stacks: { home: [], browse: [], library: [] }, reg: {},
    roots: { home: { name: 'home' }, browse: { name: 'browse' }, library: { name: 'library' } }
  };
  var views = null, uid = 0, LIVE = 4;

  function pageOf(route) { return { id: ++uid, route: route, el: null, ctl: null, shown: false }; }
  Nav.stack = function () { return Nav.stacks[Nav.tab]; };
  Nav.top = function () { var s = Nav.stack(); return s.length ? s[s.length - 1] : null; };
  Nav.depth = function () { return Nav.stack().length; };

  function build(pg) {
    if (pg.el) return;
    var b = Nav.reg[pg.route.name];
    if (!b) throw new Error('no page builder for ' + pg.route.name);
    var made = b(pg.route, pg);
    pg.el = made.el; pg.ctl = made.ctl || {};
    pg.el.classList.add('page');
    if (pg.route.full) pg.el.classList.add('full');
    views.appendChild(pg.el);
  }
  function destroyPage(pg) {
    if (!pg) return;
    if (pg.ctl) safe(pg.ctl.destroy, pg.ctl);
    if (pg.el && pg.el.parentNode) pg.el.parentNode.removeChild(pg.el);
    pg.el = null; pg.ctl = null; pg.shown = false;
  }
  function sameRoute(a, b) {
    return a.name === b.name && String(a.path || '') === String(b.path || '') && String(a.type || '') === String(b.type || '') && String(a.q || '') === String(b.q || '');
  }
  Nav.update = function (anim) {
    var top = Nav.top();
    Object.keys(Nav.stacks).forEach(function (t) {
      var st = Nav.stacks[t];
      st.forEach(function (pg, i) {
        if (pg === top) return;
        if (pg.shown) {
          pg.shown = false;
          if (pg.el) { pg.scroll = pg.el.scrollTop; pg.el.classList.remove('on'); }
          safe(pg.ctl && pg.ctl.hide, pg.ctl);
        }
        if (i > 0 && i < st.length - LIVE && pg.el) destroyPage(pg); /* far below the top: freed, rebuilt if it is come back to */
      });
    });
    if (top) {
      if (!top.el) build(top);
      if (!top.shown) {
        top.shown = true; top.el.classList.add('on');
        if (top.scroll) { try { top.el.scrollTop = top.scroll; } catch (e) { /* not laid out */ } }
        if (anim) { top.el.classList.remove('in'); void top.el.offsetWidth; top.el.classList.add('in'); }
        safe(top.ctl.show, top.ctl);
      }
    }
    doc.body.classList.toggle('nonav', !top || !!top.route.full);
    NR.$$('#tabs [data-tab]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === Nav.tab); });
  };
  Nav.push = function (route) {
    var st = Nav.stack(), top = Nav.top();
    if (top && sameRoute(top.route, route)) return top;
    var pg = pageOf(route); st.push(pg); Nav.update(true); return pg;
  };
  Nav.pop = function () {
    var st = Nav.stack();
    if (st.length <= 1) return false;
    destroyPage(st.pop()); Nav.update(false); return true;
  };
  Nav.replace = function (route) {
    var st = Nav.stack(), old = st.pop();
    destroyPage(old); st.push(pageOf(route)); Nav.update(true);
  };
  Nav.popToRoot = function () {
    var st = Nav.stack();
    while (st.length > 1) destroyPage(st.pop());
    Nav.update(false);
  };
  Nav.switchTab = function (t) {
    if (t === Nav.tab) {
      var st = Nav.stack();
      if (st.length > 1) Nav.popToRoot();
      else { var top = Nav.top(); if (top && top.ctl && top.ctl.reselect) safe(top.ctl.reselect, top.ctl); }
      return;
    }
    Nav.tab = t;
    if (!Nav.stack().length) Nav.stack().push(pageOf(Nav.roots[t]));
    Nav.update(false);
  };
  /** Opens whatever [target] is on the site: a video (player), a tag / model / channel page, a search, an index or any list. */
  Nav.open = function (target, extra) {
    extra = extra || {};
    var path = typeof target === 'string' ? target : (target && target.path) || '';
    if (/^https?:/i.test(path)) path = G.Site._.toPath(path) || path;
    if (!path) return null;
    var info = G.Site.classify(path), hint = extra.hint || (target && typeof target === 'object' && target.type ? target : null);
    if (info.kind === 'video') return Nav.push({ name: 'watch', path: path.split(/[?#]/)[0], full: true, video: extra.video || null, fromCard: extra.card || null });
    if (info.kind === 'search') return Nav.push({ name: 'list', path: path, q: info.q, search: true });
    if (info.kind === 'entity') return Nav.push({ name: 'entity', path: path, type: info.type, hint: hint });
    if (info.kind === 'index') return Nav.push({ name: 'index', path: path, type: info.type });
    return Nav.push({ name: 'list', path: path, title: extra.title || '' });
  };
  Nav.openVideo = function (v, card) { return Nav.open(v.path, { video: v, card: card || null }); };
  Nav.search = function (q) { q = String(q || '').trim(); if (!q) return; NR.addRecent(q); Nav.open(G.Site.searchPath(q, 1)); };
  Nav.back = function () {
    if (Sheet.isOpen()) { Sheet.close(); return true; }
    if (NR.Search && NR.Search.isOpen()) { NR.Search.close(); return true; }
    var gate = NR.$('#gate');
    if (gate && !gate.hidden) return false;
    var top = Nav.top();
    if (top && top.ctl && top.ctl.back) { var r = false; try { r = top.ctl.back(); } catch (e) { NR.err(e, 'back'); } if (r) return true; }
    if (Nav.stack().length > 1) return Nav.pop();
    if (Nav.tab !== 'home') { Nav.switchTab('home'); return true; }
    return false;
  };
  G.__nativeBack = function () { try { return Nav.back(); } catch (e) { NR.err(e, 'nativeBack'); return false; } };
  Nav.init = function (viewsEl) { views = viewsEl; };
  /** Puts the first page (Home) on screen. */
  Nav.boot = function (viewsEl) {
    views = viewsEl;
    if (!Nav.stack().length) Nav.stack().push(pageOf(Nav.roots[Nav.tab]));
    Nav.update(false);
  };

  /* one click handler for every link-like thing: data-go="/path/" opens that page of the site */
  doc.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-go]') : null;
    if (!t || e.defaultPrevented) return;
    var inner = e.target.closest('[data-act]');
    if (inner && t.contains(inner) && inner !== t) return; /* a button inside a link */
    e.preventDefault();
    Nav.open(t.getAttribute('data-go'), { hint: t._e || null });
  });
})(window);
