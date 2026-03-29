const runtimeApi = typeof browser !== 'undefined' ? browser : chrome;

let heartbeatTimer = null;
let doomscrollTimer = null;
let mutationObserver = null;
let navigationGuardInstalled = false;
let blockRefreshTimeout = null;
let lastHomepageInteractionAt = 0;
let lastInteractionSampleAt = 0;
let visibilityEpoch = 0;
let extensionContextValid = true;

function isExpectedRuntimeDisconnect(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return (
    message.includes('extension context invalidated') ||
    message.includes('context invalidated') ||
    message.includes('receiving end does not exist') ||
    message.includes('message port closed')
  );
}

function invalidateExtensionContext() {
  if (!extensionContextValid) {
    return;
  }

  extensionContextValid = false;
  stopHeartbeat();
  stopDoomscrollHeartbeat();
  mutationObserver?.disconnect();
  mutationObserver = null;

  if (blockRefreshTimeout) {
    window.clearTimeout(blockRefreshTimeout);
    blockRefreshTimeout = null;
  }
}

function ensureRuntimeContext() {
  if (!extensionContextValid) {
    return false;
  }

  try {
    if (!runtimeApi?.runtime?.id) {
      invalidateExtensionContext();
      return false;
    }
  } catch (error) {
    if (isExpectedRuntimeDisconnect(error)) {
      invalidateExtensionContext();
      return false;
    }

    throw error;
  }

  return true;
}

async function runSafely(task) {
  try {
    return await task();
  } catch (error) {
    if (isExpectedRuntimeDisconnect(error)) {
      invalidateExtensionContext();
      return null;
    }

    throw error;
  }
}

async function sendRuntimeMessage(message) {
  if (!ensureRuntimeContext()) {
    return null;
  }

  try {
    return await runtimeApi.runtime.sendMessage(message);
  } catch (error) {
    if (isExpectedRuntimeDisconnect(error)) {
      invalidateExtensionContext();
      return null;
    }

    throw error;
  }
}

function findClosestShortsContainer(node) {
  return node.closest(
    [
      'ytd-rich-item-renderer',
      'ytd-reel-shelf-renderer',
      'ytd-reel-item-renderer',
      'ytd-video-renderer',
      'ytm-reel-shelf-renderer',
      'ytd-grid-video-renderer',
      'ytd-compact-video-renderer'
    ].join(',')
  );
}

function collectChannelUrls(root = document) {
  const links = root.querySelectorAll(
    'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]'
  );
  const tokens = new Set();
  for (const link of links) {
    for (const token of extractChannelTokensFromUrl(link.getAttribute('href'))) {
      tokens.add(token);
    }
  }

  return Array.from(tokens);
}

function collectShortCandidates() {
  const links = document.querySelectorAll('a[href*="/shorts/"]');
  return Array.from(links)
    .map((link) => {
      const container = findClosestShortsContainer(link);
      return {
        link,
        container,
        channelUrls: collectChannelUrls(container || link.parentElement || document)
      };
    })
    .filter((item) => item.container || item.link);
}

function ensureOverlay() {
  let overlay = document.getElementById('ysg-block-overlay');
  if (overlay) {
    return overlay;
  }

  overlay = document.createElement('div');
  overlay.id = 'ysg-block-overlay';
  overlay.innerHTML = `
    <div class="ysg-panel">
      <h1 id="ysg-block-title">Doomscroll Protection</h1>
      <p id="ysg-block-message">YouTube is currently blocked.</p>
      <p id="ysg-block-detail" class="ysg-detail"></p>
      <div class="ysg-actions">
        <a href="/" class="ysg-button">Back to YouTube Home</a>
      </div>
    </div>
  `;

  const style = document.createElement('style');
  style.textContent = `
    #ysg-block-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      background: rgba(15, 23, 42, 0.96);
      color: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }

    #ysg-block-overlay .ysg-panel {
      width: min(520px, 100%);
      background: #111827;
      border: 1px solid #334155;
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 25px 50px rgba(0, 0, 0, 0.35);
      font-family: Arial, sans-serif;
    }

    #ysg-block-overlay h1 {
      margin: 0 0 12px;
      font-size: 24px;
    }

    #ysg-block-overlay p {
      margin: 0;
      line-height: 1.5;
    }

    #ysg-block-overlay .ysg-detail {
      margin-top: 12px;
      color: #cbd5e1;
    }

    #ysg-block-overlay .ysg-actions {
      margin-top: 20px;
    }

    #ysg-block-overlay .ysg-button {
      display: inline-block;
      background: #ef4444;
      color: #fff;
      text-decoration: none;
      padding: 10px 14px;
      border-radius: 999px;
      font-weight: 600;
    }
  `;

  overlay.appendChild(style);
  document.documentElement.appendChild(overlay);
  return overlay;
}

