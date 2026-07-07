/* =========================================================
   DAYBOOK — script.js
   Organized into modules. Each module owns one feature and
   follows the same pattern: render → listen → save → reload.
   ========================================================= */

/* ---------- Small shared helpers ---------- */
const $ = (sel, scope = document) => scope.querySelector(sel);
const $$ = (sel, scope = document) => [...scope.querySelectorAll(sel)];

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.warn("Could not read", key, e);
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn("Could not save", key, e);
  }
}

let toastTimer = null;
function showToast(msg) {
  const toast = $("#toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}


/* =========================================================
   1. DASHBOARD NAVIGATION
   One active section at a time. Reusable show/hide, guards
   against double-clicks opening two panels at once.
   ========================================================= */
const Navigation = (() => {
  const dashboardView = $("#dashboardView");
  const featureView = $("#featureView");
  const heading = $("#featureHeading");
  const panels = $$(".feature-panel");
  let isTransitioning = false;
  let activeFeature = null;

  const titles = {
    todo: "Todo List",
    planner: "Daily Planner",
    goals: "Daily Goals",
    pomodoro: "Pomodoro Timer",
    motivation: "Motivation",
  };

  function open(feature) {
    if (isTransitioning || activeFeature === feature) return;
    isTransitioning = true;
    activeFeature = feature;

    panels.forEach((p) => p.classList.toggle("active", p.dataset.panel === feature));
    heading.textContent = titles[feature] || "Feature";

    dashboardView.hidden = true;
    featureView.hidden = false;

    document.dispatchEvent(new CustomEvent("feature:open", { detail: feature }));
    setTimeout(() => (isTransitioning = false), 200);
  }

  function close() {
    featureView.hidden = true;
    dashboardView.hidden = false;
    activeFeature = null;
  }

  function init() {
    $$(".feature-card").forEach((card) => {
      card.addEventListener("click", () => open(card.dataset.feature));
    });
    $("#backBtn").addEventListener("click", close);
  }

  return { init };
})();


/* =========================================================
   2. TODO LIST
   ========================================================= */
const TodoList = (() => {
  const STORAGE_KEY = "daybook_todos";
  let todos = loadJSON(STORAGE_KEY, []); // {id, text, completed, important}
  let filter = "all";

  const list = $("#todoList");
  const form = $("#todoForm");
  const input = $("#todoInput");
  const emptyState = $("#todoEmpty");
  const summary = $("#todoSummary");

  function save() {
    saveJSON(STORAGE_KEY, todos);
    updateSummary();
  }

  function updateSummary() {
    const open = todos.filter((t) => !t.completed).length;
    summary.textContent = todos.length === 0
      ? "No tasks yet"
      : `${open} open · ${todos.length} total`;
  }

  function matchesFilter(todo) {
    if (filter === "active") return !todo.completed;
    if (filter === "completed") return todo.completed;
    if (filter === "important") return todo.important;
    return true;
  }

  function render() {
    const visible = todos.filter(matchesFilter);
    list.innerHTML = visible.map((t) => `
      <li class="todo-item ${t.completed ? "completed" : ""} ${t.important ? "important" : ""}" data-id="${t.id}">
        <button class="icon-btn check-btn ${t.completed ? "checked" : ""}" data-action="toggle" aria-label="Mark complete">${t.completed ? "✔" : "○"}</button>
        <span class="todo-text">${escapeHTML(t.text)}</span>
        <button class="icon-btn star-btn ${t.important ? "star-active" : ""}" data-action="star" aria-label="Mark important">★</button>
        <button class="icon-btn delete-btn" data-action="delete" aria-label="Delete task">✕</button>
      </li>
    `).join("");

    emptyState.classList.toggle("show", visible.length === 0);
    updateSummary();
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function addTodo(text) {
    todos.unshift({ id: uid(), text, completed: false, important: false });
    save();
    render();
  }

  function init() {
    render();

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      addTodo(text);
      input.value = "";
      input.focus();
    });

    // Event delegation — one listener handles every task's buttons
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const li = btn.closest(".todo-item");
      const id = li.dataset.id;
      const todo = todos.find((t) => t.id === id);
      if (!todo) return;

      if (btn.dataset.action === "toggle") todo.completed = !todo.completed;
      if (btn.dataset.action === "star") todo.important = !todo.important;
      if (btn.dataset.action === "delete") todos = todos.filter((t) => t.id !== id);

      save();
      render();
    });

    $$(".filter-btn").forEach((fb) => {
      fb.addEventListener("click", () => {
        filter = fb.dataset.filter;
        $$(".filter-btn").forEach((b) => b.classList.remove("active"));
        fb.classList.add("active");
        render();
      });
    });
  }

  return { init };
})();


