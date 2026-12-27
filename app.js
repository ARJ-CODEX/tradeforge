/* ============================================================
   TradeForge — Trading journal & risk guard
   FORGE identity: glossy black dominant, shiny gold secondary,
   glossy red accent. Vanilla JavaScript, local-first data.
   ============================================================ */

"use strict";

const Core = window.TradeForgeCore;
const {
  MARKETS, EMOTIONS, MISTAKE_LIST, DEFAULT_SETTINGS, normalizeSettings,
  normalizeTrade, normalizeTrades, tradeFingerprint, tradePnl,
  tradeRiskAmount, tradePlannedRisk, tradeCosts, tradeRiskPct, tradeR, tradesToCsv, parseCsvTrades,
  calculateRisk, chronological, tradesThisWeek, isTiltTrade, tiltScore,
  computeStats, localDateString, tradePlannedR, normalizeTag, normalizeAttachments,
  normalizeWorkspace, calendarMonth, rDistribution, periodReport,
  encryptBackupText, decryptBackupText,
  FEATURE_CATALOG, FEATURE_FLAGS, PRO_CONFIG,
  FREE_ENTITLEMENT, normalizeEntitlement, hasFeature, parseLicenseKey,
  licenseActivationState,
} = Core;

const VIEWS = ["dashboard", "analytics", "journal", "risk", "review", "pro"];
let trades = [];
let settings = { ...DEFAULT_SETTINGS };
let workspace = null;
let activeProfile = null;
let pendingAttachments = [];
let lightboxAttachments = [];
let lightboxIndex = 0;
let lightboxReturnFocus = null;
let lightboxHistoryPushed = false;
let attachmentProcessing = 0;
let checklistNoteDirty = false;
let heatmapCursor = null;
let currentReport = null;
let currentDir = "long";
let riskDir = "long";
let currentView = "dashboard";
let selectedMistakes = new Set();
let editingId = null;
let editSnapshot = "";
let settingsSnapshot = "";
let lastDeleted = null;
let lastFocusedElement = null;
let menuOpen = false;
let renderFrame = 0;
let tiltFrame = 0;
let journalLimit = 100;
let settingsOriginalTheme = null;
let entitlement = { ...FREE_ENTITLEMENT };
let menuCloseTimer = 0;
let settingsCloseTimer = 0;
const prefersReducedMotion = () =>
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const JOURNAL_PAGE = 100;
const pendingRenders = new Set();

const $ = (id) => document.getElementById(id);
const settingsModal = $("settings-modal");
const toastEl = $("toast");

/* Storage access can throw (blocked cookies/site data, private mode,
   quota). Every read/write goes through these helpers so a blocked store
   degrades to an honest warning instead of crashing init or claiming a
   save that a reload would lose. */
let storageBlocked = false;
function safeGet(key) {
  try { return { ok: true, value: localStorage.getItem(key) }; }
  catch { storageBlocked = true; return { ok: false, value: null }; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch { return false; }
}
function safeRemove(key) {
  try { localStorage.removeItem(key); return true; }
  catch { return false; }
}
function loadJSON(key, fallback) {
  const raw = safeGet(key).value;
  try { return raw ? JSON.parse(raw) : fallback; }
  catch { return fallback; }
}
/* Raw values this tab last read or wrote. A commit whose stored values no
   longer match them was overtaken by another tab (or a clear/delete-all);
   writing anyway would clobber newer data or resurrect deleted trades. */
const lastKnownRaw = { workspace: undefined, trades: undefined, settings: undefined };
let loadRepairBlocked = false;
function uid() {
  return window.crypto?.randomUUID
    ? `tf-${window.crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`
    : `tf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
function fmtMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtNum(value, digits = 2) {
  if (!Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
const todayStr = () => localDateString();

let toastTimer = null;
function toast(message, kind = "success", action = null) {
  toastEl.replaceChildren();
  const text = document.createElement("span");
  text.textContent = message;
  toastEl.appendChild(text);
  toastEl.dataset.kind = kind;
  toastEl.classList.toggle("has-action", Boolean(action));
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = action.label;
    button.addEventListener("click", () => { action.run(); hideToast(); });
    toastEl.appendChild(button);
  }
  toastEl.classList.remove("show");
  requestAnimationFrame(() => toastEl.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 6500 : 3200);
}
function hideToast() { toastEl.classList.remove("show"); }

function syncWorkspaceRefs() {
  if (!workspace || !activeProfile) return;
  activeProfile.trades = trades;
  activeProfile.settings = settings;
  workspace.activeProfileId = activeProfile.id;
}
function bindActiveProfile() {
  activeProfile = workspace.profiles.find((profile) => profile.id === workspace.activeProfileId) ||
    workspace.profiles[0];
  workspace.activeProfileId = activeProfile.id;
  trades = activeProfile.trades;
  settings = activeProfile.settings;
}
function snapshotState() {
  syncWorkspaceRefs();
  return { __workspaceSnapshot: JSON.parse(JSON.stringify(workspace)) };
}
function restoreSnapshot(snapshot) {
  workspace = JSON.parse(JSON.stringify(snapshot.__workspaceSnapshot));
  bindActiveProfile();
}

function persist() {
  if (loadRepairBlocked) return false;
  // Returns true, false (write failed; storage rolled back), or
  // "conflict" (another tab changed the data first; nothing written).
  // The workspace (all profiles) is the source of truth; the legacy
  // trades/settings keys mirror the active profile for older builds.
  syncWorkspaceRefs();
  const next = {
    workspace: JSON.stringify(workspace),
    trades: JSON.stringify(trades),
    settings: JSON.stringify(settings),
  };
  const storageKeys = {
    workspace: "tradeforge.workspace.v2",
    trades: "tradeforge.trades",
    settings: "tradeforge.settings",
  };
  const current = {};
  for (const key of Object.keys(next)) current[key] = safeGet(storageKeys[key]);
  for (const key of Object.keys(next)) {
    if (current[key].ok && lastKnownRaw[key] !== undefined &&
        current[key].value !== lastKnownRaw[key] && current[key].value !== next[key]) {
      return "conflict";
    }
  }
  const before = {
    workspace: current.workspace.value,
    trades: current.trades.value,
    settings: current.settings.value,
  };
  let wrote = safeSet(storageKeys.workspace, next.workspace);
  wrote = wrote && safeSet(storageKeys.trades, next.trades);
  wrote = wrote && safeSet(storageKeys.settings, next.settings);
  if (wrote) {
    lastKnownRaw.workspace = next.workspace;
    lastKnownRaw.trades = next.trades;
    lastKnownRaw.settings = next.settings;
    return true;
  }
  // Partial write: restore every key so storage never holds a change the
  // UI reports as unsaved (or vice versa).
  for (const key of Object.keys(next)) {
    if (before[key] === null) safeRemove(storageKeys[key]);
    else safeSet(storageKeys[key], before[key]);
    lastKnownRaw[key] = before[key];
  }
  return false;
}

function preserveRawBackup(key, raw) {
  // Preserve the exact bytes before any repair. A newer corruption gets
  // its own timestamped copy instead of being dropped because an older
  // preserved copy exists; the newest copy is the downloadable one.
  // Returns true only when this exact raw value is stored.
  if (!raw) return false;
  const existing = safeGet(key);
  if (existing.ok && existing.value === raw) return true;
  if (existing.ok && existing.value === null) {
    const ok = safeSet(key, raw) && safeGet(key).value === raw;
    if (ok) safeSet(`${key}.meta`, JSON.stringify({ createdAt: Date.now() }));
    return ok;
  }
  const stamped = `${key}.${Date.now()}`;
  return safeSet(stamped, raw) && safeGet(stamped).value === raw;
}
function loadState() {
  entitlement = normalizeEntitlement(loadJSON("tradeforge.entitlement", null));
  const rawWorkspace = safeGet("tradeforge.workspace.v2").value;
  const rawSettings = safeGet("tradeforge.settings").value;
  const rawTrades = safeGet("tradeforge.trades").value;
  const warnings = [];
  let repairSafe = true;

  const buildFromLegacy = () => {
    let parsedSettings = {};
    let settingsCorrupt = false;
    if (rawSettings) {
      try {
        parsedSettings = JSON.parse(rawSettings);
        if (!parsedSettings || typeof parsedSettings !== "object" || Array.isArray(parsedSettings)) settingsCorrupt = true;
      } catch { settingsCorrupt = true; }
    }
    let settingsPreserved = true;
    if (settingsCorrupt) {
      settingsPreserved = preserveRawBackup("tradeforge.settings.corrupt-backup", rawSettings);
      parsedSettings = {};
      warnings.push(settingsPreserved
        ? "Stored settings were unreadable and were reset to defaults. The original settings copy can be downloaded from Settings; your journal is unchanged."
        : "Stored settings were unreadable and were reset to defaults; your journal is unchanged.");
      if (!settingsPreserved) loadRepairBlocked = true;
      repairSafe = false;
    }
    const legacySettings = normalizeSettings(parsedSettings);
    if (!rawSettings) legacySettings.theme = window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
    let stored = [];
    let corrupt = false;
    try {
      stored = rawTrades ? JSON.parse(rawTrades) : [];
      if (!Array.isArray(stored)) corrupt = true;
    } catch { corrupt = true; }
    let tradesPreserved = true;
    if (corrupt) {
      tradesPreserved = preserveRawBackup("tradeforge.trades.corrupt-backup", rawTrades);
      stored = [];
      warnings.push(tradesPreserved
        ? "Stored journal data was unreadable. A preserved copy can be downloaded from Settings; import a backup to restore."
        : "Stored journal data was unreadable and could not be preserved because storage is full or blocked. Import a backup to restore.");
      if (!tradesPreserved) loadRepairBlocked = true;
      repairSafe = false;
    }
    const oversized = stored.length > Core.MAX_IMPORT_TRADES;
    const normalized = normalizeTrades(oversized ? stored.slice(0, Core.MAX_IMPORT_TRADES) : stored,
      { settings: legacySettings, dedupeFingerprints: false });
    if (normalized.rejected.length || oversized) {
      tradesPreserved = preserveRawBackup("tradeforge.trades.pre-repair-backup", rawTrades) && tradesPreserved;
      if (!tradesPreserved) loadRepairBlocked = true;
      repairSafe = false;
      warnings.push(oversized
        ? `Stored journal has more than ${Core.MAX_IMPORT_TRADES} trades. The first ${Core.MAX_IMPORT_TRADES} are shown and the original data was preserved; export a backup before saving changes.`
        : tradesPreserved
          ? `${normalized.rejected.length} invalid stored trade(s) were skipped. The original data was preserved and can be downloaded from Settings.`
          : `${normalized.rejected.length} invalid stored trade(s) were skipped, but the original could not be preserved because storage is full or blocked.`);
    }
    return {
      version: 2,
      activeProfileId: "main",
      profiles: [{
        id: "main", name: "Main account", settings: legacySettings,
        trades: normalized.trades, customEmotions: [], customMistakes: [], checklists: {},
      }],
    };
  };

  loadRepairBlocked = false;
  workspace = null;
  if (rawWorkspace) {
    let parsed = null;
    try { parsed = JSON.parse(rawWorkspace); } catch { parsed = null; }
    const result = parsed ? normalizeWorkspace(parsed) : { workspace: null, error: "unreadable" };
    if (result.workspace) {
      workspace = result.workspace;
      // The legacy mirrors are written together with the workspace on every
      // save. Divergence means an older build (or another tool) edited the
      // mirror: keep the workspace, preserve the mirror bytes, and warn
      // instead of silently overwriting either side.
      const active = workspace.profiles.find((profile) => profile.id === workspace.activeProfileId) ||
        workspace.profiles[0];
      if ((rawTrades && rawTrades !== JSON.stringify(active.trades)) ||
          (rawSettings && rawSettings !== JSON.stringify(active.settings))) {
        const preserved = preserveRawBackup("tradeforge.trades.pre-repair-backup", rawTrades);
        repairSafe = false;
        warnings.push(preserved
          ? "The active journal mirror differed from the account-profile data (for example after using an older version). Profile data was kept and the differing mirror copy was preserved for download from Settings."
          : "The active journal mirror differed from the account-profile data. Profile data was kept; export a backup before saving changes.");
      }
      if (result.rejected || result.oversized) {
        const preserved = preserveRawBackup("tradeforge.workspace.pre-repair-backup", rawWorkspace);
        if (!preserved) loadRepairBlocked = true;
        repairSafe = false;
        warnings.push(result.oversized
          ? "Stored account data exceeds a supported limit. The original data was preserved; export a backup before saving changes."
          : preserved
            ? `${result.rejected} invalid stored record(s) were skipped. The original data was preserved and can be downloaded from Settings.`
            : `${result.rejected} invalid stored record(s) were skipped, but the original could not be preserved because storage is full or blocked.`);
      }
    } else {
      const preserved = preserveRawBackup("tradeforge.workspace.corrupt-backup", rawWorkspace);
      if (!preserved) loadRepairBlocked = true;
      repairSafe = false;
      warnings.push(preserved
        ? "Stored account-profile data was unreadable, so the active journal mirror was loaded instead. A preserved copy can be downloaded from Settings; import a backup to restore all profiles."
        : "Stored account-profile data was unreadable and could not be preserved because storage is full or blocked. The active journal mirror was loaded instead; import a backup to restore.");
      workspace = buildFromLegacy();
    }
  } else {
    workspace = buildFromLegacy();
  }
  bindActiveProfile();
  lastKnownRaw.workspace = rawWorkspace;
  lastKnownRaw.trades = rawTrades;
  lastKnownRaw.settings = rawSettings;
  // Migrate legacy data into the workspace, or refresh the active-profile
  // mirrors, only when nothing unrecoverable would be overwritten.
  if (repairSafe && !loadRepairBlocked) {
    const needsWrite = !rawWorkspace ||
      rawTrades !== JSON.stringify(trades) || rawSettings !== JSON.stringify(settings) ||
      rawWorkspace !== JSON.stringify(workspace);
    if (needsWrite && persist() !== true && !rawWorkspace) {
      warnings.push("Account profiles could not be saved yet because storage is full or blocked. Export a backup, free storage, then make a change to retry saving.");
    }
  }
  if (!warnings.length && storageBlocked) {
    warnings.push("Browser storage is blocked, so changes cannot be saved on this device. Export a backup after entering data.");
  }
  if (warnings.length) {
    const message = warnings.join(" ");
    setTimeout(() => toast(message, "error",
      { label: "Download preserved copy", run: downloadPreservedBackup }), 400);
  }
}
function commitState(previousTrades, previousSettings, failureMessage) {
  // Returns true only when the new state is actually stored. On failure the
  // in-memory state rolls back so the UI never claims a save that a reload
  // would lose. On a multi-tab conflict the latest saved data is loaded
  // instead of clobbering it or resurrecting deleted trades. Callers that
  // mutate profiles/tags/checklists pass a snapshotState() as the first
  // argument so the whole workspace rolls back atomically.
  const result = persist();
  if (result === true) return true;
  if (previousTrades && previousTrades.__workspaceSnapshot) {
    restoreSnapshot(previousTrades);
  } else {
    trades = previousTrades;
    if (previousSettings) settings = previousSettings;
    syncWorkspaceRefs();
  }
  if (result === "conflict") {
    syncFromStorage();
    toast("Data changed in another tab, so this change was not saved. The latest saved data is shown; review it and try again. Unsaved form drafts here were kept.", "error");
  } else if (failureMessage) {
    toast(failureMessage, "error");
  }
  return false;
}
let editConflictWarned = false;
function syncFromStorage() {
  const editingBefore = editingId ? trades.find((trade) => trade.id === editingId) : null;
  const fingerprintBefore = editingBefore ? tradeFingerprint(editingBefore) : null;
  loadState();
  if (editingId && fingerprintBefore) {
    const editingAfter = trades.find((trade) => trade.id === editingId);
    if (editingAfter && tradeFingerprint(editingAfter) !== fingerprintBefore && !editConflictWarned) {
      editConflictWarned = true;
      setTimeout(() => toast("The trade you are editing was changed in another tab. Your draft is kept; saving will ask before overwriting that newer version.", "error"), 50);
    }
  }
  if (editingId && !trades.some((trade) => trade.id === editingId)) {
    editingId = null;
    editConflictWarned = false;
    // Keep the typed draft AND its chart images: dropping the attachments
    // here silently destroyed work the user had not chosen to discard.
    $("trade-submit").textContent = "⚡ Log Trade";
    $("trade-cancel-edit").hidden = true;
    setTimeout(() => toast("The trade you were editing was deleted in another tab. The form (including chart images) is now a new-trade draft; nothing is saved until you log it.", "error"), 50);
  }
  if (settingsModal.hidden) applyTheme(settings.theme);
  renderProfileBar();
  renderEmotionOptions();
  renderMistakeChips();
  renderChecklist();
  renderAll();
  updateLiveCalc();
  updateRiskGate();
  refreshPreservedBackupButton();
}

function applyTheme(theme = settings.theme) {
  settings.theme = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = settings.theme;
  const button = $("theme-btn");
  const light = settings.theme === "light";
  button.textContent = light ? "🌙" : "☀️";
  button.setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
  button.setAttribute("aria-pressed", String(light));
  $("s-theme").value = settings.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", light ? "#F4F4F6" : "#0A0A0C");
}

/* Navigation: tabs, menu, hash history, and explicit Back controls.
   History entries created by the app carry tfDepth, so Back can tell an
   in-app entry from a direct deep link (where history.back() would leave
   the app for whatever page came before). */
let historyDepth = 0;
function switchView(name, options = {}) {
  if (!VIEWS.includes(name)) name = "dashboard";
  const focusWasInHiddenView = document.activeElement?.closest?.(".view") &&
    document.activeElement.closest(".view").id !== `view-${name}`;
  currentView = name;
  document.querySelectorAll(".tab-btn").forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll(".view").forEach((view) => {
    const active = view.id === `view-${name}`;
    view.classList.toggle("active", active);
    view.hidden = !active;
  });
  if (!options.fromHash && location.hash !== `#${name}`) {
    if (options.replace) {
      history.replaceState({ view: name, tfDepth: historyDepth }, "", `#${name}`);
    } else {
      historyDepth += 1;
      history.pushState({ view: name, tfDepth: historyDepth }, "", `#${name}`);
    }
  }
  closeMenu(false);
  scheduleRender(name);
  if (options.focusPanel || focusWasInHiddenView) $(`view-${name}`).focus({ preventScroll: true });
}
function goBack() {
  // Back law: the topmost layer closes first. The lightbox is modal, so
  // Back must close it before settings/menu/edit/navigation/exit.
  if (!$("chart-lightbox").hidden) return closeLightbox();
  if (!settingsModal.hidden && !settingsModal.classList.contains("closing")) return closeSettings();
  if (menuOpen) return closeMenu(true);
  if (editingId) return cancelEdit();
  if (historyDepth > 0) history.back();
  else if (currentView !== "dashboard") switchView("dashboard", { replace: true });
}
function openMenu() {
  menuOpen = true;
  clearTimeout(menuCloseTimer);
  const panel = $("main-menu");
  panel.classList.remove("closing");
  panel.hidden = false;
  $("menu-btn").setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => panel.classList.add("open"));
  panel.querySelector("button")?.focus();
}
function closeMenu(restoreFocus = false) {
  const panel = $("main-menu");
  if (!menuOpen && panel.hidden) return;
  menuOpen = false;
  panel.classList.remove("open");
  $("menu-btn").setAttribute("aria-expanded", "false");
  if (restoreFocus) $("menu-btn").focus();
  // Animate out instead of vanishing; instant under reduced motion.
  clearTimeout(menuCloseTimer);
  if (prefersReducedMotion() || panel.hidden) {
    panel.hidden = true;
    panel.classList.remove("closing");
    return;
  }
  panel.classList.add("closing");
  menuCloseTimer = setTimeout(() => {
    panel.hidden = true;
    panel.classList.remove("closing");
  }, 170);
}
const dirtyViews = new Set();
function scheduleRender(...names) {
  names.flat().forEach((name) => pendingRenders.add(name));
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    const queue = [...pendingRenders];
    pendingRenders.clear();
    for (const name of queue) {
      dirtyViews.delete(name);
      if (name === "dashboard") renderDashboard();
      else if (name === "analytics") renderAnalytics();
      else if (name === "journal") renderJournal();
      else if (name === "review") renderReview();
      else if (name === "pro") renderPro();
    }
  });
}
function debounce(fn, delay = 120) {
  let timer = 0;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
}

