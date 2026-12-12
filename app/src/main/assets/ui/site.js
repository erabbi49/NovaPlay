/* NovaReel: the site adapter.
   Everything that knows what the website's pages look like lives here. The UI (app.js) only deals with the plain
   objects returned from this file: videos, entities (tag / model / channel / network), lists with pages, and a
   watch page with its video sources.

   The parsers do not depend on one fixed markup: they find video links, climb to the card around each link and read
   what is inside it, so a change in the site's theme rarely breaks them. Whatever they cannot find is left out
   (never invented) and the "Page report" (Site.report) says what was seen where. */
(function (G) {
  'use strict';

  var Site = {};
  var LOC = G.location || {};
  Site.origin = LOC.origin && LOC.origin !== 'null' ? LOC.origin : 'https://www.freepornvideos.xxx';
  Site.host = LOC.hostname || 'www.freepornvideos.xxx';
  var NN = function () { return G.NovaNative || null; };

  /* ---------- small helpers ---------- */
  function registrable(h) {
    h = String(h || '').toLowerCase();
    if (!h || h.indexOf(':') >= 0 || /^[0-9.]+$/.test(h) || h.indexOf('.') < 0) return h;
    return h.split('.').slice(-2).join('.');
  }
  Site.domain = registrable(Site.host);
  function isSiteHost(h) {
    h = String(h || '').toLowerCase();
    return h === Site.domain || h.slice(-(Site.domain.length + 1)) === '.' + Site.domain;
  }
  function clean(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function dec(s) { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); } }
  function flat(el) {
    var out = [], doc = el.ownerDocument || el;
    var w = doc.createTreeWalker(el, 4, null, false), n;
    while ((n = w.nextNode())) {
      var pt = n.parentNode && n.parentNode.tagName;
      if (pt === 'SCRIPT' || pt === 'STYLE' || pt === 'NOSCRIPT') continue;
      var t = n.nodeValue;
      if (t && t.trim()) out.push(t.trim());
    }
    return out.join(' ');
  }
  function cls(el) { return (el && el.getAttribute && el.getAttribute('class')) || ''; }
  function resolve(v, base) { try { return new URL(v, base).href; } catch (e) { return null; } }
  function absUrl(p) { return /^https?:\/\//i.test(p) ? p : Site.origin + (p.charAt(0) === '/' ? '' : '/') + p; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function slugTitle(s) { s = dec(s).replace(/[-_]+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function norm(s) {
    s = clean(s).toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* old engine */ }
    return s;
  }
  function slugify(s) { return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

  var LANG = /^\/(?:[a-z]{2}|[a-z]{2}-[a-z]{2})\/(?=(?:videos?|models?|sites?|categories|category|tags?|networks?|search|channels?|pornstars?|stars|latest|most|top|popular|new)(?:[\/\-?#]|$))/i;

  /** A link as a path on the site ("/models/x/?a=b"), or null for anything that leaves the site or goes nowhere. */
  function toPath(href, base) {
    if (!href) return null;
    href = String(href).trim();
    if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel|data|blob|sms):/i.test(href)) return null;
    var u;
    try { u = new URL(href, base || Site.origin + '/'); } catch (e) { return null; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!isSiteHost(u.hostname)) return null;
    return u.pathname.replace(LANG, '/') + u.search;
  }

  var RE_VIDEO = /(?:^|\/)(videos?)\/(\d+)\/([^\/?#]+)/i;
  function videoOf(path) {
    var m = RE_VIDEO.exec(String(path).split(/[?#]/)[0]);
    return m ? { prefix: m[1].toLowerCase(), id: m[2], slug: m[3] } : null;
  }

  var ENT = [
    { type: 'model', re: /^\/(models?|pornstars?|stars)\/(?:([^\/?#]+)\/?)?(?:(\d+)\/?)?$/i },
    { type: 'channel', re: /^\/(sites?|channels?|studios?)\/(?:([^\/?#]+)\/?)?(?:(\d+)\/?)?$/i },
    { type: 'network', re: /^\/(networks?)\/(?:([^\/?#]+)\/?)?(?:(\d+)\/?)?$/i },
    { type: 'tag', re: /^\/(categories|category|tags?)\/(?:([^\/?#]+)\/?)?(?:(\d+)\/?)?$/i }
  ];
  /** {type, prefix, slug ('' for an index page), page} for a path of a tag / model / channel / network, else null. */
  function entityOf(path) {
    var p = String(path).split(/[?#]/)[0];
    for (var i = 0; i < ENT.length; i++) {
      var m = ENT[i].re.exec(p);
      if (!m) continue;
      var slug = m[2] || '', pg = m[3] ? +m[3] : 1;
      if (slug && /^\d+$/.test(slug) && !m[3]) { pg = +slug; slug = ''; } /* "/models/2/" is page 2 of the index */
      return { type: ENT[i].type, prefix: m[1].toLowerCase(), slug: slug, page: pg };
    }
    return null;
  }

  /** What kind of page a path is: video, search, index (of tags / models ...), entity (one tag / model ...) or a plain list. */
  function classify(path) {
    path = String(path || '/');
    var p = path.split(/[?#]/)[0];
    var v = videoOf(p);
    if (v) return { kind: 'video', id: v.id, slug: v.slug };
    var s = /^\/search\/([^\/]+)\/?(?:(\d+)\/?)?$/i.exec(p);
    if (s) return { kind: 'search', q: dec(s[1]).replace(/-/g, ' '), page: s[2] ? +s[2] : 1 };
    var e = entityOf(p);
    if (e) return { kind: e.slug ? 'entity' : 'index', type: e.type, prefix: e.prefix, slug: e.slug, page: e.page };
    return { kind: 'list' };
  }

  var TYPES = ['model', 'channel', 'tag', 'network'];
  var PREFIX = { model: 'models', channel: 'sites', tag: 'categories', network: 'networks' };
  Site.prefix = PREFIX;
  function entPath(type, slug, prefix) { return '/' + (prefix || PREFIX[type]) + '/' + slug + '/'; }
  Site.entPath = entPath;
  Site.classify = classify;

  /** The path of page [n] of a list, keeping the site's own way of numbering pages ("/x/3/" or "?page=3"). */
  function pagePath(path, n) {
    var q = path.indexOf('?'), p = q < 0 ? path : path.slice(0, q), qs = q < 0 ? '' : path.slice(q);
    var re = /([?&](?:page|from|p|pg|offset)=)\d+/i;
    if (re.test(qs)) return p + qs.replace(re, '$1' + n);
    p = p.replace(/\/\d+\/?$/, '/');
    if (p.charAt(p.length - 1) !== '/') p += '/';
    return (n > 1 ? p + n + '/' : p) + qs;
  }
  function pageNumOf(path) {
    var q = path.indexOf('?'), p = q < 0 ? path : path.slice(0, q), qs = q < 0 ? '' : path.slice(q);
    var m = /[?&](?:page|from|p|pg)=(\d+)/i.exec(qs);
    if (m) return +m[1];
    var sr = /^\/search\/([^\/]+)\/?(?:(\d+)\/?)?$/i.exec(p);
    if (sr) return sr[2] ? +sr[2] : 1;
    var e = entityOf(p);
    if (e) return e.page;
    m = /\/(\d+)\/?$/.exec(p);
    return m ? +m[1] : 1;
  }
  Site.pagePath = pagePath;

  /* ---------- log (the page report shows it) ---------- */
  var LOG = [];
  function log(line) {
    LOG.push(new Date().toTimeString().slice(0, 8) + ' ' + String(line).slice(0, 220));
    if (LOG.length > 80) LOG.shift();
  }
  Site.log = log;

  /* ---------- fetching ---------- */
  function SiteError(kind, msg, status) { var e = new Error(msg); e.kind = kind; e.status = status || 0; return e; }
  Site.SiteError = SiteError;

  var fg = [], bg = [], running = 0, MAXC = 4;
  function pump() {
    while (running < MAXC && (fg.length || (bg.length && running < 2))) {
      var j = fg.length ? fg.shift() : bg.shift();
      running++;
      (function (job) {
        job.fn().then(job.res, job.rej).then(function () { running--; pump(); });
      })(j);
    }
  }
  function schedule(fn, background) {
    return new Promise(function (res, rej) { (background ? bg : fg).push({ fn: fn, res: res, rej: rej }); pump(); });
  }

  var CHALLENGE = /cf-chl|challenge-platform|Just a moment|cf_chl_opt|Checking your browser|cf-browser-verification|DDoS-Guard|ddos-guard|Attention Required/i;
  async function doFetch(url, o) {
    var lastErr = null;
    for (var attempt = 0; attempt < 2; attempt++) {
      var ctrl = G.AbortController ? new G.AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.timeout || 25000);
      try {
        var r = await fetch(url, {
          credentials: 'include', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined,
          headers: { 'Accept-Language': 'en-US,en;q=0.9' }
        });
        var body = await r.text();
        clearTimeout(timer);
        var fh = '';
        try { fh = new URL(r.url).hostname; } catch (e) { /* no final address */ }
        if (fh && !isSiteHost(fh)) throw SiteError('blocked', 'The request was sent somewhere else (' + fh + ').', r.status);
        if ((r.status >= 400 || /<title>\s*(Just a moment|Attention Required)/i.test(body.slice(0, 3000))) && CHALLENGE.test(body.slice(0, 6000))) {
          throw SiteError('challenge', 'The site wants to check your browser first.', r.status);
        }
        if (r.status === 404 || r.status === 410) throw SiteError('notfound', 'That page does not exist.', r.status);
        if ((r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504) && attempt === 0) { await sleep(1500); continue; }
        if (!r.ok) throw SiteError('http', 'The site answered with an error (' + r.status + ').', r.status);
        return { text: body, url: r.url || url, status: r.status };
      } catch (e) {
        clearTimeout(timer);
        if (e && e.kind) throw e;
        lastErr = e;
        if (attempt === 0) { await sleep(700); continue; }
      }
    }
    var timeout = lastErr && lastErr.name === 'AbortError';
    throw SiteError(timeout ? 'timeout' : 'net', timeout ? 'The site took too long to answer.' : 'Could not reach the site.');
  }

  var inflight = {};
  /** The page at [path] as {text, url, status}; the same request made twice at once is made once. */
  Site.get = function (path, o) {
    o = o || {};
    var url = absUrl(path);
    if (inflight[url] && !o.fresh) return inflight[url];
    var p = schedule(function () { return doFetch(url, o); }, o.bg);
    inflight[url] = p;
    var done = function () { if (inflight[url] === p) delete inflight[url]; };
    p.then(done, done);
    return p;
  };

  var cache = {};
  function cached(key, ttl, fn) {
    var c = cache[key], now = Date.now();
    if (c && now - c.t < ttl) return c.p;
    var p = fn();
    cache[key] = { t: now, p: p };
    p.catch(function () { if (cache[key] && cache[key].p === p) delete cache[key]; });
    return p;
  }
  Site.forget = function (prefix) { Object.keys(cache).forEach(function (k) { if (!prefix || k.indexOf(prefix) === 0) delete cache[k]; }); };

  function parseDoc(html) { return new G.DOMParser().parseFromString(html, 'text/html'); }

  /* ---------- reading what is inside a card ---------- */
  var IMG_ATTRS = ['data-original', 'data-src', 'data-lazy-src', 'data-lazy', 'data-thumb', 'data-thumbnail', 'data-image',
    'data-img', 'data-poster', 'poster', 'data-webp', 'data-srcset', 'srcset', 'src'];
  var PLACEHOLDER = /(?:^|\/)(?:blank|pixel|spacer|transparent|placeholder|loading|lazy|empty|noimage|no-image|1x1)[^\/]*\.(?:gif|png|jpe?g|svg|webp)(?:\?.*)?$/i;

  var hostSeen = {};
  function allowHost(u) { /* the picture / video servers must never be ad-blocked */
    try {
      var h = registrable(new URL(u).hostname);
      if (hostSeen[h]) return;
      hostSeen[h] = 1;
      var n = NN();
      if (n && n.allowMedia) n.allowMedia(u);
    } catch (e) { /* not a usable address */ }
  }

  function imgSrc(el, base) {
    for (var i = 0; i < IMG_ATTRS.length; i++) {
      var n = IMG_ATTRS[i], v = el.getAttribute(n);
      if (!v) continue;
      if (/srcset$/i.test(n)) v = v.split(',')[0].trim().split(/\s+/)[0];
      v = v.trim();
      if (!v || /^data:/i.test(v) || PLACEHOLDER.test(v)) continue;
      var u = resolve(v, base);
      if (u) return u;
    }
    return null;
  }
  function bestImg(root, base) {
    var els = root.querySelectorAll('img, source, video[poster]');
    for (var i = 0; i < els.length; i++) {
      var u = imgSrc(els[i], base);
      if (u) { allowHost(u); return u; }
    }
    var bgs = root.querySelectorAll('[style*="background"], [data-bg], [data-background]');
    for (var j = 0; j < bgs.length; j++) {
      var s = (bgs[j].getAttribute('data-bg') || bgs[j].getAttribute('data-background') || bgs[j].getAttribute('style') || '');
      var m = /url\(\s*['"]?([^'")]+)/i.exec(s);
      if (m && !/^data:/i.test(m[1]) && !PLACEHOLDER.test(m[1])) {
        var r = resolve(m[1], base);
        if (r) { allowHost(r); return r; }
      }
    }
    return null;
  }

  function parseDur(t) {
    var m = /(?:^|[^\d:])((?:\d{1,2}:)?\d{1,2}:\d{2})(?![\d:])/.exec(' ' + t);
    if (!m) return null;
    var p = m[1].split(':').map(Number), s = 0;
    for (var i = 0; i < p.length; i++) s = s * 60 + p[i];
    return { sec: s, text: m[1] };
  }
  function cardDuration(root) {
    var els = root.querySelectorAll('[class*="duration"], [class*="time"], [class*="length"], [class*="dur"]');
    for (var i = 0; i < els.length; i++) {
      var d = parseDur(clean(els[i].textContent));
      if (d) return d;
    }
    return parseDur(flat(root)) || { sec: 0, text: '' };
  }
  function parseCount(t) {
    var m = /(\d[\d.,]*)\s*([KkMmBb])?(?![a-zA-Z])/.exec(String(t));
    if (!m) return 0;
    var mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1;
    var n = mult > 1 ? parseFloat(m[1].replace(/,(?=\d{3}\b)/g, '').replace(',', '.')) : parseInt(m[1].replace(/[.,]/g, ''), 10);
    return isNaN(n) ? 0 : Math.round(n * mult);
  }
  function cardViews(root) {
    var els = root.querySelectorAll('[class*="view"]');
    for (var i = 0; i < els.length; i++) {
      if (!/(^|[\s_-])views?([\s_-]|$)/i.test(cls(els[i]))) continue; /* not "preview" or "overview" */
      var t = clean(els[i].textContent);
      if (/\d/.test(t) && t.length < 24) return parseCount(t);
    }
    var m = /(\d[\d.,]*\s?[KkMm]?)\s*views?\b/i.exec(flat(root));
    return m ? parseCount(m[1]) : 0;
  }
  function cardRating(root) {
    var els = root.querySelectorAll('[class*="rating"], [class*="like"], [class*="vote"], [class*="percent"]');
    for (var i = 0; i < els.length; i++) {
      var m = /(\d{1,3})\s*%/.exec(els[i].textContent);
      if (m && +m[1] <= 100) return +m[1];
    }
    var t = /(?:^|[^\d])(\d{1,3})\s*%/.exec(flat(root));
    return t && +t[1] <= 100 ? +t[1] : null;
  }
  function cardAdded(root) {
    var els = root.querySelectorAll('[class*="added"], [class*="date"], [class*="ago"], time');
    for (var i = 0; i < els.length; i++) {
      var t = clean(els[i].textContent);
      if (t && t.length < 40 && /\d|yesterday|today|ago/i.test(t)) return t;
    }
    var m = /(\d+|an?)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i.exec(flat(root));
    return m ? m[0] : '';
  }
  function cardHd(root) {
    var els = root.querySelectorAll('[class*="hd"], [class*="quality"], [class*="badge"], [class*="label"], [class*="res"]');
    for (var i = 0; i < els.length; i++) {
      var t = clean(els[i].textContent);
      if (/^(HD|FHD|UHD|4K|2K|1080p?|720p?|VR)$/i.test(t)) return t.toUpperCase();
    }
    return '';
  }
  function cardTitle(root, g) {
    var i, t;
    for (i = 0; i < g.anchors.length; i++) {
      t = clean(g.anchors[i].getAttribute('title'));
      if (t.length > 2) return t;
    }
    var el = root.querySelector('[class*="title"], h1, h2, h3, h4, h5, strong');
    if (el) {
      t = clean(el.getAttribute('title') || el.textContent);
      if (t.length > 2 && !parseDur(t)) return t;
    }
    var img = root.querySelector('img[alt]');
    if (img) {
      t = clean(img.getAttribute('alt'));
      if (t.length > 2) return t;
    }
    for (i = 0; i < g.anchors.length; i++) {
      t = clean(g.anchors[i].textContent);
      if (t.length > 3 && !parseDur(t) && !/^\d+%?$/.test(t)) return t;
    }
    return slugTitle(g.slug);
  }

  function entName(a) {
    var t = a.getAttribute('title');
    if (!t) { var img = a.querySelector('img[alt]'); if (img) t = img.getAttribute('alt'); }
    if (!t) t = flat(a);
    return clean(t).replace(/\s*\(?\s*\d[\d.,]*\s*(?:videos?|vids?|clips?|scenes?|movies?)\s*\)?\s*$/i, '').replace(/\s*\(\d[\d.,]*\)\s*$/, '');
  }
  function entFrom(a, base) {
    var p = toPath(a.getAttribute('href'), base);
    if (!p) return null;
    var e = entityOf(p);
    if (!e || !e.slug) return null;
    return { type: e.type, prefix: e.prefix, slug: e.slug, name: entName(a), path: '/' + e.prefix + '/' + e.slug + '/' };
  }
  function inChrome(el) { /* site-wide menus and footers are not part of what a card says */
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var tag = n.tagName;
      if (tag === 'NAV' || tag === 'HEADER' || tag === 'FOOTER') return true;
      if (/(^|[\s_-])(menu|navbar|nav|footer|breadcrumbs?)([\s_-]|$)/i.test(cls(n))) return true;
    }
    return false;
  }
  function cardEntities(root, base) {
    var out = { channel: null, models: [], tags: [], network: null }, seen = {};
    var as = root.querySelectorAll('a[href]');
    for (var i = 0; i < as.length; i++) {
      var e = entFrom(as[i], base);
      if (!e || !e.name || seen[e.type + e.slug]) continue;
      seen[e.type + e.slug] = 1;
      if (e.type === 'channel') { if (!out.channel) out.channel = e; }
      else if (e.type === 'model') out.models.push(e);
      else if (e.type === 'tag') out.tags.push(e);
      else if (e.type === 'network' && !out.network) out.network = e;
    }
    return out;
  }

  var CHROME_TAGS = { UL: 1, OL: 1, TABLE: 1, TBODY: 1, MAIN: 1, SECTION: 1, BODY: 1, HTML: 1, NAV: 1, HEADER: 1, FOOTER: 1, ASIDE: 1 };
  /** The element that holds one card: the highest ancestor of [a] that still contains only [keyOf] of its own kind. */
  function cardRoot(a, keysIn) {
    var best = a, el = a;
    for (var d = 0; d < 7 && el.parentElement; d++) {
      var p = el.parentElement;
      if (CHROME_TAGS[p.tagName] || keysIn(p) > 1) break;
      best = p;
      el = p;
    }
    return best;
  }

  /** All the videos linked from [doc], each read from the card around its link. skipId: the video the page itself is about. */
  function extractVideos(doc, base, skipId) {
    var anchors = doc.querySelectorAll('a[href*="video"]'), groups = {}, order = [], i;
    for (i = 0; i < anchors.length; i++) {
      var p = toPath(anchors[i].getAttribute('href'), base);
      var v = p && videoOf(p);
      if (!v || v.id === skipId) continue;
      var g = groups[v.id];
      if (!g) { g = groups[v.id] = { id: v.id, slug: v.slug, prefix: v.prefix, path: '/' + v.prefix + '/' + v.id + '/' + v.slug + '/', anchors: [] }; order.push(g); }
      g.anchors.push(anchors[i]);
    }
    var idCache = typeof WeakMap === 'function' ? new WeakMap() : null;
    function idsIn(el) {
      var c = idCache && idCache.get(el);
      if (c !== undefined && c !== null) return c;
      var set = {}, n = 0, list = el.querySelectorAll('a[href*="video"]');
      for (var k = 0; k < list.length; k++) {
        var pp = toPath(list[k].getAttribute('href'), base), vv = pp && videoOf(pp);
        if (vv && !set[vv.id]) { set[vv.id] = 1; n++; }
      }
      if (idCache) idCache.set(el, n);
      return n;
    }
    var out = [], roots = [];
    for (i = 0; i < order.length; i++) {
      var gr = order[i], root = cardRoot(gr.anchors[0], idsIn);
      var rec = {
        id: gr.id, slug: gr.slug, path: gr.path, title: '', thumb: null, preview: null, dur: 0, durText: '', views: 0,
        rating: null, added: '', hd: '', channel: null, models: [], tags: [], network: null
      };
      try {
        /* no wrapper around the card (its links just sit side by side): read from each of its links */
        var scopes = root === gr.anchors[0] && gr.anchors.length > 1 ? gr.anchors : [root];
        rec.title = cardTitle(root, gr);
        for (var si = 0; si < scopes.length; si++) {
          var sc = scopes[si];
          if (!rec.thumb) rec.thumb = bestImg(sc, base);
          if (!rec.preview) {
            var pv = sc.querySelector('[data-preview],[data-preview-url],[data-video-preview],[data-trailer],[data-mp4]') || (sc.hasAttribute && sc.hasAttribute('data-preview') ? sc : null);
            if (pv) {
              var pu = pv.getAttribute('data-preview') || pv.getAttribute('data-preview-url') || pv.getAttribute('data-video-preview') || pv.getAttribute('data-trailer') || pv.getAttribute('data-mp4');
              rec.preview = pu ? resolve(pu, base) : null;
            }
          }
          if (!rec.dur) { var d = cardDuration(sc); rec.dur = d.sec; rec.durText = d.text; }
          if (!rec.views) rec.views = cardViews(sc);
          if (rec.rating == null) rec.rating = cardRating(sc);
          if (!rec.added) rec.added = cardAdded(sc);
          if (!rec.hd) rec.hd = cardHd(sc);
          var en = cardEntities(sc, base);
          if (!rec.channel) rec.channel = en.channel;
          if (!rec.models.length) rec.models = en.models;
          if (!rec.tags.length) rec.tags = en.tags;
          if (!rec.network) rec.network = en.network;
        }
      } catch (e) { log('card ' + gr.id + ': ' + e.message); }
      if (!rec.thumb && !rec.title) continue;
      out.push(rec);
      roots.push(root);
    }
    out.roots = roots;
    return out;
  }

  /** Tags / models / channels / networks linked from [doc] (an index page, or the chips around a list). */
  function extractEntities(doc, base, o) {
    o = o || {};
    var anchors = doc.querySelectorAll('a[href]'), groups = {}, order = [], i;
    for (i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      if (o.types || o.skipChrome || o.exclude) {
        if (o.exclude && o.exclude.some(function (r) { return r.contains(a); })) continue;
        if (o.skipChrome && inChrome(a)) continue;
      }
      var e = entFrom(a, base);
      if (!e || (o.types && o.types.indexOf(e.type) < 0)) continue;
      var key = e.type + ':' + e.slug, g = groups[key];
      if (!g) { g = groups[key] = { e: e, anchors: [] }; order.push(g); }
      g.anchors.push(a);
    }
    var keyCache = typeof WeakMap === 'function' ? new WeakMap() : null;
    function keysIn(el) {
      var c = keyCache && keyCache.get(el);
      if (c !== undefined && c !== null) return c;
      var set = {}, n = 0, list = el.querySelectorAll('a[href]');
      for (var k = 0; k < list.length; k++) {
        var x = entFrom(list[k], base);
        if (x && !set[x.type + x.slug]) { set[x.type + x.slug] = 1; n++; }
      }
      if (keyCache) keyCache.set(el, n);
      return n;
    }
    var out = [];
    for (i = 0; i < order.length; i++) {
      var gr = order[i], ent = gr.e, root = gr.anchors[0];
      if (!o.flat) root = cardRoot(gr.anchors[0], keysIn);
      var name = '';
      var nameEl = root !== gr.anchors[0] ? root.querySelector('[class*="title"], [class*="name"], h2, h3, h4, h5, strong') : null;
      if (nameEl) name = clean(nameEl.getAttribute('title') || nameEl.textContent).replace(/\s*\(?\s*\d[\d.,]*\s*(?:videos?|vids?|clips?|scenes?|movies?)\s*\)?\s*$/i, '');
      if (!name || name.length > 80) {
        for (var k = 0; k < gr.anchors.length && !name; k++) name = entName(gr.anchors[k]);
      }
      if (!name) name = slugTitle(ent.slug);
      var count = 0, cm = /(\d[\d.,]*\s?[KkMm]?)\s*(?:videos?|vids?|clips?|scenes?|movies?)\b/i.exec(flat(root));
      if (cm) count = parseCount(cm[1]);
      else {
        var ce = root.querySelector('[class*="count"], [class*="videos"], [class*="total"]');
        if (ce && /\d/.test(ce.textContent)) count = parseCount(ce.textContent);
      }
      out.push({ type: ent.type, prefix: ent.prefix, slug: ent.slug, name: name, path: ent.path, thumb: bestImg(root, base), count: count });
    }
    return out;
  }

  /* ---------- pages (1 2 3 ...) ---------- */
  var NEXT_TXT = /^(next|older|more|›|»|→|>|>>|next page|siguiente|suivant)$/i;
  function pagination(doc, base, path) {
    var cur = pageNumOf(path), last = 0, next = null, prev = null, pattern = null, hasPager = false;
    var rel = doc.querySelector('link[rel="next"][href], a[rel="next"][href]');
    if (rel) next = toPath(rel.getAttribute('href'), base);
    var conts = doc.querySelectorAll('[class*="pagin"], [class*="pager"], [class*="paging"], [class*="pages"], [id*="pagin"], nav[aria-label*="agin" i]');
    var nums = {};
    for (var c = 0; c < conts.length; c++) {
      var as = conts[c].querySelectorAll('a[href]'), act = conts[c].querySelector('.active, .current, [class*="page-current"], [aria-current], strong, li.active a');
      if (as.length) hasPager = true;
      if (act && /^\d+$/.test(clean(act.textContent))) cur = +clean(act.textContent);
      for (var i = 0; i < as.length; i++) {
        var a = as[i], t = clean(a.textContent);
        var ps = (a.getAttribute('data-parameters') || '').match(/from[a-z_]*:(\d+)/i);
        var p = toPath(a.getAttribute('href'), base) || (ps ? pagePath(path, +ps[1]) : null);
        if (!p) continue;
        if (/^\d+$/.test(t)) {
          nums[+t] = p;
          if (!pattern) pattern = p;
        } else if (/(^|\s)(last|end)(\s|$)|»»|>>\|/i.test(cls(a) + ' ' + t) && !/next/i.test(cls(a))) {
          var ln = ps ? +ps[1] : pageNumOf(p);
          if (ln > last) last = ln;
        } else if (!next && (NEXT_TXT.test(t) || /(^|[\s_-])next([\s_-]|$)/i.test(cls(a) + ' ' + cls(a.parentElement)))) {
          next = p;
        }
      }
    }
    Object.keys(nums).map(Number).forEach(function (n) { if (n > last) last = n; });
    if (!next && nums[cur + 1]) next = nums[cur + 1];
    if (nums[cur - 1]) prev = nums[cur - 1];
    if (cur > last) last = cur;
    /* a "next" link that points back (or nowhere) is no next page */
    if (next && next.split('#')[0] === path.split('#')[0]) next = null;
    if (next && pageNumOf(next) <= cur && /\/\d+\/?$|[?&](page|from|p|pg)=/i.test(next)) next = null;
    return { next: next, prev: prev, current: cur, last: last > cur ? last : (next ? cur + 1 : cur), pattern: pattern, found: !!next, hasPager: hasPager };
  }

  function pageTitle(doc) {
    var h = doc.querySelector('h1');
    var t = h ? clean(h.textContent) : '';
    if (!t) {
      var m = doc.querySelector('meta[property="og:title"]');
      t = m ? clean(m.getAttribute('content')) : '';
    }
    if (!t && doc.title) t = clean(doc.title).split(/\s[-|–—]\s/)[0];
    return t;
  }
  function metaContent(doc, sel) { var m = doc.querySelector(sel); return m ? clean(m.getAttribute('content')) : ''; }

  function extractSorts(doc, base) {
    var conts = doc.querySelectorAll('[class*="sort"], [id*="sort"]'), i, j;
    for (i = 0; i < conts.length; i++) {
      var as = conts[i].querySelectorAll('a[href]'), items = [], hasSort = false;
      if (as.length < 2 || as.length > 9) continue;
      for (j = 0; j < as.length; j++) {
        var p = toPath(as[j].getAttribute('href'), base), t = clean(as[j].textContent);
        if (!p || !t || t.length > 24) continue;
        if (/sort_by=|sort=|order=/i.test(p)) hasSort = true;
        items.push({ label: t, path: p, active: /(^|[\s_-])(active|current|selected)([\s_-]|$)/i.test(cls(as[j]) + ' ' + cls(as[j].parentElement)) });
      }
      if (items.length >= 2 && (hasSort || /sort/i.test(cls(conts[i])))) return items;
    }
    return [];
  }

  function entityHeader(doc, base, roots) {
    var h = { name: pageTitle(doc), desc: '', thumb: null, count: 0 };
    var d = doc.querySelector('[itemprop="description"], [class*="description"], [class*="desc"], [class*="bio"], [class*="about"]');
    if (d && !roots.some(function (r) { return r.contains(d); })) {
      var dt = clean(d.textContent);
      if (dt.length > 20 && dt.length < 1500) h.desc = dt;
    }
    var imgs = doc.querySelectorAll('img');
    for (var i = 0; i < imgs.length && !h.thumb; i++) {
      var im = imgs[i];
      if (roots.some(function (r) { return r.contains(im); }) || inChrome(im)) continue;
      var sig = cls(im) + ' ' + cls(im.parentElement) + ' ' + (im.getAttribute('alt') || '');
      if (/avatar|model|logo|profile|channel|studio|site|poster|cover|photo/i.test(sig)) h.thumb = imgSrc(im, base);
    }
    if (!h.thumb) { var og = metaContent(doc, 'meta[property="og:image"]'); if (og) h.thumb = resolve(og, base); }
    var h1e = doc.querySelector('h1'), cm = /(\d[\d.,]*)\s*(?:videos?|vids?)\b/i.exec(h1e && h1e.parentElement ? flat(h1e.parentElement) : '');
    if (cm) h.count = parseCount(cm[1]);
    if (h.thumb) allowHost(h.thumb);
    return h;
  }

  /* ---------- a list page: videos, pages, sort options, related tags / models / channels ---------- */
  /** debug: keep the parsed document and the card elements (the page report prints one); they are not kept otherwise. */
  function parseList(html, url, path, debug) {
    var doc = parseDoc(html), base = url || absUrl(path), t0 = Date.now();
    var info = classify(path);
    var videos = extractVideos(doc, base, null);
    var roots = videos.roots || [];
    var res = { path: path, finalPath: toPath(base, base) || path, kind: info.kind, type: info.type || '', slug: info.slug || '', title: pageTitle(doc), desc: '', thumb: null, count: 0,
      videos: videos, related: {}, sorts: [], next: null, prev: null, current: 1, last: 1, guessed: false };
    delete videos.roots;
    try {
      res.sorts = extractSorts(doc, base);
      var ents = extractEntities(doc, base, { exclude: roots, skipChrome: true });
      TYPES.forEach(function (t) {
        var own = ents.filter(function (e) { return e.type === t && !(info.slug && e.type === info.type && e.slug === info.slug); });
        if (own.length) res.related[t] = own.slice(0, 60);
      });
      if (info.kind === 'entity') {
        var hd = entityHeader(doc, base, roots);
        res.title = hd.name || res.title; res.desc = hd.desc; res.thumb = hd.thumb; res.count = hd.count;
      }
    } catch (e) { log('list extras: ' + e.message); }
    var pg = pagination(doc, base, path);
    res.next = pg.next; res.prev = pg.prev; res.current = pg.current; res.last = pg.last; res.pattern = pg.pattern;
    /* no usable "next" link although the page says there is more (or has no page links at all): try the next number; the
       list stops by itself when that page has nothing new */
    if (!res.next && videos.length >= 8 && (!pg.hasPager || pg.last > pg.current)) { res.next = pagePath(path, pg.current + 1); res.guessed = true; }
    if (info.kind === 'search') res.title = res.title && !/^search/i.test(res.title) ? res.title : 'Results for “' + info.q + '”';
    res.diag = { bytes: html.length, links: doc.querySelectorAll('a[href]').length, videos: videos.length, ms: Date.now() - t0 };
    if (debug) { res.diag.doc = doc; res.diag.roots = roots; }
    log('list ' + path + ': ' + videos.length + ' videos, next=' + (res.next || '-') + (res.guessed ? ' (guessed)' : '') + ', page ' + res.current + '/' + res.last);
    return res;
  }

  function parseIndex(html, url, path, type, debug) {
    var doc = parseDoc(html), base = url || absUrl(path);
    var ents = extractEntities(doc, base, { types: [type], skipChrome: true });
    var info = classify(path), pg = pagination(doc, base, path);
    var next = pg.next;
    if (!next && ents.length >= 12 && (!pg.hasPager || pg.last > pg.current)) next = pagePath(path, pg.current + 1);
    log('index ' + path + ': ' + ents.length + ' ' + type + ', next=' + (next || '-') + ', page ' + pg.current + '/' + pg.last);
    var res = { type: type, path: path, title: pageTitle(doc), entities: ents, next: next, current: pg.current, last: pg.last, page: info.page || pg.current };
    if (debug) res.doc = doc;
    return res;
  }

  /* ---------- the video behind a watch page ---------- */
  function unesc(s) {
    return String(s).replace(/\\\//g, '/').replace(/\\u0026/gi, '&').replace(/\\u003d/gi, '=').replace(/\\x26/gi, '&').replace(/&amp;/g, '&').replace(/\\'/g, "'").replace(/\\"/g, '"');
  }

  /* KVS "function/0/" addresses: the file's hash is shuffled with a key derived from the player's license code. */
  function kvsToken(license) {
    license = String(license || '').replace(/\$/g, '');
    if (!/^\d+$/.test(license) || license.length < 8) return null;
    var vals = license.split('').map(Number);
    var mod = license.replace(/0/g, '1'), center = Math.floor(mod.length / 2), m;
    if (typeof BigInt === 'function') {
      var f = BigInt(mod.slice(0, center + 1)), b = BigInt(mod.slice(center)), d = f - b;
      if (d < 0) d = -d;
      m = String(BigInt(4) * d).slice(0, center + 1);
    } else {
      m = String(4 * Math.abs(parseInt(mod.slice(0, center + 1), 10) - parseInt(mod.slice(center), 10))).slice(0, center + 1);
    }
    var out = [];
    for (var i = 0; i < m.length; i++) {
      for (var off = 0; off < 4; off++) out.push(((vals[i + off] || 0) + Number(m.charAt(i))) % 10);
    }
    return out;
  }
  function kvsReal(url, license) {
    if (String(url).indexOf('function/0/') !== 0) return url;
    var rest = url.slice(11), q = rest.indexOf('?');
    var path = q < 0 ? rest : rest.slice(0, q), query = q < 0 ? '' : rest.slice(q);
    var parts = path.split('/'), tok = kvsToken(license), hash = parts[5];
    if (!tok || !hash || hash.length < 32) return null;
    var magic = hash.slice(0, 32).split('');
    for (var o = 31; o >= 0; o--) {
      var sum = 0;
      for (var k = o; k < tok.length; k++) sum += tok[k];
      var l = (o + sum) % 32, t = magic[o];
      magic[o] = magic[l]; magic[l] = t;
    }
    parts[5] = magic.join('') + hash.slice(32);
    return parts.join('/') + query;
  }

  function qualityOf(label, url) {
    var s = String(label || '') + ' ' + String(url || '').split('?')[0];
    var m = /(\d{3,4})\s*p/i.exec(s) || /[_\-.\/](\d{3,4})[_\-.\/]/.exec(String(url || '').split('?')[0]);
    if (m && +m[1] >= 144 && +m[1] <= 4320) return +m[1];
    if (/4k|2160/i.test(s)) return 2160;
    if (/2k|1440/i.test(s)) return 1440;
    if (/fhd|full\s*hd|1080/i.test(s)) return 1080;
    if (/\bhd\b|720/i.test(s)) return 720;
    if (/\bsd\b|480/i.test(s)) return 480;
    if (/360/.test(s)) return 360;
    if (/240/.test(s)) return 240;
    return 0;
  }

  function parseFlashvars(html) {
    var m = /(?:var\s+|window\.)?flashvars\s*=\s*\{([\s\S]*?)\}\s*;/.exec(html);
    if (!m) return null;
    var out = {}, re = /['"]?(\w+)['"]?\s*:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g, k;
    while ((k = re.exec(m[1]))) out[k[1]] = unesc(k[2] != null ? k[2] : k[3]);
    return Object.keys(out).length ? out : null;
  }

  var NOT_VIDEO = /(preview|trailer|teaser|thumb|screenshot|sprite|timeline|poster|\/ads?\/|banner|\/pv\/)/i;
  /** Every address a watch page gives for the video itself, best quality first. */
  function findSources(html, doc, base, ld) {
    var out = [], seen = {}, how = {}, tier = 1;
    function add(u, label, from) {
      if (!u) return;
      u = String(u).trim();
      var abs = resolve(unesc(u), base);
      if (!abs || !/^https?:/i.test(abs)) return;
      var key;
      try { var uu = new URL(abs); key = uu.hostname + uu.pathname.replace(/\/+$/, ''); } catch (e) { return; }
      var h = qualityOf(label, abs);
      if (seen[key]) { var s0 = seen[key]; if (!s0.h && h) { s0.h = h; s0.label = label || s0.label; } return; }
      var kind = /\.m3u8(\?|$)/i.test(abs) ? 'hls' : (/\.mpd(\?|$)/i.test(abs) ? 'dash' : 'mp4');
      var src = { url: abs, label: label ? clean(label) : (h ? h + 'p' : 'Video'), h: h, kind: kind, from: from, tier: tier };
      seen[key] = src; out.push(src);
      how[from] = (how[from] || 0) + 1;
      allowHost(abs);
    }
    var fv = null;
    try { fv = parseFlashvars(html); } catch (e) { log('flashvars: ' + e.message); }
    if (fv) {
      Object.keys(fv).forEach(function (k) {
        if (!/^video_(alt_)?url\d*$/.test(k) && k !== 'hlsUrl' && k !== 'hls_url') return;
        var real = kvsReal(fv[k], fv.license_code);
        if (real === null) { log('could not decode ' + k); return; }
        if (!/\/get_file\/|\.(mp4|m3u8|webm|m4v)(\?|\/|$)/i.test(real)) return;
        add(real, fv[k + '_text'] || '', 'flashvars');
      });
    }
    var vids = doc.querySelectorAll('video source[src], video[src], source[src][type^="video"]');
    for (var i = 0; i < vids.length; i++) {
      var el = vids[i];
      add(el.getAttribute('src'), el.getAttribute('title') || el.getAttribute('label') || el.getAttribute('data-quality') || el.getAttribute('res') || el.getAttribute('size'), 'video-tag');
    }
    if (ld && ld.contentUrl && !NOT_VIDEO.test(ld.contentUrl)) add(ld.contentUrl, '', 'json-ld');
    ['meta[property="og:video"]', 'meta[property="og:video:url"]', 'meta[property="og:video:secure_url"]', 'meta[name="twitter:player:stream"]'].forEach(function (sel) {
      var u = metaContent(doc, sel);
      if (u && /\.(mp4|m3u8|webm)(\?|$)/i.test(u)) add(u, '', 'meta');
    });
    var dl = doc.querySelectorAll('a[href*="/get_file/"], a[download][href]');
    for (var j = 0; j < dl.length; j++) add(dl[j].getAttribute('href'), clean(dl[j].textContent).slice(0, 24), 'download-link');
    /* what the page's own scripts mention (never the page's cards: their previews are other videos) */
    var scripts = doc.querySelectorAll('script:not([type="application/ld+json"])'), text = '', m, re;
    for (var k = 0; k < scripts.length; k++) text += '\n' + unesc(scripts[k].textContent);
    re = /function\/0\/(https?:\/\/[^'"\s<>\\]+)/gi;
    while ((m = re.exec(text))) {
      var real2 = kvsReal('function/0/' + m[1], fv && fv.license_code);
      if (real2) add(real2, '', 'function-url');
    }
    text = text.replace(/function\/0\/https?:\/\/[^'"\s<>\\]+/gi, ''); /* the obfuscated copies are not addresses */
    re = /https?:\/\/[^'"\s<>\\)]+\/get_file\/\d+\/[0-9a-f]{32}\/[^'"\s<>\\)]+/gi;
    while ((m = re.exec(text))) { if (!NOT_VIDEO.test(m[0])) add(m[0], '', 'get_file');}
    if (!out.length) { /* nothing of the usual kinds: any video file a script names (ad scripts do too, so only as a last resort) */
      tier = 2;
      re = /https?:\/\/[^'"\s<>\\)]+?\.(?:mp4|m3u8|webm|m4v)(?:\?[^'"\s<>\\)]*)?/gi;
      while ((m = re.exec(text))) { if (!NOT_VIDEO.test(m[0])) add(m[0], '', 'script-scan'); }
    }
    out.sort(function (a, b) { return (b.kind === 'mp4') - (a.kind === 'mp4') || b.h - a.h; });
    out.how = how;
    return out;
  }

  function parseDuration(s) {
    var m = /^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(String(s || '').trim());
    if (m) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + Math.round(+m[3] || 0);
    var d = parseDur(String(s || ''));
    return d ? d.sec : (/^\d+$/.test(String(s || '')) ? +s : 0);
  }

  function jsonLd(doc) {
    var els = doc.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < els.length; i++) {
      var data;
      try { data = JSON.parse(els[i].textContent); } catch (e) { continue; }
      var list = [].concat(data && data['@graph'] ? data['@graph'] : data);
      for (var j = 0; j < list.length; j++) {
        var t = list[j] && list[j]['@type'];
        if (t === 'VideoObject' || (Array.isArray(t) && t.indexOf('VideoObject') >= 0)) return list[j];
      }
    }
    return null;
  }

  function parseComments(doc) {
    var out = [], els = doc.querySelectorAll('[class*="comment"]');
    for (var i = 0; i < els.length && out.length < 40; i++) {
      var el = els[i];
      if (!/(^|[\s_-])(comment|comment-item|comments?__item|item-comment|comments?-item)([\s_-]|$)/i.test(cls(el)) && !/^comment[-_]?\d+$/i.test(el.id || '')) continue;
      if (el.querySelector('form, textarea')) continue;
      var te = el.querySelector('[class*="text"], [class*="content"], [class*="body"], [class*="message"], p');
      var ue = el.querySelector('[class*="user"], [class*="author"], [class*="name"]');
      var text = te ? clean(te.textContent) : '';
      if (text.length < 2 || text.length > 900) continue;
      var de = el.querySelector('[class*="date"], [class*="time"], time');
      out.push({ user: ue ? clean(ue.textContent).slice(0, 40) : '', text: text, date: de ? clean(de.textContent).slice(0, 30) : '' });
    }
    return out;
  }

  /** The part of a watch page around the title that holds the video's own tag / model / channel links (not the menus, nor the related cards). */
  function mainScope(doc, base, roots) {
    var el = doc.querySelector('h1');
    while (el && el.parentElement && el.parentElement !== doc.body && el.parentElement !== doc.documentElement) {
      el = el.parentElement;
      var as = el.querySelectorAll('a[href]');
      for (var i = 0; i < as.length; i++) {
        if (!entFrom(as[i], base) || inChrome(as[i]) || roots.some(function (r) { return r.contains(as[i]); })) continue;
        return el;
      }
    }
    return doc.body;
  }

  function parseWatch(html, url, path) {
    var doc = parseDoc(html), base = url || absUrl(path), info = videoOf(path) || { id: '', slug: '' };
    var ld = null;
    try { ld = jsonLd(doc); } catch (e) { /* no usable structured data */ }
    var related = extractVideos(doc, base, info.id), roots = related.roots || [];
    delete related.roots;
    var v = { id: info.id, slug: info.slug, path: path.split(/[?#]/)[0], title: '', thumb: null, desc: '', dur: 0, views: 0, rating: null, added: '', channel: null, models: [], tags: [], network: null, embed: '' };
    var h1 = doc.querySelector('h1');
    v.title = (h1 && clean(h1.textContent)) || (ld && clean(ld.name)) || metaContent(doc, 'meta[property="og:title"]') || (doc.title ? clean(doc.title).split(/\s[-|–—]\s/)[0] : '') || slugTitle(info.slug);
    var th = ld && ld.thumbnailUrl ? [].concat(ld.thumbnailUrl)[0] : metaContent(doc, 'meta[property="og:image"]');
    v.thumb = th ? resolve(typeof th === 'object' ? th.url : th, base) : null;
    v.desc = (ld && clean(ld.description)) || metaContent(doc, 'meta[property="og:description"]') || '';
    v.dur = ld && ld.duration ? parseDuration(ld.duration) : 0;
    v.added = (ld && (ld.uploadDate || ld.datePublished)) ? String(ld.uploadDate || ld.datePublished).slice(0, 10) : '';
    if (!v.added) { var te = doc.querySelector('time[datetime]'); if (te) v.added = te.getAttribute('datetime').slice(0, 10); }
    var stat = ld && ld.interactionStatistic;
    if (stat) [].concat(stat).forEach(function (x) {
      var it = x && x.interactionType, tt = it && typeof it === 'object' ? String(it['@type'] || '') : String(it || '');
      if (x && /Watch/i.test(tt) && x.userInteractionCount) v.views = parseCount(String(x.userInteractionCount));
    });
    var bodyText = (doc.body ? flat(doc.body) : '').slice(0, 20000);
    if (!v.views) { var vm = /(\d[\d.,]*\s?[KkMm]?)\s*views?\b/i.exec(bodyText); if (vm) v.views = parseCount(vm[1]); }
    var rm = /(\d{1,3})\s*%/.exec((doc.querySelector('[class*="rating"], [class*="like"]') || {}).textContent || '');
    if (rm && +rm[1] <= 100) v.rating = +rm[1];
    if (!v.dur) { var dd = doc.querySelector('[class*="duration"]'); var pd = dd && parseDur(clean(dd.textContent)); if (pd) v.dur = pd.sec; }

    /* tags / models / channel: the links around the video itself, not those inside the related cards or the menus */
    var scope = mainScope(doc, base, roots);
    var ents = extractEntities(scope, base, { exclude: roots, skipChrome: true, flat: true });
    var seenE = {};
    ents.forEach(function (e) {
      if (seenE[e.type + e.slug]) return;
      seenE[e.type + e.slug] = 1;
      if (e.type === 'channel') { if (!v.channel) v.channel = e; }
      else if (e.type === 'model') { if (v.models.length < 16) v.models.push(e); }
      else if (e.type === 'tag') { if (v.tags.length < 30) v.tags.push(e); }
      else if (e.type === 'network') { if (!v.network) v.network = e; }
    });
    var ifr = doc.querySelectorAll('iframe[src]');
    for (var i = 0; i < ifr.length && !v.embed; i++) {
      var ip = toPath(ifr[i].getAttribute('src'), base);
      if (ip && /\/embed\//i.test(ip)) v.embed = ip;
    }
    if (!v.embed && info.id) v.embed = '/embed/' + info.id;
    var sources = findSources(html, doc, base, ld);
    var comments = [];
    try { comments = parseComments(doc); } catch (e) { /* comments are optional */ }
    var diag = {
      bytes: html.length, flashvars: /flashvars/.test(html), ktPlayer: /kt_player/.test(html), videoTag: doc.querySelectorAll('video').length,
      m3u8: (html.match(/\.m3u8/g) || []).length, mp4: (html.match(/\.mp4/g) || []).length, getFile: (html.match(/get_file/g) || []).length,
      iframes: ifr.length, ld: !!ld, funcUrl: /function\/0\//.test(html), sources: sources.length, how: sources.how || {},
      related: related.length, models: v.models.length, tags: v.tags.length, channel: !!v.channel, comments: comments.length
    };
    log('watch ' + info.id + ': ' + sources.length + ' sources ' + JSON.stringify(diag.how) + ', ' + related.length + ' related');
    return { video: v, sources: sources, related: related, comments: comments, diag: diag };
  }

  /* ---------- the public API ---------- */
  var SECTIONS = [
    { key: 'latest', label: 'Latest', path: '/latest-updates/' },
    { key: 'popular', label: 'Most Popular', path: '/most-popular/' },
    { key: 'rated', label: 'Top Rated', path: '/top-rated/' }
  ];
  var INDEXES = [
    { type: 'tag', label: 'Tags', path: '/categories/' },
    { type: 'model', label: 'Models', path: '/models/' },
    { type: 'channel', label: 'Channels', path: '/sites/' },
    { type: 'network', label: 'Networks', path: '/networks/' }
  ];
  Site.sections = SECTIONS;
  Site.indexes = INDEXES;
  Site.trending = [];
  Site.searchSep = '-';

  function registerVideos(list) {
    list.forEach(function (v) {
      Site.videos[v.id] = Site.videos[v.id] ? mergeVideo(Site.videos[v.id], v) : v;
    });
    return list;
  }
  function mergeVideo(a, b) {
    Object.keys(b).forEach(function (k) {
      var x = b[k];
      if (x === null || x === '' || x === 0 || (Array.isArray(x) && !x.length)) return;
      a[k] = x;
    });
    return a;
  }
  Site.videos = {};

  function learnNav(doc, base) {
    var navs = doc.querySelectorAll('nav a[href], header a[href], [class*="menu"] a[href], [class*="nav"] a[href], #menu a[href]'), i;
    var secs = [], idx = [], seen = {};
    for (i = 0; i < navs.length; i++) {
      var p = toPath(navs[i].getAttribute('href'), base), t = clean(navs[i].textContent);
      if (!p || !t || t.length > 28) continue;
      var pp = p.split(/[?#]/)[0];
      if (seen[pp]) continue;
      var e = entityOf(pp);
      if (e && !e.slug) { seen[pp] = 1; idx.push({ type: e.type, label: '', path: pp, text: t }); continue; }
      if (/^\/[a-z0-9-]+\/?$/i.test(pp) && /(latest|new|updates|popular|top|rated|best|trending|longest|most|viewed|watched|recommended|featured|hot)/i.test(pp) && !/model|site|categor|tag|network|channel|pornstar|star|studio|search/i.test(pp)) {
        seen[pp] = 1; secs.push({ key: pp.replace(/\W+/g, ''), label: t, path: pp.charAt(pp.length - 1) === '/' ? pp : pp + '/' });
      }
    }
    if (secs.length) Site.sections = secs.slice(0, 8);
    if (idx.length) {
      var byType = {};
      idx.forEach(function (x) { (byType[x.type] = byType[x.type] || []).push(x); });
      var out = [];
      INDEXES.forEach(function (d) {
        var list = byType[d.type];
        if (!list) { out.push(d); return; }
        list.forEach(function (x) { out.push({ type: d.type, label: list.length > 1 ? d.label + ' (' + x.text + ')' : d.label, path: x.path }); });
      });
      Site.indexes = out;
      idx.forEach(function (x) { var pf = entityOf(x.path).prefix; if (pf) PREFIX[x.type] = pf; });
    }
  }
  function learnSearch(doc, base) {
    var form = doc.querySelector('form[data-url*="%QUERY%"]');
    if (form) {
      var tp = toPath(String(form.getAttribute('data-url')).replace('%QUERY%', 'QUERYTOKEN'), base);
      if (tp && tp.indexOf('QUERYTOKEN') >= 0) Site.searchTpl = tp.replace('QUERYTOKEN', '%QUERY%');
    }
    var as = doc.querySelectorAll('a[href*="/search/"]'), list = [], seen = {};
    for (var i = 0; i < as.length; i++) {
      var p = toPath(as[i].getAttribute('href'), base), t = clean(as[i].textContent);
      if (!p || !t || t.length > 40 || seen[p] || as[i].closest('form')) continue;
      var m = /^\/search\/([^\/?#]+)/i.exec(p);
      if (!m) continue;
      seen[p] = 1;
      list.push({ text: t, path: p.split('?')[0] });
      if (/\s/.test(t)) {
        if (/%20/.test(m[1])) Site.searchSep = '%20';
        else if (/\+/.test(m[1])) Site.searchSep = '+';
        else if (/-/.test(m[1])) Site.searchSep = '-';
      }
    }
    if (list.length) Site.trending = list.slice(0, 40);
  }

  /** The home page: its videos (as a first row), the menu it shows and the searches it calls trending. */
  Site.home = function () {
    return cached('home', 300000, function () {
      return Site.get('/').then(function (r) {
        var doc = parseDoc(r.text), base = r.url;
        try { learnNav(doc, base); learnSearch(doc, base); } catch (e) { log('home nav: ' + e.message); }
        var videos = extractVideos(doc, base, null);
        delete videos.roots;
        registerVideos(videos);
        log('home: ' + videos.length + ' videos, ' + Site.sections.length + ' sections, ' + Site.trending.length + ' trending');
        return { videos: videos, trending: Site.trending, sections: Site.sections, indexes: Site.indexes };
      });
    });
  };

  /** A list of videos: a section, a search, a tag / model / channel page. */
  Site.list = function (path, o) {
    o = o || {};
    return cached('list:' + path, o.ttl || 300000, function () {
      return Site.get(path).then(function (r) {
        var res = parseList(r.text, r.url, path);
        registerVideos(res.videos);
        Site.learnEntities(res);
        return res;
      });
    });
  };

  /** One page of an index of tags / models / channels / networks. */
  Site.index = function (type, path, o) {
    o = o || {};
    return cached('index:' + path, o.ttl || 600000, function () {
      return Site.get(path, { bg: o.bg }).then(function (r) {
        var res = parseIndex(r.text, r.url, path, type);
        Site.indexAdd(res.entities);
        return res;
      });
    });
  };

  Site.search = function (q, page) {
    return Site.list(Site.searchPath(q, page || 1));
  };
  Site.searchPath = function (q, page) {
    var term = clean(q), sep = Site.searchSep, enc;
    if (sep === '%20') enc = encodeURIComponent(term);
    else if (sep === '+') enc = encodeURIComponent(term).replace(/%20/g, '+');
    else enc = encodeURIComponent(term.replace(/\s+/g, '-'));
    var base = (Site.searchTpl || '/search/%QUERY%/').replace('%QUERY%', enc);
    return page > 1 ? pagePath(base, page) : base;
  };

  /** A watch page with everything on it, and the video's own file addresses. */
  Site.watch = function (path) {
    var key = (videoOf(path) || {}).id || path;
    return cached('watch:' + key, 600000, function () {
      return Site.get(path).then(function (r) {
        var res = parseWatch(r.text, r.url, path);
        res.page = path;
        registerVideos(res.related);
        var self = res.video;
        Site.videos[self.id] = Site.videos[self.id] ? mergeVideo(Site.videos[self.id], self) : self;
        Site.indexAdd([].concat(self.channel || [], self.models, self.tags, self.network || []));
        if (res.sources.length) return res;
        /* no address on the page itself: the player's own page (KVS "embed") often has it */
        var ep = self.embed;
        if (!ep) return res;
        return Site.get(ep).then(function (e) {
          var d2 = parseDoc(e.text), s2 = findSources(e.text, d2, e.url, null);
          log('embed ' + ep + ': ' + s2.length + ' sources');
          if (s2.length) { res.sources = s2; res.diag.embedSources = s2.length; }
          return res;
        }, function (err) { log('embed ' + ep + ': ' + err.message); return res; });
      });
    });
  };

  Site.localEntities = function () { return IDX; };

  /* ---------- the local index behind search suggestions ---------- */
  var IDX = { tag: [], model: [], channel: [], network: [] }, IDXKEY = {}, persistT = 0, ready = null;
  Site.indexSize = function () { return IDX.tag.length + IDX.model.length + IDX.channel.length + IDX.network.length; };
  Site.indexCounts = function () { return { tags: IDX.tag.length, models: IDX.model.length, channels: IDX.channel.length, networks: IDX.network.length }; };

  Site.indexAdd = function (list) {
    var n = 0;
    (list || []).forEach(function (e) {
      if (!e || !e.slug || !IDX[e.type]) return;
      var k = e.type + ':' + e.slug, cur = IDXKEY[k];
      if (cur) {
        if (!cur.thumb && e.thumb) cur.thumb = e.thumb;
        if (!cur.count && e.count) cur.count = e.count;
        if (e.name && e.name.length > cur.name.length && norm(e.name).indexOf(norm(cur.name)) === 0) { cur.name = e.name; cur.k = norm(e.name); }
        return;
      }
      var rec = { type: e.type, prefix: e.prefix || PREFIX[e.type], slug: e.slug, name: e.name || slugTitle(e.slug), path: e.path || entPath(e.type, e.slug, e.prefix), thumb: e.thumb || null, count: e.count || 0 };
      rec.k = norm(rec.name);
      IDXKEY[k] = rec;
      IDX[e.type].push(rec);
      n++;
    });
    if (n) persistSoon();
    return n;
  };
  Site.learnEntities = function (res) {
    var all = [];
    TYPES.forEach(function (t) { if (res.related && res.related[t]) all = all.concat(res.related[t]); });
    res.videos.forEach(function (v) { all = all.concat(v.channel || [], v.models, v.tags, v.network || []); });
    Site.indexAdd(all);
  };
  Site.lookup = function (type, slug) { return IDXKEY[type + ':' + slug] || null; };

  var TYPE_RANK = { model: 0, channel: 1, network: 2, tag: 3 };
  /** Matching tags / models / channels for what has been typed: models and channels first, tags below them. */
  Site.suggest = function (q, limit) {
    var n = norm(q);
    if (!n) return [];
    var toks = n.split(' ');
    function score(e) {
      var k = e.k;
      if (k === n) return 100;
      if (k.indexOf(n) === 0) return 80;
      var words = k.split(' ');
      for (var i = 0; i < words.length; i++) if (words[i].indexOf(n) === 0) return 60;
      if (toks.length > 1 && toks.every(function (t) { return k.indexOf(t) >= 0; })) return 45;
      if (k.indexOf(n) >= 0) return 30;
      return 0;
    }
    var hits = [];
    TYPES.forEach(function (t) {
      IDX[t].forEach(function (e) { var s = score(e); if (s) hits.push({ e: e, s: s, top: t === 'model' || t === 'channel' ? 0 : 1 }); });
    });
    hits.sort(function (a, b) {
      return a.top - b.top || b.s - a.s || (b.e.count || 0) - (a.e.count || 0) || TYPE_RANK[a.e.type] - TYPE_RANK[b.e.type] || a.e.name.length - b.e.name.length;
    });
    limit = limit || 12;
    var top = hits.filter(function (h) { return !h.top; }), low = hits.filter(function (h) { return h.top; });
    var tagRows = Math.min(low.length, Math.max(3, limit - top.length)), topRows = Math.min(top.length, limit - tagRows);
    return top.slice(0, topRows).concat(low.slice(0, limit - topRows)).map(function (h) { return h.e; });
  };

  /* the entity pages that exist at the typed name's address (a model that the index does not hold yet) */
  var probed = {};
  var completeTypes = {};   /* types whose whole index list has been read */
  Site.probe = function (q) {
    var slug = slugify(q);
    if (slug.length < 3 || probed[slug]) return probed[slug] || Promise.resolve([]);
    var jobs = [['model', 'models'], ['channel', 'sites'], ['tag', 'categories']].map(function (d) {
      var type = d[0], prefix = PREFIX[type] || d[1];
      if (IDXKEY[type + ':' + slug] || completeTypes[type]) return Promise.resolve(null);
      var path = entPath(type, slug, prefix);
      return Site.list(path, { ttl: 600000 }).then(function (res) {
        var fin = classify(res.finalPath || path);
        if (res.videos.length && res.title && fin.kind === 'entity' && fin.slug === slug) {
          var rec = { type: type, prefix: prefix, slug: slug, name: res.title.replace(/\s*(videos?|porn|movies?)$/i, '') || slugTitle(slug), path: path, thumb: res.thumb, count: res.count };
          Site.indexAdd([rec]);
          return rec;
        }
        return null;
      }, function () { return null; });
    });
    probed[slug] = Promise.all(jobs).then(function (r) { return r.filter(Boolean); });
    return probed[slug];
  };

  /* persistence (IndexedDB; the index is rebuilt from the site when it is not available) */
  function idb() {
    return new Promise(function (res) {
      try {
        var r = G.indexedDB.open('novareel', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function kvGet(k) {
    return idb().then(function (db) {
      if (!db) return null;
      return new Promise(function (res) {
        try {
          var q = db.transaction('kv').objectStore('kv').get(k);
          q.onsuccess = function () { res(q.result == null ? null : q.result); };
          q.onerror = function () { res(null); };
        } catch (e) { res(null); }
      });
    });
  }
  function kvSet(k, v) {
    return idb().then(function (db) {
      if (!db) return false;
      return new Promise(function (res) {
        try {
          var tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(v, k);
          tx.oncomplete = function () { res(true); };
          tx.onerror = function () { res(false); };
        } catch (e) { res(false); }
      });
    });
  }
  Site.kvGet = kvGet; Site.kvSet = kvSet;
  function persistSoon() {
    if (persistT) return;
    persistT = setTimeout(function () {
      persistT = 0;
      var slim = {};
      TYPES.forEach(function (t) { slim[t] = IDX[t].map(function (e) { return [e.slug, e.name, e.prefix, e.thumb, e.count]; }); });
      kvSet('index', slim);
    }, 2500);
  }
  /** Loads the saved index once; resolves when the suggestions can use it. */
  Site.ready = function () {
    if (!ready) {
      ready = kvGet('index').then(function (slim) {
        if (!slim) return;
        TYPES.forEach(function (t) {
          Site.indexAdd((slim[t] || []).map(function (a) { return { type: t, slug: a[0], name: a[1], prefix: a[2], thumb: a[3], count: a[4] }; }));
        });
        persistT = persistT || 0;
        log('index loaded: ' + Site.indexSize() + ' entries');
      }, function () { /* no saved index */ });
    }
    return ready;
  };

  /* Reads the site's own indexes in the background (page after page), so that search can suggest what exists. */
  var crawling = false, crawlStop = false;
  Site.crawlRunning = function () { return crawling; };
  Site.crawlStop = function () { crawlStop = true; };
  Site.crawl = function (progress) {
    if (crawling) return Promise.resolve();
    crawling = true; crawlStop = false;
    var LIMIT = { tag: 12, model: 60, channel: 40, network: 8 };
    return Site.ready().then(function () { return kvGet('crawl'); }).then(function (state) {
      state = state || {};
      return Promise.all(Site.indexes.map(function (ix) {
        var st = state[ix.path] || { next: ix.path, pages: 0, done: false };
        if (st.done) { if (st.pages < LIMIT[ix.type]) completeTypes[ix.type] = true; return null; }
        return (async function () {
          var next = st.next || ix.path, fails = 0;
          while (next && st.pages < LIMIT[ix.type] && !crawlStop) {
            try {
              var res = await Site.index(ix.type, next, { bg: true, ttl: 60000 });
              st.pages++; fails = 0;
              if (!res.entities.length) { st.done = true; break; }
              next = res.next; st.next = next;
              if (!next) st.done = true;
              if (progress) progress(Site.indexCounts());
            } catch (e) {
              if (e.kind === 'notfound' || e.kind === 'challenge') { st.done = true; break; }
              if (++fails > 2) break;
              await sleep(1500);
            }
            await sleep(400);
          }
          if (st.pages >= LIMIT[ix.type]) st.done = true;
          else if (st.done) completeTypes[ix.type] = true;   /* the whole list is known: no need to look for names one by one */
          state[ix.path] = st;
          kvSet('crawl', state);
        })();
      }));
    }).then(function () { crawling = false; log('index crawl finished: ' + Site.indexSize() + ' entries'); persistSoon(); },
      function (e) { crawling = false; log('crawl: ' + (e && e.message)); });
  };

  /* ---------- the page report: what the parsers saw, for when something does not show up ---------- */
  function outline(el, max) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone.querySelectorAll('script, style, svg, noscript').forEach(function (n) { n.remove(); });
    var all = clone.querySelectorAll('*');
    [clone].concat([].slice.call(all)).forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (at) {
        if (at.name === 'style' || at.name === 'srcset' || at.name === 'data-srcset') n.removeAttribute(at.name);
        else if (at.value.length > 48) n.setAttribute(at.name, at.value.slice(0, 22) + '…' + at.value.slice(-16));
      });
    });
    var h = clone.outerHTML.replace(/\s+/g, ' ').replace(/>\s+</g, '><');
    return h.length > max ? h.slice(0, max) + '…' : h;
  }
  Site.outline = outline;

  /** Fetches the main pages and says what was found on each (status, size, videos, next page, ...). */
  Site.report = async function (extraPaths) {
    var lines = [], paths = ['/', Site.sections[0] ? Site.sections[0].path : '/latest-updates/'];
    Site.indexes.forEach(function (ix) { paths.push(ix.path); });
    (extraPaths || []).forEach(function (p) { if (p) paths.push(p); });
    var seen = {}, sample = null;
    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      if (seen[p]) continue;
      seen[p] = 1;
      try {
        var r = await Site.get(p, { fresh: true, timeout: 20000 });
        var info = classify(p), l;
        if (info.kind === 'index') {
          var ix = parseIndex(r.text, r.url, p, info.type, false);
          l = p + ' → ' + r.status + ', ' + r.text.length + ' B, ' + ix.entities.length + ' ' + info.type + 's, next ' + (ix.next || '-') + ', page ' + ix.current + '/' + ix.last;
          if (ix.entities[0]) l += ', e.g. ' + ix.entities[0].name + ' ' + ix.entities[0].path + (ix.entities[0].thumb ? ' (+pic)' : ' (no pic)');
        } else {
          var ls = parseList(r.text, r.url, p, true);
          l = p + ' → ' + r.status + ', ' + r.text.length + ' B, ' + ls.videos.length + ' videos, next ' + (ls.next || '-') + (ls.guessed ? ' (guess)' : '') + ', page ' + ls.current + '/' + ls.last +
            ', sorts ' + ls.sorts.length + ', related ' + TYPES.map(function (t) { return t[0] + (ls.related[t] ? ls.related[t].length : 0); }).join(' ');
          var f = ls.videos[0];
          if (f) {
            l += '\n   first: ' + f.title.slice(0, 50) + ' | ' + f.path + ' | thumb ' + (f.thumb ? 'yes' : 'NO') + ' | ' + f.durText + ' | ' + f.views + ' views | ' + (f.rating == null ? '-' : f.rating + '%') +
              ' | ch ' + (f.channel ? f.channel.name : '-') + ' | models ' + f.models.length + ' | prev ' + (f.preview ? 'yes' : 'no');
            if (!sample) sample = { path: f.path, el: (ls.diag.roots[0] || null) };
            if (!seen.outlined && ls.diag.roots[0]) { seen.outlined = 1; l += '\n   card: ' + outline(ls.diag.roots[0], 900); }
          } else {
            var title = (ls.diag.doc.title || '').slice(0, 80);
            l += '\n   title: ' + title + ' | ' + outline(ls.diag.doc.body, 400);
          }
        }
        lines.push(l);
      } catch (e) {
        lines.push(p + ' → ' + (e.kind || 'error') + ': ' + e.message + (e.status ? ' (' + e.status + ')' : ''));
      }
    }
    if (sample) {
      try {
        var w = await Site.get(sample.path, { fresh: true });
        var pw = parseWatch(w.text, w.url, sample.path);
        lines.push(sample.path + ' → ' + w.status + ', ' + w.text.length + ' B, ' + pw.sources.length + ' sources ' + JSON.stringify(pw.diag.how) + '\n   ' + JSON.stringify(pw.diag));
        pw.sources.slice(0, 3).forEach(function (s) { lines.push('   src ' + s.label + ' ' + s.kind + ' ' + s.url.replace(/^(https?:\/\/[^\/]+)(\/[^?]{0,40}).*$/, '$1$2…')); });
        lines.push('   page: models ' + pw.video.models.length + ', tags ' + pw.video.tags.length + ', channel ' + (pw.video.channel ? pw.video.channel.name : '-') + ', related ' + pw.related.length);
      } catch (e) { lines.push(sample.path + ' → ' + (e.kind || 'error') + ': ' + e.message); }
    }
    return lines.join('\n');
  };
  Site.logText = function () { return LOG.join('\n'); };

  /* pure helpers, for tests */
  Site._ = { toPath: toPath, classify: classify, kvsToken: kvsToken, kvsReal: kvsReal, qualityOf: qualityOf, parseCount: parseCount, parseDur: parseDur,
    pagePath: pagePath, pageNumOf: pageNumOf, parseFlashvars: parseFlashvars, findSources: findSources, parseList: parseList, parseIndex: parseIndex,
    parseWatch: parseWatch, extractVideos: extractVideos, extractEntities: extractEntities, norm: norm, slugify: slugify, parseDuration: parseDuration, outline: outline };
  G.Site = Site;
})(typeof window !== 'undefined' ? window : globalThis);
