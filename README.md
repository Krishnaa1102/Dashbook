# Daybook — Productivity Dashboard

A single-page productivity dashboard built with plain HTML, CSS, and JavaScript.
No frameworks, no build step, no backend — everything runs in the browser and
your data is saved to `localStorage`.

## Files

```
productivity-dashboard/
├── index.html   → structure: dashboard + all feature sections
├── style.css    → theme variables, layout, light/dark mode, responsiveness
├── script.js    → all logic: navigation, storage, timers, API calls
├── assets/      → put custom icons/fonts/images here if you want to swap the emoji icons
└── README.md
```

## Run it (pick one)

**Option A — just open it (fastest)**
Double-click `index.html`. It works, but the browser's Geolocation API
sometimes behaves better served over `http://` than `file://`, so if the
weather widget shows "Weather unavailable," use Option B.

**Option B — a local server (recommended)**
```bash
cd productivity-dashboard
python3 -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

Or, if you use VS Code, install the "Live Server" extension and click
"Go Live" at the bottom right.

No `npm install`, no API keys, no signup required — the weather and quote
APIs used (Open-Meteo and dummyjson.com) are free and keyless.

## How it works

- **Dashboard → open feature → interact → save → return.** Clicking a card
  hides the dashboard and shows that feature's panel in `#featureView`.
  "Back" reverses it. Only one panel is ever visible (`Navigation` module
  in `script.js`).
- **Local Storage** holds your todos, planner entries, goals, pomodoro
  settings, and theme choice, each under its own key (e.g. `daybook_todos`).
  Everything reloads automatically on page refresh.
- **Weather** uses the Geolocation API (falls back to a default city if you
  deny location access) plus Open-Meteo for the forecast and BigDataCloud
  for the place name — both free, no key needed.
- **Motivation quotes** come from `dummyjson.com/quotes/random`; if the
  request fails, a small local fallback list keeps the UI from breaking.
- **Pomodoro** uses `setInterval`/`clearInterval`, guarded so a second timer
  can never start while one is already running.
- **Date & Time / Dynamic Background** share one clock tick: the same timer
  updates the live clock, moves the sun/moon marker along the day-track bar,
  and shifts the background glow's colors (dawn → day → dusk → night).
- **Theme switch** applies the saved theme via a tiny inline script in
  `<head>`, before the page paints, so there's no flash of the wrong theme.

## Customizing

- Swap the emoji card icons for your own images/SVGs in `assets/` and update
  the `.card-icon` markup in `index.html`.
- Colors and fonts are all CSS variables at the top of `style.css` — change
  `--brass`, `--teal`, `--paper`, etc. to re-theme the whole app in one place.
- Default weather location (used when location access is denied) is set in
  the `DEFAULT_COORDS` object inside the `Weather` module in `script.js`.

## Browser support

Any modern browser (Chrome, Firefox, Edge, Safari). Uses `localStorage`,
`fetch`, `Geolocation`, `setInterval`, and CSS custom properties — all
widely supported, no polyfills needed.