/* Journal form */
function updateMarketDefaults() {
  const market = $("t-market").value;
  $("t-size-label").firstChild.nodeValue = `Size (${MARKETS[market].sizeUnit.toLowerCase()}) * `;
  if (!$("t-contract").dataset.touched) $("t-contract").value = MARKETS[market].contract;
  // Quote-currency conversion applies to every market, not only forex.
}
function allMistakeTags() {
  const tags = [...MISTAKE_LIST, ...(activeProfile?.customMistakes || [])];
  for (const tag of selectedMistakes) {
    if (!tags.some((item) => item.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return tags;
}
function renderMistakeChips() {
  const fragment = document.createDocumentFragment();
  for (const mistake of allMistakeTags()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chip${selectedMistakes.has(mistake) ? " active" : ""}`;
    button.textContent = mistake;
    button.setAttribute("aria-pressed", String(selectedMistakes.has(mistake)));
    button.addEventListener("click", () => {
      selectedMistakes.has(mistake) ? selectedMistakes.delete(mistake) : selectedMistakes.add(mistake);
      button.classList.toggle("active", selectedMistakes.has(mistake));
      button.setAttribute("aria-pressed", String(selectedMistakes.has(mistake)));
      updateLiveCalc();
    });
    fragment.appendChild(button);
    if ((activeProfile?.customMistakes || []).includes(mistake)) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "chip chip-remove";
      remove.textContent = `✕ ${mistake}`;
      remove.title = `Remove custom mistake tag ${mistake} from the list`;
      remove.setAttribute("aria-label", `Remove custom mistake tag ${mistake} from the list`);
      remove.addEventListener("click", () => removeCustomTag("mistake", mistake));
      fragment.appendChild(remove);
    }
  }
  $("t-mistakes").replaceChildren(fragment);
}
function renderEmotionOptions() {
  const select = $("t-emotion");
  const current = select.value || "neutral";
  const fragment = document.createDocumentFragment();
  const addOption = (value, label) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    fragment.appendChild(option);
  };
  for (const [value, icon] of Object.entries(EMOTIONS)) {
    addOption(value, `${icon} ${value[0].toUpperCase() + value.slice(1)}`);
  }
  for (const tag of activeProfile?.customEmotions || []) addOption(tag, `🏷 ${tag}`);
  if (![...fragment.children].some((option) => option.value === current)) {
    addOption(current, `🏷 ${current}`);
  }
  select.replaceChildren(fragment);
  select.value = current;
}
function addCustomTag(kind) {
  const input = $(kind === "emotion" ? "custom-emotion" : "custom-mistake");
  const tag = normalizeTag(input.value, kind === "emotion" ? 24 : 40);
  if (!tag) return toast("Tags can contain letters, numbers, spaces, hyphens, and apostrophes only.", "error");
  const list = kind === "emotion" ? activeProfile.customEmotions : activeProfile.customMistakes;
  const builtins = kind === "emotion" ? Object.keys(EMOTIONS) : MISTAKE_LIST;
  if (builtins.some((item) => item.toLowerCase() === tag.toLowerCase()) ||
      list.some((item) => item.toLowerCase() === tag.toLowerCase())) {
    return toast(`"${tag}" is already in the ${kind} list.`, "error");
  }
  if (list.length >= Core.MAX_CUSTOM_TAGS) {
    return toast(`This profile already has ${Core.MAX_CUSTOM_TAGS} custom ${kind} tags. Remove one before adding another; nothing was deleted automatically.`, "error");
  }
  const snapshot = snapshotState();
  list.push(tag);
  if (!commitState(snapshot, null, "Tag was not saved because storage is full or blocked.")) {
    renderEmotionOptions(); renderMistakeChips();
    return;
  }
  input.value = "";
  if (kind === "emotion") { renderEmotionOptions(); $("t-emotion").value = tag; }
  else { selectedMistakes.add(tag); renderMistakeChips(); }
  updateLiveCalc();
  toast(`Custom ${kind} tag "${tag}" added to ${activeProfile.name} ✓`);
}
function removeCustomTag(kind, tag) {
  const used = trades.filter((trade) => kind === "emotion"
    ? trade.emotion.toLowerCase() === tag.toLowerCase()
    : (trade.mistakes || []).some((item) => item.toLowerCase() === tag.toLowerCase())).length;
  if (!confirm(`Remove "${tag}" from this profile's ${kind} list? ${used} trade(s) already use it and will keep the tag unchanged.`)) return;
  const snapshot = snapshotState();
  if (kind === "emotion") {
    activeProfile.customEmotions = activeProfile.customEmotions.filter((item) => item !== tag);
  } else {
    activeProfile.customMistakes = activeProfile.customMistakes.filter((item) => item !== tag);
  }
  if (!commitState(snapshot, null, "Tag removal was not saved because storage is full or blocked.")) {
    renderEmotionOptions(); renderMistakeChips();
    return;
  }
  renderEmotionOptions(); renderMistakeChips();
  toast(`"${tag}" removed from the ${kind} list. Existing trades keep it.`);
}

/* Account profiles */
function renderProfileBar() {
  const select = $("profile-select");
  if (!select || !workspace) return;
  const fragment = document.createDocumentFragment();
  for (const profile of workspace.profiles) {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.name;
    fragment.appendChild(option);
  }
  select.replaceChildren(fragment);
  select.value = activeProfile.id;
  const stats = computeStats(trades);
  $("profile-summary").textContent =
    `${trades.length} trade${trades.length === 1 ? "" : "s"} · balance ${fmtMoney(settings.balance)} · net ${stats.total ? signed(stats.net) : "—"}`;
  const nameInput = $("profile-name");
  if (nameInput && document.activeElement !== nameInput) nameInput.value = activeProfile.name;
  const info = $("profile-info");
  if (info) {
    info.textContent = `${workspace.profiles.length} of ${Core.MAX_PROFILES} profiles used. ` +
      workspace.profiles.map((profile) =>
        `${profile.name}: ${profile.trades.length} trades, balance ${fmtMoney(profile.settings.balance)}`).join(" · ");
  }
}
// Every field that could be saved into a trade counts as draft work, not
// only the headline prices: costs, MAE/MFE, quote conversion, emotion,
// mistake chips, market, direction, contract, and date included. Checking
// a subset let a fees/emotion/direction-only draft cross profiles silently.
function isTradeDraftDirty() {
  if (editingId) return tradeFormSnapshot() !== editSnapshot;
  const text = ["t-symbol", "t-entry", "t-stop", "t-target", "t-exit", "t-size",
    "t-notes", "t-setup", "t-mae", "t-mfe", "t-conversion"]
    .some((id) => $(id).value.trim() !== "");
  const costs = ["t-fees", "t-spread", "t-slippage", "t-funding"]
    .some((id) => Number($(id).value || 0) !== 0);
  return text || costs || pendingAttachments.length > 0 || selectedMistakes.size > 0 ||
    currentDir !== "long" || $("t-market").value !== "crypto" ||
    $("t-emotion").value !== "neutral" || $("t-date").value !== todayStr() ||
    ($("t-quote").value.trim().toUpperCase() || "USD") !== "USD" ||
    Number($("t-contract").value) !== MARKETS[$("t-market").value].contract;
}
function guardUnsavedForProfileSwitch() {
  if (attachmentProcessing > 0) {
    toast("Wait for chart images to finish processing before switching profiles.", "error");
    return false;
  }
  const settingsDirty = !settingsModal.hidden &&
    JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]) !== settingsSnapshot;
  if (settingsDirty &&
      !confirm("You have unsaved settings for the current profile. Continue and discard them? Saved data in every profile stays untouched.")) {
    return false;
  }
  const tradeDirty = isTradeDraftDirty() ||
    $("custom-emotion").value.trim() !== "" || $("custom-mistake").value.trim() !== "" ||
    $("checklist-new").value.trim() !== "" ||
    $("profile-name").value.trim() !== activeProfile.name;
  if ((tradeDirty || checklistNoteDirty) &&
      !confirm("You have unsaved work in the current profile. Switch profiles and discard it? Saved data in every profile stays untouched.")) {
    return false;
  }
  return true;
}
function afterProfileChange(message) {
  editingId = null;
  equityNavIndex = -1;
  // The guard asked to discard unsaved work: clear the whole trade draft so
  // nothing typed in the previous profile can be saved into the new one.
  clearTradeDraft();
  $("checklist-new").value = "";
  $("profile-name").value = activeProfile.name;
  lastDeleted = null;
  pendingAttachments = [];
  checklistNoteDirty = false;
  journalLimit = JOURNAL_PAGE;
  currentReport = null;
  $("report-output").replaceChildren();
  $("trade-submit").textContent = "⚡ Log Trade";
  $("trade-cancel-edit").hidden = true;
  applyTheme(settings.theme);
  $("r-risk").value = settings.riskLimit;
  $("s-balance").value = settings.balance;
  $("s-risklimit").value = settings.riskLimit;
  $("s-theme").value = settings.theme;
  settingsOriginalTheme = settings.theme;
  settingsSnapshot = JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]);
  renderProfileBar();
  renderEmotionOptions();
  selectedMistakes = new Set();
  renderMistakeChips();
  renderAttachmentPreview();
  renderChecklist();
  renderAll();
  updateLiveCalc();
  updateRiskGate();
  if (message) toast(message);
}
function switchProfile(profileId) {
  if (!workspace || profileId === activeProfile.id) { renderProfileBar(); return; }
  if (!guardUnsavedForProfileSwitch()) { renderProfileBar(); return; }
  const snapshot = snapshotState();
  workspace.activeProfileId = profileId;
  bindActiveProfile();
  if (!commitState(snapshot, null, "Profile switch was not saved because storage is full or blocked.")) {
    renderProfileBar();
    return;
  }
  afterProfileChange(`Switched to ${activeProfile.name}. Its journal and balance are separate from your other profiles.`);
}
function createProfile() {
  const name = $("profile-new-name").value.trim().slice(0, 40);
  if (!name) return toast("Enter a name for the new account profile.", "error");
  if (workspace.profiles.length >= Core.MAX_PROFILES) {
    return toast(`You already have ${Core.MAX_PROFILES} account profiles, the supported maximum. Delete one before creating another; nothing was deleted automatically.`, "error");
  }
  if (workspace.profiles.some((profile) => profile.name.toLowerCase() === name.toLowerCase())) {
    return toast(`A profile named "${name}" already exists. Choose a different name so journals cannot be confused.`, "error");
  }
  if (!guardUnsavedForProfileSwitch()) return;
  const snapshot = snapshotState();
  const profile = {
    id: uid(), name,
    settings: { ...DEFAULT_SETTINGS, theme: settings.theme },
    trades: [], customEmotions: [], customMistakes: [], checklists: {},
  };
  workspace.profiles.push(profile);
  workspace.activeProfileId = profile.id;
  bindActiveProfile();
  if (!commitState(snapshot, null, "Profile was not created because storage is full or blocked.")) {
    renderProfileBar();
    return;
  }
  $("profile-new-name").value = "";
  afterProfileChange(`Profile "${name}" created with an empty journal and default balance. Set its balance in Settings.`);
}
function renameProfile() {
  const name = $("profile-name").value.trim().slice(0, 40);
  if (!name) return toast("Profile name cannot be empty.", "error");
  if (workspace.profiles.some((profile) => profile.id !== activeProfile.id &&
      profile.name.toLowerCase() === name.toLowerCase())) {
    return toast(`Another profile is already named "${name}".`, "error");
  }
  const snapshot = snapshotState();
  activeProfile.name = name;
  if (!commitState(snapshot, null, "Rename was not saved because storage is full or blocked.")) {
    renderProfileBar();
    return;
  }
  renderProfileBar();
  toast(`Profile renamed to "${name}" ✓`);
}
function deleteProfile() {
  if (workspace.profiles.length <= 1) {
    return toast("This is your only account profile, so it cannot be deleted. Create another profile first if you want to replace it.", "error");
  }
  if (!guardUnsavedForProfileSwitch()) return;
  const attachments = trades.reduce((sum, trade) => sum + (trade.attachments?.length || 0), 0);
  if (!confirm(`Delete profile "${activeProfile.name}" with ${trades.length} trade(s), ${attachments} chart image(s), its custom tags, and its daily checklists? Other profiles are not touched. This cannot be undone; export a JSON backup first if you may need it.`)) return;
  const snapshot = snapshotState();
  const deletedName = activeProfile.name;
  workspace.profiles = workspace.profiles.filter((profile) => profile.id !== activeProfile.id);
  workspace.activeProfileId = workspace.profiles[0].id;
  bindActiveProfile();
  if (!commitState(snapshot, null, "Profile deletion was not saved because storage is full or blocked; the profile is unchanged.")) {
    renderProfileBar();
    return;
  }
  afterProfileChange(`Profile "${deletedName}" deleted. You are now in ${activeProfile.name}; other profiles were not touched.`);
}

/* Daily checklist & note (per profile) */
function checklistEntry(date, create = false) {
  if (!activeProfile.checklists[date] && create) {
    activeProfile.checklists[date] = { items: [], note: "" };
  }
  return activeProfile.checklists[date] || { items: [], note: "" };
}
function renderChecklist() {
  const dateInput = $("checklist-date");
  if (!dateInput || !activeProfile) return;
  if (!dateInput.value) dateInput.value = todayStr();
  const entry = checklistEntry(dateInput.value);
  const fragment = document.createDocumentFragment();
  for (const item of entry.items) {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.done;
    checkbox.setAttribute("aria-label", item.text);
    checkbox.addEventListener("change", () => toggleChecklistItem(dateInput.value, item.id, checkbox.checked));
    const text = document.createElement("span");
    text.className = item.done ? "done-text" : "item-text";
    text.textContent = item.text;
    label.append(checkbox, text);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-ghost btn-small";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove checklist item ${item.text}`);
    remove.addEventListener("click", () => removeChecklistItem(dateInput.value, item.id));
    li.append(label, remove);
    fragment.appendChild(li);
  }
  $("checklist-items").replaceChildren(fragment);
  $("checklist-empty").hidden = entry.items.length > 0;
  if (!checklistNoteDirty) $("checklist-note").value = entry.note || "";
}
function checklistCapError(date) {
  if (!activeProfile.checklists[date] &&
      Object.keys(activeProfile.checklists).length >= Core.MAX_CHECKLIST_DAYS) {
    return `This profile already stores checklists for ${Core.MAX_CHECKLIST_DAYS} days, the supported maximum. Export a backup; no day was deleted automatically.`;
  }
  return "";
}
function addChecklistItem() {
  const date = $("checklist-date").value || todayStr();
  const text = $("checklist-new").value.trim().slice(0, 120);
  if (!text) return toast("Enter a checklist item first.", "error");
  const capError = checklistCapError(date);
  if (capError) return toast(capError, "error");
  if (checklistEntry(date).items.length >= Core.MAX_CHECKLIST_ITEMS) {
    return toast(`A day can hold at most ${Core.MAX_CHECKLIST_ITEMS} checklist items. Nothing was removed automatically.`, "error");
  }
  const snapshot = snapshotState();
  checklistEntry(date, true).items.push({ id: uid(), text, done: false });
  if (!commitState(snapshot, null, "Checklist item was not saved because storage is full or blocked.")) {
    renderChecklist();
    return;
  }
  $("checklist-new").value = "";
  renderChecklist();
}
function toggleChecklistItem(date, itemId, done) {
  const snapshot = snapshotState();
  const item = checklistEntry(date).items.find((entry) => entry.id === itemId);
  if (!item) { renderChecklist(); return; }
  item.done = done;
  if (!commitState(snapshot, null, "Checklist change was not saved because storage is full or blocked.")) {
    renderChecklist();
  }
}
function removeChecklistItem(date, itemId) {
  const snapshot = snapshotState();
  const entry = checklistEntry(date, true);
  entry.items = entry.items.filter((item) => item.id !== itemId);
  if (!commitState(snapshot, null, "Checklist removal was not saved because storage is full or blocked.")) {
    renderChecklist();
    return;
  }
  renderChecklist();
}
function saveChecklistNote() {
  const date = $("checklist-date").value || todayStr();
  const capError = checklistCapError(date);
  if (capError) return toast(capError, "error");
  const snapshot = snapshotState();
  checklistEntry(date, true).note = $("checklist-note").value.trim().slice(0, 1000);
  if (!commitState(snapshot, null, "Day note was not saved because storage is full or blocked. Your text is still in the box.")) {
    return;
  }
  checklistNoteDirty = false;
  renderChecklist();
  toast(`Day note saved for ${date} in ${activeProfile.name} ✓`);
}

