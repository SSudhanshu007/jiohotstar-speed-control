// Speed Control for JioHotstar — content script.
// Keeps every <video> on the page at the chosen playback rate, even when the
// site's player resets it, and adds keyboard shortcuts plus a small on-screen
// control that appears with mouse movement.
(() => {
  'use strict';
  if (window.__jhsSpeedLoaded) return;
  window.__jhsSpeedLoaded = true;

  const MIN = 0.25;
  const MAX = 4;
  const STEP = 0.25;
  const DEFAULTS = { speed: 1, lastSpeed: 1.5, showOverlay: true };

  let speed = DEFAULTS.speed;
  let lastSpeed = DEFAULTS.lastSpeed; // last non-1x speed, used by the toggle key
  let showOverlay = DEFAULTS.showOverlay;

  const videos = new Set(); // videos currently in the document
  const hooked = new WeakSet(); // videos that already have our listeners
  const guard = new WeakMap(); // per-video counter that stops a tug-of-war with the site

  const clamp = (v) => Math.min(MAX, Math.max(MIN, Math.round(v * 100) / 100));
  const label = (v) => `${Number(v.toFixed(2))}×`;

  // ---------- storage ----------

  function save(patch) {
    try {
      chrome.storage.local.set(patch);
    } catch {
      // Extension was reloaded or removed while this page stayed open.
    }
  }

  function loadSettings() {
    try {
      chrome.storage.local.get(DEFAULTS, (s) => {
        if (!s) return;
        speed = clamp(Number(s.speed) || 1);
        lastSpeed = clamp(Number(s.lastSpeed) || DEFAULTS.lastSpeed);
        showOverlay = s.showOverlay !== false;
        applyAll();
        render();
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.lastSpeed) lastSpeed = clamp(Number(changes.lastSpeed.newValue) || lastSpeed);
        if (changes.showOverlay) showOverlay = changes.showOverlay.newValue !== false;
        if (changes.speed) {
          const next = clamp(Number(changes.speed.newValue) || 1);
          const changed = next !== speed;
          speed = next;
          applyAll();
          if (changed) flash();
        }
        render();
      });
    } catch {
      // No storage available; run with defaults.
    }
  }

  // ---------- applying the speed ----------

  function apply(video) {
    try {
      // defaultPlaybackRate is what the element falls back to when a new
      // stream is loaded, so set it too.
      if (video.defaultPlaybackRate !== speed) video.defaultPlaybackRate = speed;
      if (Math.abs(video.playbackRate - speed) > 0.001) video.playbackRate = speed;
    } catch {
      // Out-of-range rate for this browser; ignore.
    }
  }

  // Re-apply after the site changed the rate, but back off for a few seconds
  // if the site keeps fighting, so the page never locks up in a loop.
  function enforce(video) {
    if (Math.abs(video.playbackRate - speed) <= 0.001) return;
    const now = performance.now();
    let g = guard.get(video);
    if (!g) guard.set(video, (g = { count: 0, since: now, pausedUntil: 0 }));
    if (now < g.pausedUntil) return;
    if (now - g.since > 2000) {
      g.count = 0;
      g.since = now;
    }
    if (++g.count > 25) {
      g.count = 0;
      g.pausedUntil = now + 5000;
      return;
    }
    apply(video);
  }

  function applyAll() {
    for (const v of videos) apply(v);
  }

  function setSpeed(value) {
    const next = clamp(value);
    if (next !== 1) lastSpeed = next;
    speed = next;
    applyAll();
    render();
    flash();
    save({ speed, lastSpeed });
  }

  const faster = () => setSpeed(speed + STEP);
  const slower = () => setSpeed(speed - STEP);
  const toggle = () => setSpeed(speed === 1 ? lastSpeed : 1);

  // ---------- finding videos ----------

  const EVENTS = ['ratechange', 'loadedmetadata', 'loadeddata', 'canplay', 'playing'];

  function scan() {
    for (const v of document.querySelectorAll('video')) {
      if (!hooked.has(v)) {
        hooked.add(v);
        for (const ev of EVENTS) v.addEventListener(ev, () => enforce(v));
      }
      if (!videos.has(v)) {
        videos.add(v);
        apply(v);
      }
    }
    for (const v of videos) if (!v.isConnected) videos.delete(v);
    render();
  }

  let scanQueued = false;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => {
      scanQueued = false;
      scan();
    }, 150);
  }

  function hasPlayer() {
    for (const v of videos) {
      if (v.isConnected && v.clientWidth >= 200 && v.clientHeight >= 110) return true;
    }
    return false;
  }

  // ---------- on-screen control ----------

  const CSS = `
    :host { all: initial; }
    .pill {
      display: flex; align-items: center; gap: 2px;
      padding: 4px;
      font: 600 14px/1 system-ui, "Segoe UI", Roboto, sans-serif;
      color: #fff;
      background: rgba(15, 16, 20, 0.82);
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 999px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      opacity: 0;
      pointer-events: none;
      transform: translateY(-6px);
      transition: opacity 0.2s ease, transform 0.2s ease;
      user-select: none;
    }
    .pill.on, .pill:hover { opacity: 1; pointer-events: auto; transform: none; }
    button {
      all: unset;
      box-sizing: border-box;
      min-width: 30px; height: 30px;
      display: grid; place-items: center;
      border-radius: 999px;
      cursor: pointer;
      font: inherit; color: inherit;
    }
    button:hover { background: rgba(255, 255, 255, 0.16); }
    button:active { background: rgba(255, 255, 255, 0.28); }
    .step { font-size: 18px; }
    .val { min-width: 58px; padding: 0 6px; font-variant-numeric: tabular-nums; }
    .val.changed { color: #7db4ff; }
    @media (prefers-reduced-motion: reduce) { .pill { transition: none; } }
  `;

  let host = null;
  let pill = null;
  let valueEl = null;
  let hideTimer = 0;

  function button(className, text, title, onClick) {
    const b = document.createElement('button');
    b.className = className;
    b.textContent = text;
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  function buildOverlay() {
    host = document.createElement('div');
    host.id = 'jhs-speed-control';
    host.style.cssText =
      'all:initial;position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = CSS;
      root.appendChild(style);
    }

    pill = document.createElement('div');
    pill.className = 'pill';
    valueEl = button('val', '', 'Switch between 1× and your last speed  ( \\ )', toggle);
    pill.append(
      button('step', '−', 'Slower  ( [ )', slower),
      valueEl,
      button('step', '+', 'Faster  ( ] )', faster)
    );
    root.appendChild(pill);

    // Keep clicks on the control from reaching the player (play/pause, seek).
    for (const ev of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) {
      host.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  // In fullscreen only the fullscreen element's subtree is painted, so the
  // control has to live inside it.
  function placeOverlay() {
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
    if (parent && host.parentNode !== parent) parent.appendChild(host);
  }

  function render() {
    const visible = showOverlay && hasPlayer();
    if (!visible) {
      if (host) host.style.display = 'none';
      return;
    }
    if (!host) buildOverlay();
    host.style.display = 'block';
    placeOverlay();
    valueEl.textContent = label(speed);
    valueEl.classList.toggle('changed', speed !== 1);
  }

  function flash(ms = 1800) {
    if (!pill || !showOverlay) return;
    pill.classList.add('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => pill.classList.remove('on'), ms);
  }

  // ---------- keyboard ----------

  function isTyping(e) {
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!t || !t.tagName) return false;
    return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e) || videos.size === 0) return;
    let action = null;
    if (e.key === ']' || e.key === '>') action = faster;
    else if (e.key === '[' || e.key === '<') action = slower;
    else if (e.key === '\\') action = toggle;
    if (!action) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    action();
  }

  // ---------- start ----------

  let lastMove = 0;
  function onMouseMove() {
    const now = performance.now();
    if (now - lastMove < 250) return;
    lastMove = now;
    flash(2500);
  }

  function start() {
    loadSettings();
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousemove', onMouseMove, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', () => {
      render();
      flash();
    });
    new MutationObserver(queueScan).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    // Safety net: catches videos swapped in without a DOM mutation we saw,
    // re-attaches the control if the page removed it, and re-applies the speed.
    setInterval(() => {
      scan();
      for (const v of videos) enforce(v);
    }, 1000);
    scan();
  }

  start();
})();
