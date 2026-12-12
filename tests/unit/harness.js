// Loads site.js into a jsdom window that pretends to be the site's own origin, with a scripted fetch().
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const SITE_JS = path.join(__dirname, '..', '..', 'app', 'src', 'main', 'assets', 'ui', 'site.js');

function load(pages, opts) {
  opts = opts || {};
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: opts.url || 'https://www.freepornvideos.xxx/__nova/index.html', pretendToBeVisual: true, runScripts: 'outside-only'
  });
  const w = dom.window;
  const calls = [];
  w.fetch = async function (url, init) {
    const u = new URL(url);
    const key = u.pathname + u.search;
    calls.push(key);
    let hit = pages[key];
    if (typeof hit === 'function') hit = hit(key, init);
    if (hit === undefined) hit = { status: 404, body: 'not found' };
    if (typeof hit === 'string') hit = { status: 200, body: hit };
    if (hit.throw) throw new TypeError('Failed to fetch');
    return { status: hit.status, ok: hit.status >= 200 && hit.status < 300, url: hit.url || url, text: async () => hit.body };
  };
  w.eval(fs.readFileSync(SITE_JS, 'utf8'));
  return { w, Site: w.Site, calls };
}
module.exports = { load };
