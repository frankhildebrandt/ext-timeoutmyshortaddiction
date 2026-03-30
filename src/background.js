if (typeof importScripts === 'function') {
  importScripts('shared/constants.js', 'shared/storage.js', 'shared/youtube.js');
}

const api = typeof browser !== 'undefined' ? browser : chrome;
const tabHeartbeats = new Map();

function minutesToMs(minutes) {
  return Math.max(0, Number(minutes) || 0) * 60000;
}

async function scheduleResetAlarm() {
  const when = getNextResetAt();
  api.alarms.create('daily-reset', { when });
}

function pickInspirationalMessageIndex() {
  return Math.floor(Math.random() * INSPIRATIONAL_MESSAGES.length);
}

function buildDoomscrollStatus(state, settings, extra = {}) {
  const now = Date.now();
  const normalizedState = normalizeDoomscrollState(state, now);
  const blocked = normalizedState.blockExpiresAt > now;
  const remainingBlockMs = blocked ? normalizedState.blockExpiresAt - now : 0;
  const message =
    normalizedState.messageIndex >= 0
      ? INSPIRATIONAL_MESSAGES[normalizedState.messageIndex]
      : '';

  return {
    blocked,
    activeMs: normalizedState.activeMs,
    activeMinutes: formatUsageMinutes(normalizedState.activeMs),
    homepageSessionLimitMinutes: settings.homepageSessionLimitMinutes,
    youtubeBlockMinutes: settings.youtubeBlockMinutes,
    blockExpiresAt: normalizedState.blockExpiresAt,
    remainingBlockMs,
    inspirationalMessage: message,
    ...extra
  };
}

async function scheduleYoutubeBlockAlarm(blockExpiresAt) {
  if (blockExpiresAt > Date.now()) {
    api.alarms.create(YOUTUBE_BLOCK_ALARM, { when: blockExpiresAt });
  }
}

async function resetUsageIfNeeded() {
  const usage = normalizeUsage(await loadUsage());
  await saveUsage(usage);
  return usage;
}

async function evaluatePolicy({ channelUrls = [] }) {
  const settings = await loadSettings();
  const usage = await resetUsageIfNeeded();
  const whitelisted = matchesWhitelist(channelUrls, settings.whitelist);
  const limitReached = usage.usageMs >= minutesToMs(settings.dailyLimitMinutes);
  const blocked = !whitelisted && (settings.hideShortsImmediately || limitReached);

  return {
    settings,
    usage,
    whitelisted,
    blocked,
    reason:
      settings.hideShortsImmediately && !whitelisted
        ? 'dnd'
        : limitReached && !whitelisted
          ? 'limit'
          : 'allowed'
  };
}

async function handleHeartbeat(message, sender) {
  const tabId = sender.tab?.id ?? -1;
  const now = Date.now();
  const policy = await evaluatePolicy(message);

  if (!message.isShortsPage || policy.whitelisted || policy.blocked) {
    tabHeartbeats.delete(tabId);
    return {
      ...policy,
      usageMinutes: formatUsageMinutes(policy.usage.usageMs)
    };
  }

  const previousHeartbeat = tabHeartbeats.get(tabId) ?? now - HEARTBEAT_INTERVAL_MS;
  const delta = Math.max(0, Math.min(now - previousHeartbeat, HEARTBEAT_INTERVAL_MS));
  tabHeartbeats.set(tabId, now);

  const nextUsage = normalizeUsage({
    ...policy.usage,
    usageMs: policy.usage.usageMs + delta,
    updatedAt: now
  });
  await saveUsage(nextUsage);

  const refreshedPolicy = await evaluatePolicy(message);
  return {
    ...refreshedPolicy,
    usageMinutes: formatUsageMinutes(nextUsage.usageMs)
  };
}

async function getYoutubeBlockState() {
  const settings = await loadSettings();
  const rawState = await loadDoomscrollState();
  const state = normalizeDoomscrollState(rawState);

  if (
    rawState.blockExpiresAt !== state.blockExpiresAt ||
    rawState.blockedAt !== state.blockedAt ||
    rawState.messageIndex !== state.messageIndex ||
    rawState.activeMs !== state.activeMs
  ) {
    await saveDoomscrollState(state);
  }

  return buildDoomscrollStatus(state, settings);
}

