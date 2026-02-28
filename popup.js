const CONFETTI_ENABLED_KEY = 'event_checker_confetti_enabled';

const toggle = document.getElementById('confetti-toggle');

chrome.storage.sync.get([CONFETTI_ENABLED_KEY], (result) => {
  const enabled = result[CONFETTI_ENABLED_KEY] !== false;
  toggle.classList.toggle('active', enabled);
  toggle.setAttribute('aria-checked', enabled ? 'true' : 'false');
});

toggle.addEventListener('click', () => {
  const isActive = toggle.classList.toggle('active');
  toggle.setAttribute('aria-checked', isActive ? 'true' : 'false');
  chrome.storage.sync.set({ [CONFETTI_ENABLED_KEY]: isActive });
});
