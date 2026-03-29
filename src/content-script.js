const runtimeApi = typeof browser !== 'undefined' ? browser : chrome;

let heartbeatTimer = null;
let mutationObserver = null;
let navigationGuardInstalled = false;
let visibilityEpoch = 0;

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
      <h1>YouTube Shorts Guardian</h1>
      <p id="ysg-block-message">Shorts are currently blocked.</p>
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

function removeOverlay() {
  document.getElementById('ysg-block-overlay')?.remove();
}

async function getPolicy(channelUrls, isShortsPage) {
  return runtimeApi.runtime.sendMessage({
    type: 'get-policy',
    url: location.href,
    channelUrls,
    isShortsPage
  });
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

      void (async () => {
        const container = findClosestShortsContainer(link);
        const channelUrls = collectChannelUrls(container || link.parentElement || document);
        const policy = await getPolicy(channelUrls, false);
        if (policy.blocked) {
          await applyShortsVisibility();
          return;
        }

        openAllowedShort(link, event);
      })();
    },
    true
  );
}

async function applyShortsVisibility() {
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
    if (myEpoch !== visibilityEpoch) {
      return;
    }
    if (policy.blocked) {
      const overlay = ensureOverlay();
      const message = overlay.querySelector('#ysg-block-message');
      if (message) {
        message.textContent =
          policy.reason === 'dnd'
            ? 'Shorts are hidden immediately because DND mode is enabled.'
            : 'Your daily Shorts limit has been reached. Whitelisted creators stay available.';
      }
    } else {
      removeOverlay();
    }
    return;
  }

  removeOverlay();
  const candidates = collectShortCandidates();
  await Promise.all(
    candidates.map(async ({ container, link, channelUrls }) => {
      const policy = await getPolicy(channelUrls, false);
      if (myEpoch !== visibilityEpoch) {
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

async function sendHeartbeat() {
  if (!isShortsUrl(location.href) || document.hidden) {
    return;
  }

  const response = await runtimeApi.runtime.sendMessage({
    type: 'heartbeat',
    url: location.href,
    channelUrls: collectChannelUrls(document),
    isShortsPage: true
  });

  if (response?.blocked) {
    await applyShortsVisibility();
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = window.setInterval(() => {
    void sendHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
  void sendHeartbeat();
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function watchDomChanges() {
  mutationObserver?.disconnect();
  mutationObserver = new MutationObserver(() => {
    void applyShortsVisibility();
  });

  mutationObserver.observe(document.documentElement, {
    subtree: true,
    childList: true
  });
}

function refreshPageMode() {
  void applyShortsVisibility();
  if (isShortsUrl(location.href)) {
    startHeartbeat();
  } else {
    stopHeartbeat();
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
    stopHeartbeat();
    return;
  }

  refreshPageMode();
});

watchDomChanges();
installShortNavigationGuard();
refreshPageMode();
