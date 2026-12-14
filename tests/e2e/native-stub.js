// Injected before the app's own scripts: a stand-in for the Android shell (window.NovaNative).
// Every call is recorded in window.__nn.calls so the tests can look at what the app asked the shell to do.
(function () {
  var st = window.__nn = {
    calls: [], downloads: [], nextId: 100, playing: false, pipCalls: 0, sniffs: [], feedback: [],
    on: function (name) { return st.calls.filter(function (c) { return c[0] === name; }); },
    last: function (name) { var l = st.on(name); return l.length ? l[l.length - 1].slice(1) : null; }
  };
  function rec(name, args) { st.calls.push([name].concat([].slice.call(args))); }
  window.NovaNative = {
    setPlaying: function (b, t) { rec('setPlaying', arguments); st.playing = !!b; },
    keepAwake: function (b) { rec('keepAwake', arguments); },
    immersive: function (b) { rec('immersive', arguments); },
    orientation: function (m) { rec('orientation', arguments); },
    setBars: function (c, l) { rec('setBars', arguments); },
    setAutoPip: function (b) { rec('setAutoPip', arguments); },
    allowMedia: function (u) { rec('allowMedia', arguments); },
    proxyUrl: function (u) { rec('proxyUrl', arguments); return u; },
    mediaLog: function () { return 'stub media log\nline 2'; },
    logMedia: function (m) { rec('logMedia', arguments); },
    openSite: function (u) { rec('openSite', arguments); },
    closeSite: function () { rec('closeSite', arguments); },
    sniff: function (id, u) { rec('sniff', arguments); st.sniffs.push([id, u]); },
    sniffStop: function (id) { rec('sniffStop', arguments); },
    cookieNames: function () { return 'cf_clearance,session'; },
    appInfo: function () {
      return JSON.stringify({ name: 'NovaReel', version: '1.0.0', code: 1, adblockHosts: 1234, blocked: 17, ua: 'Mozilla/5.0 (stub)', sdk: 34, device: 'Test Phone', net: 'Test Phone, Android 14, WIFI, VPN no, DNS 8.8.8.8, Private DNS off' });
    },
    pip: function () { rec('pip', arguments); st.pipCalls++; },
    crashReport: function () { return window.__crash || ''; },
    crashSeen: function () { rec('crashSeen', arguments); },
    crashClear: function () { rec('crashClear', arguments); },
    copy: function (t) { rec('copy', arguments); },
    share: function (t) { rec('share', arguments); },
    toast: function (t) { rec('toast', arguments); },
    exit: function () { rec('exit', arguments); },
    download: function (u, n, t) {
      rec('download', arguments);
      var id = String(st.nextId++);
      st.downloads.push({ id: id, title: t || n, status: 2, bytes: 100000, total: 951750, uri: '' });
      return id;
    },
    downloads: function () { return JSON.stringify(st.downloads); },
    // feedback: window.__fbReady = false hides it (the public build); window.__fbMode = 'ok' | 'offline' | 'failed' | 'refuse:wait' ... picks the answer
    feedbackReady: function () { return window.__fbReady !== false; },
    sendFeedback: function (json) {
      rec('sendFeedback', arguments);
      var p = JSON.parse(json);
      st.feedback.push(p);
      var mode = window.__fbMode || 'ok';
      if (mode.indexOf('refuse:') === 0) return mode.slice(7);
      setTimeout(function () { if (window.__onFeedback) window.__onFeedback(p.id, mode === 'ok', mode === 'ok' ? '' : mode); }, window.__fbDelay || 400);
      return '';
    },
    removeDownload: function (id) { rec('removeDownload', arguments); st.downloads = st.downloads.filter(function (d) { return d.id !== String(id); }); }
  };
})();
