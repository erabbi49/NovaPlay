/* NovaReel player: where a video's file addresses come from, how they are loaded, the small player that plays inside
   lists (Inline) and the full player of the watch page (PlayerBox).
   Two <video> elements are used and swap jobs: one plays inside the lists, one in the full player. Opening the player
   from a playing card hands the playing element over, so the video carries on without a restart. */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, doc = G.document, D = NR.D, N = NR.N, Site = G.Site;

  /* ---------- which file to play ---------- */
  var Sources = NR.Sources = {
    /** {sources, res} for a video record (the site's watch page, cached by Site). */
    get: function (v) {
      return Site.watch(v.path).then(function (res) { return { sources: res.sources.slice(), res: res }; });
    },
    /** The file to start with for a wanted quality ('best', '1080', '720' ...). */
    pick: function (list, pref) {
      var mp = list.filter(function (s) { return s.kind === 'mp4'; }).sort(function (a, b) { return (b.h || 0) - (a.h || 0); });
      if (!mp.length) return list.filter(function (s) { return s.kind === 'hls'; })[0] || list[0] || null;
      if (pref === 'best') return mp[0];
      var want = parseInt(pref, 10) || 720;
      for (var i = 0; i < mp.length; i++) if ((mp[i].h || 480) <= want) return mp[i];
      return mp[mp.length - 1];
    },
    label: function (s) { return s.h ? s.h + 'p' : (s.label || 'Video'); }
  };

  /* ---------- loading a file into a <video> (own server first, then the plain address, then other qualities) ---------- */
  var hlsPromise = null;
  function ensureHls() {
    if (G.Hls) return Promise.resolve(G.Hls);
    if (!hlsPromise) {
      hlsPromise = new Promise(function (res, rej) {
        var s = doc.createElement('script');
        s.src = 'hls.light.min.js';
        s.onload = function () { if (G.Hls) res(G.Hls); else rej(new Error('hls.js missing')); };
        s.onerror = function () { hlsPromise = null; rej(new Error('hls.js did not load')); };
        doc.head.appendChild(s);
      });
    }
    return hlsPromise;
  }
  function attemptsOf(list, first) {
    var rest = list.filter(function (s) { return s !== first; });
    var fq = first ? (first.h || 480) : 480;
    var lower = rest.filter(function (s) { return s.kind === 'mp4' && (s.h || 480) <= fq; }).sort(function (a, b) { return (b.h || 0) - (a.h || 0); });
    var higher = rest.filter(function (s) { return s.kind === 'mp4' && (s.h || 480) > fq; }).sort(function (a, b) { return (a.h || 0) - (b.h || 0); });
    var other = rest.filter(function (s) { return s.kind !== 'mp4'; });
    var out = [];
    [first].concat(lower, higher, other).forEach(function (s) {
      if (!s) return;
      if (s.kind === 'mp4') out.push({ s: s, local: true });
      out.push({ s: s, local: false });
    });
    return out;
  }
  var Loader = NR.Loader = {
    clear: function (el) {
      clearTimeout(el._wd);
      if (el._hls) { try { el._hls.destroy(); } catch (e) { /* already gone */ } el._hls = null; }
      el._gen = (el._gen || 0) + 1; el._att = null; el._list = null; el._cur = null; el._start = 0; el._vid = null; el._hlsWait = null;
      try { el.pause(); } catch (e) { /* nothing playing */ }
      if (el.getAttribute('src') !== null) { el.removeAttribute('src'); try { el.load(); } catch (e) { /* ignore */ } }
    },
    /** Starts loading [first] (of [list]); returns the attempt made, or null when there is nothing to try. */
    start: function (el, list, first, o) {
      o = o || {};
      Loader.clear(el);
      el._list = list; el._att = attemptsOf(list, first); el._ai = -1; el._start = o.startAt || 0;
      return Loader.advance(el);
    },
    /** The next attempt after a failure (resumes at [resumeAt] when given); null when all have been tried. */
    advance: function (el, resumeAt) {
      if (!el._att) return null;
      if (resumeAt != null && resumeAt > 0) el._start = resumeAt;
      clearTimeout(el._wd);
      if (el._hls) { try { el._hls.destroy(); } catch (e) { /* gone */ } el._hls = null; }
      el._hlsWait = null;
      while (++el._ai < el._att.length) {
        var a = el._att[el._ai], url = a.s.url, gen = ++el._gen;
        N.allowMedia(url);
        if (a.local) {
          var lu = N.proxyUrl(url);
          if (!lu) continue;
          el._cur = a; el.src = lu; try { el.load(); } catch (e) { /* ignore */ }
        } else if (a.s.kind === 'hls') {
          el._cur = a;
          if (el.canPlayType('application/vnd.apple.mpegurl')) { el.src = url; try { el.load(); } catch (e) { /* ignore */ } }
          else (function (g, u) {
            /* play() waits for this (see Loader.play): attaching hls.js loads the element afresh, and a play() asked for
               before that would be dropped by the browser */
            var w = el._hlsWait = ensureHls().then(function (Hls) {
              if (el._hlsWait === w) el._hlsWait = null;
              if (el._gen !== g) return;
              if (!Hls.isSupported()) { el.dispatchEvent(new G.Event('error')); return; }
              var hls = new Hls({ maxBufferLength: 40, enableWorker: true });
              el._hls = hls;
              hls.on(Hls.Events.ERROR, function (ev, d) { if (d && d.fatal) el.dispatchEvent(new G.Event('error')); });
              hls.loadSource(u); hls.attachMedia(el);
            }, function () {
              if (el._hlsWait === w) el._hlsWait = null;
              if (el._gen === g) el.dispatchEvent(new G.Event('error'));
            });
          })(gen, url);
        } else {
          el._cur = a; el.src = url; try { el.load(); } catch (e) { /* ignore */ }
        }
        Loader.watchdog(el, 18000);
        return a;
      }
      return null;
    },
    /** If the file has not started within [ms], it counts as an error. */
    watchdog: function (el, ms) {
      clearTimeout(el._wd);
      el._wd = setTimeout(function () { if (el._cur && el.readyState < 2) el.dispatchEvent(new G.Event('error')); }, ms);
    },
    play: function (el) {
      var p, w = el._hlsWait, g = el._gen;
      if (w) return w.then(function () { return el._gen === g ? Loader.play(el) : undefined; });   /* hls.js is still being set up */
      try { p = el.play(); } catch (e) { return Promise.reject(e); }
      return p && p.then ? p : Promise.resolve();
    },
    /** The site answers an address it does not like with a short "only on the site" clip: far shorter than the video. */
    looksBlocked: function (el, rec) {
      var d = el.duration;
      if (el._cur && el._cur.s && el._cur.s.from === 'card') return false;   /* a card's own preview is short on purpose */
      return !!(rec && rec.dur >= 120 && isFinite(d) && d > 0 && d < 180 && d < rec.dur * 0.2);
    }
  };

  /* ---------- the two <video> elements ---------- */
  var EVENTS = ['loadedmetadata', 'durationchange', 'canplay', 'playing', 'pause', 'play', 'waiting', 'timeupdate', 'progress', 'ended', 'error', 'volumechange', 'stalled', 'seeked'];
  function makeVideo(role) {
    var v = doc.createElement('video');
    v.className = 'vid'; v.preload = 'auto'; v.controls = false; v.muted = true; v.playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('disableremoteplayback', '');
    v._role = role;
    EVENTS.forEach(function (n) {
      v.addEventListener(n, function (e) {
        try {
          if (v._role === 'inline') Inline.onVideo(n, v, e);
          else if (Player.owner) Player.owner.onVideo(n, v, e);
        } catch (x) { NR.err(x, 'video ' + n); }
      });
    });
    v.addEventListener('loadedmetadata', function () {
      clearTimeout(v._wd);
      if (v._start > 0) { try { v.currentTime = v._start; } catch (e) { /* not seekable yet */ } v._start = 0; }
    });
    v.addEventListener('playing', function () { clearTimeout(v._wd); });
    return v;
  }
  var Player = NR.Player = { inlineEl: makeVideo('inline'), mainEl: makeVideo('main'), owner: null };
  Player.mainPlaying = function () {
    var m = Player.mainEl;
    return !!(Player.owner && m._role === 'main' && !m.paused && !m.ended && m.getAttribute('src'));
  };
  Player.pauseMain = function () { var m = Player.mainEl; if (Player.owner && !m.paused) { try { m.pause(); } catch (e) { /* ignore */ } } };
  /** The inline element becomes the player's element (it keeps playing), the old player's element becomes the inline one. */
  Player.swap = function () {
    var a = Player.inlineEl, b = Player.mainEl;
    if (b.parentNode) b.parentNode.removeChild(b);
    Loader.clear(b);
    b.muted = true;
    Player.mainEl = a; Player.inlineEl = b;
    a._role = 'main'; b._role = 'inline';
  };

  /* ---------- a seek bar that can be dragged (used by the inline player and the full player) ---------- */
  NR.Seek = {
    /** api: {dur(): seconds, seek(t), paint(fraction, seconds, dragging)} */
    bind: function (track, api) {
      var drag = false, pid = null, f = 0;
      function frac(e) { var r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))); }
      track.addEventListener('pointerdown', function (e) {
        if (e.button != null && e.button > 0) return;
        var d = api.dur();
        e.stopPropagation();
        if (!d) return;
        drag = true; pid = e.pointerId;
        try { track.setPointerCapture(pid); } catch (x) { /* ignore */ }
        track.classList.add('drag');
        f = frac(e); api.paint(f, f * d, true);
        e.preventDefault();
      });
      track.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== pid) return;
        f = frac(e); api.paint(f, f * api.dur(), true);
        e.preventDefault();
      });
      function up(e, cancel) {
        if (!drag || (e && e.pointerId !== pid)) return;
        drag = false; track.classList.remove('drag');
        try { track.releasePointerCapture(pid); } catch (x) { /* ignore */ }
        var d = api.dur();
        if (!cancel && d) api.seek(f * d);
        api.paint(f, f * d, false);
        if (api.end) api.end(!cancel);
      }
      track.addEventListener('pointerup', function (e) { e.stopPropagation(); up(e, false); });
      track.addEventListener('pointercancel', function (e) { up(e, true); });
      track.addEventListener('click', function (e) { e.stopPropagation(); });
    }
  };
  function setW(el, f) { if (el) el.style.width = Math.max(0, Math.min(1, f || 0)) * 100 + '%'; }
  function setL(el, f) { if (el) el.style.left = Math.max(0, Math.min(1, f || 0)) * 100 + '%'; }
  function durOf(el, rec) { return isFinite(el.duration) && el.duration > 0 ? el.duration : ((rec && rec.dur) || 0); }
  function bufEnd(el) {
    try { var b = el.buffered; return b && b.length ? b.end(b.length - 1) : 0; } catch (e) { return 0; }
  }

  /* ---------- playing inside the lists ---------- */
  var Inline = NR.Inline = (function () {
    var io = null, ratios = new Map(), cur = null, tok = 0, selT = 0, fails = 0, coolUntil = 0;
    var ST = ['act', 'busy', 'on', 'pa', 'end'];

    function el() { return Player.inlineEl; }
    function canAuto() {
      if (!D.set.autoplay || doc.hidden || Date.now() < coolUntil) return false;
      var b = doc.body.classList;
      if (b.contains('modal') || b.contains('searching') || b.contains('fsmode') || b.contains('pip')) return false;
      return true;
    }
    function observe(card) {
      var m = card.querySelector('.vm');
      if (!m || !('IntersectionObserver' in G)) return;
      card._m = m;
      if (!io) io = new G.IntersectionObserver(onIo, { threshold: [0, 0.2, 0.4, 0.55, 0.7, 0.85, 1] });
      io.observe(m);
    }
    function forget(card) {
      var m = card._m;
      if (!m) return;
      if (io) io.unobserve(m);
      ratios.delete(m);
      if (cur && cur.card === card) stop();
    }
    function onIo(es) {
      es.forEach(function (e) { ratios.set(e.target, e.isIntersecting ? e.intersectionRatio : 0); });
      sched();
    }
    function sched(ms) { if (selT) return; selT = setTimeout(select, ms == null ? 240 : ms); }

    /* The part of the screen the person can really see: under the sticky bars (top bar, filter row, the player) and above the tab bar. */
    function view() {
      var vh = G.innerHeight || 700, top = 0, bot = vh, pg = doc.querySelector('.page.on');
      if (pg) {
        var st = pg.querySelectorAll('.bar, .stk, .wpv');
        for (var i = 0; i < st.length; i++) {
          var r = st[i].getBoundingClientRect(), tv = parseFloat(G.getComputedStyle(st[i]).top) || 0;
          if (r.height > 0 && r.top <= tv + 1.5 && r.bottom > top) top = r.bottom;
        }
      }
      var tb = doc.getElementById('tabs');
      if (tb && !doc.body.classList.contains('nonav')) { var tr = tb.getBoundingClientRect(); if (tr.height > 0 && tr.top < bot) bot = tr.top; }
      return { top: top, bot: Math.max(top + 1, bot) };
    }
    function seen(rc, vw) {
      var h = rc.height || 1;
      return Math.max(0, Math.min(rc.bottom, vw.bot) - Math.max(rc.top, vw.top)) / h;
    }
    var lastScroll = 0, scT = 0;
    doc.addEventListener('scroll', function () {
      lastScroll = Date.now();
      if (scT) return;
      scT = setTimeout(function () { scT = 0; sched(0); }, 160);
    }, true);

    function select() {
      selT = 0;
      var auto = canAuto(), vw = view(), mid = vw.top + (vw.bot - vw.top) * 0.42, best = null, bs = -1e9;
      ratios.forEach(function (r, m) {
        if (!m.isConnected) { ratios.delete(m); if (io) io.unobserve(m); return; }
        if (r < 0.55) return;   /* the observer's number counts the bars as see-through, so it can only be too generous */
        var card = m.closest('.vc');
        if (!card || card._noinline) return;
        var rc = m.getBoundingClientRect(), vis = seen(rc, vw);
        if (vis < 0.55) return;
        var score = vis * 1000 - Math.abs(rc.top + rc.height / 2 - mid);
        if (score > bs) { bs = score; best = m; }
      });
      if (cur) {
        var cm = cur.card._m, gone = !cm || !cm.isConnected || seen(cm.getBoundingClientRect(), vw) < (cur.user ? 0.2 : 0.4);
        if (gone || (!auto && !cur.user)) { stop(); }
        else if (cur.user || !best || best === cm) return;
      }
      if (auto && best) {
        if (Date.now() - lastScroll < 150) { sched(170); return; }   /* a new one starts only when the scrolling has settled */
        start(best.closest('.vc'), false);
      }
    }

    function stop() {
      if (!cur) return;
      var c = cur; cur = null; tok++;
      var e = el();
      clearTimeout(e._wd);
      try { e.pause(); } catch (x) { /* nothing */ }
      Loader.clear(e);
      if (e.parentNode) e.parentNode.removeChild(e);
      ST.forEach(function (k) { c.card.classList.remove(k); });
      paintIcons(c.card, false);
      setW(c.card.querySelector('.sk-p'), 0); setW(c.card.querySelector('.sk-b'), 0);
    }
    function fail(t, why) {
      if (t !== tok || !cur) return;
      var c = cur.card;
      NR.log('inline failed (' + (why && why.message ? why.message : why) + ') for ' + cur.v.id);
      stop();
      c._noinline = true;
      c.classList.add('nofail');
      fails++;
      if (fails >= 3 && why && why.kind && why.kind !== 'notfound') {
        coolUntil = Date.now() + 90000; fails = 0;
        NR.toast('Autoplay is paused for a moment: the site is not answering. Videos still open in the player.', 3600);
      }
    }

    /** Starts [card]'s video inside the card. user: the person pressed the small play icon. */
    function start(card, user) {
      var v = card._v;
      if (!v || card.classList.contains('skc')) return;
      if (card._noinline) { if (user) NR.Nav.openVideo(v, card); return; }
      if (cur && cur.card === card) {
        if (user && el().paused) resume();
        return;
      }
      stop();
      var t = ++tok, e = el();
      cur = { card: card, v: v, tok: t, user: !!user, list: null, s: null };
      ST.forEach(function (k) { card.classList.remove(k); });
      card.classList.add('act', 'busy');
      if (user) Player.pauseMain();   /* pressing a card's play icon takes over from the player; a preview that starts by itself does not */
      var vt = card.querySelector('.vt');
      card._m.insertBefore(e, vt ? vt.nextSibling : card._m.firstChild);
      e.muted = NR.S.muted || Player.mainPlaying();   /* never talks over the video being watched */
      bindSeek(card);
      paintIcons(card, true);
      Sources.get(v).then(function (r) {
        if (t !== tok) return;
        var list = r.sources;
        if (!list.length && v.preview) list = [{ url: v.preview, kind: 'mp4', label: 'Preview', h: 240, from: 'card' }];
        var s = Sources.pick(list, D.set.feedQ);
        if (!s) { fail(t, 'no video address'); return; }
        cur.list = list; cur.s = s;
        if (!Loader.start(e, list, s, { startAt: 0 })) { fail(t, 'nothing to try'); return; }
        e._vid = v.id;
        play(e, t);
      }, function (err) { fail(t, err); });
    }
    function play(e, t) {
      Loader.play(e).catch(function (err) {
        if (t !== tok || !cur || e !== el()) return;
        if (err && err.name === 'NotAllowedError') {
          if (!e.muted) { e.muted = true; NR.S.muted = true; paintIcons(cur.card, true); play(e, t); return; }
          cur.card.classList.remove('busy'); cur.card.classList.add('pa'); paintIcons(cur.card, true);
        }
      });
    }
    function resume() {
      if (!cur) return;
      var e = el();
      cur.card.classList.remove('pa');
      if (e.ended) { try { e.currentTime = 0; } catch (x) { /* ignore */ } }
      play(e, cur.tok);
    }
    function toggle() {
      if (!cur) return;
      var e = el();
      if (e.paused || e.ended) { cur.user = true; resume(); }
      else { cur.user = true; try { e.pause(); } catch (x) { /* ignore */ } }
    }
    function toggleMute() {
      var e = el(), unmute = e.muted;
      NR.S.muted = !unmute;
      e.muted = !unmute;
      if (unmute) { try { e.volume = 1; } catch (x) { /* ignore */ } Player.pauseMain(); }   /* two voices at once make no sense */
      if (cur) paintIcons(cur.card, true);
    }

    /** The player started talking: a preview playing in a card goes quiet. */
    function quiet() {
      var e = el();
      if (cur && !e.muted) { e.muted = true; paintIcons(cur.card, true); }
    }

    function bindSeek(card) {
      var sk = card.querySelector('.sk');
      if (!sk || sk._b) return;
      sk._b = true;
      NR.Seek.bind(sk, {
        dur: function () { return cur && cur.card === card ? durOf(el(), cur.v) : 0; },
        seek: function (t) {
          if (!cur || cur.card !== card) return;
          var e = el(), was = e.ended;
          try { e.currentTime = t; } catch (x) { /* ignore */ }
          if (was || e.paused) { if (was) { card.classList.remove('end', 'pa'); play(e, cur.tok); } }
        },
        paint: function (f, t, dragging) {
          setW(card.querySelector('.sk-p'), f); setL(card.querySelector('.sk-k'), f);
          var tip = card.querySelector('.sk-t');
          if (tip) { tip.textContent = NR.fmtDur(t); setL(tip, f); }
          card.classList.toggle('scrub', !!dragging);
          if (!dragging && cur) paint();
        }
      });
    }
    function paintIcons(card, activeNow) {
      var e = el(), p = card.querySelector('.cp'), m = card.querySelector('.cm');
      if (p) {
        var key = card.classList.contains('end') ? 'refresh' : ((activeNow && !e.paused && !e.ended && !card.classList.contains('pa')) ? 'pause' : 'play');
        if (p._k !== key) { p._k = key; p.innerHTML = NR.ic(key); p.setAttribute('aria-label', key === 'pause' ? 'Pause' : 'Play'); }
      }
      if (m) {
        var mk = (activeNow ? e.muted : true) ? 'mute' : 'vol';
        if (m._k !== mk) { m._k = mk; m.innerHTML = NR.ic(mk); m.setAttribute('aria-label', mk === 'mute' ? 'Sound off' : 'Sound on'); }
      }
    }
    function paint() {
      if (!cur) return;
      var c = cur.card, e = el();
      if (c.classList.contains('scrub')) return;
      var d = durOf(e, cur.v), t = e.currentTime || 0;
      setW(c.querySelector('.sk-p'), d ? t / d : 0);
      setL(c.querySelector('.sk-k'), d ? t / d : 0);
      setW(c.querySelector('.sk-b'), d ? bufEnd(e) / d : 0);
      var ct = c.querySelector('.ct');
      if (ct) ct.textContent = NR.fmtDur(t) + (d ? ' / ' + NR.fmtDur(d) : '');
    }

    function onVideo(n, e) {
      if (!cur || e !== el()) return;
      var c = cur.card;
      switch (n) {
        case 'loadedmetadata':
          if (Loader.looksBlocked(e, cur.v)) { NR.log('inline: the site answered with its short placeholder clip'); handleError(e); }
          else paint();
          break;
        case 'durationchange': case 'progress': paint(); break;
        case 'playing': case 'canplay':
          if (n === 'playing') { c.classList.add('on'); c.classList.remove('pa', 'end'); fails = 0; }
          c.classList.remove('busy'); paintIcons(c, true); paint();
          break;
        case 'waiting': case 'stalled':
          if (!e.paused) c.classList.add('busy');
          break;
        case 'pause':
          if (!e.ended && !e.seeking) { c.classList.add('pa'); c.classList.remove('busy'); }
          paintIcons(c, true);
          break;
        case 'play': c.classList.remove('pa', 'end'); paintIcons(c, true); break;
        case 'timeupdate': paint(); break;
        case 'ended': c.classList.add('end', 'pa'); c.classList.remove('busy'); paintIcons(c, true); break;
        case 'volumechange': paintIcons(c, true); break;
        case 'error': handleError(e); break;
        default: break;
      }
    }
    function handleError(e) {
      if (!cur) return;
      var t = cur.tok, at = e.currentTime || 0;
      var next = Loader.advance(e, at);
      if (next) { play(e, t); return; }
      fail(t, 'video error ' + (e.error ? e.error.code : '?'));
    }

    /** The playing card's video for the player to carry on with, or null. */
    function handoff(card, id) {
      if (!cur || cur.card !== card || String(cur.v.id) !== String(id)) return null;
      var e = el();
      if (!e.getAttribute('src') && !e._hls) return null;
      var st = { t: e.currentTime || 0, paused: e.paused && !e.ended, ended: e.ended, list: cur.list, s: cur.s, h: e.videoHeight || 0 };
      var c = cur; cur = null; tok++;
      ST.forEach(function (k) { c.card.classList.remove(k); });
      paintIcons(c.card, false);
      if (e.parentNode) e.parentNode.removeChild(e);
      Player.swap();
      return st;
    }

    doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else sched(400); });
    return { observe: observe, forget: forget, start: start, stop: stop, toggle: toggle, toggleMute: toggleMute, quiet: quiet, sched: sched, handoff: handoff, onVideo: onVideo, current: function () { return cur; } };
  })();

  /* ---------- the full player ---------- */
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  /** o: {title, thumb, onEnded(), getNext() → video record or null, onNext(v), onTime(t)} */
  NR.PlayerBox = function (o) {
    var box = {}, v = null, list = [], uiT = 0, lastTap = 0, tapT = 0, started = false, saveAt = 0, histDone = false, nextT = 0, speed = 1;
    var host = h('div.pb-v'), poster = h('img.pb-poster', { alt: '' }), msg = h('div.pb-msg'), nxt = h('div.pb-next');
    var ibtn = function (p, icon, label, cls) { return h('button.ib' + (cls ? '.' + cls : ''), { type: 'button', 'data-p': p, 'aria-label': label, html: NR.ic(icon) }); };
    var playB = ibtn('play', 'play', 'Play', 'pb-play'), muteB = ibtn('mute', 'vol', 'Sound'), fsB = ibtn('fs', 'fs', 'Fullscreen');
    var timeEl = h('span.pb-time', '0:00 / 0:00'), titleEl = h('span.pb-title', o.title || '');
    var sk = h('div.sk', h('div.sk-l', h('div.sk-b'), h('div.sk-p')), h('div.sk-k'), h('div.sk-t'));
    var mini = h('div.pb-mini', h('i'));
    var root = h('div.pb',
      host, poster, h('div.spin.pb-spin'),
      h('div.pb-ctl',
        h('div.pb-top', ibtn('back', 'back', 'Back', 'pb-back'), titleEl, h('span.sp'), N.ok ? ibtn('pip', 'pip', 'Small window') : null, ibtn('cfg', 'gear', 'Settings')),
        playB,
        h('div.pb-bot', timeEl, h('span.sp'), muteB, fsB),
        sk),
      mini, h('div.pb-hint.l', 'Rewind 10 s'), h('div.pb-hint.r', 'Forward 10 s'), msg, nxt);
    root.classList.add('ui');
    if (o.thumb) { poster.src = o.thumb; }
    box.el = root;
    box.video = function () { return v; };

    function m() { return Player.mainEl; }
    function owns() { return Player.owner === box; }
    function playing() { return owns() && !m().paused && !m().ended; }

    /* --- controls --- */
    function showUi(sticky) {
      root.classList.add('ui'); clearTimeout(uiT);
      if (!sticky && playing() && !sk.classList.contains('drag')) uiT = setTimeout(function () { root.classList.remove('ui'); }, 3200);
    }
    function hideUi() { if (playing()) { root.classList.remove('ui'); clearTimeout(uiT); } }
    function paintIcons() {
      var e = m(), p = !e.paused && !e.ended;
      var pk = root.classList.contains('ended') ? 'refresh' : (p ? 'pause' : 'play');
      if (playB._k !== pk) { playB._k = pk; playB.innerHTML = NR.ic(pk); }
      var mk = e.muted ? 'mute' : 'vol';
      if (muteB._k !== mk) { muteB._k = mk; muteB.innerHTML = NR.ic(mk); }
      var fk = root.classList.contains('fs') ? 'fsx' : 'fs';
      if (fsB._k !== fk) { fsB._k = fk; fsB.innerHTML = NR.ic(fk); }
    }
    function paint() {
      var e = m();
      if (sk.classList.contains('drag')) return;
      var d = durOf(e, v), t = e.currentTime || 0, f = d ? t / d : 0;
      setW(NR.$('.sk-p', sk), f); setL(NR.$('.sk-k', sk), f); setW(NR.$('.sk-b', sk), d ? bufEnd(e) / d : 0);
      var mi = mini.firstChild; if (mi) mi.style.width = f * 100 + '%';
      timeEl.textContent = NR.fmtDur(t) + ' / ' + NR.fmtDur(d);
    }
    NR.Seek.bind(sk, {
      dur: function () { return owns() ? durOf(m(), v) : 0; },
      seek: function (t) { try { m().currentTime = t; } catch (x) { /* ignore */ } if (m().ended) { root.classList.remove('ended'); Loader.play(m()).catch(function () { /* ignore */ }); } },
      paint: function (f, t, dragging) {
        setW(NR.$('.sk-p', sk), f); setL(NR.$('.sk-k', sk), f);
        var tip = NR.$('.sk-t', sk); tip.textContent = NR.fmtDur(t); setL(tip, f);
        if (dragging) { root.classList.add('ui', 'scrub'); clearTimeout(uiT); } else root.classList.remove('scrub');
      },
      end: function () { showUi(); }
    });
    function toggle() {
      if (!owns()) return;
      var e = m();
      if (e.ended) { root.classList.remove('ended'); try { e.currentTime = 0; } catch (x) { /* ignore */ } }
      if (e.paused || e.ended) { hideMsg(); Loader.play(e).catch(function () { /* ignore */ }); } else e.pause();
      showUi();
    }
    function skip(d) {
      if (!owns()) return;
      var e = m(), t = Math.max(0, Math.min((durOf(e, v) || 1e9) - 0.5, (e.currentTime || 0) + d));
      try { e.currentTime = t; } catch (x) { /* ignore */ }
      var hint = NR.$(d < 0 ? '.pb-hint.l' : '.pb-hint.r', root);
      hint.classList.remove('go'); void hint.offsetWidth; hint.classList.add('go');
      paint();
    }
    box.skip = skip;
    box.toggle = toggle;
    function fs(on) {
      if (on === undefined) on = !root.classList.contains('fs');
      root.classList.toggle('fs', on);
      doc.body.classList.toggle('fsmode', on);
      NR.S.fs = on;
      N.immersive(on);
      var e = m();
      N.orientation(on && (!e.videoWidth || e.videoWidth >= e.videoHeight) ? 'landscape' : 'auto');
      paintIcons(); showUi();
    }
    box.fs = fs;
    box.isFs = function () { return root.classList.contains('fs'); };
    function hideMsg() { msg.classList.remove('on'); NR.empty(msg); root.classList.remove('err'); }
    function showMsg(text, buttons) {
      NR.empty(msg);
      msg.appendChild(h('p', text));
      if (buttons && buttons.length) msg.appendChild(h('div.btnrow', buttons.map(function (b) { return h('button.btn' + (b.ghost ? '.ghost' : ''), { type: 'button', onclick: b.fn }, b.label); })));
      msg.classList.add('on'); root.classList.add('err'); root.classList.remove('busy'); showUi(true);
    }
    box.showMsg = showMsg; box.hideMsg = hideMsg;

    function menu() {
      var e = m(), rows = [];
      var mp = list.filter(function (s) { return s.kind === 'mp4'; }).sort(function (a, b) { return (b.h || 0) - (a.h || 0); });
      var cur = e._cur && e._cur.s;
      if (mp.length > 1) rows.push({ icon: 'tune', label: 'Quality', value: cur ? Sources.label(cur) : '', keep: true, fn: function () { qualitySheet(); } });
      rows.push({ icon: 'speed', label: 'Speed', value: speed === 1 ? 'Normal' : speed + '×', keep: true, fn: function () { speedSheet(); } });
      rows.push({ icon: 'refresh', label: 'Loop', toggle: !!e.loop, keep: true, fn: function () { e.loop = !e.loop; return e.loop; } });
      rows.push({ icon: 'open', label: 'Play on the website', fn: function () { N.openSite(Site.origin + (v ? v.path : '/')); } });
      rows.push({ icon: 'copy', label: 'Copy playback details', fn: function () { N.copy(details()); NR.toast('Copied'); } });
      NR.Sheet.show({ title: 'Player', rows: rows });
    }
    function qualitySheet() {
      var mp = list.filter(function (s) { return s.kind === 'mp4'; }).sort(function (a, b) { return (b.h || 0) - (a.h || 0); });
      var cur = m()._cur && m()._cur.s;
      NR.Sheet.show({
        title: 'Quality',
        rows: mp.map(function (s) { return { label: Sources.label(s), on: cur === s, fn: function () { box.switchTo(s); } }; })
      });
    }
    function speedSheet() {
      NR.Sheet.show({ title: 'Speed', rows: SPEEDS.map(function (x) { return { label: x === 1 ? 'Normal' : x + '×', on: x === speed, fn: function () { speed = x; m().playbackRate = x; } }; }) });
    }
    function details() {
      var e = m(), s = e._cur;
      return ['NovaReel playback', 'video ' + (v && v.id) + ' ' + (v && v.path), 'source ' + (s ? Sources.label(s.s) + ' ' + s.s.kind + ' via ' + (s.local ? 'local server' : 'direct') + ' (' + s.s.from + ')' : '-'),
        'url ' + (s ? s.s.url.replace(/([?&](?:token|hash|st|e|s|expires|sig|signature)=)[^&]+/gi, '$1…') : '-'),
        'state ' + e.readyState + '/' + e.networkState + ', ' + e.videoWidth + '×' + e.videoHeight + ', ' + Math.round(e.currentTime) + ' / ' + Math.round(e.duration || 0) + ' s',
        'error ' + (e.error ? e.error.code + ' ' + (e.error.message || '') : '-'), 'sources ' + list.length, N.mediaLog()].join('\n');
    }

    root.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-p]') : null;
      if (b) {
        e.stopPropagation();
        var a = b.getAttribute('data-p');
        if (a === 'play') toggle();
        else if (a === 'mute') { m().muted = !m().muted; paintIcons(); showUi(); }
        else if (a === 'fs') fs();
        else if (a === 'back') { if (box.isFs()) fs(false); else if (o.onBack) o.onBack(); }
        else if (a === 'pip') { N.pip(); }
        else if (a === 'cfg') menu();
        else if (a === 'pn-cancel') cancelNext();
        else if (a === 'pn-go') goNext();
        return;
      }
      if (e.target.closest('.sk, .pb-msg, .pb-next')) return;
      var r = root.getBoundingClientRect(), x = (e.clientX - r.left) / Math.max(1, r.width), now = Date.now();
      if (now - lastTap < 300 && (x < 0.4 || x > 0.6)) { clearTimeout(tapT); lastTap = 0; skip(x < 0.5 ? -10 : 10); return; }
      lastTap = now; clearTimeout(tapT);
      tapT = setTimeout(function () { if (root.classList.contains('ui') && playing()) hideUi(); else showUi(); }, 270);
    });

    /* --- up next --- */
    function cancelNext() { clearTimeout(nextT); nxt.classList.remove('on'); NR.empty(nxt); }
    function goNext() { var n = box._next; cancelNext(); if (n && o.onNext) o.onNext(n); }
    function showNext(n) {
      box._next = n;
      var left = 5;
      function draw() {
        NR.empty(nxt);
        nxt.appendChild(h('div.pnt', h('small', 'Up next in ' + left), h('b', n.title || '')));
        nxt.appendChild(h('div.btnrow', h('button.btn.sm', { type: 'button', 'data-p': 'pn-go' }, 'Play now'), h('button.btn.sm.ghost', { type: 'button', 'data-p': 'pn-cancel' }, 'Cancel')));
      }
      nxt.classList.add('on'); draw(); clearTimeout(nextT);
      (function tick() { nextT = setTimeout(function () { left--; if (left <= 0) goNext(); else { draw(); tick(); } }, 1000); })();
    }

    /* --- what the <video> says --- */
    box.onVideo = function (n, e) {
      if (e !== m() || !owns()) return;
      switch (n) {
        case 'loadedmetadata':
          if (Loader.looksBlocked(e, v)) { NR.log('player: the site answered with its short placeholder clip'); handleError(e, true); } else paint();
          break;
        case 'durationchange': case 'progress': paint(); break;
        case 'canplay': root.classList.remove('busy'); break;
        case 'playing':
          started = true; root.classList.add('started'); root.classList.remove('busy', 'ended', 'err'); hideMsg(); cancelNext();
          N.setPlaying(true, v ? v.title : ''); N.keepAwake(true);
          NR.Inline.quiet();
          paintIcons(); paint(); showUi();
          if (!histDone && v && o.onStarted) { histDone = true; o.onStarted(); }
          break;
        case 'pause':
          if (!e.ended) { N.setPlaying(false, ''); N.keepAwake(false); root.classList.add('ui'); clearTimeout(uiT); savePos(true); }
          paintIcons();
          break;
        case 'play': paintIcons(); break;
        case 'waiting': case 'stalled': if (!e.paused) root.classList.add('busy'); break;
        case 'timeupdate':
          paint();
          if (Date.now() - saveAt > 5000) { saveAt = Date.now(); savePos(); }
          if (o.onTime) o.onTime(e.currentTime);
          break;
        case 'ended':
          N.setPlaying(false, ''); N.keepAwake(false);
          root.classList.add('ended', 'ui'); root.classList.remove('busy'); clearTimeout(uiT);
          if (v) NR.setPos(v.id, 0);
          paintIcons();
          if (o.onEnded) o.onEnded();
          break;
        case 'volumechange': paintIcons(); break;
        case 'error': handleError(e); break;
        default: break;
      }
    };
    function handleError(e, blocked) {
      var at = e.currentTime || 0, nextTry = Loader.advance(e, at);
      if (nextTry) { root.classList.add('busy'); Loader.play(e).catch(function () { /* ignore */ }); return; }
      try { e.pause(); } catch (x) { /* nothing */ }   /* the placeholder clip can play: it must not start by itself behind the message */
      root.classList.remove('busy'); started = false;
      N.setPlaying(false, ''); N.keepAwake(false);
      showMsg(blocked ? 'The site only gives a short clip to this app for this video.' : 'This video could not be played.', [
        { label: 'Try again', fn: function () { box.retry(); } },
        { label: 'Find the video', ghost: true, fn: function () { box.sniff(); } },
        { label: 'Open on the site', ghost: true, fn: function () { N.openSite(Site.origin + (v ? v.path : '/')); } }
      ]);
      NR.log('player failed: ' + details().split('\n').slice(0, 5).join(' | '));
    }
    function savePos(force) {
      if (!v || !owns() || !started) return;
      var e = m();
      if (force || e.currentTime > 0) NR.setPos(v.id, e.currentTime, durOf(e, v));
      box.last = e.currentTime || 0;
    }

    /* --- who has the player's <video> --- */
    /** The full player's element is put into this box (the box that had it before lets go). */
    box.acquire = function () {
      if (Player.owner && Player.owner !== box) Player.owner.release();
      Player.owner = box;
      var e = m();
      e._role = 'main';
      if (e.parentNode !== host) host.appendChild(e);
      e.playbackRate = speed;
      paintIcons(); paint();
    };
    box.release = function () {
      if (!owns()) return;
      cancelNext();
      var e = m();
      if (box.isFs()) fs(false);
      savePos(true);
      box.wasPlaying = !e.paused && !e.ended;
      try { e.pause(); } catch (x) { /* ignore */ }
      N.setPlaying(false, ''); N.keepAwake(false);
      Player.owner = null;
      if (e.parentNode === host) host.removeChild(e);
    };
    box.hasVideo = function () { var e = m(); return owns() && e._vid && v && String(e._vid) === String(v.id) && !!e.getAttribute('src'); };

    /** Plays [sources] of video [rec]. opt: {startAt, s (the file to start with), muted, paused} */
    box.load = function (rec, sources, opt) {
      opt = opt || {};
      v = rec; list = sources || []; started = false; histDone = false;
      hideMsg(); cancelNext(); root.classList.remove('ended', 'started'); root.classList.add('busy');
      if (!list.length) { root.classList.remove('busy'); showMsg('Looking for the video…'); box.sniff(true); return false; }
      var s = opt.s || Sources.pick(list, D.set.watchQ), e = m();
      e.muted = !!opt.muted;
      if (!Loader.start(e, list, s, { startAt: opt.startAt || 0 })) { handleError(e); return false; }
      e._vid = rec.id;
      if (!opt.paused) Loader.play(e).catch(function (err) {
        if (err && err.name === 'NotAllowedError') { e.muted = true; Loader.play(e).catch(function () { root.classList.remove('busy'); paintIcons(); }); }
      });
      else root.classList.remove('busy');
      paintIcons(); paint();
      return true;
    };
    /** Carries on with a video that was already playing in a card (no restart). */
    box.adopt = function (rec, st) {
      v = rec; list = st.list || []; started = true; histDone = false;
      hideMsg(); cancelNext();
      var e = m();
      e._vid = rec.id; e._role = 'main'; e.muted = false;
      try { e.volume = 1; } catch (x) { /* ignore */ }
      /* the element came out of the card (after the swap it is not in any box yet): into the player, in the same breath so it does not pause */
      if (e.parentNode !== host) host.appendChild(e);
      e.playbackRate = speed;
      root.classList.add('started'); root.classList.remove('busy', 'ended');
      if (st.ended) root.classList.add('ended');
      if (st.paused) { /* it was paused in the card: stays paused */ } else Loader.play(e).catch(function () { /* ignore */ });
      if (!st.paused && o.onStarted) { histDone = true; o.onStarted(); }
      paintIcons(); paint(); showUi();
    };
    box.switchTo = function (s) {
      var e = m(), at = e.currentTime || 0, was = !e.paused;
      root.classList.add('busy');
      if (!Loader.start(e, list, s, { startAt: at })) { handleError(e); return; }
      e._vid = v.id;
      if (was) Loader.play(e).catch(function () { /* ignore */ });
      NR.toast('Quality: ' + Sources.label(s));
    };
    box.retry = function () {
      hideMsg();
      var at = (m().currentTime || box.last || 0);
      Site.forget('watch:');
      box.load(v, list, { startAt: at });
    };
    /** Asks the shell's hidden page for the video's address (when the page's own parsing found none). */
    box.sniff = function (auto) {
      if (!v) return;
      if (!N.has('sniff')) { showMsg('No video address was found on the page.', [{ label: 'Open on the site', fn: function () { N.openSite(Site.origin + v.path); } }]); return; }
      root.classList.add('busy');
      box.sniffId = v.id + ':' + Date.now();
      N.sniff(box.sniffId, Site.origin + v.path);
      if (!auto) NR.toast('Looking for the video…');
    };
    box.onSniff = function (id, urls) {
      if (id !== box.sniffId || !v) return;
      box.sniffId = null;
      var found = (urls || []).map(function (u) {
        return { url: u, kind: /\.m3u8(\?|$)/i.test(u) ? 'hls' : 'mp4', label: Site._.qualityOf('', u) ? Site._.qualityOf('', u) + 'p' : 'Video', h: Site._.qualityOf('', u), from: 'sniffer' };
      });
      NR.log('sniffer found ' + found.length + ' addresses');
      if (!found.length) {
        root.classList.remove('busy');
        showMsg('No video was found on the site’s page.', [
          { label: 'Open on the site', fn: function () { N.openSite(Site.origin + v.path); } },
          { label: 'Try again', ghost: true, fn: function () { box.retry(); } }]);
        return;
      }
      hideMsg();
      box.load(v, found, { startAt: box.last || 0 });
    };
    box.setPoster = function (u) { if (u && poster.getAttribute('src') !== u) poster.src = u; };
    box.setTitle = function (t) { titleEl.textContent = t || ''; };
    box.showNext = showNext;
    box.cancelNext = cancelNext;
    box.onResize = function () {
      if (!owns()) return;
      var land = (G.innerWidth || 0) > (G.innerHeight || 0) * 1.1;
      if (land && !box.isFs() && playing() && !box._noAuto) fs(true);
      else if (!land && box.isFs() && !box._manual) fs(false);
    };
    /* fullscreen pressed by hand stays until pressed again; fullscreen from turning the phone goes away when it is turned back */
    root.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-p="fs"]')) box._manual = !root.classList.contains('fs'); }, true);
    box.destroy = function () { if (owns()) box.release(); cancelNext(); clearTimeout(uiT); clearTimeout(tapT); };
    paintIcons();
    return box;
  };

  /* ---------- downloads ---------- */
  NR.Dl = {
    /** Finds the video's files and downloads one (asking for the quality when there are several). */
    start: function (v, known) {
      function go(s) {
        var name = String(v.title || 'video').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + (s.h ? ' [' + s.h + 'p]' : '') + '.mp4';
        var id = N.download(s.url, name, v.title || 'NovaReel');
        if (id) {
          D.dl[id] = { id: id, video: NR.slim(v), label: Sources.label(s), name: name, at: Date.now() };
          NR.save();
          NR.toast('Download started');
        } else NR.toast('Could not start the download');
      }
      function choose(list) {
        var mp = list.filter(function (s) { return s.kind === 'mp4'; }).sort(function (a, b) { return (b.h || 0) - (a.h || 0); });
        if (!mp.length) { NR.toast('This video can not be downloaded (no file address found)'); return; }
        if (mp.length === 1) { go(mp[0]); return; }
        NR.Sheet.show({ title: 'Download quality', rows: mp.map(function (s) { return { icon: 'download', label: Sources.label(s), fn: function () { go(s); } }; }) });
      }
      if (known && known.length) { choose(known); return; }
      NR.toast('Getting the video…', 1500);
      Sources.get(v).then(function (r) { choose(r.sources); }, function () { NR.toast('Could not reach the site'); });
    }
  };

  /* ---------- hooks the Android shell calls ---------- */
  G.__onPip = function (on) { doc.body.classList.toggle('pip', !!on); if (on) Inline.stop(); };
  G.__onSniff = function (id, urls) { if (Player.owner && Player.owner.onSniff) Player.owner.onSniff(id, urls); };
  G.addEventListener('resize', function () { if (Player.owner && Player.owner.onResize) Player.owner.onResize(); });
  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden && Player.owner && !doc.body.classList.contains('pip') && !D.set.bg) Player.pauseMain();
  });
})(window);