/* =========================================================
   3. DAILY PLANNER
   Hourly slots, 6 AM to 11 PM. Saved per-slot in one object
   keyed by hour so lookups/writes are O(1).
   ========================================================= */
const Planner = (() => {
  const STORAGE_KEY = "daybook_planner";
  const START_HOUR = 6;
  const END_HOUR = 23;
  let plan = loadJSON(STORAGE_KEY, {}); // { "6": "text", "7": "text", ... }

  const container = $("#plannerList");
  const summary = $("#plannerSummary");
  let debounceTimer = null;

  function formatHour(h) {
    const period = h >= 12 ? "PM" : "AM";
    let display = h % 12;
    if (display === 0) display = 12;
    return `${display}:00 ${period}`;
  }

  function render() {
    let rows = "";
    const currentHour = new Date().getHours();
    for (let h = START_HOUR; h <= END_HOUR; h++) {
      const value = plan[h] || "";
      const isCurrent = h === currentHour;
      rows += `
        <div class="planner-row ${isCurrent ? "current-hour" : ""}" data-hour="${h}">
          <span class="planner-hour">${formatHour(h)}</span>
          <input type="text" placeholder="No plan set" value="${value.replace(/"/g, "&quot;")}" maxlength="80" />
        </div>
      `;
    }
    container.innerHTML = rows;
    updateSummary();
  }

  function updateSummary() {
    const filled = Object.values(plan).filter((v) => v && v.trim()).length;
    summary.textContent = filled ? `${filled} slots planned` : "Plan your hours";
  }

  function init() {
    render();

    // Event delegation with debounce so we don't hit localStorage on every keystroke
    container.addEventListener("input", (e) => {
      const row = e.target.closest(".planner-row");
      if (!row) return;
      const hour = row.dataset.hour;
      const value = e.target.value;

      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (value.trim()) {
          plan[hour] = value;
        } else {
          delete plan[hour];
        }
        saveJSON(STORAGE_KEY, plan);
        updateSummary();
      }, 400);
    });

    // Re-render every few minutes so "current hour" highlight stays accurate
    setInterval(() => {
      const active = document.activeElement;
      if (active && active.closest(".planner-row")) return; // don't disrupt typing
      render();
    }, 5 * 60 * 1000);
  }

  return { init };
})();


/* =========================================================
   4. DAILY GOALS
   Same list+storage pattern as Todo, plus a progress readout.
   ========================================================= */
