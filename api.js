/**
 * Google Calendar API integration for Event Checker.
 * Requires: manifest oauth2 with calendar.events scope, identity permission.
 * User must add their OAuth2 client ID from Google Cloud Console.
 */

const COMPLETION_BLOCK_REGEX = /\n*#####[\s\S]*?#####\n*/g;

function appendCompletionToDescription(desc, date) {
    const formatted = date.toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
    const block = `\n\n#####\nchecked, completed on the ${formatted}\n#####`;
    const base = (desc || '').replace(COMPLETION_BLOCK_REGEX, '').trim();
    return base ? base + block : block.trim();
}

function removeCompletionFromDescription(desc) {
    if (!desc) return '';
    return desc.replace(COMPLETION_BLOCK_REGEX, '').trim();
}

function getAuthToken() {
    return new Promise((resolve, reject) => {
        chrome.identity.getAuthToken({ interactive: true }, (token) => {
            if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
            } else {
                resolve(token);
            }
        });
    });
}

function fetchEvent(calendarId, eventId, token) {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
    return fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
    }).then((r) => {
        if (!r.ok) throw new Error(`API ${r.status}`);
        return r.json();
    });
}

function updateEvent(calendarId, eventId, eventResource, token) {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
    return fetch(url, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(eventResource)
    }).then((r) => {
        if (!r.ok) throw new Error(`API ${r.status}`);
        return r.json();
    });
}

async function updateEventDescription(calendarId, eventId, newDescription) {
    const token = await getAuthToken();
    const event = await fetchEvent(calendarId, eventId, token);
    event.description = newDescription || '';
    await updateEvent(calendarId, eventId, event, token);
}

async function markEventCompleted(calendarId, eventId) {
    const token = await getAuthToken();
    const event = await fetchEvent(calendarId, eventId, token);
    const newDesc = appendCompletionToDescription(event.description || '', new Date());
    event.description = newDesc;
    await updateEvent(calendarId, eventId, event, token);
}

async function unmarkEventCompleted(calendarId, eventId) {
    const token = await getAuthToken();
    const event = await fetchEvent(calendarId, eventId, token);
    event.description = removeCompletionFromDescription(event.description || '');
    await updateEvent(calendarId, eventId, event, token);
}
