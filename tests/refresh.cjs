const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../dist/refresh.js'), 'utf8');

function start({version = '0.3.1', advertised = version, ready = true, offline = false} = {}) {
  const events = {};
  const indicator = {hidden: true, textContent: ''};
  const layout = {scrollTop: 0};
  const button = {addEventListener: (type, handler) => { events[type] = handler; }};
  const requests = [];
  const navigations = [];
  let checkpoints = 0;
  let syncs = 0;
  const doc = {
    hidden: false,
    baseURI: 'https://example.test/shikaku/',
    getElementById: id => id === 'refresh' ? button : indicator,
    querySelector(selector) {
      if (selector === '.layout') return layout;
      if (selector === 'dialog[open]') return this.dialog;
      return {content: '0.3.1'};
    },
    addEventListener(type, handler) { events[type] = handler; }
  };
  vm.runInNewContext(source, {
    document: doc,
    window: {
      Shikaku: {prepareUpdate() { checkpoints++; return ready; }},
      ShikakuCloud: {refreshProgress() { syncs++; }}
    },
    fetch: async (url, options) => {
      requests.push(new URL(url));
      assert.equal(options.cache, 'no-store');
      if (offline) throw Error('Offline');
      return {ok: true, text: async () => url.includes('version.json') ? JSON.stringify({version}) : advertised};
    },
    location: {
      href: 'https://example.test/shikaku/',
      replace: url => navigations.push(new URL(url))
    },
    DOMParser: class { parseFromString(value) { return {querySelector: () => ({content: value})}; } },
    URL, AbortController, setTimeout: () => 1, clearTimeout
  });

  function pull({dy = 100, dx = 0, onBoard = false, finish = 'touchend'} = {}) {
    const target = {closest: () => onBoard};
    events.touchstart({target, touches: [{clientX: 0, clientY: 0}]});
    events.touchmove({target, touches: [{clientX: dx, clientY: dy}], cancelable: true, preventDefault() {}});
    events[finish]({touches: []});
  }

  return {events, indicator, layout, requests, navigations, doc, pull,
    get checkpoints() { return checkpoints; },
    get syncs() { return syncs; }};
}

(async () => {
  const current = start();
  current.pull();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(current.requests.length, 1);
  assert.equal(current.requests[0].pathname, '/shikaku/version.json');
  assert.ok(current.requests[0].searchParams.has('check'));
  assert.equal(current.indicator.textContent, 'Aplicația este la zi.');
  assert.equal(current.navigations.length, 0);
  assert.equal(current.syncs, 1);
  for (const gesture of [{dy: 45}, {dx: 140}, {onBoard: true}, {finish: 'touchcancel'}]) {
    const rejected = start();
    rejected.pull(gesture);
    assert.equal(rejected.requests.length, 0);
  }
  const scrolled = start();
  scrolled.layout.scrollTop = 100;
  scrolled.pull();
  assert.equal(scrolled.requests.length, 0);
  const dialog = start();
  dialog.doc.dialog = {};
  await dialog.events.click();
  assert.equal(dialog.requests.length, 0);

  const update = start({version: '0.4.0'});
  await update.events.click();
  assert.equal(update.checkpoints, 1);
  assert.equal(update.navigations[0].pathname, '/shikaku/index.html');
  assert.equal(update.navigations[0].searchParams.get('update'), '0.4.0');
  assert.ok(update.navigations[0].searchParams.has('check'));

  const unavailable = start({offline: true});
  await unavailable.events.click();
  assert.match(unavailable.indicator.textContent, /Nu am putut verifica/);
  const stale = start({version: '0.4.0', advertised: '0.3.1'});
  await stale.events.click();
  assert.equal(stale.navigations.length, 0);
  assert.equal(stale.checkpoints, 0);
  const older = start({version: '0.2.0'});
  await older.events.click();
  assert.equal(older.navigations.length, 0);
  const busy = start({version: '0.4.0', ready: false});
  await busy.events.click();
  assert.equal(busy.checkpoints, 1);
  assert.equal(busy.navigations.length, 0);
  console.log('Refresh gesture, release verification, checkpoint and offline behavior passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
