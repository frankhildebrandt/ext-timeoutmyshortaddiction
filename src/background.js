importScripts('shared/constants.js', 'shared/storage.js', 'shared/youtube.js');

const api = typeof browser !== 'undefined' ? browser : chrome;
const tabHeartbeats = new Map();

function minutesToMs(minutes) {
  return Math.max(0, Number(minutes) || 0) * 60000;
}

async function scheduleResetAlarm() {
  const when = getNextResetAt();
  api.alarms.create('daily-reset', { when });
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

api.runtime.onInstalled.addListener(async () => {
  await saveSettings(await loadSettings());
  await resetUsageIfNeeded();
  await scheduleResetAlarm();
});

api.runtime.onStartup.addListener(async () => {
  await resetUsageIfNeeded();
  await scheduleResetAlarm();
});

api.alarms.onAlarm.addListener(async (alarm) => {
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
        return {
          settings,
          usage,
          usageMinutes: formatUsageMinutes(usage.usageMs)
        };
      }
      default:
        return { error: `Unknown message type: ${message.type}` };
    }
  };

  handle()
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({ error: error.message }));

  return true;
});
