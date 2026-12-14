// "Send feedback": how the page is reached, what it hands to the shell, and what the person sees when it works or does not.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 400)); }
}

(async () => {
  const t = await L.start({ dsf: 2 });
  const { page } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  await page.evaluate(() => { NR.D.set.autoplay = false; NR.Inline.stop(); NR.save(true); });

  const sent = () => page.evaluate(() => window.__nn.feedback.slice());
  const route = () => page.evaluate(() => NR.Nav.top().route.name);
  const openSettings = async () => {
    await page.evaluate(() => NR.Nav.push({ name: 'settings' }));
    await L.until(page, () => NR.Nav.top().route.name === 'settings', null, 4000, 'settings');
    await L.sleep(300);
  };
  const row = (label) => page.evaluate((l) => {
    const r = [...document.querySelectorAll('.page.on .row')].find(x => x.querySelector('b').textContent === l);
    if (r) r.click();
    return !!r;
  }, label);
  const back = async () => { await page.evaluate(() => window.__nativeBack()); await L.sleep(450); };
  const openForm = async () => {
    await openSettings();
    await row('Send feedback');
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback page');
    await L.sleep(450);
  };
  /** Everything the form shows right now. */
  const st = () => page.evaluate(() => {
    const p = document.querySelector('.page.on');
    if (!p) return null;
    const q = (s) => p.querySelector(s), tx = (s) => { const e = q(s); return e ? e.textContent.trim() : null; };
    const err = q('.fberr'), btn = q('.fbsend'), msg = q('textarea.fbin'), con = q('input.fbin'), sw = q('.fbtog .sw');
    return {
      route: NR.Nav.top().route.name, title: tx('.bar .bt'), heading: tx('.fb h2'), done: !!q('.fbdone'),
      kinds: [...p.querySelectorAll('.seg .chip')].map(b => b.textContent.trim()), kindOn: tx('.seg .chip.on'),
      msg: msg ? msg.value : null, msgOff: msg ? msg.disabled : null, contact: con ? con.value : null, conOff: con ? con.disabled : null,
      count: tx('.fbk'), countBad: !!q('.fbk.bad'), hint: tx('.fbh'), hintBad: !!q('.fbh.bad'),
      tl: tx('.fbtog .rt b'), ts: tx('.fbtog .rt small'), tOn: sw ? sw.classList.contains('on') : null,
      err: err && !err.hidden ? err.textContent.trim() : '', btn: btn ? btn.textContent.trim() : null, btnOff: btn ? btn.disabled : null,
      nonav: document.body.classList.contains('nonav'), tabs: getComputedStyle(document.getElementById('tabs')).display,
      search: !!q('.bar [aria-label="Search"]'), text: p.innerText
    };
  });
  const type = async (text, contact) => {
    await page.fill('.page.on textarea.fbin', text);
    if (contact != null) await page.fill('.page.on input.fbin', contact);
  };
  const clickSend = () => page.click('.page.on .fbsend');
  const chip = (label) => page.evaluate((l) => { const b = [...document.querySelectorAll('.page.on .seg .chip')].find(x => x.textContent.trim() === l); if (b) b.click(); return !!b; }, label);
  const mode = (m, delay) => page.evaluate((a) => { window.__fbMode = a[0]; window.__fbDelay = a[1]; }, [m, delay || 300]);
  const thanks = () => L.until(page, () => !!document.querySelector('.page.on .fbdone'), null, 6000, 'the thank-you view');

  await section('A. a build without the sending part shows no feedback at all', async () => {
    await page.evaluate(() => { window.__fbReady = false; });
    L.check('NR.feedbackReady() says no', (await page.evaluate(() => NR.feedbackReady())) === false);
    await openSettings();
    const help = await page.evaluate(() => { const s = [...document.querySelectorAll('.page.on .sgrp')].find(x => x.querySelector('h2').textContent === 'Help'); return s ? [...s.querySelectorAll('.row b')].map(b => b.textContent) : null; });
    console.log('  help rows:', JSON.stringify(help));
    L.check('Help has no "Send feedback" row, the rest is there', help && help.join('|') === 'Page report|Video log|Last problem report|About NovaReel', help);
    await page.evaluate(() => NR.openFeedback({ source: 'settings' }));
    await L.sleep(300);
    const o = await page.evaluate(() => ({ route: NR.Nav.top().route.name, on: document.getElementById('toast').classList.contains('on'), toast: document.getElementById('toast').textContent }));
    L.check('opening it anyway only says it is not available', o.route === 'settings' && o.on && /not available/i.test(o.toast), o);
    await row('Page report');
    await L.sleep(500);
    const b = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .btnrow button')].map(x => x.textContent.trim()));
    L.check('the page report sheet has Copy and Share only', b.join('|') === 'Copy|Share', b);
    await L.until(page, () => !/Checking the site/.test((document.querySelector('#sheetBox pre') || {}).textContent || 'Checking the site'), null, 40000, 'page report');
    await page.evaluate(() => NR.Sheet.close());
    await L.sleep(300);
    await page.evaluate(() => { window.__fbReady = true; });
    L.check('with the sending part it says yes', (await page.evaluate(() => NR.feedbackReady())) === true);
    await back();
  });

  await section('B. Settings > Help > Send feedback opens the form', async () => {
    await openSettings();
    const help = await page.evaluate(() => { const s = [...document.querySelectorAll('.page.on .sgrp')].find(x => x.querySelector('h2').textContent === 'Help'); return [...s.querySelectorAll('.row b')].map(b => b.textContent); });
    L.check('Help starts with "Send feedback"', help.join('|') === 'Send feedback|Page report|Video log|Last problem report|About NovaReel', help);
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .row')].find(x => x.querySelector('b').textContent === 'Send feedback').scrollIntoView({ block: 'center' }); });
    await L.sleep(300);
    await t.shot('70-settings-help');
    await row('Send feedback');
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback page');
    await L.sleep(500);
    const s = await st();
    console.log('  ', JSON.stringify({ title: s.title, heading: s.heading, kinds: s.kinds, on: s.kindOn, count: s.count, tl: s.tl, btn: s.btn }));
    L.check('a page of its own: "Send feedback" with a back button and no search', s.route === 'feedback' && s.title === 'Send feedback' && !s.search, s);
    L.check('"Help us make NovaReel better"', s.heading === 'Help us make NovaReel better', s.heading);
    L.check('Problem / Idea / Other with Problem chosen', s.kinds.join('|') === 'Problem|Idea|Other' && s.kindOn === 'Problem', s);
    L.check('the box and the contact start empty, the counter says 0 / 2000', s.msg === '' && s.contact === '' && s.count === '0 / 2000', s);
    L.check('technical details are on and explained (no history or lists)', s.tl === 'Include technical details' && s.tOn === true && /Phone model/.test(s.ts) && /not included/.test(s.ts), s);
    L.check('the bottom bar is hidden on this page', s.nonav && s.tabs === 'none', s);
    L.check('it never says how the message travels', !/smtp|gmail|inbox|e-?mailed|by e-?mail|mail app/i.test(s.text), s.text);
    L.check('the button is ready', s.btn === 'Send feedback' && s.btnOff === false, s);
    const f = await page.evaluate(() => { const m = document.querySelector('.page.on textarea.fbin'), c = document.querySelector('.page.on input.fbin'); return { mMax: m.maxLength, cMax: c.maxLength, ph: m.placeholder, cph: c.placeholder, fs: getComputedStyle(m).fontSize }; });
    L.check('limits 2000 / 120, phone-sized text (16px: no zoom when the keyboard opens)', f.mMax === 2000 && f.cMax === 120 && f.fs === '16px', f);
    await t.shot('71-feedback-form');
  });

  await section('C. a message that is too short is not sent', async () => {
    await clickSend();
    await L.sleep(300);
    let s = await st();
    L.check('empty: asks for at least 5 characters and sends nothing', /at least 5 characters/.test(s.hint) && s.hintBad && (await sent()).length === 0, s);
    L.check('the box is focused (the keyboard opens)', await page.evaluate(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA'));
    await type('hey  ');
    s = await st();
    L.check('typing clears the hint, the counter counts', s.hint === '' && s.count === '5 / 2000', s);
    await clickSend();
    await L.sleep(250);
    s = await st();
    L.check('"hey" is too short', /at least 5 characters/.test(s.hint) && (await sent()).length === 0, s);
    await type('a b c d');
    await clickSend();
    await L.sleep(250);
    s = await st();
    L.check('spaces do not count (4 characters)', /at least 5 characters/.test(s.hint) && (await sent()).length === 0, s);
    await type('');
    await page.evaluate(() => { const m = document.querySelector('.page.on textarea.fbin'); m.focus(); });
    await page.keyboard.insertText('y'.repeat(2500));
    s = await st();
    L.check('a long paste stops at 2000 and the counter turns red', s.msg.length === 2000 && s.count === '2000 / 2000' && s.countBad, { len: s.msg.length, count: s.count, bad: s.countBad });
    await type('');
  });

  await section('D. sending: busy state, what the shell gets, the thank-you', async () => {
    await page.evaluate(() => {
      NR.D.hist.push({ id: '777001', title: 'PRIVATE-TITLE-XYZ', url: '/videos/777001/private-title-xyz/' });
      NR.D.list.push({ id: '777002', title: 'PRIVATE-LIST-XYZ', url: '/videos/777002/private-list-xyz/' });
    });
    await mode('ok', 900);
    L.check('"Other" can be chosen', await chip('Other'));
    await type('The video stops after a minute.\n  Second line.  \n', '  me@example.com  ');
    await t.shot('72-feedback-filled');
    await clickSend();
    let s = await st();
    console.log('  while sending:', JSON.stringify({ btn: s.btn, off: s.btnOff, msgOff: s.msgOff, conOff: s.conOff }));
    L.check('while it is sent: "Sending…", button and fields are locked', s.btn === 'Sending…' && s.btnOff && s.msgOff && s.conOff, s);
    await page.evaluate(() => { const b = document.querySelector('.page.on .fbsend'); b.click(); b.click(); document.querySelector('.page.on .fbtog .row').click(); });
    await thanks();
    const calls = await sent();
    L.check('one call to the shell, however often it is pressed', calls.length === 1, calls.length);
    const p = calls[0] || {};
    console.log('  payload:', JSON.stringify(Object.assign({}, p, { tech: (p.tech || '').slice(0, 160) + '…(' + (p.tech || '').length + ')' })));
    L.check('kind, message (trailing blanks cut), contact (trimmed), source', p.kind === 'other' && p.message === 'The video stops after a minute.\n  Second line.' && p.contact === 'me@example.com' && p.source === 'settings', p);
    L.check('an id to match the answer', typeof p.id === 'string' && /^f[a-z0-9]{6,}$/.test(p.id), p.id);
    L.check('technical details: app, phone, settings, video connection notes', /^NovaReel 1\.0\.0 \(1\)\nTest Phone, Android 14/.test(p.tech) && /\nsettings: \{/.test(p.tech) && /— video connection —\nstub media log\nline 2/.test(p.tech), p.tech);
    L.check('technical details hold no history and no lists', !/PRIVATE-/.test(p.tech) && !/777001|777002/.test(p.tech), p.tech);
    s = await st();
    L.check('then "Thank you!" and no word about how it travels', s.done && s.heading === 'Thank you!' && /Your feedback has been sent to the NovaReel team\./.test(s.text) && s.btn === 'Done' && !/smtp|gmail|inbox|e-?mail/i.test(s.text), s);
    await t.shot('74-feedback-thanks');
    await page.click('.page.on .fbsend');
    await L.sleep(500);
    L.check('Done goes back to Settings', (await route()) === 'settings');
    await page.evaluate(() => { NR.D.hist.length = 0; NR.D.list.length = 0; });
    await row('Send feedback');
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback page again');
    await L.sleep(400);
    s = await st();
    L.check('opened again: the box is empty, the kind and the contact are remembered', s.msg === '' && s.kindOn === 'Other' && s.contact === 'me@example.com' && !s.done, s);
  });

  await section('E. when it cannot be sent the text stays and it can be tried again', async () => {
    const msgText = 'Search does not find any names.';
    for (const [m, rx] of [['offline', /No internet connection/], ['failed', /Could not send feedback/]]) {
      await mode(m, 300);
      await type(msgText);
      const n0 = (await sent()).length;
      await clickSend();
      await L.until(page, () => { const e = document.querySelector('.page.on .fberr'); return e && !e.hidden; }, null, 5000, 'error ' + m);
      const s = await st();
      console.log('  ' + m + ':', s.err);
      L.check(m + ': says what happened', rx.test(s.err), s.err);
      L.check(m + ': the text is still there, Send is ready again', s.msg === msgText && !s.btnOff && s.btn === 'Send feedback' && !s.msgOff && !s.conOff && !s.done && (await sent()).length === n0 + 1, s);
      if (m === 'offline') await t.shot('73-feedback-error');
    }
    for (const [code, rx] of [['wait', /wait a few seconds/], ['limit', /tomorrow/], ['busy', /still being sent/], ['bad', /write a little more/], ['off', /not available/]]) {
      await mode('refuse:' + code, 300);
      const n0 = (await sent()).length;
      await clickSend();
      await L.sleep(250);
      const s = await st();
      L.check('refused "' + code + '": told at once (' + s.err.slice(0, 34) + '…), nothing stuck', rx.test(s.err) && !s.btnOff && s.btn === 'Send feedback' && s.msg === msgText && (await sent()).length === n0 + 1, s);
    }
    await page.fill('.page.on textarea.fbin', msgText + ' Again.');
    L.check('typing takes the message away', (await st()).err === '');
    await mode('ok', 300);
    await clickSend();
    await thanks();
    const last = (await sent()).pop();
    L.check('the next try goes through with the text that was kept', last.message === msgText + ' Again.', last);
    await page.click('.page.on .fbsend');
    await L.sleep(500);
  });

  await section('F. the toggle: details off sends none', async () => {
    await mode('ok', 300);
    await openForm();
    await page.evaluate(() => document.querySelector('.page.on .fbtog .row').click());
    let s = await st();
    L.check('the switch turns off', s.tOn === false, s);
    await type('Please add a sleep timer.');
    await clickSend();
    await thanks();
    const p = (await sent()).pop();
    L.check('no technical details were sent', p.tech === '' && p.message === 'Please add a sleep timer.' && p.source === 'settings', p);
    await page.click('.page.on .fbsend');
    await L.sleep(500);
  });

  await section('G. leaving the page by mistake keeps what was typed', async () => {
    await openForm();
    await chip('Idea');
    await type('Picture in picture for the lists would be nice.', 'ab@x.org');
    await back();
    L.check('back goes to Settings', (await route()) === 'settings');
    await row('Send feedback');
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback page');
    await L.sleep(400);
    const s = await st();
    L.check('the text, the contact and the kind are still there', s.msg === 'Picture in picture for the lists would be nice.' && s.contact === 'ab@x.org' && s.kindOn === 'Idea', s);
    // leaving while it is being sent
    await mode('ok', 700);
    await clickSend();
    await back();
    await L.sleep(1300);
    const o = await page.evaluate(() => ({ route: NR.Nav.top().route.name, on: document.getElementById('toast').classList.contains('on'), toast: document.getElementById('toast').textContent }));
    L.check('leaving while it is sent: a short thank-you appears when it is done', o.route === 'settings' && o.on && /Thank you/.test(o.toast), o);
    await row('Send feedback');
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback page');
    await L.sleep(400);
    L.check('and the sent text is not kept', (await st()).msg === '');
    await back();
    await back();
  });

  await section('H. from the page report', async () => {
    await mode('ok', 300);
    // read in the same breath: the check is still running, so the button has to be waiting
    let b = await page.evaluate(() => { NR.reportSheet(); return [...document.querySelectorAll('#sheetBox .btnrow button')].map(x => ({ t: x.textContent.trim(), off: x.disabled })); });
    L.check('the sheet has Copy, Share and Send feedback; the last waits for the check', b.length === 3 && b[2].t === 'Send feedback' && b[2].off === true && !b[0].off && !b[1].off, b);
    await L.until(page, () => !/Checking the site/.test((document.querySelector('#sheetBox pre') || {}).textContent || 'Checking the site'), null, 40000, 'page report');
    b = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .btnrow button')].map(x => ({ t: x.textContent.trim(), off: x.disabled })));
    L.check('it is ready when the check is done', b[2].off === false, b);
    await page.evaluate(() => document.querySelectorAll('#sheetBox .btnrow button')[2].click());
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback from the report');
    await L.sleep(500);
    const open = await page.evaluate(() => NR.Sheet.isOpen());
    let s = await st();
    L.check('the sheet closes and the form opens as a problem report', !open && s.kindOn === 'Problem' && s.tl === 'Include the page report' && /opened lately/.test(s.ts), { open, s });
    await type('Some videos are missing on the models page.');
    await clickSend();
    await thanks();
    const p = (await sent()).pop();
    console.log('  report payload: source=' + p.source + ', tech ' + p.tech.length + ' chars');
    L.check('what the shell gets: source "report" and the report text', p.source === 'report' && p.kind === 'problem' && /latest-updates/.test(p.tech) && /NovaReel 1\.0\.0/.test(p.tech), (p.tech || '').slice(0, 200));
    await page.click('.page.on .fbsend');
    await L.sleep(500);
  });

  await section('I. the problem notice offered after a crash', async () => {
    const note = 'java.lang.IllegalStateException: test\n  at app.novareel.player.MainActivity.x(MainActivity.java:1)';
    await t.ctx.addInitScript('window.__crash = ' + JSON.stringify(JSON.stringify({ text: note, fresh: true })) + ';');
    await page.reload({ waitUntil: 'load' });
    await L.until(page, () => [...document.querySelectorAll('#sheetBox .row b')].some(b => /Send feedback/.test(b.textContent)), null, 12000, 'the problem notice');
    const rows = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row b')].map(b => b.textContent));
    L.check('the notice offers: View the report, Send feedback, Not now', rows.join('|') === 'View the report|Send feedback|Not now', rows);
    await t.shot('75-crash-notice');
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /Send feedback/.test(r.textContent)).click());
    await L.until(page, () => NR.Nav.top().route.name === 'feedback', null, 4000, 'feedback from the notice');
    await L.sleep(500);
    const s = await st();
    L.check('the form opens as a problem report about the notice', s.kindOn === 'Problem' && s.tl === 'Include the problem notice', s);
    await mode('ok', 300);
    await type('It closed by itself when I opened a video.');
    await clickSend();
    await thanks();
    const p = (await sent()).pop();
    L.check('what the shell gets: source "crash" and the notice text', p.source === 'crash' && p.kind === 'problem' && p.tech === note, p);
    await page.click('.page.on .fbsend');
    await L.sleep(500);
    await page.evaluate(() => { window.__crash = ''; });
  });

  await section('J. small and short screens', async () => {
    for (const [w, hh] of [[412, 860], [360, 640], [320, 568]]) {
      await page.setViewportSize({ width: w, height: hh });
      await L.sleep(300);
      await openForm();
      const m = await page.evaluate(() => {
        const p = document.querySelector('.page.on'), W = innerWidth;
        const kids = [...p.querySelectorAll('.fb > *, .fb .row, .fb .chip')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
        const btn = document.querySelector('.page.on .fbsend');
        btn.scrollIntoView({ block: 'end' });
        const br = btn.getBoundingClientRect();
        const chips = [...p.querySelectorAll('.seg .chip')].map(c => Math.round(c.getBoundingClientRect().width));
        return { docOver: document.documentElement.scrollWidth - W, pageOver: p.scrollWidth - p.clientWidth, left: Math.min.apply(null, kids.map(r => Math.round(r.left))), right: Math.max.apply(null, kids.map(r => Math.round(r.right))), W, btnTop: Math.round(br.top), btnBottom: Math.round(br.bottom), H: innerHeight, btnH: Math.round(br.height), chips };
      });
      console.log('  ' + w + 'x' + hh + ':', JSON.stringify(m));
      L.check(w + ' px wide: nothing sticks out sideways', m.docOver <= 0 && m.pageOver <= 0 && m.left >= 0 && m.right <= m.W, m);
      L.check(w + 'x' + hh + ': the Send button can be scrolled into view and is thumb-sized', m.btnTop >= 0 && m.btnBottom <= m.H && m.btnH >= 48, m);
      L.check(w + ' px wide: three equal choices of at least 80 px', m.chips.length === 3 && Math.min.apply(null, m.chips) >= 80 && Math.max.apply(null, m.chips) - Math.min.apply(null, m.chips) <= 2, m.chips);
      if (w === 360) await t.shot('76-feedback-360x640');
      if (w === 320) await t.shot('77-feedback-320x568');
      await back();
      await back();
    }
    // the keyboard takes most of the screen: the field that is typed in must stay in view
    await page.setViewportSize({ width: 360, height: 330 });
    await L.sleep(300);
    await openForm();
    for (const sel of ['textarea.fbin', 'input.fbin']) {
      await page.evaluate((s) => { if (document.activeElement) document.activeElement.blur(); document.querySelector('.page.on').scrollTop = 0; void s; }, sel);
      await L.sleep(200);
      const before = await page.evaluate((s) => { const e = document.querySelector('.page.on ' + s).getBoundingClientRect(); return e.bottom > innerHeight || e.top < 0; }, sel);
      await page.evaluate((s) => document.querySelector('.page.on ' + s).focus({ preventScroll: true }), sel);
      await L.sleep(900);
      const r = await page.evaluate((s) => { const e = document.querySelector('.page.on ' + s).getBoundingClientRect(); return { top: Math.round(e.top), bottom: Math.round(e.bottom), H: innerHeight, focused: document.activeElement === document.querySelector('.page.on ' + s) }; }, sel);
      L.check(sel + ' with a keyboard-sized screen (330 px high): in view after it gets the focus', r.focused && r.top >= 0 && r.bottom <= r.H, Object.assign({ wasOutOfView: before }, r));
    }
    await t.shot('78-feedback-keyboard');
    await back();
    await back();
    await page.setViewportSize({ width: 412, height: 860 });
  });

  console.log('errors:', t.errors.length ? t.errors.length + ' (' + t.errors.slice(0, 4).join(' | ') + ' ...)' : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
