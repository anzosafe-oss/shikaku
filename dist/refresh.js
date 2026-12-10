/* Refresh from the top of the screen without taking over board gestures. */
(() => {
  'use strict';
  const current = document.querySelector('meta[name="app-version"]').content;
  const button = document.getElementById('refresh');
  const indicator = document.getElementById('refresh-status');
  const layout = document.querySelector('.layout');
  const threshold = 88;
  const ignored = '#board, button, a, label, input, textarea, select, dialog, summary, [contenteditable="true"]';

  let start = null;
  let distance = 0;
  let refreshing = false;
  let hideTimer;

  function show(message) {
    clearTimeout(hideTimer);
    indicator.hidden = false;
    indicator.textContent = message;
  }

  function hide() {
    indicator.hidden = true;
    indicator.textContent = '';
  }

  function resetGesture() {
    start = null;
    distance = 0;
    if (!refreshing) hide();
  }

  function blocked() {
    return document.hidden || Boolean(document.querySelector('dialog[open]'));
  }

  function atTop() {
    return layout.scrollTop <= 1;
  }

  function isNewer(candidate, base) {
    const next = candidate.split('.').map(Number);
    const previous = base.split('.').map(Number);
    const different = next.findIndex((part, i) => part !== previous[i]);
    return different !== -1 && next[different] > previous[different];
  }

  async function fetchFresh(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url.href, {cache: 'no-store', credentials: 'same-origin', signal: controller.signal});
      if (!response.ok) throw new Error('Refresh request failed');
      return await response.text();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function refresh() {
    if (refreshing || blocked()) return;
    refreshing = true;
    button.disabled = true;
    show('Se verifică actualizările…');
    let navigating = false;
    try {
      const checkUrl = new URL('./version.json', document.baseURI);
      checkUrl.searchParams.set('check', Date.now());
      const {version} = JSON.parse(await fetchFresh(checkUrl));
      if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
        throw new Error('Invalid release version');
      }
      if (!isNewer(version, current)) {
        window.ShikakuCloud?.refreshProgress();
        show('Aplicația este la zi.');
        return;
      }

      const target = new URL('./index.html', document.baseURI);
      target.searchParams.set('update', version);
      target.searchParams.set('check', Date.now());
      const html = new DOMParser().parseFromString(await fetchFresh(target), 'text/html');
      if (html.querySelector('meta[name="app-version"]')?.content !== version) {
        show('Versiunea ' + version + ' se publică. Încearcă din nou în câteva clipe.');
        return;
      }
      if (blocked() || !window.Shikaku.prepareUpdate()) {
        show('Termină mutarea și așteaptă salvarea progresului, apoi reîncearcă.');
        return;
      }

      show('Se instalează versiunea ' + version + '…');
      location.replace(target.href);
      navigating = true;
    } catch {
      show('Nu am putut verifica actualizările. Verifică conexiunea și reîncearcă.');
    } finally {
      if (!navigating) {
        refreshing = false;
        button.disabled = false;
        hideTimer = setTimeout(hide, 3200);
      }
    }
  }

  button.addEventListener('click', refresh);
  document.addEventListener('touchstart', event => {
    resetGesture();
    if (refreshing || blocked() || !atTop() || event.touches.length !== 1 ||
        (window.visualViewport?.scale || 1) > 1 || event.target.closest(ignored)) return;
    const touch = event.touches[0];
    start = {x: touch.clientX, y: touch.clientY};
  }, {passive: true});

  document.addEventListener('touchmove', event => {
    if (!start) return;
    if (blocked() || !atTop() || event.touches.length !== 1 || !event.cancelable) {
      resetGesture();
      return;
    }
    const touch = event.touches[0];
    const down = touch.clientY - start.y;
    const across = Math.abs(touch.clientX - start.x);
    if (!distance && (down < 0 || across > Math.max(10, down))) {
      resetGesture();
      return;
    }
    if (down < 5 && !distance) return;
    event.preventDefault();
    distance = Math.max(0, down);
    show(distance >= threshold ? 'Eliberează pentru actualizare' : 'Trage în jos pentru actualizare');
  }, {passive: false});

  document.addEventListener('touchend', event => {
    const shouldRefresh = start && distance >= threshold && !event.touches.length && !blocked() && atTop();
    resetGesture();
    if (shouldRefresh) void refresh();
  }, {passive: true});
  document.addEventListener('touchcancel', resetGesture, {passive: true});
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetGesture(); });
})();