/* Chart attachments */
/* In-app lightbox: data-URL thumbnails opened with target=_blank are dead
   in the Electron/Android shells (new-window/data navigation is blocked),
   so chart images are viewed inside the app instead. */
function renderLightbox() {
  const attachment = lightboxAttachments[lightboxIndex];
  if (!attachment) return closeLightbox();
  $("chart-lightbox-img").src = attachment.dataUrl;
  $("chart-lightbox-img").alt = attachment.name;
  $("chart-lightbox-title").textContent = attachment.name;
  $("chart-lightbox-caption").textContent =
    `Chart image ${lightboxIndex + 1} of ${lightboxAttachments.length} · ${attachment.name}`;
  $("chart-lightbox-prev").disabled = lightboxAttachments.length < 2;
  $("chart-lightbox-next").disabled = lightboxAttachments.length < 2;
}
function openLightbox(attachments, index, trigger) {
  if (!attachments?.length) return;
  const wasHidden = $("chart-lightbox").hidden;
  lightboxAttachments = attachments;
  lightboxIndex = Math.min(Math.max(index || 0, 0), attachments.length - 1);
  lightboxReturnFocus = trigger || document.activeElement;
  $("chart-lightbox").hidden = false;
  document.body.classList.add("modal-open");
  if (wasHidden && !lightboxHistoryPushed) {
    // A same-hash history entry makes browser/Android Back close the
    // lightbox instead of navigating away or asking to exit behind it.
    try {
      history.pushState({ view: currentView, tfDepth: historyDepth, tfLightbox: true }, "", `#${currentView}`);
      lightboxHistoryPushed = true;
    } catch { lightboxHistoryPushed = false; }
  }
  renderLightbox();
  $("chart-lightbox-close").focus();
}
function closeLightbox(fromHistory = false) {
  if ($("chart-lightbox").hidden) return;
  $("chart-lightbox").hidden = true;
  if (lightboxHistoryPushed) {
    lightboxHistoryPushed = false;
    // Consume the lightbox entry when closing from the UI so a later Back
    // does not land on a dead entry; popstate then sees the lightbox
    // already closed on the same view and does nothing.
    if (!fromHistory && history.state?.tfLightbox) history.back();
  }
  $("chart-lightbox-img").removeAttribute("src");
  lightboxAttachments = [];
  if ($("settings-modal").hidden) document.body.classList.remove("modal-open");
  if (lightboxReturnFocus?.focus) lightboxReturnFocus.focus();
  lightboxReturnFocus = null;
}
function stepLightbox(delta) {
  if (lightboxAttachments.length < 2) return;
  lightboxIndex = (lightboxIndex + delta + lightboxAttachments.length) % lightboxAttachments.length;
  renderLightbox();
}
function renderAttachmentPreview() {
  const box = $("attachment-preview");
  if (!box) return;
  const fragment = document.createDocumentFragment();
  pendingAttachments.forEach((attachment, index) => {
    const wrap = document.createElement("div");
    wrap.className = "attachment-thumb";
    const view = document.createElement("button");
    view.type = "button";
    view.className = "thumb-view";
    view.setAttribute("aria-label", `View chart image ${attachment.name}`);
    const img = document.createElement("img");
    img.src = attachment.dataUrl;
    img.alt = attachment.name;
    view.appendChild(img);
    view.addEventListener("click", () => openLightbox(pendingAttachments, index, view));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "thumb-remove";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", `Remove chart image ${attachment.name}`);
    remove.addEventListener("click", () => {
      pendingAttachments.splice(index, 1);
      renderAttachmentPreview();
      updateLiveCalc();
    });
    const name = document.createElement("div");
    name.className = "thumb-name";
    name.textContent = `${attachment.name} · ${Math.max(1, Math.round(attachment.size / 1024))} KB`;
    wrap.append(view, remove, name);
    fragment.appendChild(wrap);
  });
  box.replaceChildren(fragment);
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("not a readable image"));
    img.src = dataUrl;
  });
}
async function prepareAttachment(file) {
  const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) {
    throw new Error(`"${file.name}" is not a PNG, JPEG, WebP, or GIF image.`);
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error(`"${file.name}" is larger than 8 MB before resizing.`);
  }
  const original = await readFileAsDataUrl(file);
  const img = await loadImage(original);
  const width = img.naturalWidth, height = img.naturalHeight;
  if (!width || !height || width > 12000 || height > 12000) {
    throw new Error(`"${file.name}" has unsupported image dimensions.`);
  }
  if (file.size <= 300 * 1024 && Math.max(width, height) <= 1920) {
    return { id: uid(), name: file.name.slice(0, 80), type: file.type, size: file.size, dataUrl: original };
  }
  if (file.type === "image/gif") {
    throw new Error(`"${file.name}" is too large to store as an animated GIF. Attach a still PNG or JPEG screenshot instead.`);
  }
  for (const [maxSide, quality] of [[1280, 0.82], [960, 0.74], [720, 0.66]]) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) continue;
    if (blob.size <= Core.MAX_ATTACHMENT_BYTES) {
      const dataUrl = await readFileAsDataUrl(blob);
      return { id: uid(), name: file.name.slice(0, 80), type: "image/jpeg", size: blob.size, dataUrl };
    }
  }
  throw new Error(`"${file.name}" could not be resized under ${Math.round(Core.MAX_ATTACHMENT_BYTES / 1024)} KB, so it was not attached.`);
}
async function handleAttachmentFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  if (pendingAttachments.length + files.length > Core.MAX_ATTACHMENTS_PER_TRADE) {
    toast(`A trade can hold at most ${Core.MAX_ATTACHMENTS_PER_TRADE} chart images. Remove one first; no image was added.`, "error");
    return;
  }
  attachmentProcessing += 1;
  let added = 0;
  const errors = [];
  try {
    for (const file of files) {
      try {
        const attachment = await prepareAttachment(file);
        const check = normalizeAttachments([...pendingAttachments, attachment]);
        if (check.error) throw new Error(check.error);
        pendingAttachments = check.attachments;
        added += 1;
      } catch (error) {
        errors.push(error.message || "An image could not be attached.");
      }
    }
  } finally {
    attachmentProcessing -= 1;
    renderAttachmentPreview();
    updateLiveCalc();
  }
  if (added) toast(`${added} chart image${added === 1 ? "" : "s"} attached. Save the trade to store ${added === 1 ? "it" : "them"} locally.`);
  if (errors.length) toast(errors.join(" "), "error");
}

function setDirection(direction) {
  currentDir = direction === "short" ? "short" : "long";
  document.querySelectorAll("#t-direction .seg-btn").forEach((button) => {
    const active = button.dataset.dir === currentDir;
    button.classList.toggle("active", active);
    button.classList.toggle(button.dataset.dir, active);
    button.setAttribute("aria-pressed", String(active));
  });
  updateLiveCalc();
}
function setRiskDirection(direction) {
  riskDir = direction === "short" ? "short" : "long";
  document.querySelectorAll("#r-direction .seg-btn").forEach((button) => {
    const active = button.dataset.rdir === riskDir;
    button.classList.toggle("active", active);
    button.classList.toggle(button.dataset.rdir, active);
    button.setAttribute("aria-pressed", String(active));
  });
  updateRiskGate();
}
function readForm() {
  const market = $("t-market").value;
  return {
    market,
    symbol: $("t-symbol").value.trim().toUpperCase(),
    direction: currentDir,
    entry: Number($("t-entry").value),
    stop: Number($("t-stop").value) || 0,
    target: Number($("t-target").value) || 0,
    exit: Number($("t-exit").value),
    size: Number($("t-size").value),
    contract: Number($("t-contract").value) || MARKETS[market].contract,
    quoteCurrency: $("t-quote").value.trim().toUpperCase() || "USD",
    conversionRate: ($("t-quote").value.trim().toUpperCase() || "USD") === "USD"
      ? 1
      : $("t-conversion").value === "" ? "" : Number($("t-conversion").value),
    fees: Number($("t-fees").value) || 0,
    spreadCost: Number($("t-spread").value) || 0,
    slippageCost: Number($("t-slippage").value) || 0,
    fundingCost: Number($("t-funding").value) || 0,
    emotion: $("t-emotion").value,
    mae: $("t-mae").value === "" ? null : Number($("t-mae").value),
    mfe: $("t-mfe").value === "" ? null : Number($("t-mfe").value),
    attachments: pendingAttachments,
    setup: $("t-setup").value.trim(),
    date: $("t-date").value || todayStr(),
    notes: $("t-notes").value.trim(),
    mistakes: [...selectedMistakes],
  };
}
function pill(text, warn = false) {
  const span = document.createElement("span");
  span.className = `calc-pill${warn ? " warn" : ""}`;
  span.textContent = text;
  return span;
}
function updateLiveCalc() {
  const form = readForm();
  const box = $("live-calc");
  const existingTrade = editingId ? trades.find((trade) => trade.id === editingId) : null;
  const result = normalizeTrade(
    { ...form, id: editingId || "preview",
      balanceSnapshot: existingTrade ? existingTrade.balanceSnapshot : settings.balance,
      riskLimitSnapshot: existingTrade ? existingTrade.riskLimitSnapshot : settings.riskLimit },
    { settings, requireConversionRate: true }
  );
  const exitEntered = $("t-exit").value.trim() !== "";
  if (!exitEntered || !result.trade || !form.symbol || !(form.entry > 0) || !(form.size > 0)) {
    const started = Boolean(form.symbol && (form.entry > 0 || form.exit > 0 || form.size > 0));
    if (started && !exitEntered && form.entry > 0 && form.size > 0) {
      box.replaceChildren(pill("Enter Exit to see net P&L — no result is shown without it."));
    } else {
      box.replaceChildren(started && result.error
        ? pill(result.error, true)
        : pill("Fill symbol, entry, exit & size — math appears here ⚡"));
    }
    return;
  }
  const trade = result.trade;
  const pnl = tradePnl(trade);
  const stopRisk = tradeRiskAmount(trade);
  const risk = tradePlannedRisk(trade);
  const costs = tradeCosts(trade);
  const riskPct = tradeRiskPct(trade, settings);
  const items = [pill(`Net P&L ${pnl >= 0 ? "+" : ""}${fmtMoney(pnl)}`)];
  if (costs > 0) items.push(pill(`Costs ${fmtMoney(costs)} (fees ${fmtMoney(trade.fees)} · spread ${fmtMoney(trade.spreadCost)} · slippage ${fmtMoney(trade.slippageCost)} · funding ${fmtMoney(trade.fundingCost)})`));
  if (risk > 0) {
    items.push(pill(`Planned risk ${fmtMoney(risk)}${costs > 0 ? ` (stop ${fmtMoney(stopRisk)} + costs)` : ""}${riskPct === null ? "" : ` (${fmtNum(riskPct, 2)}%)`}`));
    const r = tradeR(trade);
    if (r !== null) items.push(pill(`R ${r >= 0 ? "+" : ""}${fmtNum(r, 2)}R`));
    if (riskPct !== null && riskPct > settings.riskLimit) {
      items.push(pill(`⚠ ${fmtNum(riskPct, 2)}% exceeds your ${settings.riskLimit}% limit`, true));
    }
  }
  const plannedR = tradePlannedR(trade);
  if (plannedR !== null) items.push(pill(`Planned R ${fmtNum(plannedR, 2)}R (target vs stop)`));
  if (trade.mae != null || trade.mfe != null) {
    items.push(pill(`MAE ${trade.mae == null ? "—" : fmtMoney(trade.mae)} · MFE ${trade.mfe == null ? "—" : fmtMoney(trade.mfe)}`));
  }
  if (trade.attachments?.length) {
    items.push(pill(`${trade.attachments.length} chart image${trade.attachments.length === 1 ? "" : "s"} attached`));
  }
  box.replaceChildren(...items);
}
function clearTradeDraft() {
  // Reset EVERY trade-form field to its default. Leaving market, direction,
  // contract, quote currency, conversion rate, or emotion behind leaked the
  // previous profile's draft values into the next profile after a discard.
  for (const id of ["t-symbol", "t-entry", "t-stop", "t-target", "t-exit",
    "t-size", "t-notes", "t-setup", "t-mae", "t-mfe", "t-conversion",
    "custom-emotion", "custom-mistake"]) $(id).value = "";
  for (const id of ["t-fees", "t-spread", "t-slippage", "t-funding"]) $(id).value = "0";
  $("t-market").value = "crypto";
  delete $("t-contract").dataset.touched;
  updateMarketDefaults();
  $("t-quote").value = "USD";
  $("t-emotion").value = "neutral";
  $("t-date").value = todayStr();
  $("t-advanced").open = false;
  $("t-attachments").value = "";
  setDirection("long");
  pendingAttachments = [];
  renderAttachmentPreview();
  selectedMistakes = new Set();
  renderMistakeChips();
  updateLiveCalc();
}
function clearVolatileFields() {
  for (const id of ["t-entry", "t-stop", "t-target", "t-exit", "t-size", "t-notes", "t-setup", "t-mae", "t-mfe"]) $(id).value = "";
  pendingAttachments = [];
  renderAttachmentPreview();
  for (const id of ["t-fees", "t-spread", "t-slippage", "t-funding"]) $(id).value = "0";
  selectedMistakes = new Set();
  renderMistakeChips();
  updateLiveCalc();
}
function submitTrade(event) {
  event.preventDefault();
  if (attachmentProcessing > 0) return toast("Chart images are still processing. Wait a moment, then save.", "error");
  const form = readForm();
  const existing = editingId ? trades.find((trade) => trade.id === editingId) : null;
  if (existing && editConflictWarned && !confirm("This trade was changed in another tab after you started editing. Save your version and overwrite the newer one?")) return;
  if (editingId && !existing) {
    // Deleted mid-edit (another tab/import raced the submit): never
    // resurrect it and never claim an update. Reset the editor chrome so
    // the kept draft is honestly a new trade, saved only on a fresh log.
    editingId = null;
    editConflictWarned = false;
    $("trade-submit").textContent = "⚡ Log Trade";
    $("trade-cancel-edit").hidden = true;
    toast("That trade no longer exists, so nothing was updated. The form is kept as a new-trade draft; press Log Trade to save it as a new trade.", "error");
    renderAll();
    return;
  }
  const result = normalizeTrade({
    ...form,
    id: existing?.id || uid(),
    balanceSnapshot: existing ? existing.balanceSnapshot : settings.balance,
    riskLimitSnapshot: existing ? existing.riskLimitSnapshot : settings.riskLimit,
  }, { settings, requireConversionRate: true });
  if (!result.trade) return toast(result.error, "error");
  if (result.trade.date > todayStr() && !confirm("This trade is dated in the future. Save it anyway?")) return;
  const fingerprint = tradeFingerprint(result.trade);
  const duplicate = trades.some((trade) => trade.id !== result.trade.id && tradeFingerprint(trade) === fingerprint);
  if (duplicate && !confirm("An identical trade already exists. Save another copy?")) return;
  const previousTrades = snapshotState();
  if (existing) {
    trades = trades.map((trade) => trade.id === existing.id ? result.trade : trade);
  } else {
    trades = [result.trade, ...trades];
  }
  if (!commitState(previousTrades, null,
    "Trade was not saved because storage is full or blocked (chart images use local space). Export a backup, remove an image, or free storage, then try again.")) {
    renderProfileBar();
    renderAll();
    return;
  }
  if (existing) {
    editingId = null;
    $("trade-submit").textContent = "⚡ Log Trade";
    $("trade-cancel-edit").hidden = true;
    toast(`Updated ${result.trade.symbol} ✓`);
  } else {
    toast(`Logged ${result.trade.symbol} — ${result.trade.pnl >= 0 ? "+" : ""}${fmtMoney(result.trade.pnl)} ${result.trade.pnl >= 0 ? "✅" : "❌"}`);
  }
  renderProfileBar();
  renderAll();
  // After an edit, reset the WHOLE form: clearVolatileFields kept the edited
  // trade's symbol/market/contract/quote currency/conversion rate/emotion/
  // date, so the next new trade silently inherited a stale quote conversion
  // and its PnL was computed with the wrong rate. Repeat new-trade logging
  // still keeps those fields for fast entry of similar trades.
  if (existing) clearTradeDraft(); else clearVolatileFields();
}
function startEdit(trade) {
  if (editingId === trade.id && tradeFormSnapshot() !== editSnapshot &&
      !confirm("Discard unsaved changes to this edit and reload the saved trade?")) return;
  if (editingId && editingId !== trade.id && tradeFormSnapshot() !== editSnapshot && !confirm("Discard unsaved changes to the current edit?")) return;
  if (!editingId && hasUnsavedWork() && !confirm("You have an unsaved new-trade draft. Discard it and edit this trade instead?")) return;
  editingId = trade.id;
  editConflictWarned = false;
  $("t-market").value = trade.market;
  $("t-contract").dataset.touched = "1";
  updateMarketDefaults();
  $("t-symbol").value = trade.symbol;
  setDirection(trade.direction);
  $("t-entry").value = trade.entry;
  $("t-stop").value = trade.stop || "";
  $("t-target").value = trade.target || "";
  $("t-exit").value = trade.exit;
  $("t-size").value = trade.size;
  $("t-contract").value = trade.contract;
  $("t-quote").value = trade.quoteCurrency || "USD";
  $("t-conversion").value = trade.quoteCurrency && trade.quoteCurrency !== "USD" ? trade.conversionRate : "";
  $("t-fees").value = trade.fees || 0;
  $("t-spread").value = trade.spreadCost || 0;
  $("t-slippage").value = trade.slippageCost || 0;
  $("t-funding").value = trade.fundingCost || 0;
  renderEmotionOptions();
  $("t-emotion").value = trade.emotion;
  $("t-mae").value = trade.mae ?? "";
  $("t-mfe").value = trade.mfe ?? "";
  pendingAttachments = JSON.parse(JSON.stringify(trade.attachments || []));
  renderAttachmentPreview();
  $("t-setup").value = trade.setup || "";
  $("t-date").value = trade.date;
  $("t-notes").value = trade.notes || "";
  selectedMistakes = new Set(trade.mistakes || []);
  renderMistakeChips();
  // Never hide recorded values behind the collapsed optional section.
  $("t-advanced").open = Boolean(trade.target || trade.fees || trade.spreadCost ||
    trade.slippageCost || trade.fundingCost ||
    (trade.quoteCurrency && trade.quoteCurrency !== "USD") ||
    trade.mae != null || trade.mfe != null ||
    trade.contract !== MARKETS[trade.market].contract);
  editSnapshot = tradeFormSnapshot();
  $("trade-submit").textContent = "Save changes";
  $("trade-cancel-edit").hidden = false;
  switchView("journal");
  $("t-symbol").focus();
  updateLiveCalc();
  toast(`Editing ${trade.symbol}. Use Cancel edit to go back.`);
}
function tradeFormSnapshot() {
  return JSON.stringify({ fields: [...document.querySelectorAll("#trade-form input, #trade-form select, #trade-form textarea")].map((el) => [el.id, el.value]),
    direction: currentDir, mistakes: [...selectedMistakes].sort(),
    attachments: pendingAttachments.map((item) => [item.id, item.size]) });
}
function cancelEdit() {
  editConflictWarned = false;
  if (editingId && tradeFormSnapshot() !== editSnapshot && !confirm("You have unsaved trade changes. Go back and discard them?")) return;
  editingId = null;
  $("trade-submit").textContent = "⚡ Log Trade";
  $("trade-cancel-edit").hidden = true;
  // Full reset, not volatile-only: cancelling an edit of a non-USD trade
  // must not leave its quote currency/conversion rate (or symbol/market/
  // contract/emotion/date) behind for the next new trade.
  clearTradeDraft();
  toast("Edit cancelled.");
}
function duplicateTrade(trade) {
  const previousTrades = snapshotState();
  const copy = JSON.parse(JSON.stringify(trade));
  copy.id = uid();
  copy.attachments = (copy.attachments || []).map((item) => ({ ...item, id: uid() }));
  trades = [copy, ...trades];
  if (!commitState(previousTrades, null, "Duplicate was not saved because storage is full or blocked.")) {
    renderAll();
    return;
  }
  renderAll();
  toast(`Duplicated ${trade.symbol}. Edit the copy if details differ.`);
}
function deleteTrade(id) {
  const index = trades.findIndex((trade) => trade.id === id);
  if (index < 0) return;
  const deletingEdited = editingId === id;
  const editDirty = deletingEdited && tradeFormSnapshot() !== editSnapshot;
  const question = editDirty
    ? "Delete this trade from the journal? You are editing it with unsaved changes; deleting also discards those changes. Undo restores the saved trade, not the unsaved edit."
    : deletingEdited
      ? "Delete this trade from the journal? You are editing it; the edit will close. Undo restores the saved trade."
      : "Delete this trade from the journal?";
  if (!confirm(question)) return;
  const previousTrades = snapshotState();
  const removed = trades[index];
  trades = trades.filter((trade) => trade.id !== id);
  if (!commitState(previousTrades, null, "Delete was not saved because storage is full or blocked.")) {
    renderAll();
    return;
  }
  if (editingId === id) { editingId = null; editConflictWarned = false; $("trade-submit").textContent = "⚡ Log Trade"; $("trade-cancel-edit").hidden = true; clearTradeDraft(); }
  lastDeleted = { trade: removed, index };
  renderAll();
  toast("Trade deleted.", "success", {
    label: "Undo",
    run: () => {
      if (!lastDeleted) return;
      const beforeUndo = snapshotState();
      const restored = [...trades];
      restored.splice(Math.min(lastDeleted.index, restored.length), 0, lastDeleted.trade);
      trades = restored;
      if (!commitState(beforeUndo, null, "Undo was not saved because storage is full or blocked.")) {
        renderAll();
        return;
      }
      lastDeleted = null;
      renderAll();
    },
  });
}

