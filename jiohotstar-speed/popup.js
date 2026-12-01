// Popup: reads and writes the speed in chrome.storage.local. The content
// script listens for storage changes and applies them to the player, so the
// popup never needs to talk to the tab directly.
(() => {
  'use strict';

  const MIN = 0.25;
  const MAX = 4;
  const STEP = 0.25;
  const PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];
  const DEFAULTS = { speed: 1, lastSpeed: 1.5, showOverlay: true };

  const valueEl = document.getElementById('value');
  const slider = document.getElementById('slider');
  const presetsEl = document.getElementById('presets');
  const overlayEl = document.getElementById('overlay');

  let speed = 1;

  const clamp = (v) => Math.min(MAX, Math.max(MIN, Math.round(v * 100) / 100));
  const label = (v) => `${Number(v.toFixed(2))}×`;

  function render() {
    valueEl.textContent = label(speed);
    valueEl.classList.toggle('changed', speed !== 1);
    slider.value = String(speed);
    for (const b of presetsEl.children) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed));
    }
  }

  function setSpeed(value) {
    speed = clamp(value);
    render();
    const patch = { speed };
    if (speed !== 1) patch.lastSpeed = speed;
    chrome.storage.local.set(patch);
  }

  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.speed = String(p);
    b.textContent = label(p);
    b.addEventListener('click', () => setSpeed(p));
    presetsEl.appendChild(b);
  }

  document.getElementById('slower').addEventListener('click', () => setSpeed(speed - STEP));
  document.getElementById('faster').addEventListener('click', () => setSpeed(speed + STEP));
  slider.addEventListener('input', () => setSpeed(Number(slider.value)));
  overlayEl.addEventListener('change', () => {
    chrome.storage.local.set({ showOverlay: overlayEl.checked });
  });

  chrome.storage.local.get(DEFAULTS, (s) => {
    speed = clamp(Number(s.speed) || 1);
    overlayEl.checked = s.showOverlay !== false;
    render();
  });

  // Stay in sync if the speed is changed from the page while the popup is open.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.speed) {
      speed = clamp(Number(changes.speed.newValue) || 1);
      render();
    }
    if (changes.showOverlay) overlayEl.checked = changes.showOverlay.newValue !== false;
  });
})();
