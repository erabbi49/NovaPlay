/* NovaReel search: a full-screen box that suggests models and channels (above tags) while the person types,
   from the names the app has learned from the site, from the site's own search results and from the site's pages. */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, doc = G.document, D = NR.D, Nav = NR.Nav, Site = G.Site;
  var root = null, input = null, clearBtn = null, results = null, tmr = 0, tmrNet = 0, tmrProbe = 0, token = 0;

  function ensure() {
    if (root) return;
    root = NR.$('#search');
    input = h('input.sin', {
      type: 'search', placeholder: 'Search videos, models, channels, tags', autocomplete: 'off', autocapitalize: 'off',
      spellcheck: 'false', enterkeyhint: 'search', 'aria-label': 'Search'
    });
    clearBtn = NR.ibtn('close', 'Clear', function () { input.value = ''; onInput(); try { input.focus(); } catch (e) { /* no keyboard */ } }, 'clr');
    clearBtn.hidden = true;
    results = h('div.sres');
    root.appendChild(h('header.sbar', NR.ibtn('back', 'Close search', function () { Search.close(); }, 'bk'), input, clearBtn));
    root.appendChild(results);
    input.addEventListener('input', onInput);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(input.value); } });
  }

  function submit(q) {
    q = String(q || '').trim();
    if (!q) return;
    Search.close(true);
    Nav.search(q);
  }

  /* a tag / model / channel the typed letters match */
  function entRow(e) {
    var pic = h('span.sgp' + (e.type === 'model' ? '.round' : ''), h('i', NR.initial(e.name)));
    pic.style.background = 'hsl(' + NR.hue(e.name) + ',38%,26%)';
    if (e.thumb) { var im = h('img', { alt: '' }); NR.Img.set(im, e.thumb); pic.appendChild(im); }
    var b = h('button.sg', { type: 'button' }, pic,
      h('span.sgt', h('b', e.name), h('small', NR.typeLabel(e.type) + (e.count ? ' · ' + NR.fmtNum(e.count) + ' videos' : ''))),
      h('span.sga', { html: NR.ic('chev') }));
    b.addEventListener('click', function () { Search.close(true); Nav.open(e.path, { hint: e }); });
    return b;
  }
  /* a typed, recent or trending search */
  function textRow(q, icon, onRemove) {
    var main = h('button.sgm', { type: 'button' }, h('span.sgi', { html: NR.ic(icon) }), h('span.sgt', h('b', q)));
    main.addEventListener('click', function () { submit(q); });
    var row = h('div.sg.qr', main);
    if (onRemove) row.appendChild(NR.ibtn('close', 'Remove', function () { onRemove(); render(); }, 'sgx'));
    return row;
  }

  function idle() {
    if (D.recent.length) {
      results.appendChild(h('div.sgh', h('span', 'Recent'), h('button.lnk', { type: 'button', onclick: function () { D.recent.length = 0; NR.save(); render(); } }, 'Clear')));
      D.recent.forEach(function (q) { results.appendChild(textRow(q, 'history', function () { D.recent = D.recent.filter(function (x) { return x !== q; }); NR.save(); })); });
    }
    var tr = Site.trending || [];
    if (tr.length) {
      results.appendChild(h('div.sgh', h('span', 'Trending searches')));
      results.appendChild(h('div.pills.sgpills', tr.slice(0, 24).map(function (t) {
        var a = h('button.pill', { type: 'button' }, h('span', t.text));
        a.addEventListener('click', function () { Search.close(true); Nav.open(t.path); });
        return a;
      })));
    }
    if (!D.recent.length && !tr.length) results.appendChild(h('div.sgn', 'Type a name, a tag or any word. Models and channels show up as you type.'));
  }

  function render() {
    if (!root) return;
    var q = input.value.trim();
    clearBtn.hidden = !input.value;
    NR.empty(results);
    if (!q) { idle(); return; }
    results.appendChild(textRow(q, 'search'));
    var ents = Site.suggest(q, 16);
    var top = ents.filter(function (e) { return e.type === 'model' || e.type === 'channel'; });
    var low = ents.filter(function (e) { return e.type !== 'model' && e.type !== 'channel'; });
    if (top.length) { results.appendChild(h('div.sgh', h('span', 'Models and channels'))); top.forEach(function (e) { results.appendChild(entRow(e)); }); }
    if (low.length) { results.appendChild(h('div.sgh', h('span', 'Tags'))); low.forEach(function (e) { results.appendChild(entRow(e)); }); }
  }

  function onInput() {
    render();
    clearTimeout(tmrNet); clearTimeout(tmrProbe);
    var q = input.value.trim(), t = ++token;
    if (q.length < 2) return;
    /* what the site itself finds for the words: its videos name channels, models and tags that are learned on the way */
    tmrNet = setTimeout(function () {
      Site.search(q, 1).then(function () { if (t === token && Search.isOpen()) render(); }, function () { /* offline: the local names are still shown */ });
    }, 380);
    /* a model / channel / tag page that exists under the typed name */
    if (q.length >= 3) {
      tmrProbe = setTimeout(function () {
        Site.probe(q).then(function () { if (t === token && Search.isOpen()) render(); }, function () { /* none */ });
      }, 520);
    }
  }

  var Search = NR.Search = {
    open: function (q) {
      ensure();
      root.hidden = false;
      doc.body.classList.add('searching');
      input.value = q || '';
      render();
      if (q) onInput();
      setTimeout(function () { try { input.focus(); } catch (e) { /* no keyboard */ } }, 60);
      if (NR.Inline) NR.Inline.sched(30);
    },
    close: function () {
      if (!root || root.hidden) return false;
      root.hidden = true;
      doc.body.classList.remove('searching');
      token++;
      try { input.blur(); } catch (e) { /* ignore */ }
      if (NR.Inline) NR.Inline.sched(400);
      return true;
    },
    isOpen: function () { return !!root && !root.hidden; }
  };
})(window);