/* Journal list */
function tradePassesFilters(trade) {
  const market = $("f-market").value;
  const result = $("f-result").value;
  const symbol = $("f-symbol").value.trim().toUpperCase();
  if (market && trade.market !== market) return false;
  if (result === "win" && !(trade.pnl > 0)) return false;
  if (result === "loss" && !(trade.pnl < 0)) return false;
  if (symbol && !trade.symbol.includes(symbol)) return false;
  return true;
}
function renderJournal() {
  const list = $("trade-list");
  // Newest date first; insertion order breaks same-day ties. Rendering is
  // capped so a journal with thousands of trades stays fluid.
  const visible = trades
    .map((trade, index) => ({ trade, index }))
    .filter(({ trade }) => tradePassesFilters(trade))
    .sort((a, b) => (a.trade.date === b.trade.date ? a.index - b.index : a.trade.date < b.trade.date ? 1 : -1))
    .map(({ trade }) => trade);
  const shown = visible.slice(0, journalLimit);
  const fragment = document.createDocumentFragment();
  for (const trade of shown) {
    const item = document.createElement("li");
    item.className = "trade-item";
    const main = document.createElement("div");
    main.className = "trade-main";
    const top = document.createElement("div");
    top.className = "trade-top";
    const date = document.createElement("span");
    date.className = "trade-date"; date.textContent = trade.date;
    const symbol = document.createElement("span");
    symbol.className = "trade-sym"; symbol.textContent = trade.symbol;
    const chip = document.createElement("span");
    chip.className = "market-chip"; chip.textContent = trade.market;
    symbol.appendChild(chip);
    const direction = document.createElement("span");
    direction.className = `dir-badge ${trade.direction}`;
    direction.textContent = trade.direction === "long" ? "▲ Long" : "▼ Short";
    const pnl = document.createElement("span");
    pnl.className = `trade-pnl ${trade.pnl >= 0 ? "pos" : "neg"}`;
    pnl.textContent = `${trade.pnl >= 0 ? "+" : ""}${fmtMoney(trade.pnl)}`;
    const rValue = tradeR(trade);
    const r = document.createElement("span");
    r.className = "trade-r";
    r.textContent = rValue === null ? "—" : `${rValue >= 0 ? "+" : ""}${fmtNum(rValue, 2)}R`;
    const emotion = document.createElement("span");
    emotion.className = "trade-emo";
    emotion.textContent = EMOTIONS[trade.emotion] || "🏷";
    emotion.title = trade.emotion;
    top.append(date, symbol, direction, pnl, r, emotion);
    const details = document.createElement("p");
    details.className = "trade-details";
    details.textContent = [
      `Entry ${fmtNum(trade.entry, 6)}`,
      trade.stop ? `Stop ${fmtNum(trade.stop, 6)}` : null,
      `Exit ${fmtNum(trade.exit, 6)}`,
      `Size ${fmtNum(trade.size, 6)}`,
      tradeCosts(trade) > 0 ? `Costs ${fmtMoney(tradeCosts(trade))}` : null,
      trade.quoteCurrency && trade.quoteCurrency !== "USD" ? `Quote ${trade.quoteCurrency} @ ${fmtNum(trade.conversionRate, 6)} USD` : null,
      trade.setup ? `Setup: ${trade.setup}` : null,
      `Emotion: ${trade.emotion}`,
      trade.mae != null ? `MAE ${fmtMoney(trade.mae)}` : null,
      trade.mfe != null ? `MFE ${fmtMoney(trade.mfe)}` : null,
      tradePlannedR(trade) !== null ? `Planned ${fmtNum(tradePlannedR(trade), 2)}R` : null,
      trade.mistakes?.length ? `Mistakes: ${trade.mistakes.join(", ")}` : null,
      trade.notes || null,
    ].filter(Boolean).join(" · ");
    main.append(top, details);
    if (trade.attachments?.length) {
      const thumbs = document.createElement("div");
      thumbs.className = "trade-attachments";
      trade.attachments.forEach((attachment, index) => {
        const view = document.createElement("button");
        view.type = "button";
        view.className = "thumb-view";
        view.setAttribute("aria-label", `View chart image ${attachment.name} for ${trade.symbol}`);
        const img = document.createElement("img");
        img.src = attachment.dataUrl;
        img.alt = attachment.name;
        img.loading = "lazy";
        view.appendChild(img);
        view.addEventListener("click", () => openLightbox(trade.attachments, index, view));
        thumbs.appendChild(view);
      });
      main.appendChild(thumbs);
    }
    const actions = document.createElement("div");
    actions.className = "trade-actions";
    const edit = document.createElement("button");
    edit.type = "button"; edit.className = "trade-action"; edit.textContent = "Edit";
    edit.setAttribute("aria-label", `Edit trade ${trade.symbol}`);
    edit.addEventListener("click", () => startEdit(trade));
    const dup = document.createElement("button");
    dup.type = "button"; dup.className = "trade-action"; dup.textContent = "Duplicate";
    dup.setAttribute("aria-label", `Duplicate trade ${trade.symbol}`);
    dup.addEventListener("click", () => duplicateTrade(trade));
    const del = document.createElement("button");
    del.type = "button"; del.className = "trade-action danger"; del.textContent = "Delete";
    del.setAttribute("aria-label", `Delete trade ${trade.symbol}`);
    del.addEventListener("click", () => deleteTrade(trade.id));
    actions.append(edit, dup, del);
    item.append(main, actions);
    fragment.appendChild(item);
  }
  list.replaceChildren(fragment);
  $("list-empty").hidden = visible.length > 0;
  $("list-count").textContent = visible.length
    ? `Showing ${shown.length} of ${visible.length} trade${visible.length === 1 ? "" : "s"}`
    : "";
  $("list-more").hidden = shown.length >= visible.length;
  renderProfileBar();
}

/* Dashboard and charts */
function equityPoints() {
  let cumulative = 0;
  return chronological(trades).map((trade) => {
    cumulative += trade.pnl;
    return { cum: cumulative, date: trade.date, symbol: trade.symbol };
  });
}
function prepareCanvas(canvas, cssWidth, cssHeight) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssWidth * ratio);
  canvas.height = Math.round(cssHeight * ratio);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}
let equityNavIndex = -1;
let equityPlotted = [];
function drawEquity() {
  const canvas = $("equity-canvas");
  const empty = $("equity-empty");
  const summary = $("equity-summary");
  const points = equityPoints();
  if (!points.length) {
    canvas.hidden = true;
    empty.hidden = false;
    equityPlotted = [];
    equityNavIndex = -1;
    canvas.removeAttribute("aria-valuenow");
    canvas.removeAttribute("aria-valuetext");
    summary.textContent = "No equity data yet.";
    return;
  }
  canvas.hidden = false;
  empty.hidden = true;
  const width = Math.max(180, Math.min(canvas.parentElement.clientWidth - 36, canvas.parentElement.clientWidth));
  const height = 220;
  const x = prepareCanvas(canvas, width, height);
  const pad = { left: 62, right: 14, top: 18, bottom: 34 };
  let min = 0, max = 0;
  for (const point of points) { min = Math.min(min, point.cum); max = Math.max(max, point.cum); }
  const span = max - min || 1;
  // Downsample very large journals to at most ~600 plotted points, keeping
  // the first and last points exact.
  const step = Math.max(1, Math.ceil(points.length / 600));
  // Keep each plotted point's ORIGINAL index: scaling X by plotted position
  // distorted spacing and put the keyboard marker off the drawn line.
  const plotted = points
    .map((point, index) => ({ ...point, index }))
    .filter((point) => point.index % step === 0 || point.index === points.length - 1 || point.index === equityNavIndex);
  equityPlotted = points; // keyboard nav reaches every trade, not just plotted samples
  if (equityNavIndex >= points.length) equityNavIndex = points.length - 1;
  const X = (index) => points.length === 1
    ? pad.left + (width - pad.left - pad.right) / 2
    : pad.left + (index / (points.length - 1)) * (width - pad.left - pad.right);
  const Y = (value) => pad.top + (1 - (value - min) / span) * (height - pad.top - pad.bottom);
  const light = settings.theme === "light";
  x.clearRect(0, 0, width, height);
  if (min < 0 && max > 0) {
    x.beginPath(); x.setLineDash([5, 5]); x.moveTo(pad.left, Y(0)); x.lineTo(width - pad.right, Y(0));
    x.strokeStyle = light ? "rgba(122,90,0,.75)" : "rgba(255,215,94,.65)"; x.lineWidth = 1.5; x.stroke(); x.setLineDash([]);
  }
  const fill = x.createLinearGradient(0, pad.top, 0, height - pad.bottom);
  fill.addColorStop(0, "rgba(229,9,20,.28)");
  fill.addColorStop(1, "rgba(212,175,55,.03)");
  x.beginPath();
  x.moveTo(X(plotted[0].index), Y(plotted[0].cum));
  plotted.forEach((point) => x.lineTo(X(point.index), Y(point.cum)));
  x.lineTo(X(points.length - 1), height - pad.bottom);
  x.lineTo(X(0), height - pad.bottom);
  x.closePath(); x.fillStyle = fill; x.fill();
  x.beginPath();
  x.moveTo(X(plotted[0].index), Y(plotted[0].cum));
  plotted.forEach((point) => x.lineTo(X(point.index), Y(point.cum)));
  x.strokeStyle = light ? "#C40812" : "#FF4D57"; x.lineWidth = 2.5; x.lineJoin = "round"; x.lineCap = "round"; x.stroke();
  const last = points[points.length - 1];
  if (equityNavIndex >= 0 && points[equityNavIndex]) {
    const nav = points[equityNavIndex];
    x.beginPath(); x.arc(X(equityNavIndex), Y(nav.cum), 7, 0, Math.PI * 2);
    x.strokeStyle = light ? "#7A5A00" : "#FFC93C"; x.lineWidth = 3; x.stroke();
  }
  x.beginPath(); x.arc(X(points.length - 1), Y(last.cum), 5, 0, Math.PI * 2);
  x.fillStyle = "#D4AF37"; x.fill();
  x.strokeStyle = light ? "#16161C" : "#F5F5F7"; x.lineWidth = 2; x.stroke();
  // Axis labels so values/dates are readable, not only in the live summary.
  x.fillStyle = light ? "#44444F" : "#C9C9D4";
  x.font = "11px system-ui, sans-serif";
  x.textAlign = "right";
  x.fillText(fmtMoney(max), pad.left - 6, Y(max) + 4);
  if (min < 0 && max > 0) x.fillText(fmtMoney(0), pad.left - 6, Y(0) + 4);
  x.fillText(fmtMoney(min), pad.left - 6, Y(min) + 4);
  x.textAlign = "left";
  x.fillText(points[0].date, pad.left, height - 8);
  x.textAlign = "right";
  x.fillText(last.date, width - pad.right, height - 8);
  canvas.setAttribute("aria-valuemin", "1");
  canvas.setAttribute("aria-valuemax", String(points.length));
  canvas.setAttribute("aria-valuenow", String(equityNavIndex >= 0 ? equityNavIndex + 1 : points.length));
  canvas.setAttribute("aria-valuetext", equityNavIndex >= 0 && points[equityNavIndex]
    ? `Point ${equityNavIndex + 1} of ${points.length}: ${points[equityNavIndex].date} ${points[equityNavIndex].symbol}, cumulative P&L ${points[equityNavIndex].cum >= 0 ? "+" : ""}${fmtMoney(points[equityNavIndex].cum)}`
    : `Cumulative P&L ${last.cum >= 0 ? "+" : ""}${fmtMoney(last.cum)} across ${points.length} trades`);
  summary.textContent = equityNavIndex >= 0 && points[equityNavIndex]
    ? `Point ${equityNavIndex + 1} of ${points.length}: ${points[equityNavIndex].date} ${points[equityNavIndex].symbol}, cumulative P&L ${points[equityNavIndex].cum >= 0 ? "+" : ""}${fmtMoney(points[equityNavIndex].cum)}. Use Left and Right arrow keys to inspect other points.`
    : `Cumulative P&L is ${last.cum >= 0 ? "+" : ""}${fmtMoney(last.cum)} across ${points.length} trade${points.length === 1 ? "" : "s"}. Focus the chart and use Left and Right arrow keys to inspect points.`;
}
function drawTilt(animatedScore = null) {
  const canvas = $("tilt-canvas");
  const tiltWidth = Math.max(180, Math.min(260, canvas.parentElement.clientWidth - 8));
  const x = prepareCanvas(canvas, tiltWidth, 160);
  const cx = tiltWidth / 2, cy = 140, radius = Math.min(100, tiltWidth / 2 - 14);
  const segment = (start, end, color) => {
    x.beginPath(); x.arc(cx, cy, radius, start, end);
    x.strokeStyle = color; x.lineWidth = 14; x.lineCap = "round"; x.stroke();
  };
  segment(Math.PI, Math.PI * 1.3, "#D4AF37");
  segment(Math.PI * 1.3, Math.PI * 1.7, "#FFC93C");
  segment(Math.PI * 1.7, Math.PI * 2, "#E50914");
  const { score, violations, n } = tiltScore(trades, settings);
  const shownScore = animatedScore === null ? score : animatedScore;
  const angle = Math.PI * (1 + Math.min(1, Math.max(0, shownScore)));
  x.beginPath(); x.moveTo(cx, cy);
  x.lineTo(cx + Math.cos(angle) * (radius - 22), cy + Math.sin(angle) * (radius - 22));
  x.strokeStyle = settings.theme === "light" ? "#16161C" : "#F5F5F7";
  x.lineWidth = 3; x.lineCap = "round"; x.stroke();
  x.beginPath(); x.arc(cx, cy, 5, 0, Math.PI * 2);
  x.fillStyle = "#D4AF37"; x.fill();
  const verdict = $("tilt-verdict");
  const insight = $("tilt-insight");
  if (!n) {
    verdict.textContent = "No trades yet";
    verdict.style.color = "var(--text-2)";
    insight.textContent = "The needle watches your latest 10 trades by date: mistake tags or over-risked sizes push it toward red.";
    return;
  }
  if (score <= 0.1) {
    verdict.textContent = "Disciplined 🛡"; verdict.style.color = "var(--gold-deep)";
    insight.textContent = `${violations} rule break${violations === 1 ? "" : "s"} in your latest ${n} trades. This is what consistency looks like.`;
  } else if (score <= 0.3) {
    verdict.textContent = "Watch out ⚠"; verdict.style.color = "var(--gold-deep)";
    insight.textContent = `${violations} of your latest ${n} trades broke a rule. Slow down, size down, and re-read your plan.`;
  } else {
    verdict.textContent = "Tilting 🚨"; verdict.style.color = "#FF4D57";
    insight.textContent = `${violations} of your latest ${n} trades broke a rule. Consider stopping for today.`;
  }
}
function renderDashboard() {
  const hasTrades = trades.length > 0;
  $("getting-started").hidden = hasTrades;
  // First run: show only the three starting steps, not five blank stat
  // cards, an empty chart, and a gauge with no data behind it.
  $("dash-stats").hidden = !hasTrades;
  $("equity-panel").hidden = !hasTrades;
  $("tilt-panel").hidden = !hasTrades;
  $("share-btn").hidden = !hasTrades;
  const stats = computeStats(trades);
  $("d-trades").textContent = stats.total;
  $("d-winrate").textContent = stats.winRate === null ? "—" : `${fmtNum(stats.winRate, 1)}%`;
  $("d-totalr").textContent = stats.totalR === null ? "—" : `${stats.totalR >= 0 ? "+" : ""}${fmtNum(stats.totalR, 1)}R`;
  $("d-pf").textContent = stats.profitFactor === null ? "—" : stats.profitFactor === Infinity ? "∞" : fmtNum(stats.profitFactor, 2);
  const net = $("d-net");
  net.textContent = stats.total ? `${stats.net >= 0 ? "+" : ""}${fmtMoney(stats.net)}` : "—";
  net.classList.toggle("negative", stats.net < 0);
  drawEquity();
  animateTilt();
}
function animateTilt() {
  cancelAnimationFrame(tiltFrame);
  tiltFrame = 0;
  const { score } = tiltScore(trades, settings);
  if (prefersReducedMotion() || score === 0) {
    drawTilt();
    return;
  }
  const started = performance.now();
  const tick = (now) => {
    const progress = Math.min(1, (now - started) / 450);
    const eased = 1 - (1 - progress) ** 3;
    drawTilt(score * eased);
    tiltFrame = progress < 1 ? requestAnimationFrame(tick) : 0;
  };
  tiltFrame = requestAnimationFrame(tick);
}