const Goals = (() => {
  const STORAGE_KEY = "daybook_goals";
  let goals = loadJSON(STORAGE_KEY, []); // {id, text, completed}

  const list = $("#goalList");
  const form = $("#goalForm");
  const input = $("#goalInput");
  const emptyState = $("#goalsEmpty");
  const cardSummary = $("#goalsSummary");
  const progressFill = $("#goalsProgressFill");
  const progressText = $("#goalsProgressText");

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function save() {
    saveJSON(STORAGE_KEY, goals);
  }

  function updateProgress() {
    const done = goals.filter((g) => g.completed).length;
    const total = goals.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    progressFill.style.width = `${pct}%`;
    const label = `${done} of ${total} completed`;
    progressText.textContent = label;
    cardSummary.textContent = label;
  }

  function render() {
    list.innerHTML = goals.map((g) => `
      <li class="goal-item ${g.completed ? "completed" : ""}" data-id="${g.id}">
        <button class="icon-btn check-btn ${g.completed ? "checked" : ""}" data-action="toggle" aria-label="Mark complete">${g.completed ? "✔" : "○"}</button>
        <span class="goal-text">${escapeHTML(g.text)}</span>
        <button class="icon-btn delete-btn" data-action="delete" aria-label="Delete goal">✕</button>
      </li>
    `).join("");

    emptyState.classList.toggle("show", goals.length === 0);
    updateProgress();
  }

  function init() {
    render();

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      goals.push({ id: uid(), text, completed: false });
      save();
      render();
      input.value = "";
    });

    list.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const id = btn.closest(".goal-item").dataset.id;

      if (btn.dataset.action === "toggle") {
        const goal = goals.find((g) => g.id === id);
        if (goal) goal.completed = !goal.completed;
      }
      if (btn.dataset.action === "delete") {
        goals = goals.filter((g) => g.id !== id);
      }
      save();
      render();
    });
  }

  return { init };
})();


/* =========================================================
   5. POMODORO TIMER
   ========================================================= */
const Pomodoro = (() => {
  const SETTINGS_KEY = "daybook_pomodoro_settings";
  const settings = loadJSON(SETTINGS_KEY, { workMins: 25, breakMins: 5, sessionsDone: 0 });

  let secondsLeft = settings.workMins * 60;
  let mode = "work"; // "work" | "break"
  let intervalId = null; // guarded so only one interval ever runs

  const display = $("#pomodoroDisplay");
  const sessionLabel = $("#pomodoroSessionLabel");
  const startBtn = $("#pomodoroStart");
  const pauseBtn = $("#pomodoroPause");
  const resetBtn = $("#pomodoroReset");
  const workInput = $("#pomodoroWorkMins");
  const breakInput = $("#pomodoroBreakMins");
  const countLabel = $("#pomodoroCount");
  const cardSummary = $("#pomodoroSummary");

  function format(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function renderDisplay() {
    display.textContent = format(secondsLeft);
    sessionLabel.textContent = mode === "work" ? "Work Session" : "Break";
    countLabel.textContent = settings.sessionsDone;
    cardSummary.textContent = `${format(secondsLeft)} · ${intervalId ? "Running" : "Ready"}`;
  }

  function playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch (e) { /* audio not available — fail silently */ }
  }

  function tick() {
    secondsLeft--;
    if (secondsLeft <= 0) {
      stop();
      playChime();
      if (mode === "work") {
        settings.sessionsDone++;
        saveJSON(SETTINGS_KEY, settings);
        mode = "break";
        secondsLeft = settings.breakMins * 60;
        showToast("Work session done — time for a break ☕");
      } else {
        mode = "work";
        secondsLeft = settings.workMins * 60;
        showToast("Break's over — back to it 💪");
      }
    }
    renderDisplay();
  }

  function start() {
    if (intervalId) return; // prevent double intervals
    intervalId = setInterval(tick, 1000);
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    renderDisplay();
  }

  function stop() {
    clearInterval(intervalId);
    intervalId = null;
    startBtn.disabled = false;
    pauseBtn.disabled = true;
    renderDisplay();
  }

  function reset() {
    stop();
    mode = "work";
    secondsLeft = settings.workMins * 60;
    renderDisplay();
  }

  function init() {
    workInput.value = settings.workMins;
    breakInput.value = settings.breakMins;
    renderDisplay();

    startBtn.addEventListener("click", start);
    pauseBtn.addEventListener("click", stop);
    resetBtn.addEventListener("click", reset);

    [workInput, breakInput].forEach((el) => {
      el.addEventListener("change", () => {
        settings.workMins = Math.max(1, parseInt(workInput.value, 10) || 25);
        settings.breakMins = Math.max(1, parseInt(breakInput.value, 10) || 5);
        saveJSON(SETTINGS_KEY, settings);
        if (!intervalId) reset();
      });
    });
  }

  return { init };
})();