async function handleDoomscrollHeartbeat(message) {
  const now = Date.now();
  const settings = await loadSettings();
  let state = normalizeDoomscrollState(await loadDoomscrollState(), now);

  if (state.blockExpiresAt > now) {
    return buildDoomscrollStatus(state, settings);
  }

  const previousTickAt = state.lastTickAt || now;
  const delta = Math.max(
    0,
    Math.min(now - previousTickAt, DOOMSCROLL_HEARTBEAT_INTERVAL_MS * 2)
  );
  const lastInteractionAt = Number(message.lastInteractionAt) || 0;
  const interactedRecently =
    message.isHomePage &&
    message.pageVisible &&
    lastInteractionAt > 0 &&
    now - lastInteractionAt <= INTERACTION_GRACE_PERIOD_MS;

  state = {
    ...state,
    lastTickAt: now,
    lastInteractionAt
  };

  if (interactedRecently) {
    state.activeMs += delta;
  } else {
    state.activeMs = 0;
  }

  const limitMs = minutesToMs(settings.homepageSessionLimitMinutes);
  const shouldBlock =
    interactedRecently &&
    ((limitMs === 0 && lastInteractionAt > 0) || state.activeMs >= limitMs);

  if (shouldBlock) {
    state = {
      ...DEFAULT_DOOMSCROLL_STATE,
      blockedAt: now,
      blockExpiresAt: now + minutesToMs(settings.youtubeBlockMinutes),
      lastTickAt: now,
      messageIndex: pickInspirationalMessageIndex()
    };
    await saveDoomscrollState(state);
    await scheduleYoutubeBlockAlarm(state.blockExpiresAt);
    return buildDoomscrollStatus(state, settings, { justBlocked: true });
  }

  state = normalizeDoomscrollState(state, now);
  await saveDoomscrollState(state);
  return buildDoomscrollStatus(state, settings);
}

api.runtime.onInstalled.addListener(async () => {
  await saveSettings(await loadSettings());
  await resetUsageIfNeeded();
  const doomscrollState = normalizeDoomscrollState(await loadDoomscrollState());
  await saveDoomscrollState(doomscrollState);
  await scheduleResetAlarm();
  await scheduleYoutubeBlockAlarm(doomscrollState.blockExpiresAt);
});

api.runtime.onStartup.addListener(async () => {
  await resetUsageIfNeeded();
  const doomscrollState = normalizeDoomscrollState(await loadDoomscrollState());
  await saveDoomscrollState(doomscrollState);
  await scheduleResetAlarm();
  await scheduleYoutubeBlockAlarm(doomscrollState.blockExpiresAt);
});

api.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === YOUTUBE_BLOCK_ALARM) {
    const state = normalizeDoomscrollState(await loadDoomscrollState());
    await saveDoomscrollState(state);
    return;
  }

  if (alarm.name !== 'daily-reset') {
    return;
  }

  tabHeartbeats.clear();
  await saveUsage(normalizeUsage(DEFAULT_USAGE));
  await scheduleResetAlarm();
});

api.tabs.onRemoved.addListener((tabId) => {
  tabHeartbeats.delete(tabId);
});

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) {
    return false;
  }

  const handle = async () => {
    switch (message.type) {
      case 'get-policy':
        return evaluatePolicy(message);
      case 'heartbeat':
        return handleHeartbeat(message, sender);
      case 'get-state': {
        const settings = await loadSettings();
        const usage = await resetUsageIfNeeded();
        const doomscrollState = normalizeDoomscrollState(await loadDoomscrollState());
        return {
          settings,
          usage,
          usageMinutes: formatUsageMinutes(usage.usageMs),
          doomscroll: buildDoomscrollStatus(doomscrollState, settings)
        };
      }
      case 'get-youtube-block-state':
        return getYoutubeBlockState();
      case 'doomscroll-heartbeat':
        return handleDoomscrollHeartbeat(message);
      default:
        return { error: `Unknown message type: ${message.type}` };
    }
  };

  handle()
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({ error: error.message }));

  return true;
});