/* Analytics */
function buildTable(table, headers, rows) {
  const caption = table.querySelector("caption")?.textContent || "";
  table.replaceChildren();
  if (caption) {
    const captionEl = document.createElement("caption");
    captionEl.textContent = caption;
    table.appendChild(captionEl);
  }
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const header of headers) {
    const th = document.createElement("th");
    th.scope = "col"; th.textContent = header; headRow.appendChild(th);
  }
  thead.appendChild(headRow); table.appendChild(thead);
  const tbody = document.createElement("tbody");
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const cell of row) {
      const td = document.createElement("td");
      if (cell && typeof cell === "object") {
        td.textContent = cell.text;
        if (cell.cls) td.className = cell.cls;
      } else td.textContent = cell;
      tr.appendChild(td);
    }
    fragment.appendChild(tr);
  }
  tbody.appendChild(fragment); table.appendChild(tbody);
}
const signed = (value) => `${value >= 0 ? "+" : ""}${fmtMoney(value)}`;
const netCell = (value) => ({ text: signed(value), cls: `num ${value >= 0 ? "pos" : "neg"}` });
const pctCell = (value) => value === null ? "—" : { text: `${fmtNum(value, 1)}%`, cls: "num" };
function streakStats() {
  let bestWin = 0, worstLoss = 0, curWin = 0, curLoss = 0;
  for (const trade of chronological(trades)) {
    if (trade.pnl > 0) { curWin += 1; curLoss = 0; bestWin = Math.max(bestWin, curWin); }
    else if (trade.pnl < 0) { curLoss += 1; curWin = 0; worstLoss = Math.max(worstLoss, curLoss); }
    else { curWin = 0; curLoss = 0; }
  }
  return { current: curWin || -curLoss, bestWin, worstLoss };
}
function maxDrawdown() {
  let peak = 0, drawdown = 0;
  for (const point of equityPoints()) {
    peak = Math.max(peak, point.cum);
    drawdown = Math.max(drawdown, peak - point.cum);
  }
  return drawdown;
}
function renderAnalytics() {
  $("analytics-empty").hidden = trades.length > 0;
  $("analytics-content").hidden = trades.length === 0;
  const streaks = streakStats();
  $("a-streak-now").textContent = streaks.current === 0 ? "—" : streaks.current > 0 ? `${streaks.current}W` : `${Math.abs(streaks.current)}L`;
  $("a-streak-win").textContent = streaks.bestWin ? `${streaks.bestWin}W` : "—";
  $("a-streak-loss").textContent = streaks.worstLoss ? `${streaks.worstLoss}L` : "—";
  const drawdown = maxDrawdown();
  $("a-dd").textContent = drawdown > 0 ? `-${fmtMoney(drawdown)}` : "—";
  const overall = computeStats(trades);
  $("a-expectancy").textContent = overall.expectancy === null ? "—" : signed(overall.expectancy);
  $("a-avgwin").textContent = overall.avgWin === null ? "—" : fmtMoney(overall.avgWin);
  $("a-avgloss").textContent = overall.avgLoss === null ? "—" : `-${fmtMoney(overall.avgLoss)}`;
  $("a-avgr").textContent = overall.avgR === null ? "—" : `${overall.avgR >= 0 ? "+" : ""}${fmtNum(overall.avgR, 2)}R`;
  $("a-expectancy-note").textContent = overall.total
    ? `Expectancy is net P&L per trade across ${overall.total} trade${overall.total === 1 ? "" : "s"} (win rate × average win − loss rate × average loss), after ${fmtMoney(overall.totalCosts)} of recorded fees, spread, slippage, and funding. Expectancy in R (${overall.expectancyR === null ? "—" : `${overall.expectancyR >= 0 ? "+" : ""}${fmtNum(overall.expectancyR, 2)}R`}) averages net R over the ${overall.rSampleSize} trade${overall.rSampleSize === 1 ? "" : "s"} with a stop. Past expectancy describes this sample; it does not predict future results.${overall.breakevenWinRate === null ? "" : ` At the current average win/loss, the break-even win rate is ${fmtNum(overall.breakevenWinRate, 1)}%.`}`
    : "Expectancy appears after the first recorded trade. It is net P&L per trade after recorded costs, and describes the recorded sample only.";

  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  buildTable($("tbl-dow"), ["Day", "Trades", "Win rate", "Net P&L"], days.map((label, index) => {
    const list = trades.filter((trade) => {
      const [year, month, day] = trade.date.split("-").map(Number);
      return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === (index + 1) % 7;
    });
    const stats = computeStats(list);
    return stats.total ? [label, String(stats.total), pctCell(stats.winRate), netCell(stats.net)]
      : [label, { text: "—", cls: "dim" }, { text: "—", cls: "dim" }, { text: "—", cls: "dim" }];
  }));
  buildTable($("tbl-market"), ["Market", "Trades", "Win rate", "Net P&L"], Object.keys(MARKETS).map((key) => {
    const stats = computeStats(trades.filter((trade) => trade.market === key));
    return stats.total ? [MARKETS[key].label, String(stats.total), pctCell(stats.winRate), netCell(stats.net)]
      : [MARKETS[key].label, { text: "—", cls: "dim" }, { text: "—", cls: "dim" }, { text: "—", cls: "dim" }];
  }));
  const bySymbol = new Map();
  for (const trade of trades) {
    const item = bySymbol.get(trade.symbol) || { net: 0, count: 0, wins: 0 };
    item.net += trade.pnl; item.count += 1; if (trade.pnl > 0) item.wins += 1;
    bySymbol.set(trade.symbol, item);
  }
  buildTable($("tbl-symbols"), ["Symbol", "Trades", "Win rate", "Net P&L"],
    [...bySymbol.entries()].sort((a, b) => Math.abs(b[1].net) - Math.abs(a[1].net)).slice(0, 6)
      .map(([symbol, item]) => [symbol, String(item.count), pctCell(item.wins / item.count * 100), netCell(item.net)]));
  const bySetup = new Map();
  for (const trade of trades) {
    const display = (trade.setup || "").trim();
    if (!display) continue;
    const key = display.toLocaleLowerCase("en-US");
    const item = bySetup.get(key) || { display, net: 0, count: 0, wins: 0, rs: [] };
    item.net += trade.pnl; item.count += 1; if (trade.pnl > 0) item.wins += 1;
    const r = tradeR(trade); if (r !== null) item.rs.push(r);
    bySetup.set(key, item);
  }
  const setupEntries = [...bySetup.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, 20);
  buildTable($("tbl-setups"), ["Setup", "Trades", "Win rate", "Avg R", "Net P&L"], setupEntries.map((item) => {
    const avgR = item.rs.length ? item.rs.reduce((sum, value) => sum + value, 0) / item.rs.length : null;
    return [item.display, String(item.count), pctCell(item.wins / item.count * 100),
      avgR === null ? "—" : { text: `${avgR >= 0 ? "+" : ""}${fmtNum(avgR, 2)}R`, cls: `num ${avgR >= 0 ? "pos" : "neg"}` },
      netCell(item.net)];
  }));
  $("setups-empty").hidden = setupEntries.length > 0;
  renderHeatmap();
  renderRDistribution();
}
function renderHeatmap() {
  if (!heatmapCursor) {
    const now = new Date();
    heatmapCursor = { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  const { year, month } = heatmapCursor;
  const monthName = new Date(Date.UTC(year, month - 1, 1))
    .toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  $("heatmap-title").textContent = monthName;
  const { cells, maxAbs } = calendarMonth(trades, year, month);
  const today = todayStr();
  const fragment = document.createDocumentFragment();
  let monthNet = 0, monthCount = 0, best = null, worst = null;
  for (const cell of cells) {
    const div = document.createElement("div");
    if (!cell) {
      div.className = "heatmap-cell blank";
      div.setAttribute("aria-hidden", "true");
      fragment.appendChild(div);
      continue;
    }
    monthNet += cell.net;
    monthCount += cell.count;
    if (cell.count && (!best || cell.net > best.net)) best = cell;
    if (cell.count && (!worst || cell.net < worst.net)) worst = cell;
    const ratio = maxAbs ? Math.abs(cell.net) / maxAbs : 0;
    const level = cell.count === 0 || cell.net === 0 ? 0 : ratio > 0.66 ? 3 : ratio > 0.33 ? 2 : 1;
    div.className = `heatmap-cell${level ? ` ${cell.net > 0 ? "pos" : "neg"}-${level}` : ""}${cell.date === today ? " today" : ""}`;
    div.setAttribute("role", "gridcell");
    div.setAttribute("aria-label", cell.count
      ? `${cell.date}: ${cell.count} trade${cell.count === 1 ? "" : "s"}, net ${signed(cell.net)}`
      : `${cell.date}: no trades`);
    div.title = div.getAttribute("aria-label");
    const day = document.createElement("span");
    day.className = "hm-day";
    day.textContent = cell.day;
    div.appendChild(day);
    if (cell.count) {
      const net = document.createElement("span");
      net.className = "hm-net";
      net.textContent = Math.abs(cell.net) >= 10000
        ? `${cell.net < 0 ? "-" : "+"}$${fmtNum(Math.abs(cell.net) / 1000, 1)}k`
        : signed(cell.net);
      const count = document.createElement("span");
      count.className = "hm-count";
      count.textContent = `${cell.count} trade${cell.count === 1 ? "" : "s"}`;
      div.append(net, count);
    }
    fragment.appendChild(div);
  }
  $("heatmap").replaceChildren(fragment);
  $("heatmap-summary").textContent = monthCount
    ? `${monthName}: ${monthCount} trade${monthCount === 1 ? "" : "s"}, net ${signed(monthNet)}.` +
      (best ? ` Best day ${best.date} (${signed(best.net)}).` : "") +
      (worst && worst.date !== best?.date ? ` Worst day ${worst.date} (${signed(worst.net)}).` : "")
    : `No trades recorded in ${monthName} for ${activeProfile.name}. Use Prev/Next to browse other months.`;
}
function renderRDistribution() {
  const result = rDistribution(trades);
  const total = result.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  buildTable($("tbl-rdist"), ["Actual R", "Trades", "Share"],
    result.buckets.map((bucket) => [
      bucket.label, String(bucket.count),
      total ? pctCell((bucket.count / total) * 100) : "—",
    ]));
  const parts = [];
  if (result.plannedSample) {
    parts.push(`Planned R averaged ${fmtNum(result.plannedAvgR, 2)}R and actual R averaged ${result.actualAvgR >= 0 ? "+" : ""}${fmtNum(result.actualAvgR, 2)}R across the ${result.plannedSample} trade${result.plannedSample === 1 ? "" : "s"} with both a stop and a target. Planned R uses target/stop distance before costs; actual R is net of recorded costs.`);
  } else {
    parts.push("Record both a stop and a target on trades to compare planned R with actual R.");
  }
  parts.push(result.maeSample
    ? `Average MAE ${fmtMoney(result.avgMae)} over ${result.maeSample} trade${result.maeSample === 1 ? "" : "s"} that recorded it.`
    : "No MAE recorded yet; empty MAE is excluded, never averaged as zero.");
  parts.push(result.mfeSample
    ? `Average MFE ${fmtMoney(result.avgMfe)} over ${result.mfeSample} trade${result.mfeSample === 1 ? "" : "s"} that recorded it.`
    : "No MFE recorded yet; empty MFE is excluded, never averaged as zero.");
  $("r-distribution-note").textContent = parts.join(" ");
}
function refreshSetupList() {
  const names = [...new Map(trades.map((trade) => {
    const name = (trade.setup || "").trim();
    return [name.toLowerCase(), name];
  }).filter(([key]) => key)).values()];
  const fragment = document.createDocumentFragment();
  for (const name of names.slice(0, 20)) {
    const option = document.createElement("option");
    option.value = name;
    fragment.appendChild(option);
  }
  $("setup-list").replaceChildren(fragment);
}

/* Risk Gate */
function updateRiskMarketDefaults() {
  const market = $("r-market").value;
  if (!$("r-contract").dataset.touched) $("r-contract").value = MARKETS[market].contract;
  // Quote-currency conversion applies to every market, not only forex.
}
function riskCard(value, label, gold = false) {
  const card = document.createElement("div");
  card.className = `risk-card${gold ? " gold" : ""}`;
  const val = document.createElement("span"); val.className = "rv"; val.textContent = value;
  const lab = document.createElement("span"); lab.className = "rl"; lab.textContent = label;
  card.append(val, lab);
  return card;
}
function updateRiskGate() {
  $("r-balance-line").textContent =
    `Using account balance ${fmtMoney(settings.balance)} and risk limit ${settings.riskLimit}% from Settings (⚙️ top right). Change them there if they are not yours yet.`;
  const output = $("risk-output");
  const market = $("r-market").value;
  const hasEntry = $("r-entry").value !== "";
  const hasStop = $("r-stop").value !== "";
  if (!hasEntry || !hasStop) {
    const hint = document.createElement("p");
    hint.className = "risk-hint";
    hint.textContent = "Fill entry + stop to forge your position size.";
    output.replaceChildren(hint);
    return;
  }
  const result = calculateRisk({
    balance: settings.balance,
    riskPct: Number($("r-risk").value),
    maxLoss: $("r-max-loss").value.trim() === "" ? null : Number($("r-max-loss").value),
    market,
    direction: riskDir,
    entry: Number($("r-entry").value),
    stop: Number($("r-stop").value),
    target: $("r-target").value === "" ? 0 : Number($("r-target").value),
    contract: Number($("r-contract").value) || MARKETS[market].contract,
    quoteCurrency: $("r-quote").value.trim().toUpperCase() || "USD",
    conversionRate: ($("r-quote").value.trim().toUpperCase() || "USD") === "USD"
      ? 1
      : $("r-conversion").value === "" ? "" : Number($("r-conversion").value),
    costBreakdown: {
      fees: Number($("r-cost-fees").value) || 0,
      spreadCost: Number($("r-cost-spread").value) || 0,
      slippageCost: Number($("r-cost-slippage").value) || 0,
      fundingCost: Number($("r-cost-funding").value) || 0,
    },
  });
  if (result.error) {
    const warning = document.createElement("p");
    warning.className = "risk-warning";
    warning.textContent = `⚠ ${result.error}`;
    output.replaceChildren(warning);
    return;
  }
  const cards = document.createElement("div");
  cards.className = "risk-cards";
  cards.append(
    riskCard(fmtNum(result.size, market === "crypto" ? 8 : 2), result.sizeUnit, true),
    riskCard(fmtMoney(result.plannedRisk), `Planned risk (${fmtNum(result.plannedRiskPct, 2)}%)`),
    riskCard(result.rewardRisk === null ? "—" : `1 : ${fmtNum(result.rewardRisk, 2)}`, "Risk : Reward")
  );
  const note = document.createElement("p");
  const over = Number($("r-risk").value) > settings.riskLimit;
  note.className = over ? "risk-warning" : "risk-ok";
  note.textContent = over
    ? `🚨 ${fmtNum(Number($("r-risk").value), 2)}% exceeds your ${settings.riskLimit}% limit. Shrink the risk or update the limit consciously.`
    : `✅ Within your ${settings.riskLimit}% limit. Only the costs you entered are included; unexpected spread widening, slippage, funding changes, and price gaps can increase the realized loss.`;
  const detail = document.createElement("p");
  detail.className = "risk-detail";
  const b = result.costBreakdown;
  detail.textContent =
    (result.budgetCappedByMaxLoss
      ? `Your ${fmtMoney(result.maxLoss)} maximum-loss cap is tighter than the ${fmtMoney(result.pctBudget)} percentage budget, so the cap sets the size. `
      : result.maxLoss !== null
        ? `Your ${fmtMoney(result.maxLoss)} maximum-loss cap does not bind here; the percentage budget is smaller. `
        : "") +
    `Risk budget ${fmtMoney(result.riskBudget)} = stop-distance risk ${fmtMoney(result.stopRisk)} + estimated costs ${fmtMoney(result.estimatedCosts)} ` +
    `(fees ${fmtMoney(b.fees)} · spread ${fmtMoney(b.spreadCost)} · slippage ${fmtMoney(b.slippageCost)} · funding/other ${fmtMoney(b.fundingCost)})` +
    `${result.unusedBudget > 0.005 ? ` + ${fmtMoney(result.unusedBudget)} unused` : ""}. ` +
    (result.roundedDown
      ? `Size was rounded down to a tradable step (${result.sizeStep}) so planned risk stays within budget. `
      : "Size uses the selected market's tradable step. ") +
    (result.reward === null
      ? "Add a target to see net reward and reward-to-risk after estimated costs."
      : `Net reward at target ${fmtMoney(result.reward)} (gross ${fmtMoney(result.grossReward)} minus estimated costs). Risk : reward is 1 : ${fmtNum(result.rewardRisk, 2)} — net reward is ${fmtNum(result.rewardRisk, 2)} times the planned risk.` +
        (result.costsExceedReward ? " Estimated costs consume the full gross reward at this target." : "")) +
    (result.quoteCurrency !== "USD" ? ` Quote currency ${result.quoteCurrency} converted at ${fmtNum(result.conversionRate, 6)} USD per unit.` : "");
  output.replaceChildren(cards, note, detail);
}

/* Weekly Review: every panel uses the same Monday-to-today window. */
function insightItem(leftText, rightText, rightClass = "") {
  const item = document.createElement("li");
  item.className = "insight-item";
  const left = document.createElement("span"); left.textContent = leftText;
  const right = document.createElement("span");
  right.className = `in-val ${rightClass}`; right.textContent = rightText;
  item.append(left, right);
  return item;
}
function renderReview() {
  const weekTrades = tradesThisWeek(trades);
  $("review-empty").hidden = weekTrades.length > 0;
  $("review-content").hidden = weekTrades.length === 0;
  $("review-empty-text").textContent = trades.length
    ? "No trades recorded this week (Monday to today) yet. Log one and your weekly discipline review will appear here."
    : "Your weekly discipline review — tilt events, emotion performance, and frequent mistakes — appears here after you record a trade this week.";
  const stats = computeStats(weekTrades);
  $("w-trades").textContent = stats.total;
  $("w-winrate").textContent = stats.winRate === null ? "—" : `${fmtNum(stats.winRate, 1)}%`;
  $("w-net").textContent = stats.total ? signed(stats.net) : "—";

  const events = chronological(weekTrades).filter((trade) => isTiltTrade(trade, settings)).slice(-10).reverse();
  const eventFragment = document.createDocumentFragment();
  for (const trade of events) {
    const item = document.createElement("li"); item.className = "event-item";
    const date = document.createElement("span"); date.className = "ev-date"; date.textContent = trade.date;
    const symbol = document.createElement("b"); symbol.textContent = trade.symbol;
    const why = document.createElement("span"); why.className = "ev-why";
    const reasons = [...(trade.mistakes || [])];
    const riskPct = tradeRiskPct(trade, settings);
    const limit = trade.riskLimitSnapshot ?? settings.riskLimit;
    if (riskPct !== null && riskPct > limit) reasons.push(`risked ${fmtNum(riskPct, 1)}% (limit ${limit}%)`);
    why.textContent = reasons.join(" · ");
    item.append(date, symbol, why);
    eventFragment.appendChild(item);
  }
  $("tilt-events").replaceChildren(eventFragment);
  $("tilt-empty").hidden = events.length > 0;

  const emotionStats = new Map();
  for (const trade of weekTrades) {
    const item = emotionStats.get(trade.emotion) || { net: 0, count: 0 };
    item.net += trade.pnl; item.count += 1;
    emotionStats.set(trade.emotion, item);
  }
  const emotionFragment = document.createDocumentFragment();
  for (const [emotion, item] of [...emotionStats.entries()].sort((a, b) => b[1].net - a[1].net)) {
    emotionFragment.appendChild(insightItem(
      `${EMOTIONS[emotion] || "🏷"} ${EMOTIONS[emotion] ? emotion[0].toUpperCase() + emotion.slice(1) : emotion} (${item.count} trades)`,
      signed(item.net), item.net >= 0 ? "pos" : "neg"
    ));
  }
  $("emotion-insights").replaceChildren(emotionFragment);
  $("emotion-insights").hidden = emotionStats.size === 0;

  const mistakeCounts = new Map();
  for (const trade of weekTrades) {
    for (const mistake of trade.mistakes || []) mistakeCounts.set(mistake, (mistakeCounts.get(mistake) || 0) + 1);
  }
  const mistakeFragment = document.createDocumentFragment();
  for (const [name, count] of [...mistakeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
    mistakeFragment.appendChild(insightItem(`🏷 ${name}`, `×${count}`, "neg"));
  }
  $("mistake-insights").replaceChildren(mistakeFragment);
  $("mistake-empty").hidden = mistakeCounts.size > 0;
}

/* Monthly / yearly report */
function reportPeriod() {
  const kind = $("report-kind").value === "year" ? "year" : "month";
  const monthValue = $("report-month").value;
  const now = new Date();
  let year = Number($("report-year").value) || now.getFullYear();
  let month = now.getMonth() + 1;
  // The month input is pre-filled with the current month; parsing it for a
  // yearly report overwrote the chosen year, making the Year field dead.
  if (kind === "month" && /^\d{4}-\d{2}$/.test(monthValue)) {
    year = Number(monthValue.slice(0, 4));
    month = Number(monthValue.slice(5, 7));
  }
  year = Math.min(2100, Math.max(1970, Math.round(year)));
  month = Math.min(12, Math.max(1, month));
  return { kind, year, month };
}
function reportTitle(report) {
  if (report.kind === "year") return `TradeForge yearly review — ${report.year}`;
  const monthName = new Date(Date.UTC(report.year, report.month - 1, 1))
    .toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return `TradeForge monthly review — ${monthName}`;
}
// One shared table model for the on-screen/print report AND the downloaded
// HTML report, so the two can never drift apart (the download previously
// omitted summary rows and whole tables the screen report showed).
function reportTables(report) {
  const stats = report.stats;
  return [
    { title: "Summary", headers: ["Metric", "Value"], rows: [
      ["Trades", String(stats.total)],
      ["Wins / losses / breakeven", `${stats.wins} / ${stats.losses} / ${stats.breakeven}`],
      ["Win rate", stats.winRate === null ? "—" : `${fmtNum(stats.winRate, 1)}%`],
      ["Net P&L (USD)", stats.total ? signed(stats.net) : "—"],
      ["Profit factor", stats.profitFactor === null ? "—" : stats.profitFactor === Infinity ? "∞" : fmtNum(stats.profitFactor, 2)],
      ["Expectancy / trade", stats.expectancy === null ? "—" : signed(stats.expectancy)],
      ["Average R", stats.avgR === null ? "—" : `${stats.avgR >= 0 ? "+" : ""}${fmtNum(stats.avgR, 2)}R (${stats.rSampleSize} with stop)`],
      ["Recorded costs", fmtMoney(stats.totalCosts)],
      ["Best trade", report.best ? `${report.best.date} ${report.best.symbol} ${signed(report.best.pnl)}` : "—"],
      ["Worst trade", report.worst ? `${report.worst.date} ${report.worst.symbol} ${signed(report.worst.pnl)}` : "—"],
      ["Planned vs actual R", report.r.plannedSample
        ? `${fmtNum(report.r.plannedAvgR, 2)}R planned vs ${report.r.actualAvgR >= 0 ? "+" : ""}${fmtNum(report.r.actualAvgR, 2)}R actual (${report.r.plannedSample} trades)`
        : "— (needs stop + target)"],
      ["Average MAE / MFE", `${report.r.maeSample ? fmtMoney(report.r.avgMae) : "—"} / ${report.r.mfeSample ? fmtMoney(report.r.avgMfe) : "—"}`],
    ] },
    { title: "Daily totals", headers: ["Date", "Trades", "Wins", "Net P&L"],
      rows: report.daily.map((day) => [day.date, String(day.count), String(day.wins), signed(day.net)]) },
    { title: "Emotion performance", headers: ["Emotion", "Trades", "Win rate", "Net P&L"],
      rows: report.byEmotion.map((item) => [item.key, String(item.count),
        `${fmtNum((item.wins / item.count) * 100, 1)}%`, signed(item.net)]) },
    { title: "Setup performance", headers: ["Setup", "Trades", "Win rate", "Net P&L"],
      rows: report.bySetup.map((item) => [item.key, String(item.count),
        `${fmtNum((item.wins / item.count) * 100, 1)}%`, signed(item.net)]) },
    { title: "Most frequent mistakes", headers: ["Mistake", "Count"],
      rows: report.mistakes.map((item) => [item.key, String(item.count)]) },
    { title: "Actual R distribution", headers: ["Actual R", "Trades"],
      rows: report.r.buckets.map((bucket) => [bucket.label, String(bucket.count)]) },
  ];
}
function generateReport() {
  const { kind, year, month } = reportPeriod();
  const report = periodReport(trades, kind, year, month);
  currentReport = report;
  const output = $("report-output");
  const doc = document.createElement("article");
  doc.className = "report-doc";
  const heading = document.createElement("h2");
  heading.textContent = reportTitle(report);
  const sub = document.createElement("p");
  sub.textContent = `Account profile: ${activeProfile.name} · Generated ${todayStr()} · Local data only. This report describes recorded trades; it is not financial advice.`;
  doc.append(heading, sub);
  const addTable = ({ title, headers, rows }) => {
    const h = document.createElement("h3");
    h.textContent = title;
    doc.appendChild(h);
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.textContent = "No data recorded for this period.";
      doc.appendChild(empty);
      return;
    }
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const header of headers) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = header;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const tr = document.createElement("tr");
      row.forEach((cell, index) => {
        const td = document.createElement("td");
        td.textContent = cell;
        if (index > 0) td.className = "num";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    doc.appendChild(table);
  };
  for (const table of reportTables(report)) addTable(table);
  const footer = document.createElement("p");
  footer.textContent = "© A.R.J";
  doc.appendChild(footer);
  output.replaceChildren(doc);
  return report;
}
const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function downloadReport() {
  const report = generateReport();
  const tables = reportTables(report).map(({ title, headers, rows }) =>
    `<h2>${escapeHtml(title)}</h2>` + (rows.length
      ? `<table><tr>${headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join("")}</tr>` +
        rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("") +
        `</table>`
      : `<p>No data recorded for this period.</p>`)).join("");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<title>${escapeHtml(reportTitle(report))}</title>` +
    `<style>body{font-family:system-ui,sans-serif;margin:32px;color:#16161c}table{border-collapse:collapse;margin:8px 0 20px}th,td{border-bottom:1px solid #ccc;padding:6px 10px;text-align:left}</style></head><body>` +
    `<h1>${escapeHtml(reportTitle(report))}</h1>` +
    `<p>Account profile: ${escapeHtml(activeProfile.name)} · Generated ${escapeHtml(todayStr())} · Local data only. This report describes recorded trades; it is not financial advice.</p>` +
    tables +
    `<p>© A.R.J</p></body></html>`;
  const suffix = report.kind === "year" ? String(report.year)
    : `${report.year}-${String(report.month).padStart(2, "0")}`;
  download(`tradeforge-report-${suffix}.html`, html, "text/html;charset=utf-8");
  toast("Report downloaded. Open it in a browser to print or save as PDF.");
}
function printReport() {
  generateReport();
  let printingStarted = false;
  const onBeforePrint = () => { printingStarted = true; };
  window.addEventListener("beforeprint", onBeforePrint, { once: true });
  try {
    window.print();
  } catch {
    window.removeEventListener("beforeprint", onBeforePrint);
    toast("Printing is not available in this app shell. Download the HTML report instead.", "error");
    return;
  }
  setTimeout(() => {
    window.removeEventListener("beforeprint", onBeforePrint);
    if (printingStarted) toast("Print dialog opened. Choose Save as PDF there if you want a PDF file.");
    else toast("The print dialog did not open in this app shell. Download the HTML report instead.", "error");
  }, 600);
}

/* Settings modal with Back/Close, focus trap, and focus return. */
function focusableInModal() {
  return [...settingsModal.querySelectorAll("button, input, select, [tabindex]:not([tabindex='-1'])")]
    .filter((element) => !element.disabled && !element.hidden && element.offsetParent !== null);
}
function updateStorageInfo() {
  let bytes = 0;
  for (const key of ["tradeforge.workspace.v2", "tradeforge.trades", "tradeforge.settings", "tradeforge.entitlement"]) {
    bytes += (safeGet(key).value || "").length * 2;
  }
  const kb = bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : "0 KB";
  const totalTrades = workspace.profiles.reduce((sum, profile) => sum + profile.trades.length, 0);
  const totalImages = workspace.profiles.reduce((sum, profile) =>
    sum + profile.trades.reduce((inner, trade) => inner + (trade.attachments?.length || 0), 0), 0);
  $("storage-info").textContent =
    `${totalTrades} trade${totalTrades === 1 ? "" : "s"} and ${totalImages} chart image${totalImages === 1 ? "" : "s"} across ${workspace.profiles.length} profile${workspace.profiles.length === 1 ? "" : "s"} stored locally (about ${kb}). Export a JSON backup regularly; clearing site or app data removes local records.`;
}
function openSettings() {
  clearTimeout(settingsCloseTimer);
  settingsModal.classList.remove("closing");
  lastFocusedElement = document.activeElement;
  settingsOriginalTheme = settings.theme;
  updateStorageInfo();
  refreshPreservedBackupButton();
  renderProfileBar();
  $("s-balance").value = settings.balance;
  $("s-risklimit").value = settings.riskLimit;
  $("s-theme").value = settings.theme;
  settingsSnapshot = JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]);
  settingsModal.hidden = false;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => {
    settingsModal.classList.add("open");
    $("settings-back").focus();
  });
}
function closeSettings(force = false) {
  if (settingsModal.classList.contains("closing")) return;
  const current = JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]);
  if (!force && !settingsModal.hidden && current !== settingsSnapshot && !confirm("You have unsaved settings changes. Go back and discard them?")) return;
  if (!force && settingsOriginalTheme && settings.theme !== settingsOriginalTheme) {
    // Theme preview is not a save: discarding settings restores the theme.
    applyTheme(settingsOriginalTheme);
  }
  settingsOriginalTheme = null;
  settingsModal.classList.remove("open");
  document.body.classList.remove("modal-open");
  if (lastFocusedElement?.focus) lastFocusedElement.focus();
  // Fade/slide out instead of vanishing; instant under reduced motion.
  clearTimeout(settingsCloseTimer);
  if (prefersReducedMotion()) {
    settingsModal.hidden = true;
    settingsModal.classList.remove("closing");
    return;
  }
  settingsModal.classList.add("closing");
  settingsCloseTimer = setTimeout(() => {
    settingsModal.hidden = true;
    settingsModal.classList.remove("closing");
  }, 210);
}
function saveSettings() {
  const balance = Number($("s-balance").value);
  const riskLimit = Number($("s-risklimit").value);
  if (!(balance > 0) || balance > 1e12) return toast("Account balance must be greater than zero and no more than 1,000,000,000,000.", "error");
  if (!(riskLimit >= 0.01) || riskLimit > Core.MAX_RISK_PCT) {
    return toast(`Risk limit must be greater than 0% and no more than ${Core.MAX_RISK_PCT}%.`, "error");
  }
  const previousSettings = snapshotState();
  settings = normalizeSettings({ balance, riskLimit, theme: $("s-theme").value });
  applyTheme(settings.theme);
  if (!commitState(previousSettings, null, "Settings were not saved because storage is full or blocked.")) {
    applyTheme(settings.theme);
    return;
  }
  closeSettings(true);
  $("r-risk").value = settings.riskLimit;
  renderProfileBar();
  renderAll();
  updateLiveCalc();
  updateRiskGate();
  toast("Settings saved ⚙️");
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.download = filename;
  anchor.href = url;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/* Preserved unreadable-data copies: when stored data cannot be parsed or
   contains invalid rows, the original bytes are kept under a separate key
   (see loadState). They must be downloadable from the UI, not stranded in
   local storage where only developer tools could reach them. */
const PRESERVED_BACKUP_KEYS = [
  "tradeforge.workspace.corrupt-backup",
  "tradeforge.workspace.pre-repair-backup",
  "tradeforge.trades.corrupt-backup",
  "tradeforge.trades.pre-repair-backup",
  "tradeforge.settings.corrupt-backup",
];
function preservedBackupRaw() {
  // Newest preserved copy wins: timestamped keys sort after their base key.
  let best = null;
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !PRESERVED_BACKUP_KEYS.some((base) => key === base || key.startsWith(`${base}.`))) continue;
      if (key.endsWith(".meta")) continue;
      let stamp = Number(key.split(".").pop()) || 0;
      if (!stamp) { try { stamp = JSON.parse(safeGet(`${key}.meta`).value || "{}").createdAt || 0; } catch { stamp = 0; } }
      if (!best || stamp >= best.stamp) {
        const raw = safeGet(key).value;
        if (raw) best = { key, raw, stamp };
      }
    }
  } catch { /* storage blocked */ }
  return best;
}
function refreshPreservedBackupButton() {
  const button = $("download-preserved-backup");
  if (button) button.hidden = !preservedBackupRaw();
}
function downloadPreservedBackup() {
  const found = preservedBackupRaw();
  if (!found) return toast("No preserved unreadable-data copy is stored on this device.", "error");
  let extension = "txt";
  let type = "text/plain;charset=utf-8";
  try { JSON.parse(found.raw); extension = "json"; type = "application/json"; } catch { /* keep raw text */ }
  download(`tradeforge-preserved-unreadable-data-${todayStr()}.${extension}`, found.raw, type);
  toast("Preserved copy downloaded. Keep it safe; it may be repairable by hand.");
}