function renderOverlay({ mode, title, message, detail }) {
  const overlay = ensureOverlay();
  overlay.setAttribute('data-mode', mode);

  const titleNode = overlay.querySelector('#ysg-block-title');
  const messageNode = overlay.querySelector('#ysg-block-message');
  const detailNode = overlay.querySelector('#ysg-block-detail');

  if (titleNode) {
    titleNode.textContent = title;
  }

  if (messageNode) {
    messageNode.textContent = message;
  }

  if (detailNode) {
    detailNode.textContent = detail || '';
    detailNode.style.display = detail ? '' : 'none';
  }
}

function removeOverlay(mode) {
  const overlay = document.getElementById('ysg-block-overlay');
  if (!overlay) {
    return;
  }

  if (!mode || overlay.getAttribute('data-mode') === mode) {
    overlay.remove();
  }
}

async function getPolicy(channelUrls, isShortsPage) {
  return sendRuntimeMessage({
    type: 'get-policy',
    url: location.href,
    channelUrls,
    isShortsPage
  });
}

async function getYouTubeBlockState() {
  return sendRuntimeMessage({
    type: 'get-youtube-block-state',
    url: location.href
  });
}

function formatMinutesLabel(totalMs) {
  return Math.max(1, Math.ceil((totalMs || 0) / 60000));
}

function scheduleBlockRefresh(expiresAt) {
  if (blockRefreshTimeout) {
    window.clearTimeout(blockRefreshTimeout);
    blockRefreshTimeout = null;
  }

  if (!expiresAt) {
    return;
  }

  const delay = Math.max(250, expiresAt - Date.now() + 250);
  blockRefreshTimeout = window.setTimeout(() => {
    void runSafely(() => refreshProtectionState());
  }, delay);
}

function showYouTubeBlockOverlay(blockState) {
  const title = blockState.justBlocked ? 'Time is up.' : 'YouTube is taking a break.';
  const message = blockState.inspirationalMessage || 'Step away from the feed for a bit.';
  const detail = `YouTube stays locked for about ${formatMinutesLabel(blockState.remainingBlockMs)} more minute(s).`;

  renderOverlay({
    mode: 'youtube-block',
    title,
    message,
    detail
  });
  scheduleBlockRefresh(blockState.blockExpiresAt);
}

function findShortLinkTarget(target) {
  if (!(target instanceof Element)) {
    return null;
  }

  const link = target.closest('a[href*="/shorts/"]');
  if (!link) {
    return null;
  }

  const href = link.getAttribute('href') || link.href;
  return isShortsUrl(href) ? link : null;
}

function openAllowedShort(link, event) {
  const href = link.href || link.getAttribute('href');
  if (!href) {
    return;
  }

  if (event.metaKey || event.ctrlKey || event.button === 1) {
    window.open(href, '_blank', 'noopener');
    return;
  }

  if (event.shiftKey) {
    window.open(href, '_blank');
    return;
  }

  location.assign(href);
}

