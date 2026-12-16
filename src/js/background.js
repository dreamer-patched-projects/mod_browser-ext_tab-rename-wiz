// Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04). See NOTICE.md.
import { pickBestRule, installTitleGuard } from './utils/matching.js';

const MENU_ID = 'trw-rename-tab';

// One "Rename tab" item. The "tab" context (tab strip menu) exists from Chrome 150; older versions only get the page menu.
// Keep this to a single item: early Chrome 150 builds crashed with two or more "tab" items.
chrome.runtime.onInstalled.addListener(() => {
  const TAB = chrome.contextMenus.ContextType && chrome.contextMenus.ContextType.TAB;
  const contexts = ['page', TAB].filter(Boolean);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Rename tab...',
      contexts: contexts
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab) {
    return;
  }
  try {
    // The popup works on the active tab, so switch to the tab that was clicked first.
    await chrome.windows.update(tab.windowId, { focused: true });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.action.openPopup({ windowId: tab.windowId });
  } catch (error) {
    console.error('Could not open the rename popup:', error);
  }
});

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

function applyCustomizations(tabId, url) {
  if (!url || isProtectedPage(url)) {
    return;
  }

  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function (result) {
    const faviconHistory = result.faviconHistory || {};
    const topSetting = pickBestRule(url, result.tabHistory || {});
    if (!topSetting) {
      return;
    }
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

    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: installTitleGuard,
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