/* Multi-tab safety: another tab of this app saving trades or settings must
   not be silently clobbered by this tab's stale in-memory copy. Reload the
   saved state (form drafts in this tab are left untouched) and re-render. */
let storageSyncTimer = 0;
window.addEventListener("storage", (event) => {
  // event.key is null when another tab clears all storage (delete-all);
  // that must sync too, or this stale tab would resurrect everything on
  // its next save. The commit guard in persist() covers the race window
  // before this debounced sync runs.
  if (event.key !== null &&
      !["tradeforge.workspace.v2", "tradeforge.trades", "tradeforge.settings", "tradeforge.entitlement"].includes(event.key)) return;
  if (event.key === "tradeforge.workspace.v2" && event.newValue === lastKnownRaw.workspace) return;
  if (event.key === "tradeforge.trades" && event.newValue === lastKnownRaw.trades) return;
  if (event.key === "tradeforge.settings" && event.newValue === lastKnownRaw.settings) return;
  clearTimeout(storageSyncTimer);
  storageSyncTimer = setTimeout(() => {
    syncFromStorage();
    toast("Updated in another tab — showing the latest saved data. Unsaved form drafts here were kept.");
  }, 120);
});

function backupPayload() {
  syncWorkspaceRefs();
  return {
    app: "TradeForge", version: 4, exportedAt: new Date().toISOString(),
    workspace: JSON.parse(JSON.stringify(workspace)),
    settings, trades,
  };
}
function exportJSON() {
  download(`tradeforge-backup-${todayStr()}.json`, JSON.stringify(backupPayload()), "application/json");
  toast(`Backup exported with all ${workspace.profiles.length} account profile(s) — keep this file somewhere safe 📁`);
}
async function exportEncrypted() {
  const password = $("backup-password").value;
  const confirmPassword = $("backup-password-confirm").value;
  if (password.length < 8) return toast("Use a backup password of at least 8 characters.", "error");
  if (password !== confirmPassword) return toast("Backup passwords do not match. Nothing was exported.", "error");
  const button = $("export-encrypted");
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  try {
    const encrypted = await encryptBackupText(JSON.stringify(backupPayload()), password);
    download(`tradeforge-backup-${todayStr()}.tfbackup`, encrypted, "application/json");
    toast("Encrypted backup exported. Keep the password separately; it cannot be recovered.");
  } catch (error) {
    toast(`Encrypted export failed: ${error.message || "encryption unavailable"}`, "error");
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}
function exportCSV() {
  download(`tradeforge-trades-${todayStr()}.csv`, `\uFEFF${tradesToCsv(trades)}`, "text/csv;charset=utf-8");
  toast(`CSV exported for ${activeProfile.name} with spreadsheet-formula protection. Chart images are in JSON backups, not CSV. 📤`);
}
async function importFile(file) {
  if (file.size > 25 * 1024 * 1024) return toast("Import file is larger than 25 MB.", "error");
  const importButton = $("import-json");
  importButton.classList.add("is-busy");
  importButton.disabled = true;
  importButton.setAttribute("aria-busy", "true");
  try {
    let text = await file.text();
    let trimmed = text.trim();
    // Encrypted backups decrypt first, then follow the exact same
    // validation and confirmation path as a plain JSON backup.
    if (trimmed.startsWith("{")) {
      let probe = null;
      try { probe = JSON.parse(text); } catch { probe = null; }
      if (probe?.encrypted === true) {
        text = await decryptBackupText(text, $("backup-password").value);
        trimmed = text.trim();
      }
    }
    let result;
    let importedSettings = null;
    let importedWorkspace = null;
    let mode;
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const data = JSON.parse(text);
      if (!Array.isArray(data) && data?.app && data.app !== "TradeForge") {
        throw new Error("This JSON file is not a TradeForge backup.");
      }
      if (!Array.isArray(data) && data?.workspace) {
        const normalized = normalizeWorkspace(data.workspace, { requireConversionRate: true });
        if (!normalized.workspace) throw new Error(normalized.error || "Backup account profiles are unreadable.");
        if (normalized.oversized) {
          throw new Error("Backup exceeds a supported limit (profiles, trades per profile, or checklist days). Nothing was imported.");
        }
        importedWorkspace = normalized.workspace;
        result = {
          trades: importedWorkspace.profiles.flatMap((profile) => profile.trades),
          rejected: Array.from({ length: normalized.rejected }, () => ({ error: "invalid record" })),
          duplicates: 0,
        };
        mode = "workspace";
      } else {
        const incoming = Array.isArray(data) ? data : data?.trades;
        if (!Array.isArray(incoming)) throw new Error("JSON backup does not contain a trades array.");
        importedSettings = !Array.isArray(data) && data?.settings ? normalizeSettings(data.settings) : null;
        result = normalizeTrades(incoming, { settings: importedSettings || settings, snapshotBalance: false, dedupeFingerprints: false, requireConversionRate: true });
        mode = "backup";
      }
    } else {
      result = parseCsvTrades(text, {
        settings,
        snapshotBalance: false,
        requireConversionRate: true,
        preset: $("import-preset").value,
        defaultMarket: $("import-market").value,
        existingIds: trades.map((trade) => trade.id),
        existingFingerprints: trades.map(tradeFingerprint),
      });
      if (trades.length + result.trades.length > Core.MAX_IMPORT_TRADES) {
        throw new Error(`Import would exceed ${Core.MAX_IMPORT_TRADES} trades in ${activeProfile.name}. Nothing was imported; no trades were deleted to make room.`);
      }
      mode = "csv";
    }
    if (!result.trades.length && mode === "csv") {
      throw new Error(result.rejected[0]?.error || "No valid trades were found.");
    }
    if (!result.trades.length && mode !== "csv" && result.rejected.length) {
      throw new Error(result.rejected[0]?.error || "No valid trades were found.");
    }
    const skipped = result.rejected.length + result.duplicates;
    const detail = (skipped ? ` ${skipped} invalid or duplicate record(s) will be skipped.` : "") +
      (isTradeDraftDirty()
        ? mode === "csv"
          ? " Your unsaved trade draft is kept exactly as typed."
          : " Your unsaved trade draft will be discarded."
        : "");
    const question = mode === "workspace"
      ? `Replace ALL ${workspace.profiles.length} current account profile(s) with ${importedWorkspace.profiles.length} imported profile(s) (${result.trades.length} trades total)? Other data on this device is not kept.${detail}`
      : mode === "backup"
        ? `Replace only the active profile "${activeProfile.name}" journal${importedSettings ? " and its settings" : ""} with ${result.trades.length} imported trades? Your other profiles stay untouched.${detail}`
        : `Append ${result.trades.length} imported trades to "${activeProfile.name}" only? Your other profiles stay untouched.${detail}`;
    if (!confirm(question)) return;
    const snapshot = snapshotState();
    if (mode === "workspace") {
      workspace = importedWorkspace;
      bindActiveProfile();
    } else if (mode === "backup") {
      trades = chronological(result.trades).reverse();
      if (importedSettings) settings = importedSettings;
      syncWorkspaceRefs();
    } else {
      trades = chronological([...trades, ...result.trades]).reverse();
      syncWorkspaceRefs();
    }
    applyTheme(settings.theme);
    const wasRepairBlocked = loadRepairBlocked;
    loadRepairBlocked = false;
    if (!commitState(snapshot, null,
      "Import was not saved because storage is full or blocked. Your previous data is unchanged.")) {
      loadRepairBlocked = wasRepairBlocked;
      applyTheme(settings.theme);
      renderProfileBar(); renderEmotionOptions(); renderMistakeChips(); renderChecklist();
      renderAll();
      return;
    }
    // A CSV import APPENDS to the active journal, so the unsaved draft
    // (including an in-progress edit and its attachments) must survive it
    // untouched. Only replace-style imports reset the editor, and their
    // confirmation above says the draft will be discarded.
    if (mode !== "csv") {
      editingId = null;
      clearTradeDraft();
      pendingAttachments = []; renderAttachmentPreview();
      checklistNoteDirty = false;
      $("trade-submit").textContent = "⚡ Log Trade"; $("trade-cancel-edit").hidden = true;
    }
    lastDeleted = null;
    equityNavIndex = -1;
    currentReport = null;
    $("report-output").replaceChildren();
    if (mode !== "csv") {
      $("s-balance").value = settings.balance; $("s-risklimit").value = settings.riskLimit; $("s-theme").value = settings.theme;
      settingsOriginalTheme = settings.theme;
      settingsSnapshot = JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]);
    }
    updateStorageInfo(); refreshPreservedBackupButton();
    journalLimit = JOURNAL_PAGE;
    renderProfileBar(); renderEmotionOptions(); renderMistakeChips(); renderChecklist();
    renderAll();
    updateLiveCalc();
    updateRiskGate();
    toast(mode === "workspace"
      ? `${importedWorkspace.profiles.length} profile(s) with ${result.trades.length} trades imported ✓${skipped ? ` ${skipped} skipped.` : ""}`
      : `${result.trades.length} trades imported into ${activeProfile.name} ✓${skipped ? ` ${skipped} skipped.` : ""}`);
  } catch (error) {
    toast(`Import failed: ${error.message || "invalid file"}`, "error");
  } finally {
    importButton.classList.remove("is-busy");
    importButton.disabled = false;
    importButton.removeAttribute("aria-busy");
  }
}