function installShortNavigationGuard() {
  if (navigationGuardInstalled) {
    return;
  }

  navigationGuardInstalled = true;
  document.addEventListener(
    'click',
    (event) => {
      const link = findShortLinkTarget(event.target);
      if (!link) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      void runSafely(async () => {
        const container = findClosestShortsContainer(link);
        const channelUrls = collectChannelUrls(container || link.parentElement || document);
        const policy = await getPolicy(channelUrls, false);
        if (!policy) {
          return;
        }

        if (policy.blocked) {
          await applyShortsVisibility();
          return;
        }

        openAllowedShort(link, event);
      });
    },
    true
  );
}

async function applyShortsVisibility() {
  if (!extensionContextValid) {
    return;
  }

  const myEpoch = ++visibilityEpoch;
  const isShortsPage = isShortsUrl(location.href);
  if (isShortsPage) {
    const channelUrls = collectChannelUrls(document);
    // Channel info not in DOM yet — MutationObserver will retry once it loads.
    // Don't make a blocking decision with incomplete data.
    if (!channelUrls.length) {
      return;
    }
    const policy = await getPolicy(channelUrls, true);
    if (!policy || myEpoch !== visibilityEpoch || !extensionContextValid) {
      return;
    }
    if (policy.blocked) {
      renderOverlay({
        mode: 'shorts-block',
        title: 'Shorts are blocked.',
        message:
          policy.reason === 'dnd'
            ? 'Shorts are hidden immediately because DND mode is enabled.'
            : 'Your daily Shorts limit has been reached. Whitelisted creators stay available.',
        detail: ''
      });
    } else {
      removeOverlay('shorts-block');
    }
    return;
  }

  removeOverlay('shorts-block');
  const candidates = collectShortCandidates();
  await Promise.all(
    candidates.map(async ({ container, link, channelUrls }) => {
      const policy = await getPolicy(channelUrls, false);
      if (!policy || myEpoch !== visibilityEpoch || !extensionContextValid) {
        return;
      }
      const target = container || link;
      if (!target) {
        return;
      }

      if (policy.blocked) {
        target.setAttribute('data-ysg-hidden', 'true');
        target.style.display = 'none';
      } else if (target.getAttribute('data-ysg-hidden') === 'true') {
        target.removeAttribute('data-ysg-hidden');
        target.style.display = '';
      }
    })
  );
}

function updateHomepageInteraction() {
  if (!isYouTubeHomepage(location.href) || document.hidden) {
    return;
  }

  lastHomepageInteractionAt = Date.now();
}

async function syncDoomscrollState() {
  const response = await sendRuntimeMessage({
    type: 'doomscroll-heartbeat',
    url: location.href,
    isHomePage: isYouTubeHomepage(location.href),
    pageVisible: !document.hidden,
    lastInteractionAt: lastHomepageInteractionAt
  });

  if (!response) {
    return null;
  }

  if (response?.blocked) {
    showYouTubeBlockOverlay(response);
    return response;
  }

  removeOverlay('youtube-block');
  scheduleBlockRefresh(0);
  return response;
}

function startDoomscrollHeartbeat() {
  stopDoomscrollHeartbeat();
  doomscrollTimer = window.setInterval(() => {
    void runSafely(() => syncDoomscrollState());
  }, DOOMSCROLL_HEARTBEAT_INTERVAL_MS);
  void runSafely(() => syncDoomscrollState());
}

function stopDoomscrollHeartbeat() {
  if (doomscrollTimer) {
    window.clearInterval(doomscrollTimer);
    doomscrollTimer = null;
  }
}

async function refreshProtectionState() {
  const blockState = await getYouTubeBlockState();
  if (!blockState) {
    return;
  }

  if (blockState?.blocked) {
    showYouTubeBlockOverlay(blockState);
    return;
  }

  removeOverlay('youtube-block');
  scheduleBlockRefresh(0);
  await applyShortsVisibility();
}

