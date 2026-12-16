// Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04). See NOTICE.md.

const RULE_PRIORITY = { equals: 1, startsWith: 2, endsWith: 3, contains: 4 };

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    applyCustomizations(tabId, tab.url);
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  chrome.tabs.get(activeInfo.tabId, (tab) => {
    if (tab && tab.url) {
      applyCustomizations(tab.id, tab.url);
    }
  });
});

// Only main-frame navigations may rename the tab.
chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId === 0) applyCustomizations(details.tabId, details.url);
});
chrome.webNavigation.onDOMContentLoaded.addListener((details) => {
  if (details.frameId === 0) applyCustomizations(details.tabId, details.url);
});
chrome.webNavigation.onCompleted.addListener((details) => {
  if (details.frameId === 0) applyCustomizations(details.tabId, details.url);
});

function isProtectedPage(url) {
  return url.startsWith('chrome://') ||
         url.startsWith('edge://') ||
         url.startsWith('about:') ||
         url.startsWith('chrome-extension://');
}

function isUrlMatched(currentUrl, targetUrl, matchRule) {
  if (!currentUrl || !targetUrl) {
    return false;
  }
  switch (matchRule) {
    case 'startsWith':
      return currentUrl.startsWith(targetUrl);
    case 'endsWith':
      return currentUrl.endsWith(targetUrl);
    case 'contains':
      return currentUrl.includes(targetUrl);
    case 'equals':
    default:
      return currentUrl === targetUrl;
  }
}

function applyCustomizations(tabId, url) {
  if (!url || isProtectedPage(url)) {
    return;
  }

  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function (result) {
    const tabHistory = result.tabHistory || {};
    const faviconHistory = result.faviconHistory || {};

    const matchedSettings = [];
    Object.entries(tabHistory).forEach(([savedUrl, item]) => {
      if (isUrlMatched(url, item.customUrl || savedUrl, item.matchRule || 'equals')) {
        matchedSettings.push({
          ...item,
          savedUrl,
          timestamp: item.timestamp || Date.now()
        });
      }
    });

    if (matchedSettings.length === 0) {
      return;
    }

    // Priority: rule type, then longer URL, then newer timestamp.
    matchedSettings.sort((a, b) => {
      const priorityA = RULE_PRIORITY[a.matchRule || 'equals'];
      const priorityB = RULE_PRIORITY[b.matchRule || 'equals'];
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      const lengthA = (a.customUrl || a.savedUrl).length;
      const lengthB = (b.customUrl || b.savedUrl).length;
      if (lengthA !== lengthB) {
        return lengthB - lengthA;
      }
      return b.timestamp - a.timestamp;
    });

    const topSetting = matchedSettings[0];
    const savedUrl = topSetting.savedUrl;

    if (faviconHistory[savedUrl] && faviconHistory[savedUrl].emoji) {
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: (emojiChar) => {
          const canvas = document.createElement('canvas');
          canvas.width = 32;
          canvas.height = 32;
          const ctx = canvas.getContext('2d');
          ctx.font = '32px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const isWindows = navigator.userAgent.toLowerCase().includes('windows');
          ctx.fillText(emojiChar, 16, isWindows ? 18 : 20);

          const link = document.createElement('link');
          link.rel = 'icon';
          link.href = canvas.toDataURL();

          document.querySelectorAll('link[rel*="icon"]').forEach((el) => el.remove());
          document.head.appendChild(link);

          if (window.__trwFaviconGuard) window.__trwFaviconGuard.disconnect();
          const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
              mutation.addedNodes.forEach((node) => {
                if (node.tagName === 'LINK' &&
                    (node.rel === 'icon' || node.rel === 'shortcut icon') &&
                    node !== link) {
                  node.remove();
                }
              });
            });
          });
          observer.observe(document.head, { childList: true, subtree: true });
          window.__trwFaviconGuard = observer;
        },
        args: [faviconHistory[savedUrl].emoji]
      }).catch(() => {});
    }

    // Title guard: set the title and re-apply it if the site rewrites it.
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: (title) => {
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
      },
      args: [topSetting.newTitle]
    }).catch(() => {});
  });
}

chrome.runtime.onMessage.addListener(function (message, sender) {
  if (sender.id !== chrome.runtime.id) {
    return;
  }
  if (message.type === 'faviconUpdated') {
    chrome.tabs.query({ url: message.url }, function (tabs) {
      tabs.forEach((tab) => {
        applyCustomizations(tab.id, tab.url);
      });
    });
  }
});
