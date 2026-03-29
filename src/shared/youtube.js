function normalizeChannelInput(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    return null;
  }

  try {
    const url = new URL(
      raw.startsWith('http') ? raw : `https://www.youtube.com/${raw.replace(/^\//, '')}`
    );

    if (!url.hostname.includes('youtube.com')) {
      return raw.toLowerCase();
    }

    const parts = url.pathname.split('/').filter(Boolean);
    return normalizeChannelParts(parts);
  } catch {
    if (raw.startsWith('@')) {
      return raw.toLowerCase();
    }

    return normalizeChannelParts(raw.replace(/^\//, '').split('/').filter(Boolean));
  }
}

function normalizeChannelParts(parts) {
  if (!parts || !parts.length) {
    return null;
  }

  const [first, second] = parts;
  if (!first) {
    return null;
  }

  if (first.startsWith('@')) {
    return first.toLowerCase();
  }

  if (['channel', 'c', 'user'].includes(first) && second) {
    return `${first}:${second}`.toLowerCase();
  }

  return first.toLowerCase();
}

function extractChannelTokensFromUrl(urlLike) {
  const normalized = normalizeChannelInput(urlLike);
  return normalized ? [normalized] : [];
}

function matchesWhitelist(urls, whitelist) {
  const allowedSet = new Set((whitelist || []).map((entry) => String(entry).toLowerCase()));
  return (urls || []).some((url) => allowedSet.has(String(url).toLowerCase()));
}

function isShortsUrl(urlLike) {
  try {
    const url = new URL(urlLike, 'https://www.youtube.com');
    return url.pathname.startsWith(SHORTS_PAGE_PATH);
  } catch {
    return String(urlLike || '').includes(SHORTS_PAGE_PATH);
  }
}

function isYouTubeHomepage(urlLike) {
  try {
    const url = new URL(urlLike, 'https://www.youtube.com');
    return url.pathname === '/' || url.pathname === '';
  } catch {
    const value = String(urlLike || '').trim();
    return (
      value === '' ||
      value === '/' ||
      /^\/?(?:[?#].*)?$/.test(value) ||
      /^https?:\/\/www\.youtube\.com\/?(?:[?#].*)?$/.test(value)
    );
  }
}
