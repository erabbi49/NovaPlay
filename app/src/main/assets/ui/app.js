/* NovaReel start-up: tabs, the 18+ question, the last problem report, and the shell's callbacks. */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, doc = G.document, D = NR.D, Nav = NR.Nav, N = NR.N, Site = G.Site;
  var booted = false;

  function bootMsg(text) {
    var b = NR.$('#boot .bootmsg');
    if (b) b.textContent = text;
  }

  function tabs() {
    var bar = NR.$('#tabs');
    [
      { t: 'home', icon: 'home', label: 'Home' },
      { t: 'browse', icon: 'explore', label: 'Browse' },
      { t: 'search', icon: 'search', label: 'Search' },
      { t: 'library', icon: 'lib', label: 'Library' }
    ].forEach(function (d) {
      var b = h('button.tb', { type: 'button', 'aria-label': d.label, html: NR.ic(d.icon) + '<span>' + d.label + '</span>' });
      if (d.t !== 'search') b.setAttribute('data-tab', d.t);
      b.addEventListener('click', function () { if (d.t === 'search') NR.Search.open(); else Nav.switchTab(d.t); });
      bar.appendChild(b);
    });
  }

  /** The 18+ question, asked once. */
  function gate(then) {
    var g = NR.$('#gate');
    if (D.set.adult) { g.hidden = true; then(); return; }
    g.hidden = false;
    doc.body.classList.add('modal');
    NR.$('#gateYes').addEventListener('click', function () {
      D.set.adult = true; NR.save(true);
      g.hidden = true; doc.body.classList.remove('modal');
      if (NR.Inline) NR.Inline.sched(300);
      then();
    });
    NR.$('#gateNo').addEventListener('click', function () { N.exit(); });
  }

  /** A problem report from the last run is offered once. */
  function crashCheck() {
    var c = N.json('crashReport');
    if (!c || !c.fresh) return;
    N.crashSeen();
    var rows = [{ icon: 'info', label: 'View the report', fn: function () { NR.Sheet.text('Problem report', c.text); }, keep: true }];
    if (NR.feedbackReady()) {
      rows.push({ icon: 'chat', label: 'Send feedback', sub: 'Tell us what happened', fn: function () { NR.openFeedback({ source: 'crash', attach: c.text, kind: 'problem' }); } });
    }
    rows.push({ icon: 'close', label: 'Not now' });
    NR.Sheet.show({ title: 'NovaReel had a problem last time', sub: 'A report was saved. It helps to fix the problem.', rows: rows });
  }

  function boot() {
    if (booted) return;
    booted = true;
    try {
      tabs();
      N.setBars('#0a0a0d', true);
      N.setAutoPip(!!D.set.pip);
      Nav.boot(NR.$('#views'));
      gate(function () { setTimeout(crashCheck, 900); });
      var b = NR.$('#boot');
      if (b) { b.classList.add('off'); setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 420); }
      Site.ready().then(function () { /* saved names are loaded for the suggestions */ });
    } catch (e) {
      NR.err(e, 'boot');
      bootMsg('The app could not start: ' + (e && e.message ? e.message : e));
    }
  }

  /* the site window (browser check, login) was closed: what was loaded before may have been a block page */
  G.__onSite = function () {
    try {
      Site.forget();
      var top = Nav.top();
      NR.toast('Refreshing…');
      if (top && top.ctl && top.ctl.reload) top.ctl.reload();
    } catch (e) { NR.err(e, 'onSite'); }
  };

  G.addEventListener('error', function (ev) {
    if (!booted || NR.$('#boot')) bootMsg('Start-up problem: ' + (ev && ev.message ? ev.message : 'unknown'));
  });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
