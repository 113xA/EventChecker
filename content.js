const STORAGE_KEY = 'gcal_completed_events';
const CONFETTI_ENABLED_KEY = 'event_checker_confetti_enabled';
let completedEvents = {};
let lastRightClickedEvent = null;

// Get event ID from an event block. ONLY use data-eventid - jslog is used everywhere in GCal
function getEventId(element) {
    const eventBlock = element.closest('[data-eventid]');
    return eventBlock ? eventBlock.getAttribute('data-eventid') : null;
}

// Check if an element is an event block we can process (main calendar event blocks only)
function isEventBlock(node) {
    if (!node || !node.hasAttribute) return false;
    return node.hasAttribute('data-eventid');
}

// Load previously completed events from storage (sync across browsers)
chrome.storage.sync.get([STORAGE_KEY, CONFETTI_ENABLED_KEY], (result) => {
    completedEvents = result[STORAGE_KEY] || {};
    initObserver();
    setupEventDelegation();
    setupContextMenuTracking();
    initMenuObserver();
});

// Save current state to storage
function saveState() {
    chrome.storage.sync.set({ [STORAGE_KEY]: completedEvents });
}

// Toggle the event's completion state. Returns true if we marked as completed (for confetti)
function toggleEvent(eventId, eventElement) {
    if (completedEvents[eventId]) {
        delete completedEvents[eventId];
        eventElement.classList.remove('gcal-completer-completed');
        saveState();
        updateButtonAppearance(eventElement);
        syncCompletionToApi(eventId, false);
        return false;
    } else {
        completedEvents[eventId] = true;
        eventElement.classList.add('gcal-completer-completed');
        saveState();
        updateButtonAppearance(eventElement);
        syncCompletionToApi(eventId, true);
        return true;
    }
}

// Sync completion state to Google Calendar event description via API
function syncCompletionToApi(eventId, isCompleted) {
    const calendarId = 'primary';
    if (typeof markEventCompleted !== 'function' || typeof unmarkEventCompleted !== 'function') return;
    (async () => {
        try {
            if (isCompleted) {
                await markEventCompleted(calendarId, eventId);
            } else {
                await unmarkEventCompleted(calendarId, eventId);
            }
        } catch (err) {
            console.warn('[Event Checker] API sync failed:', err.message);
        }
    })();
}

// Refresh the button icon based on current completion state
function updateButtonAppearance(eventElement) {
    const btn = eventElement.querySelector('.gcal-completer-btn');
    if (!btn) return;
    const eventId = getEventId(eventElement);
    const isCompleted = !!completedEvents[eventId];
    btn.innerHTML = isCompleted ? UNMARK_SVG : CHECKMARK_SVG;
    btn.title = isCompleted ? 'Unmark as completed' : 'Mark as completed';
}

// Fire confetti if enabled in settings
function maybeFireConfetti(eventElement) {
    chrome.storage.sync.get([CONFETTI_ENABLED_KEY], (result) => {
        const enabled = result[CONFETTI_ENABLED_KEY] !== false;
        if (enabled) fireConfetti(eventElement);
    });
}

// Lightweight confetti burst - particles from center of event block, removed after ~1.5s
function fireConfetti(eventElement) {
    const rect = eventElement.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const colors = ['#4285f4', '#ea4335', '#fbbc04', '#34a853', '#9c27b0', '#00bcd4'];
    const particleCount = 40;

    const container = document.createElement('div');
    container.className = 'gcal-completer-confetti-container';
    container.style.cssText = `
        position: fixed; left: 0; top: 0; width: 100%; height: 100%;
        pointer-events: none; z-index: 10000;
    `;
    document.body.appendChild(container);

    for (let i = 0; i < particleCount; i++) {
        const p = document.createElement('div');
        p.className = 'gcal-completer-confetti-particle';
        const angle = (i / particleCount) * Math.PI * 2 + Math.random();
        const velocity = 3 + Math.random() * 5;
        const vx = Math.cos(angle) * velocity;
        const vy = Math.sin(angle) * velocity - 2;
        const color = colors[Math.floor(Math.random() * colors.length)];
        const size = 4 + Math.random() * 6;

        p.style.cssText = `
            position: absolute; left: ${centerX}px; top: ${centerY}px;
            width: ${size}px; height: ${size}px; background: ${color};
            border-radius: 2px; --vx: ${vx}; --vy: ${vy};
        `;
        container.appendChild(p);
    }

    let startTime = null;
    function animate(timestamp) {
        if (!startTime) startTime = timestamp;
        const elapsed = (timestamp - startTime) / 16;
        const particles = container.querySelectorAll('.gcal-completer-confetti-particle');
        particles.forEach((p) => {
            const vx = parseFloat(p.style.getPropertyValue('--vx') || 0);
            const vy = parseFloat(p.style.getPropertyValue('--vy') || 0);
            const gravity = 0.15;
            const x = centerX + vx * elapsed;
            const y = centerY + vy * elapsed + 0.5 * gravity * elapsed * elapsed;
            p.style.left = x + 'px';
            p.style.top = y + 'px';
            p.style.opacity = Math.max(0, 1 - elapsed / 90);
        });
        if (elapsed < 100) {
            requestAnimationFrame(animate);
        } else {
            container.remove();
        }
    }
    requestAnimationFrame(animate);
}

// Material Design check_circle icon
const CHECKMARK_SVG = `<svg class="gcal-completer-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="currentColor"/>
</svg>`;

// Material Design cancel icon (circle with X)
const UNMARK_SVG = `<svg class="gcal-completer-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z" fill="currentColor"/>
</svg>`;

