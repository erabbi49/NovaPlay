/* NovaReel feedback: the "Send feedback" page. The person writes a message, says what kind it is, may leave a way to reach
   them and may send technical details along. The app passes it to the team in the background and the page only says "sent"
   or "could not send". A build without the sending part has no feedback page: every way into it is hidden (NR.feedbackReady). */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, N = NR.N, D = NR.D, Nav = NR.Nav, reg = Nav.reg, doc = G.document;
  var MAX = 2000, MIN = 5, CONTACT_MAX = 120, TECH_MAX = 11800;

  NR.icons.chat = 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z';
  NR.icons.send = 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z';

  var KINDS = [{ value: 'problem', label: 'Problem' }, { value: 'idea', label: 'Idea' }, { value: 'other', label: 'Other' }];
  var TEXT = {
    offline: 'No internet connection. Please check it and try again.',
    failed: 'Could not send feedback. Please check your connection and try again.',
    busy: 'Your feedback is still being sent. Please wait a moment.',
    wait: 'Thanks! Please wait a few seconds before sending another one.',
    limit: 'You have sent a lot of feedback today. Please try again tomorrow.',
    bad: 'Please write a little more so we can understand.',
    off: 'Feedback is not available in this version.'
  };

  /* what was typed stays while the app is open, so leaving the page by mistake loses nothing */
  var draft = { kind: 'problem', message: '', contact: '' };
  var waiting = null;

  /** Can this build send feedback? Only a build with the sending part says yes. */
  NR.feedbackReady = function () {
    try { return !!(N.ok && N.has('sendFeedback') && N.call('feedbackReady')); } catch (e) { return false; }
  };

  function cap(t) { t = String(t || ''); return t.length > TECH_MAX ? t.slice(0, TECH_MAX) + '\n… (cut)' : t; }

  /** App, phone, network, settings, the last problem notice and the video connection notes. Never history or lists. */
  function techText() {
    var i = N.json('appInfo') || {};
    var out = ['NovaReel ' + (i.version || '?') + (i.code ? ' (' + i.code + ')' : ''), i.net || ('browser ' + G.navigator.userAgent), 'settings: ' + JSON.stringify(D.set)];
    var c = N.json('crashReport');
    if (c && c.text) out.push('', '— last problem notice —', String(c.text).slice(0, 3500));
    var log = String(N.mediaLog() || '').split('\n').filter(Boolean).slice(-30).join('\n');
    if (log) out.push('', '— video connection —', log);
    return cap(out.join('\n'));
  }

  /** Hands one piece of feedback to the app. done(ok, code) comes later; code is '' or why it failed. */
  function send(payload, done) {
    var id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    payload.id = id;
    var r = N.call('sendFeedback', JSON.stringify(payload));
    if (r === undefined) { done(false, 'failed'); return; }
    if (r) { done(false, String(r)); return; }
    waiting = { id: id, done: done };
    setTimeout(function () { if (waiting && waiting.id === id) { waiting = null; done(false, 'failed'); } }, 90000);
  }
  G.__onFeedback = function (id, ok, code) {
    var w = waiting;
    if (!w || w.id !== id) return;
    waiting = null;
    try { w.done(!!ok, code || ''); } catch (e) { NR.err(e, 'feedback'); }
  };

  /** Opens the page. o: {source: 'settings' | 'report' | 'crash', attach: text sent along instead of the usual details, kind} */
  NR.openFeedback = function (o) {
    o = o || {};
    if (!NR.feedbackReady()) { NR.toast(TEXT.off); return; }
    Nav.push({ name: 'feedback', full: true, source: o.source || 'settings', attach: o.attach || '', kind: o.kind || '' });
  };

  function label(t) { return h('div.fbl', t); }

  reg.feedback = function (route) {
    var attach = String(route.attach || ''), source = route.source || 'settings';
    if (route.kind && !draft.message) draft.kind = route.kind;
    var sending = false, sent = false, tech = true;

    var kinds = NR.chips(KINDS.map(function (k) { return { label: k.label }; }), Math.max(0, KINDS.map(function (k) { return k.value; }).indexOf(draft.kind)),
      function (i) { draft.kind = KINDS[i].value; }, 'seg');
    var msg = h('textarea.fbin', { rows: 6, maxlength: MAX, placeholder: 'What happened, or what would you like to see?', 'aria-label': 'Your feedback', autocapitalize: 'sentences' });
    msg.value = draft.message;
    var count = h('span.fbk', '0 / ' + MAX);
    var hint = h('span.fbh');
    var contact = h('input.fbin', { type: 'text', maxlength: CONTACT_MAX, placeholder: 'Email or phone number', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Contact (optional)' });
    contact.value = draft.contact;

    var what = source === 'report' ? 'page report' : (source === 'crash' ? 'problem notice' : 'technical details');
    var tlabel = source === 'settings' ? 'Include technical details' : 'Include the ' + what;
    var tsub = source === 'report' ? 'What the app found on the site’s pages. It may show which pages were opened lately. Your watch history and saved lists are not included.'
      : (source === 'crash' ? 'A short note the app saved about what went wrong.'
        : 'Phone model, app version, settings and recent connection notes. It helps us find the problem faster. Your watch history and saved lists are not included.');
    var sw = h('i.sw.on');
    var togRow = h('button.row.fbt', { type: 'button' }, h('span.ri', { html: NR.ic('info') }), h('span.rt', h('b', tlabel), h('small', tsub)), sw);
    togRow.addEventListener('click', function () { if (sending) return; tech = !tech; sw.classList.toggle('on', tech); });

    var err = h('div.fberr', { role: 'alert' });
    err.hidden = true;
    var btn = h('button.fbsend', { type: 'button' }, h('span.fbsl', { html: NR.ic('send') }), h('b', 'Send feedback'));
    var body = h('div.fb',
      h('h2', 'Help us make NovaReel better'),
      h('p.fbsub', 'Tell us what is working well or what we can improve.'),
      label('What is it about?'), kinds.el,
      label('Your feedback'), msg, h('div.fbc', hint, count),
      label('Contact (optional)'), contact,
      h('div.fbnote', 'Add it only if you would like a reply.'),
      h('div.fbtog', togRow),
      h('div.fbnote', 'Your message goes to the NovaReel team.'),
      err, btn);
    var el = h('div.p-fb', NR.topBar({ back: true, title: 'Send feedback', nosearch: true }), body);

    function counter() {
      var n = msg.value.length;
      count.textContent = n + ' / ' + MAX;
      count.classList.toggle('bad', n >= MAX);
    }
    function problem(text) { err.textContent = text; err.hidden = !text; }
    function lock(on) {
      sending = on;
      btn.disabled = on; msg.disabled = on; contact.disabled = on;
      btn.classList.toggle('busy', on);
      NR.$('b', btn).textContent = on ? 'Sending…' : 'Send feedback';
    }
    msg.addEventListener('input', function () { draft.message = msg.value; hint.textContent = ''; hint.className = 'fbh'; problem(''); counter(); });
    contact.addEventListener('input', function () { draft.contact = contact.value; });
    contact.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); try { contact.blur(); } catch (x) { /* ignore */ } } });
    [msg, contact].forEach(function (f) {
      f.addEventListener('focus', function () { setTimeout(function () { try { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* not shown */ } }, 320); });
    });
    counter();

    function thanks() {
      sent = true;
      NR.empty(body);
      body.className = 'fb fbdone';
      body.appendChild(h('div.fbok', { html: NR.ic('check') }));
      body.appendChild(h('h2', 'Thank you!'));
      body.appendChild(h('p.fbsub', 'Your feedback has been sent to the NovaReel team.'));
      body.appendChild(h('button.fbsend', { type: 'button', onclick: function () { Nav.back(); } }, h('b', 'Done')));
      el.scrollTop = 0;
    }
    btn.addEventListener('click', function () {
      if (sending || sent) return;
      var text = msg.value.replace(/\s+$/, '');
      if (text.replace(/\s/g, '').length < MIN) {
        hint.textContent = 'Please write at least ' + MIN + ' characters.';
        hint.classList.add('bad');
        try { msg.focus(); } catch (e) { /* no keyboard */ }
        return;
      }
      hint.textContent = ''; problem(''); lock(true);
      try { msg.blur(); contact.blur(); } catch (e) { /* ignore */ }
      contact.value = contact.value.trim().slice(0, CONTACT_MAX); draft.contact = contact.value;
      var payload = { kind: draft.kind, message: text.slice(0, MAX), contact: contact.value, source: source, tech: tech ? (attach ? cap(attach) : techText()) : '' };
      send(payload, function (ok, code) {
        lock(false);
        if (ok) {
          draft.message = '';
          if (el.isConnected) thanks(); else NR.toast('Thank you! Your feedback has been sent.');
        } else {
          problem(TEXT[code] || TEXT.failed);
          if (el.isConnected) { try { err.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* not shown */ } }
        }
      });
    });
    return { el: el, ctl: { show: function () { /* nothing to refresh */ }, destroy: function () { /* the draft stays in memory */ } } };
  };
})(window);