async function sendHeartbeat() {
  if (!isShortsUrl(location.href) || document.hidden) {
    return;
  }

  const response = await sendRuntimeMessage({
    type: 'heartbeat',
    url: location.href,
    channelUrls: collectChannelUrls(document),
    isShortsPage: true
  });

  if (!response) {
    return;
  }

  if (response?.blocked) {
    await applyShortsVisibility();
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = window.setInterval(() => {
    void runSafely(() => sendHeartbeat());
  }, HEARTBEAT_INTERVAL_MS);
  void runSafely(() => sendHeartbeat());
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function watchDomChanges() {
  if (!extensionContextValid) {
    return;
  }

  mutationObserver?.disconnect();
  mutationObserver = new MutationObserver(() => {
    const overlay = document.getElementById('ysg-block-overlay');
    if (overlay?.getAttribute('data-mode') === 'youtube-block') {
      return;
    }

    void runSafely(() => applyShortsVisibility());
  });

  mutationObserver.observe(document.documentElement, {
    subtree: true,
    childList: true
  });
}

function refreshPageMode() {
  if (!extensionContextValid) {
    return;
  }

  if (!isYouTubeHomepage(location.href)) {
    lastHomepageInteractionAt = 0;
    void runSafely(() => syncDoomscrollState());
  }

  void runSafely(() => refreshProtectionState());

  if (isShortsUrl(location.href)) {
    startHeartbeat();
  } else {
    stopHeartbeat();
  }

  if (isYouTubeHomepage(location.href) && !document.hidden) {
    startDoomscrollHeartbeat();
  } else {
    stopDoomscrollHeartbeat();
  }
}

const originalPushState = history.pushState;
history.pushState = function pushStatePatched(...args) {
  originalPushState.apply(this, args);
  window.setTimeout(refreshPageMode, 250);
};

window.addEventListener('popstate', () => {
  window.setTimeout(refreshPageMode, 250);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    lastHomepageInteractionAt = 0;
    void runSafely(() => syncDoomscrollState());
    stopHeartbeat();
    stopDoomscrollHeartbeat();
    return;
  }

  refreshPageMode();
});

function handleHomepageInteraction() {
  const now = Date.now();
  if (now - lastInteractionSampleAt < 250) {
    return;
  }

  lastInteractionSampleAt = now;
  updateHomepageInteraction();
}

function isSearchInteractionTarget(target) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(
    target.closest(
      [
        'input#search',
        'input[name="search_query"]',
        'form#search-form',
        'ytd-searchbox',
        '#search-icon-legacy',
        'button[aria-label*="Search"]'
      ].join(',')
    )
  );
}

window.addEventListener('scroll', handleHomepageInteraction, { passive: true });
window.addEventListener('wheel', handleHomepageInteraction, { passive: true });
window.addEventListener('touchmove', handleHomepageInteraction, { passive: true });
document.addEventListener('input', (event) => {
  if (isSearchInteractionTarget(event.target)) {
    handleHomepageInteraction();
  }
});
document.addEventListener(
  'submit',
  (event) => {
    if (isSearchInteractionTarget(event.target)) {
      handleHomepageInteraction();
    }
  },
  true
);
document.addEventListener(
  'click',
  (event) => {
    if (isSearchInteractionTarget(event.target)) {
      handleHomepageInteraction();
    }
  },
  true
);

window.addEventListener('unhandledrejection', (event) => {
  if (!isExpectedRuntimeDisconnect(event.reason)) {
    return;
  }

  invalidateExtensionContext();
  event.preventDefault();
});

if (ensureRuntimeContext()) {
  runtimeApi.storage.onChanged.addListener((changes, areaName) => {
    if (!extensionContextValid) {
      return;
    }

    if (areaName !== 'local') {
      return;
    }

    if (changes[STORAGE_KEYS.doomscroll] || changes[STORAGE_KEYS.settings]) {
      void runSafely(() => refreshPageMode());
    }
  });
}

watchDomChanges();
installShortNavigationGuard();
void runSafely(() => refreshPageMode());