// Inject the checkmark/unmark button into an event block
function processEventNode(node) {
    if (!isEventBlock(node)) return;

    // Only process the outermost event block - skip if we're inside another [data-eventid] (prevents duplicate buttons)
    if (node.parentElement?.closest('[data-eventid]')) return;

    const eventId = getEventId(node);
    if (!eventId) return;

    // Only one button per event - skip if another element with same eventId already has our button
    const othersWithSameId = Array.from(document.querySelectorAll(`[data-eventid="${eventId}"]`)).filter(el => el !== node);
    if (othersWithSameId.some(el => el.querySelector('.gcal-completer-btn'))) return;

    // Remove any existing buttons to prevent duplicates when switching months
    const existingBtns = node.querySelectorAll('.gcal-completer-btn');
    existingBtns.forEach(b => b.remove());

    const isCompleted = !!completedEvents[eventId];
    const btn = document.createElement('div');
    btn.className = 'gcal-completer-btn';
    btn.innerHTML = isCompleted ? UNMARK_SVG : CHECKMARK_SVG;
    btn.title = isCompleted ? 'Unmark as completed' : 'Mark as completed';

    node.classList.add('gcal-completer-event-block');
    node.appendChild(btn);
    if (isCompleted) {
        node.classList.add('gcal-completer-completed');
    }
}

// Track which event was right-clicked (for menu injection)
function setupContextMenuTracking() {
    document.body.addEventListener('contextmenu', (e) => {
        const eventBlock = e.target.closest('[data-eventid]');
        if (eventBlock) {
            const eventId = getEventId(eventBlock);
            lastRightClickedEvent = eventId ? { element: eventBlock, eventId } : null;
        } else {
            lastRightClickedEvent = null;
        }
    }, true);
}

// Watch for GCal's native context menu and inject our menu item
function initMenuObserver() {
    const injectedMenus = new WeakSet();

    function tryInjectIntoMenu(menuEl) {
        if (injectedMenus.has(menuEl)) return;
        if (!lastRightClickedEvent) return;

        const existingItem = menuEl.querySelector('.gcal-completer-menu-item');
        if (existingItem) return;

        const isCompleted = !!completedEvents[lastRightClickedEvent.eventId];
        const item = document.createElement('div');
        item.className = 'gcal-completer-menu-item';
        item.setAttribute('role', 'menuitem');
        item.textContent = isCompleted ? '✕ Unmark Completion' : '✔ Mark Completion';
        item.tabIndex = -1;
        const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const textColor = isDark ? '#e8eaed' : '#202124';
        item.style.cssText = `padding:8px 16px;cursor:pointer;font-size:14px;min-height:48px;display:flex;align-items:center;color:${textColor} !important;`;
        item.addEventListener('mouseenter', () => { item.style.backgroundColor = 'rgba(128,134,139,0.15)'; });
        item.addEventListener('mouseleave', () => { item.style.backgroundColor = ''; });

        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!lastRightClickedEvent) return;
            const { element, eventId } = lastRightClickedEvent;
            const wasCompleted = toggleEvent(eventId, element);
            if (wasCompleted) maybeFireConfetti(element);
            lastRightClickedEvent = null;
            closeMenu(menuEl);
        });

        menuEl.insertBefore(item, menuEl.firstChild);
        injectedMenus.add(menuEl);
    }

    function closeMenu(menuEl) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType !== Node.ELEMENT_NODE) continue;

                const menus = node.querySelectorAll ? node.querySelectorAll('[role="menu"], [role="listbox"]') : [];
                menus.forEach(tryInjectIntoMenu);

                const role = node.hasAttribute && node.getAttribute('role');
                if (role === 'menu' || role === 'listbox') {
                    tryInjectIntoMenu(node);
                }
            }
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
}

// Event delegation: click on checkmark button and context menu (no override)
function setupEventDelegation() {
    document.body.addEventListener('click', (e) => {
        const btn = e.target.closest('.gcal-completer-btn');
        if (!btn) return;
        const eventBlock = btn.closest('[data-eventid]');
        if (!eventBlock) return;
        e.preventDefault();
        e.stopPropagation();
        const eventId = getEventId(eventBlock);
        if (eventId) {
            const wasCompleted = toggleEvent(eventId, eventBlock);
            if (wasCompleted) maybeFireConfetti(eventBlock);
        }
    });
}

// Re-apply completed styling and buttons when GCal re-renders (drag, scroll, month change)
function reapplyCompletedState() {
    document.querySelectorAll('[data-eventid]').forEach((el) => {
        if (el.parentElement?.closest('[data-eventid]')) return;
        const eventId = getEventId(el);
        if (eventId && completedEvents[eventId]) {
            if (!el.classList.contains('gcal-completer-completed')) {
                el.classList.add('gcal-completer-completed');
            }
            if (!el.querySelector('.gcal-completer-btn')) {
                processEventNode(el);
            }
        }
    });
}

// Watch the DOM for new events being rendered (SPA navigation) and re-apply completed state after drag
function initObserver() {
    const observer = new MutationObserver((mutations) => {
        let processedAny = false;
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType !== Node.ELEMENT_NODE) continue;
                if (isEventBlock(node)) {
                    processEventNode(node);
                    processedAny = true;
                }
                const events = node.querySelectorAll ? node.querySelectorAll('[data-eventid]') : [];
                events.forEach((n) => {
                    processEventNode(n);
                    processedAny = true;
                });
            }
        }
        if (processedAny) setTimeout(reapplyCompletedState, 50);
    });

    observer.observe(document.body, { childList: true, subtree: true });

    document.body.addEventListener('dragend', () => {
        [0, 100, 300].forEach((ms) => setTimeout(reapplyCompletedState, ms));
    }, true);

    document.querySelectorAll('[data-eventid]').forEach(processEventNode);
}