/* Share card */
function shareWeekly() {
  const weekTrades = tradesThisWeek(trades);
  const stats = computeStats(weekTrades);
  const width = 900, height = 500;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const x = canvas.getContext("2d");
  const font = (weight, size) => `${weight} ${size}px 'Segoe UI', system-ui, sans-serif`;
  x.fillStyle = "#0A0A0C"; x.fillRect(0, 0, width, height);
  const vignette = x.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, 540);
  vignette.addColorStop(0, "rgba(229,9,20,.16)");
  vignette.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = vignette; x.fillRect(0, 0, width, height);
  const frame = x.createLinearGradient(0, 0, width, height);
  frame.addColorStop(0, "#FFD75E"); frame.addColorStop(1, "#C9962C");
  x.strokeStyle = frame; x.lineWidth = 4; x.strokeRect(24, 24, width - 48, height - 48);
  x.textAlign = "left"; x.font = font(700, 44); x.fillStyle = "#F5F5F7";
  x.fillText("⚡ Trade", 56, 96);
  x.fillStyle = "#E50914";
  x.fillText("Forge", 56 + x.measureText("⚡ Trade").width, 96);
  x.fillStyle = "#9A9AA8"; x.font = font(700, 16);
  x.fillText("W E E K L Y   D I S C I P L I N E   R E P O R T", 56, 132);
  const items = [
    { value: stats.total, label: "TRADES THIS WEEK", gold: false },
    { value: stats.winRate === null ? "—" : `${fmtNum(stats.winRate, 0)}%`, label: "WIN RATE", gold: false },
    { value: stats.total ? signed(stats.net) : "—", label: "NET P&L", gold: true },
  ];
  const boxWidth = (width - 112) / 3;
  items.forEach((item, index) => {
    const left = 56 + index * boxWidth;
    if (item.gold) {
      const gradient = x.createLinearGradient(left, 210, left + 200, 210);
      gradient.addColorStop(0, "#FFD75E"); gradient.addColorStop(1, "#C9962C");
      x.fillStyle = gradient;
    } else x.fillStyle = "#F5F5F7";
    let shareSize = String(item.value).length > 8 ? 54 : 76;
    x.font = font(800, shareSize);
    while (shareSize > 20 && x.measureText(String(item.value)).width > boxWidth - 16) { shareSize -= 4; x.font = font(800, shareSize); }
    x.fillText(String(item.value), left, 300);
    x.fillStyle = "#9A9AA8"; x.font = font(700, 15);
    x.fillText(item.label, left, 340);
  });
  x.fillStyle = "#9A9AA8"; x.font = font(600, 16);
  x.fillText("github.com/ARJ-CODEX/tradeforge", 56, height - 70);
  x.fillStyle = "#D4AF37"; x.font = font(700, 16);
  x.fillText("FORGE · TradeForge", 56, height - 44);
  canvas.toBlob((blob) => {
    if (!blob) return toast("Could not create the share card.", "error");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.download = "tradeforge-week.png";
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("Weekly share card downloaded 📸");
  }, "image/png");
}


/* Pro & Support: entitlement state, feature catalog, license activation.
   Free includes every released feature; planned Pro features stay locked
   until they are released AND an issuer-verified entitlement grants them.
   No checkout, sponsor link, crypto wallet, or license issuer is
   configured in this build, so activation honestly reports that state
   instead of pretending a typed key is a purchase. The raw key is never
   stored or sent anywhere. */
function renderPro() {
  const isPro = entitlement.tier === "pro" && entitlement.status === "active";
  $("pro-plan-badge").textContent = isPro ? "Pro" : "Free";
  $("pro-plan-badge").classList.toggle("is-pro", isPro);
  $("pro-plan-summary").textContent = isPro
    ? "TradeForge Pro is active on this device."
    : entitlement.status === "expired"
      ? "Your Pro entitlement on this device has expired. Every free feature keeps working; your journal data is unchanged."
      : "You are on the free plan. Every feature that exists in TradeForge today is included in Free — nothing you use now is locked or time-limited.";
  $("pro-entitlement-detail").textContent = isPro
    ? `Activated ${entitlement.activatedAt || "on this device"}${entitlement.expiresAt ? ` · expires ${entitlement.expiresAt}` : ""}. Activation is stored only on this device and is not part of journal backups.`
    : "No license activation is stored on this device.";
  $("license-remove").hidden = entitlement.tier !== "pro";

  const renderList = (elementId, tier) => {
    const fragment = document.createDocumentFragment();
    for (const feature of FEATURE_CATALOG.filter((item) => item.tier === tier)) {
      const item = document.createElement("li");
      item.className = "pro-feature-item";
      const name = document.createElement("span");
      name.textContent = feature.name;
      const badge = document.createElement("span");
      const available = hasFeature(feature.id, entitlement);
      badge.className = `pro-feature-badge${available ? " included" : " planned"}`;
      badge.textContent = tier === "free" ? "Included" : available ? "Active" : "Planned";
      item.append(name, badge);
      fragment.appendChild(item);
    }
    $(elementId).replaceChildren(fragment);
  };
  renderList("pro-free-list", "free");
  renderList("pro-planned-list", "pro");
  if (!FEATURE_CATALOG.some((item) => item.tier === "pro")) {
    const item = document.createElement("li");
    item.className = "pro-feature-item";
    const name = document.createElement("span");
    name.textContent = "No paid features right now — reports, profiles, encrypted backups, import layouts, custom tags, chart attachments, heatmap, MAE/MFE, and daily checklist are included free.";
    const badge = document.createElement("span");
    badge.className = "pro-feature-badge included";
    badge.textContent = "Included";
    item.append(name, badge);
    $("pro-planned-list").replaceChildren(item);
  }
}
function setLicenseStatus(message, kind = "") {
  const status = $("license-status");
  status.dataset.kind = "";
  status.textContent = message;
  // Restart the entrance animation so repeated results still animate.
  void status.offsetWidth;
  status.dataset.kind = kind;
}
function submitLicense(event) {
  event.preventDefault();
  const parsed = parseLicenseKey($("license-key").value);
  if (!parsed.valid) {
    setLicenseStatus(parsed.error, "error");
    $("license-key").focus();
    return;
  }
  // Format is valid. Granting Pro additionally requires verifying the
  // issuer signature; until A.R.J configures an issuer, activation is
  // closed and nothing is stored.
  if (licenseActivationState(PRO_CONFIG, FEATURE_FLAGS) !== "open") {
    setLicenseStatus(
      "That key is well-formed, but license activation is not open yet: A.R.J has not issued TradeForge license keys, so this key cannot activate Pro and nothing was stored. Keep the key safe and check the project page for activation opening.",
      "info"
    );
    return;
  }
  setLicenseStatus("Activation could not be completed on this device. Nothing was stored.", "error");
}
function removeEntitlement() {
  if (!confirm("Remove the Pro activation stored on this device? Your journal data is not affected.")) return;
  if (!safeRemove("tradeforge.entitlement") && safeGet("tradeforge.entitlement").value) {
    setLicenseStatus("Activation could not be removed because storage is blocked. It is still stored on this device.", "error");
    return;
  }
  entitlement = { ...FREE_ENTITLEMENT };
  setLicenseStatus("Activation removed from this device. You are on the free plan.", "info");
  renderPro();
}

/* Events */
const tabButtons = [...document.querySelectorAll(".tab-btn")];
tabButtons.forEach((button, index) => {
  button.addEventListener("click", () => switchView(button.dataset.view));
  button.addEventListener("keydown", (event) => {
    let next = null;
    if (event.key === "ArrowRight") next = tabButtons[(index + 1) % tabButtons.length];
    else if (event.key === "ArrowLeft") next = tabButtons[(index - 1 + tabButtons.length) % tabButtons.length];
    else if (event.key === "Home") next = tabButtons[0];
    else if (event.key === "End") next = tabButtons[tabButtons.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
    switchView(next.dataset.view);
  });
});
document.querySelectorAll("[data-back]").forEach((button) => button.addEventListener("click", goBack));
$("menu-btn").addEventListener("click", () => menuOpen ? closeMenu(true) : openMenu());
$("main-menu").addEventListener("keydown", (event) => {
  // Tab leaves the menu: close it instead of leaving an expanded menu
  // open behind focus elsewhere. Focus moves on naturally.
  if (event.key === "Tab") { closeMenu(false); return; }
  const items = [...$("main-menu").querySelectorAll("button, .arj-links a")];
  const index = items.indexOf(document.activeElement);
  let next = null;
  if (event.key === "ArrowDown") next = items[(index + 1) % items.length];
  else if (event.key === "ArrowUp") next = items[(index - 1 + items.length) % items.length];
  else if (event.key === "Home") next = items[0];
  else if (event.key === "End") next = items[items.length - 1];
  if (next) { event.preventDefault(); next.focus(); }
});
document.querySelectorAll("[data-menu-view]").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.menuView, { focusPanel: true }));
});
$("menu-settings").addEventListener("click", () => { closeMenu(false); openSettings(); });
$("menu-back").addEventListener("click", goBack);
document.addEventListener("click", (event) => {
  if (menuOpen && !event.target.closest(".menu-wrap")) closeMenu(false);
});
function syncViewFromHistory() {
  historyDepth = Number(history.state?.tfDepth) || 0;
  const view = location.hash.replace("#", "") || "dashboard";
  if (!$("chart-lightbox").hidden) {
    if (history.state?.tfLightbox) return; // forward into the lightbox entry
    // Back from the lightbox entry: close it and stay on this view. Only a
    // hash that names a different view (manual edit) continues navigating.
    closeLightbox(true);
    if (view === currentView) return;
  }
  if (VIEWS.includes(view) && view !== currentView) switchView(view, { fromHash: true });
}
window.addEventListener("hashchange", syncViewFromHistory);
window.addEventListener("popstate", syncViewFromHistory);
document.querySelector(".brand")?.addEventListener("click", (event) => {
  // Home is an in-app navigation, not a reload that could drop a draft.
  event.preventDefault();
  switchView("dashboard", { focusPanel: true });
});

