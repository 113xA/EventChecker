# Event Checker

Mark Google Calendar events as completed with checkmarks, confetti, and persistent storage in event descriptions.

## OAuth Setup (Required for Description Storage)

**Important:** Replace `YOUR_CLIENT_ID` in `manifest.json` with your actual OAuth client ID. Otherwise, description updates will fail (check the browser console for `[Event Checker] API sync failed`).

To store completion in the event's description via the Google Calendar API:

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create or select a project
3. Enable **Google Calendar API** (APIs & Services > Library)
4. Create **OAuth 2.0 credentials** (APIs & Services > Credentials > Create Credentials > OAuth client ID)
   - Application type: **Web application**
   - Add Authorized JavaScript origins: `chrome-extension://YOUR_EXTENSION_ID` (get ID from `chrome://extensions`)
5. Copy the **Client ID** and replace `YOUR_CLIENT_ID` in `manifest.json` (oauth2.client_id)

## Installation

1. Load unpacked in Chrome: `chrome://extensions` > Load unpacked > select this folder
2. Grant calendar permissions when prompted on first use

## Features

- Checkmark button on each event (mark complete)
- Unmark button when completed (X icon)
- Right-click menu: Mark/Unmark Completion
- Confetti when marking complete (toggle in popup)
- Completion stored in event description: `##### completed on the [date] #####`
- Syncs via chrome.storage.sync across browsers