/* =========================================================
   6. MOTIVATION QUOTE
   Fetch API + loading/error states. dummyjson.com needs no key.
   ========================================================= */
const Motivation = (() => {
  const textEl = $("#quoteText");
  const authorEl = $("#quoteAuthor");
  const btn = $("#newQuoteBtn");

  const FALLBACK_QUOTES = [
    { quote: "Small steps every day add up to big results.", author: "Daybook" },
    { quote: "Discipline is choosing what you want most over what you want now.", author: "Daybook" },
    { quote: "Focus on progress, not perfection.", author: "Daybook" },
  ];

  async function fetchQuote() {
    textEl.textContent = "Fetching a fresh quote…";
    authorEl.textContent = "";
    btn.disabled = true;

    try {
      const res = await fetch("https://dummyjson.com/quotes/random");
      if (!res.ok) throw new Error("Network response was not ok");
      const data = await res.json();
      textEl.textContent = `"${data.quote}"`;
      authorEl.textContent = `— ${data.author}`;
    } catch (err) {
      const fallback = FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)];
      textEl.textContent = `"${fallback.quote}"`;
      authorEl.textContent = `— ${fallback.author} (offline)`;
    } finally {
      btn.disabled = false;
    }
  }

  function init() {
    btn.addEventListener("click", fetchQuote);
    document.addEventListener("feature:open", (e) => {
      if (e.detail === "motivation") fetchQuote();
    });
  }

  return { init };
})();


/* =========================================================
   7. WEATHER WIDGET
   Open-Meteo (weather) + BigDataCloud (reverse geocode) —
   both free and require no API key. Falls back to a default
   location if geolocation is denied or unavailable.
   ========================================================= */
const Weather = (() => {
  const iconEl = $("#weatherIcon");
  const tempEl = $("#weatherTemp");
  const placeEl = $("#weatherPlace");
  const detailEl = $("#weatherDetail");

  // Default location used if the browser denies/lacks geolocation
  const DEFAULT_COORDS = { lat: 23.2599, lon: 77.4126, label: "Bhopal" };

  function codeToIcon(code) {
    if (code === 0) return "☀️";
    if ([1, 2].includes(code)) return "🌤️";
    if (code === 3) return "☁️";
    if ([45, 48].includes(code)) return "🌫️";
    if ([51, 53, 55, 56, 57].includes(code)) return "🌦️";
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧️";
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "🌨️";
    if ([95, 96, 99].includes(code)) return "⛈️";
    return "⛅";
  }

  function codeToText(code) {
    const map = {
      0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
      45: "Fog", 48: "Fog", 51: "Light drizzle", 61: "Light rain",
      63: "Rain", 65: "Heavy rain", 71: "Snow", 80: "Rain showers",
      95: "Thunderstorm",
    };
    return map[code] || "—";
  }

  async function getPlaceName(lat, lon) {
    try {
      const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      const data = await res.json();
      return data.city || data.locality || data.principalSubdivision || "Your location";
    } catch (e) {
      return "Your location";
    }
  }

  async function fetchWeather(lat, lon, label) {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Weather request failed");
      const data = await res.json();
      const c = data.current;

      const place = label || (await getPlaceName(lat, lon));

      iconEl.textContent = codeToIcon(c.weather_code);
      tempEl.textContent = `${Math.round(c.temperature_2m)}°C`;
      placeEl.textContent = place;
      detailEl.textContent = `${codeToText(c.weather_code)} · 💧${c.relative_humidity_2m}% · 💨${Math.round(c.wind_speed_10m)}km/h`;
    } catch (err) {
      placeEl.textContent = "Weather unavailable";
      detailEl.textContent = "Check your connection";
      iconEl.textContent = "⚠️";
      tempEl.textContent = "—°";
    }
  }

  function init() {
    placeEl.textContent = "Locating…";

    if (!navigator.geolocation) {
      fetchWeather(DEFAULT_COORDS.lat, DEFAULT_COORDS.lon, DEFAULT_COORDS.label);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => fetchWeather(pos.coords.latitude, pos.coords.longitude),
      () => fetchWeather(DEFAULT_COORDS.lat, DEFAULT_COORDS.lon, DEFAULT_COORDS.label),
      { timeout: 8000 }
    );
  }

  return { init };
})();


