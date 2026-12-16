// Shared matching logic. No DOM and no chrome.* calls, so it works in the popup and the service worker.
// Added in phase 2 of the modified copy of windsgone/TabRenameWiz 1.4.0. See NOTICE.md.

export const MATCH_RULES = {
  EQUALS: 'equals',
  STARTS_WITH: 'startsWith',
  ENDS_WITH: 'endsWith',
  CONTAINS: 'contains',
  REGEX: 'regex'
};

export const RULE_PRIORITY = { equals: 1, startsWith: 2, endsWith: 3, contains: 4, regex: 5 };

// Keep scheme, host and path. Drop userinfo, query string and fragment.
export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.origin + u.pathname;
    }
  } catch (e) {
    // not a parsable URL: leave unchanged
  }
  return url;
}

export function isUrlMatched(currentUrl, targetUrl, matchRule) {
  if (!currentUrl || !targetUrl) {
    return false;
  }
  switch (matchRule) {
    case MATCH_RULES.STARTS_WITH:
      return currentUrl.startsWith(targetUrl);
    case MATCH_RULES.ENDS_WITH:
      return currentUrl.endsWith(targetUrl);
    case MATCH_RULES.CONTAINS:
      return currentUrl.includes(targetUrl);
    case MATCH_RULES.REGEX:
      try {
        return new RegExp(targetUrl).test(currentUrl);
      } catch (e) {
        return false;
      }
    case MATCH_RULES.EQUALS:
    default:
      return currentUrl === targetUrl;
  }
}

// Match against the full URL and the normalized URL, so old rules (with query strings) and new rules (without) both work.
export function matchesPage(url, targetUrl, matchRule) {
  return isUrlMatched(url, targetUrl, matchRule) || isUrlMatched(normalizeUrl(url), targetUrl, matchRule);
}

export function pickBestRule(url, tabHistory) {
  const matched = [];
  Object.entries(tabHistory || {}).forEach(([savedUrl, item]) => {
    if (matchesPage(url, item.customUrl || savedUrl, item.matchRule || 'equals')) {
      matched.push({ ...item, savedUrl, timestamp: item.timestamp || Date.now() });
    }
  });
  if (matched.length === 0) {
    return null;
  }
  // Priority: rule type, then longer pattern, then newer timestamp.
  matched.sort((a, b) => {
    const pa = RULE_PRIORITY[a.matchRule || 'equals'] || 99;
    const pb = RULE_PRIORITY[b.matchRule || 'equals'] || 99;
    if (pa !== pb) {
      return pa - pb;
    }
    const la = (a.customUrl || a.savedUrl).length;
    const lb = (b.customUrl || b.savedUrl).length;
    if (la !== lb) {
      return lb - la;
    }
    return b.timestamp - a.timestamp;
  });
  return matched[0];
}

// Injected into the page with chrome.scripting.executeScript. Must stay self-contained.
export function installTitleGuard(title) {
  if (window.__trwTitleGuard) window.__trwTitleGuard.disconnect();
  const apply = () => {
    if (document.title !== title) document.title = title;
  };
  apply();
  const guard = new MutationObserver(apply);
  guard.observe(document.head || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });
  window.__trwTitleGuard = guard;
}