$("theme-btn").addEventListener("click", () => {
  const previousSettings = snapshotState();
  settings = { ...settings };
  applyTheme(settings.theme === "light" ? "dark" : "light");
  if (!commitState(previousSettings, null,
    "Theme was not saved because storage is full or blocked.")) {
    applyTheme(settings.theme);
    scheduleRender("dashboard");
    return;
  }
  scheduleRender("dashboard");
  toast(`${settings.theme === "light" ? "Light" : "Dark"} theme enabled.`);
});
$("t-market").addEventListener("change", () => {
  $("t-contract").dataset.touched = "";
  updateMarketDefaults();
  updateLiveCalc();
});
$("t-contract").addEventListener("input", (event) => {
  event.target.dataset.touched = "1";
  updateLiveCalc();
});
document.querySelectorAll("#t-direction .seg-btn").forEach((button) => {
  button.addEventListener("click", () => setDirection(button.dataset.dir));
});
document.querySelectorAll("#r-direction .seg-btn").forEach((button) => {
  button.addEventListener("click", () => setRiskDirection(button.dataset.rdir));
});
["t-symbol", "t-entry", "t-stop", "t-target", "t-exit", "t-size", "t-contract", "t-quote", "t-conversion", "t-fees", "t-spread", "t-slippage", "t-funding", "t-mae", "t-mfe"]
  .forEach((id) => $(id).addEventListener("input", updateLiveCalc));
$("trade-form").addEventListener("submit", submitTrade);
$("risk-form").addEventListener("submit", (event) => { event.preventDefault(); updateRiskGate(); });
$("list-more").addEventListener("click", () => { journalLimit += JOURNAL_PAGE; renderJournal(); });
$("trade-cancel-edit").addEventListener("click", cancelEdit);
["f-market", "f-result"].forEach((id) => $(id).addEventListener("change", () => { journalLimit = JOURNAL_PAGE; scheduleRender("journal"); }));
$("f-symbol").addEventListener("input", debounce(() => { journalLimit = JOURNAL_PAGE; scheduleRender("journal"); }, 90));

["r-risk", "r-max-loss", "r-entry", "r-stop", "r-target", "r-contract", "r-quote", "r-conversion", "r-cost-fees", "r-cost-spread", "r-cost-slippage", "r-cost-funding"]
  .forEach((id) => $(id).addEventListener("input", updateRiskGate));
$("r-contract").addEventListener("input", (event) => { event.target.dataset.touched = "1"; });
$("r-market").addEventListener("change", () => {
  $("r-contract").dataset.touched = "";
  updateRiskMarketDefaults();
  updateRiskGate();
});

$("share-btn").addEventListener("click", shareWeekly);
$("gs-settings").addEventListener("click", openSettings);
$("gs-risk").addEventListener("click", () => switchView("risk", { focusPanel: true }));
$("gs-journal").addEventListener("click", () => switchView("journal", { focusPanel: true }));
document.querySelectorAll("[data-goto]").forEach((button) =>
  button.addEventListener("click", () => switchView(button.dataset.goto, { focusPanel: true })));
$("settings-btn").addEventListener("click", openSettings);
$("settings-close").addEventListener("click", () => closeSettings());
$("settings-back").addEventListener("click", () => closeSettings());
$("settings-cancel").addEventListener("click", () => closeSettings());
$("settings-save").addEventListener("click", saveSettings);
$("s-theme").addEventListener("change", (event) => applyTheme(event.target.value));
settingsModal.addEventListener("click", (event) => {
  if (event.target === settingsModal) closeSettings();
});
settingsModal.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { event.preventDefault(); closeSettings(); return; }
  if (event.key !== "Tab") return;
  const focusable = focusableInModal();
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

$("profile-select").addEventListener("change", (event) => switchProfile(event.target.value));
$("profile-create").addEventListener("click", createProfile);
$("profile-rename").addEventListener("click", renameProfile);
$("profile-delete").addEventListener("click", deleteProfile);
$("add-emotion-tag").addEventListener("click", () => addCustomTag("emotion"));
$("add-mistake-tag").addEventListener("click", () => addCustomTag("mistake"));
$("custom-emotion").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addCustomTag("emotion"); } });
$("custom-mistake").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addCustomTag("mistake"); } });
$("t-attachments").addEventListener("change", (event) => {
  handleAttachmentFiles(event.target.files || []);
  event.target.value = "";
});
$("checklist-add").addEventListener("click", addChecklistItem);
$("checklist-new").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addChecklistItem(); } });
$("checklist-save-note").addEventListener("click", saveChecklistNote);
$("checklist-note").addEventListener("input", () => { checklistNoteDirty = true; });
$("checklist-date").addEventListener("change", (event) => {
  if (checklistNoteDirty && !confirm("You have an unsaved day note. Change date and discard it?")) {
    event.target.value = event.target.dataset.current || todayStr();
    return;
  }
  checklistNoteDirty = false;
  event.target.dataset.current = event.target.value;
  renderChecklist();
});
$("heatmap-prev").addEventListener("click", () => {
  if (heatmapCursor.year <= 1970 && heatmapCursor.month <= 1) return;
  heatmapCursor.month -= 1;
  if (heatmapCursor.month < 1) { heatmapCursor.month = 12; heatmapCursor.year -= 1; }
  renderHeatmap();
});
$("heatmap-next").addEventListener("click", () => {
  if (heatmapCursor.year >= 2100 && heatmapCursor.month >= 12) return;
  heatmapCursor.month += 1;
  if (heatmapCursor.month > 12) { heatmapCursor.month = 1; heatmapCursor.year += 1; }
  renderHeatmap();
});
$("report-generate").addEventListener("click", () => {
  const report = generateReport();
  toast(`Report generated for ${activeProfile.name}: ${report.stats.total} trade(s) in this period.`);
});
$("report-print").addEventListener("click", printReport);
$("report-download").addEventListener("click", downloadReport);
["report-month", "report-year"].forEach((id) => $(id).addEventListener("change", () => { currentReport = null; }));
$("report-kind").addEventListener("change", (event) => {
  const yearly = event.target.value === "year";
  $("report-month").disabled = yearly;
  $("report-year").disabled = !yearly;
  currentReport = null;
});
$("export-encrypted").addEventListener("click", exportEncrypted);
$("license-form").addEventListener("submit", submitLicense);
$("license-remove").addEventListener("click", removeEntitlement);
$("license-key").addEventListener("input", () => setLicenseStatus(""));
$("export-json").addEventListener("click", exportJSON);
$("import-json").addEventListener("click", () => $("import-file").click());
$("export-csv").addEventListener("click", exportCSV);
$("download-preserved-backup").addEventListener("click", downloadPreservedBackup);
$("import-file").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) importFile(file);
  event.target.value = "";
});

$("chart-lightbox-close").addEventListener("click", () => closeLightbox());
$("chart-lightbox-prev").addEventListener("click", () => stepLightbox(-1));
$("chart-lightbox-next").addEventListener("click", () => stepLightbox(1));
$("chart-lightbox").addEventListener("click", (event) => {
  if (event.target === $("chart-lightbox")) closeLightbox();
});
$("chart-lightbox").addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") { event.preventDefault(); stepLightbox(1); }
  else if (event.key === "ArrowLeft") { event.preventDefault(); stepLightbox(-1); }
  else if (event.key === "Tab") {
    const focusable = [...$("chart-lightbox").querySelectorAll("button:not([disabled])")];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!$("chart-lightbox").hidden) { event.preventDefault(); closeLightbox(); return; }
    if (!settingsModal.hidden) return; // modal handler owns Escape
    if (menuOpen) { event.preventDefault(); closeMenu(true); return; }
    if (editingId) { event.preventDefault(); cancelEdit(); return; }
  }
  if (!$("chart-lightbox").hidden) return;
  if ((!settingsModal.hidden && !settingsModal.classList.contains("closing")) || event.metaKey || event.ctrlKey || event.altKey) return;
  // Number shortcuts never act behind the guide dialog or an open menu.
  if (menuOpen || event.repeat || document.querySelector(".arj-guide-backdrop")) return;
  const target = event.target;
  if (target.matches?.("input, select, textarea, [contenteditable='true']")) return;
  const index = ["1", "2", "3", "4", "5", "6"].indexOf(event.key);
  if (index >= 0) switchView(VIEWS[index]);
});
$("equity-canvas").addEventListener("keydown", (event) => {
  if (!equityPlotted.length) return;
  // Before any navigation aria-valuenow reports the last point, so keys
  // must start from there too (Right previously jumped to point 1).
  const current = equityNavIndex < 0 ? equityPlotted.length - 1 : equityNavIndex;
  let next = current;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(equityPlotted.length - 1, current + 1);
  else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, current - 1);
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = equityPlotted.length - 1;
  else if (event.key === "PageDown") next = Math.min(equityPlotted.length - 1, current + 10);
  else if (event.key === "PageUp") next = Math.max(0, current - 10);
  else return;
  event.preventDefault();
  equityNavIndex = next;
  drawEquity();
});
window.addEventListener("resize", debounce(() => {
  if (currentView === "dashboard") scheduleRender("dashboard");
}, 120));

function hasUnsavedWork() {
  if (!settingsModal.hidden && !settingsModal.classList.contains("closing")) {
    const current = JSON.stringify([$("s-balance").value, $("s-risklimit").value, $("s-theme").value]);
    if (current !== settingsSnapshot) return true;
  }
  if (attachmentProcessing > 0 || checklistNoteDirty) return true;
  // Same full draft check as the profile guard: a direction/market/date/
  // contract-only draft previously closed/reloaded with no warning.
  if (isTradeDraftDirty()) return true;
  return $("custom-emotion").value.trim() !== "" ||
    $("custom-mistake").value.trim() !== "" ||
    $("checklist-new").value.trim() !== "" ||
    $("profile-name").value.trim() !== activeProfile.name;
}
window.addEventListener("beforeunload", (event) => {
  if (!hasUnsavedWork()) return;
  event.preventDefault();
  event.returnValue = "";
});
window.addEventListener("pagehide", () => {
  clearTimeout(toastTimer);
  clearTimeout(menuCloseTimer);
  clearTimeout(settingsCloseTimer);
  cancelAnimationFrame(renderFrame);
  cancelAnimationFrame(tiltFrame);
  renderFrame = 0;
  tiltFrame = 0;
});
function renderAll() {
  // Mark every view dirty but render only the visible one now; hidden
  // views render on entry (switchView schedules them). Rebuilding hidden
  // analytics tables, journal DOM, and canvases on every change was the
  // main source of jank with large journals.
  for (const view of VIEWS) dirtyViews.add(view);
  $("share-btn").hidden = trades.length === 0;
  refreshSetupList();
  scheduleRender(currentView);
}
function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!(location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) return;
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("sw.js");
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            toast("A TradeForge update is ready. Reload to use it.", "success", {
              label: "Reload",
              run: () => location.reload(),
            });
          }
        });
      });
    } catch {
      // Offline support is progressive enhancement; the journal still works.
    }
  });
}
function init() {
  loadState();
  applyTheme(settings.theme);
  $("t-date").value = todayStr();
  $("checklist-date").value = todayStr();
  $("checklist-date").dataset.current = todayStr();
  const now = new Date();
  heatmapCursor = { year: now.getFullYear(), month: now.getMonth() + 1 };
  $("report-month").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  $("report-year").value = now.getFullYear();
  $("report-year").disabled = true;
  renderProfileBar();
  renderEmotionOptions();
  renderChecklist();
  $("t-market").value = "crypto";
  updateMarketDefaults();
  renderMistakeChips();
  $("r-market").value = "crypto";
  updateRiskMarketDefaults();
  $("r-risk").value = settings.riskLimit;
  setDirection("long");
  setRiskDirection("long");
  renderAll();
  renderPro();
  updateLiveCalc();
  updateRiskGate();
  const initialView = location.hash.replace("#", "");
  historyDepth = 0;
  history.replaceState(
    { view: VIEWS.includes(initialView) ? initialView : "dashboard", tfDepth: 0 },
    "", location.hash || `${location.pathname}${location.search}`);
  switchView(VIEWS.includes(initialView) ? initialView : "dashboard", { fromHash: true });
  registerServiceWorker();
}
init();

/* ---- Back law (2026-12-17), A.R.J ----
   Internal Back is immediate unless unsaved data or a running operation
   would be lost. Back on the root screen (Android) and closing the desktop
   window ask Stay/Exit first. The Android shell calls __arjBack(); the
   desktop shell calls __arjRequestExit() and closes only if it resolves
   true. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var NAME = "TradeForge", RED_DOMINANT = false;
  var open = false, settle = null, backdropEl = null, lastFocus = null;

  function warning() { try { return (hasUnsavedWork() ? "You have unsaved changes that will be lost if you exit." : null) || null; } catch (e) { return null; } }
  function flush() { try {  } catch (e) { /* best effort before exit */ } }
  function closeDialog(result) {
    if (!open) return;
    open = false;
    if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    var s = settle; settle = null;
    if (s) s(result);
  }
  function exitNow() {
    flush();
    closeDialog(true);
    try {
      if (window.ArjNative && window.ArjNative.exitApp) { window.ArjNative.exitApp(); return; }
      var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (cap && cap.exitApp) { cap.exitApp(); return; }
    } catch (e) { /* desktop shell closes via the resolved promise */ }
  }
  function showDialog(title, body, stayLabel, exitLabel, onExit) {
    if (open) return Promise.resolve(false);
    open = true;
    lastFocus = document.activeElement;
    return new Promise(function (resolve) {
      settle = resolve;
      var gold = "#f5c542", red = "#e8102e";
      backdropEl = document.createElement("div");
      backdropEl.setAttribute("role", "alertdialog");
      backdropEl.setAttribute("aria-modal", "true");
      backdropEl.setAttribute("aria-label", title);
      backdropEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;" +
        "align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "background:rgba(0,0,0,.72)";
      var panel = document.createElement("div");
      panel.style.cssText = "max-width:420px;width:100%;box-sizing:border-box;border-radius:18px;" +
        "padding:24px;color:#fff;font:inherit;border:1px solid " + gold + ";" +
        "box-shadow:0 24px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.25);" +
        "background:" + (RED_DOMINANT
          ? "linear-gradient(150deg,#5c0a12 0%,#a30d20 34%,#160507 72%,#0b0b0f 100%)"
          : "linear-gradient(150deg,#26262e 0%,#0b0b0f 55%,#1a0508 100%)");
      var h = document.createElement("h2");
      h.textContent = title;
      h.style.cssText = "margin:0 0 10px;font-size:1.35rem;line-height:1.25;color:" + gold;
      var p = document.createElement("p");
      p.textContent = body;
      p.style.cssText = "margin:0 0 20px;line-height:1.55;font-size:1rem";
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end";
      function button(label, primary) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.style.cssText = "min-height:48px;padding:12px 26px;border-radius:999px;cursor:pointer;" +
          "font:inherit;font-weight:700;font-size:1rem;" +
          (primary
            ? "border:1px solid " + gold + ";color:#fff;background:linear-gradient(180deg,#ff3350," + red + " 55%,#8f0a1d);box-shadow:0 8px 22px rgba(232,16,46,.45),inset 0 1px 0 rgba(255,255,255,.5)"
            : "border:1px solid " + gold + ";color:" + gold + ";background:linear-gradient(180deg,#2c2c34,#0b0b0f);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)");
        return b;
      }
      var stay = button(stayLabel, false), exit = button(exitLabel, true);
      stay.addEventListener("click", function () { closeDialog(false); });
      exit.addEventListener("click", function () { onExit(); });
      backdropEl.addEventListener("mousedown", function (e) { if (e.target === backdropEl) closeDialog(false); });
      backdropEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(false); }
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === stay ? exit : stay).focus();
        }
      });
      row.appendChild(stay); row.appendChild(exit);
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(row);
      backdropEl.appendChild(panel);
      document.body.appendChild(backdropEl);
      stay.focus();
    });
  }
  function showExit() {
    var w = warning();
    return showDialog("Exit " + NAME + "?",
      w ? w + " Exit anyway, or stay?" : "You are on the main screen. Exit " + NAME + ", or stay?",
      "Stay", "Exit", exitNow);
  }
  function showDiscard(onDiscard) {
    return showDialog("Discard unsaved changes?",
      "These settings have not been saved. Discard them, or keep editing?",
      "Keep editing", "Discard changes", function () { closeDialog(true); onDiscard(); });
  }
  window.__arjRequestExit = function () { return showExit(); };
  window.__arjBack = function () {
    if (open) { closeDialog(false); return true; }
    var guideEl = document.querySelector(".arj-guide-backdrop"); if (guideEl) { var gb = guideEl.querySelector("button"); if (gb) gb.click(); else guideEl.remove(); return true; }
    if (!$("chart-lightbox").hidden) { closeLightbox(); return true; }
    if (!settingsModal.hidden || menuOpen || editingId || currentView !== "dashboard") { goBack(); return true; }
    showExit();
    return true;
  };
})();


// Capacitor Android hardware Back routes through the same back law.
try {
  const capApp = window.Capacitor?.Plugins?.App;
  if (capApp?.addListener) capApp.addListener("backButton", () => window.__arjBack?.());
} catch { /* manual shell provides its own Back bridge */ }