/* =========================================================
   8. DATE & TIME + DYNAMIC BACKGROUND + DAY TRACK
   These three share one clock tick, since they all key off
   the current hour/minute. Grouped to avoid duplicate timers.
   ========================================================= */
const Clock = (() => {
  const timeEl = $("#liveTime");
  const dateEl = $("#liveDate");
  const marker = $("#dayTrackMarker");
  const bgGlow = $("#bgGlow");
  let intervalId = null;

  const GLOWS = {
    night:     { c1: "rgba(90,80,200,0.55)",  c2: "rgba(30,30,70,0.4)" },
    dawn:      { c1: "rgba(255,196,120,0.55)", c2: "rgba(255,140,110,0.3)" },
    day:       { c1: "rgba(150,205,240,0.5)", c2: "rgba(120,190,255,0.25)" },
    dusk:      { c1: "rgba(255,140,110,0.55)", c2: "rgba(150,90,180,0.35)" },
  };

  function categoryForHour(h) {
    if (h >= 5 && h < 8) return "dawn";
    if (h >= 8 && h < 17) return "day";
    if (h >= 17 && h < 20) return "dusk";
    return "night";
  }

  function applyBackground(hour) {
    const cat = categoryForHour(hour);
    const g = GLOWS[cat];
    bgGlow.style.background = `radial-gradient(circle at 15% 10%, ${g.c1}, transparent 55%), radial-gradient(circle at 85% 90%, ${g.c2}, transparent 60%)`;
  }

  function applyDayTrackMarker(now) {
    const pctOfDay = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
    marker.style.left = `${pctOfDay * 100}%`;
    marker.textContent = (now.getHours() >= 6 && now.getHours() < 19) ? "☀" : "🌙";
  }

  function render() {
    const now = new Date();

    timeEl.textContent = now.toLocaleTimeString(undefined, { hour12: true });
    dateEl.textContent = now.toLocaleDateString(undefined, {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
    });

    applyDayTrackMarker(now);
    applyBackground(now.getHours());
  }

  function init() {
    render(); // run immediately so the UI doesn't wait a full second
    if (intervalId) clearInterval(intervalId); // guard against duplicate timers
    intervalId = setInterval(render, 1000);
  }

  return { init };
})();


/* =========================================================
   9. THEME SWITCH
   Applied in <head> too (see index.html inline snippet) to
   avoid a flash of the wrong theme before JS loads.
   ========================================================= */
const Theme = (() => {
  const STORAGE_KEY = "daybook_theme";
  const toggleBtn = $("#themeToggle");

  function apply(theme) {
    document.documentElement.setAttribute("data-theme", theme);
  }

  function init() {
    const saved = loadJSON(STORAGE_KEY, "light");
    apply(saved);

    toggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "light";
      const next = current === "light" ? "dark" : "light";
      apply(next);
      saveJSON(STORAGE_KEY, next);
    });
  }

  return { init };
})();


/* =========================================================
   BOOT
   ========================================================= */
document.addEventListener("DOMContentLoaded", () => {
  Theme.init();
  Navigation.init();
  Clock.init();
  Weather.init();
  TodoList.init();
  Planner.init();
  Goals.init();
  Pomodoro.init();
  Motivation.init();
});
