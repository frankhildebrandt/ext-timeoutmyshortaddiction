function extensionApi() {
  if (typeof browser !== 'undefined') {
    return browser;
  }

  return chrome;
}

function toPromise(maybePromise) {
  if (maybePromise && typeof maybePromise.then === 'function') {
    return maybePromise;
  }

  return Promise.resolve(maybePromise);
}

function getLocalStorageArea() {
  return extensionApi().storage.local;
}

async function loadSettings() {
  const result = await toPromise(getLocalStorageArea().get(STORAGE_KEYS.settings));
  return {
    ...DEFAULT_SETTINGS,
    ...(result[STORAGE_KEYS.settings] || {})
  };
}

async function saveSettings(nextSettings) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...nextSettings,
    dailyLimitMinutes: Math.max(0, Number(nextSettings.dailyLimitMinutes) || 0),
    homepageSessionLimitMinutes: Math.max(0, Number(nextSettings.homepageSessionLimitMinutes) || 0),
    youtubeBlockMinutes: Math.max(0, Number(nextSettings.youtubeBlockMinutes) || 0),
    whitelist: Array.from(new Set((nextSettings.whitelist || []).filter(Boolean)))
  };

  await toPromise(
    getLocalStorageArea().set({
      [STORAGE_KEYS.settings]: settings
    })
  );

  return settings;
}

async function loadUsage() {
  const result = await toPromise(getLocalStorageArea().get(STORAGE_KEYS.usage));
  return {
    ...DEFAULT_USAGE,
    ...(result[STORAGE_KEYS.usage] || {})
  };
}

async function saveUsage(nextUsage) {
  const usage = {
    ...DEFAULT_USAGE,
    ...nextUsage
  };

  await toPromise(
    getLocalStorageArea().set({
      [STORAGE_KEYS.usage]: usage
    })
  );

  return usage;
}

async function loadDoomscrollState() {
  const result = await toPromise(getLocalStorageArea().get(STORAGE_KEYS.doomscroll));
  return {
    ...DEFAULT_DOOMSCROLL_STATE,
    ...(result[STORAGE_KEYS.doomscroll] || {})
  };
}

async function saveDoomscrollState(nextState) {
  const state = {
    ...DEFAULT_DOOMSCROLL_STATE,
    ...nextState
  };

  await toPromise(
    getLocalStorageArea().set({
      [STORAGE_KEYS.doomscroll]: state
    })
  );

  return state;
}

function getUsageDayKey(now = new Date()) {
  const current = new Date(now);
  if (current.getHours() < RESET_HOUR) {
    current.setDate(current.getDate() - 1);
  }

  const year = current.getFullYear();
  const month = String(current.getMonth() + 1).padStart(2, '0');
  const day = String(current.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getNextResetAt(now = new Date()) {
  const current = new Date(now);
  const next = new Date(current);
  next.setHours(RESET_HOUR, 0, 0, 0);

  if (current >= next) {
    next.setDate(next.getDate() + 1);
  }

  return next.getTime();
}

function normalizeUsage(usage, now = new Date()) {
  const usageDayKey = getUsageDayKey(now);
  if (usage.usageDayKey !== usageDayKey) {
    return {
      ...DEFAULT_USAGE,
      usageDayKey,
      updatedAt: now.getTime()
    };
  }

  return {
    ...DEFAULT_USAGE,
    ...usage,
    usageDayKey,
    updatedAt: usage.updatedAt || now.getTime()
  };
}

function formatUsageMinutes(usageMs) {
  return Math.floor((usageMs || 0) / 60000);
}

function normalizeDoomscrollState(state, now = Date.now()) {
  const nextState = {
    ...DEFAULT_DOOMSCROLL_STATE,
    ...state
  };

  if (nextState.blockExpiresAt > 0 && nextState.blockExpiresAt <= now) {
    return {
      ...nextState,
      activeMs: 0,
      blockedAt: 0,
      blockExpiresAt: 0,
      messageIndex: -1
    };
  }

  return nextState;
}
