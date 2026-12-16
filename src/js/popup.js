// Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04). See NOTICE.md.
// Phase 2: rules are saved without query strings or fragments; regex rules; shared matching module;
// title guard applied on save; dead code removed (saveSettings, getOriginalState, duplicate matchers).
import emojiData from './data/emojiData.js';
import { searchEmojis, buildSearchResultsHTML, isInSearchMode, setSearchMode, clearSearch } from './utils/emojiSearch.js';
import { MATCH_RULES, createUrlMatcherUI } from './utils/urlMatcher.js';
import { normalizeUrl, matchesPage, pickBestRule, installTitleGuard } from './utils/matching.js';

let scrollTimeout;
let isClickScroll = false;

const EMOJI_CATEGORIES = {
  frequently: [],
  smileys: [],
  animals: [],
  food: [],
  activity: [],
  travel: [],
  objects: [],
  symbols: [],
  flags: []
};

Object.entries(emojiData).forEach(([emoji, data]) => {
  if (EMOJI_CATEGORIES[data.category]) {
    EMOJI_CATEGORIES[data.category].push(emoji);
  }
});

const FREQUENTLY_USED_MAX = 18;
let addEmojiDebounceTimer;
let selectedEmoji;

async function addToFrequentlyUsed(emoji) {
  if (addEmojiDebounceTimer) {
    clearTimeout(addEmojiDebounceTimer);
  }

  addEmojiDebounceTimer = setTimeout(async () => {
    try {
      const result = await chrome.storage.local.get(['frequentlyUsedEmojis']);
      let frequentlyUsed = result.frequentlyUsedEmojis || [];

      const existingIndex = frequentlyUsed.findIndex(item => item.emoji === emoji);
      if (existingIndex !== -1) {
        frequentlyUsed.splice(existingIndex, 1);
      }

      frequentlyUsed.unshift({ emoji, timestamp: Date.now() });

      if (frequentlyUsed.length > FREQUENTLY_USED_MAX) {
        frequentlyUsed = frequentlyUsed.slice(0, FREQUENTLY_USED_MAX);
      }

      await chrome.storage.local.set({ frequentlyUsedEmojis: frequentlyUsed });

      EMOJI_CATEGORIES.frequently = frequentlyUsed.map(item => item.emoji);

      if (document.querySelector('.emoji-tabs .tab.active')?.dataset.category === 'frequently') {
        const frequentlyGrid = document.querySelector('[data-category="frequently"] .emoji-grid');
        if (frequentlyGrid) {
          frequentlyGrid.innerHTML = '';
          EMOJI_CATEGORIES.frequently.forEach(emoji => {
            const emojiItem = document.createElement('div');
            emojiItem.className = 'emoji-item';
            emojiItem.textContent = emoji;
            emojiItem.dataset.emoji = emoji;
            frequentlyGrid.appendChild(emojiItem);
          });
        }
      }
    } catch (error) {
      console.error('Failed to update frequently used emojis:', error);
    }
  }, 300);
}

document.addEventListener("DOMContentLoaded", function () {
  const renameForm = document.getElementById("renameForm");
  const tabTitleInput = document.getElementById("tabTitle");
  const urlMatcherContainer = document.getElementById("urlMatcherContainer");
  let urlMatcher;

  document.querySelector("h1").innerText = chrome.i18n.getMessage("appName");
  document.querySelector("button").innerText = chrome.i18n.getMessage("renameTabButton");

  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    const activeTab = tabs[0];
    const pageKey = normalizeUrl(activeTab.url);
    chrome.storage.local.get(['tabHistory'], function(result) {
      const history = result.tabHistory || {};
      const topSetting = pickBestRule(activeTab.url, history);

      if (topSetting) {
        tabTitleInput.value = topSetting.newTitle;
        initUrlMatcher(pageKey, topSetting, topSetting.savedUrl);
      } else if (history[pageKey] || history[activeTab.url]) {
        const item = history[pageKey] || history[activeTab.url];
        tabTitleInput.value = item.newTitle;
        initUrlMatcher(pageKey, item);
      } else {
        tabTitleInput.value = activeTab.title;
        initUrlMatcher(pageKey);
      }
    });
  });

  function initUrlMatcher(currentUrl, historyItem, matchedUrl) {
    const initialState = {
      matchRule: historyItem ? historyItem.matchRule || MATCH_RULES.EQUALS : MATCH_RULES.EQUALS,
      customUrl: historyItem ? historyItem.customUrl || (matchedUrl || currentUrl) : currentUrl,
      expanded: false,
      isMatched: !!matchedUrl && matchedUrl !== currentUrl,
      currentUrl: currentUrl
    };

    urlMatcher = createUrlMatcherUI(urlMatcherContainer, initialState, function() {});
  }

  renameForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const tabTitle = tabTitleInput.value.trim();

    if (tabTitle === "") {
      showMessage(chrome.i18n.getMessage("titleEmptyError"), "error");
      return;
    }

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    const pageKey = normalizeUrl(activeTab.url);

    const urlMatcherState = urlMatcher.getState();
    const matchRule = urlMatcherState.matchRule;
    const customUrl = urlMatcherState.customUrl.trim();

    if (matchRule === MATCH_RULES.REGEX) {
      try {
        new RegExp(customUrl);
      } catch (e) {
        showMessage('Invalid regular expression', "error");
        return;
      }
    }

    chrome.storage.local.get(['tabHistory'], function(result) {
      const history = result.tabHistory || {};
      const isMatch = matchesPage(activeTab.url, customUrl, matchRule);

      history[pageKey] = {
        newTitle: tabTitle,
        matchRule: matchRule,
        customUrl: customUrl,
        timestamp: Date.now()
      };

      chrome.storage.local.set({ tabHistory: history }, function() {
        if (isMatch) {
          chrome.scripting.executeScript({
            target: { tabId: activeTab.id },
            func: installTitleGuard,
            args: [tabTitle]
          }).then(() => {
            showMessage(chrome.i18n.getMessage("saveSuccess"), "success");
          }).catch(() => {
            showMessage(chrome.i18n.getMessage("generalError"), "error");
          });
        } else {
          showMessage(chrome.i18n.getMessage("urlNotMatch"), "info");
        }
      });
    });

    if (selectedEmoji) {
      chrome.storage.local.get(['faviconHistory'], function(result) {
        const faviconHistory = result.faviconHistory || {};
        faviconHistory[pageKey] = { emoji: selectedEmoji };
        chrome.storage.local.set({ faviconHistory: faviconHistory });
      });
    }
  });

  document.getElementById('clearBtn').addEventListener('click', function() {
    tabTitleInput.value = '';
  });

  initFaviconFeature();
});

function initFaviconFeature() {
  const faviconBox = document.getElementById('faviconBox');
  const emojiPicker = document.getElementById('emojiPicker');
  const currentFavicon = document.getElementById('currentFavicon');
  const emojiContent = document.querySelector('.emoji-content');

  if (!faviconBox || !emojiPicker || !currentFavicon || !emojiContent) {
    console.error('Required elements not found');
    return;
  }

  emojiPicker.style.display = 'none';

  faviconBox.addEventListener('click', function(e) {
    e.stopPropagation();
    if (emojiPicker) {
      const isHidden = window.getComputedStyle(emojiPicker).display === 'none';

      emojiPicker.style.display = isHidden ? 'block' : 'none';
      faviconBox.classList.toggle('active', isHidden);

      if (isHidden) {
        emojiContent.innerHTML = `
          <div class="loading-spinner">
            <div class="spinner"></div>
          </div>
        `;

        const searchInput = document.querySelector('.search-input');
        if (searchInput) {
          searchInput.value = '';
        }
        const searchClear = document.querySelector('.search-clear');
        if (searchClear) {
          searchClear.style.display = 'none';
        }

        if (isInSearchMode()) {
          clearSearch(document.querySelector('.search-input'), emojiContent);
        }

        showEmojiCategory('frequently');
        updateActiveTab('frequently');
      }
    }
  });

  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
    const activeTab = tabs[0];
    chrome.storage.local.get(['faviconHistory'], function(result) {
      const faviconHistory = result.faviconHistory || {};
      const saved = faviconHistory[normalizeUrl(activeTab.url)] || faviconHistory[activeTab.url];
      if (saved) {
        currentFavicon.style.display = 'none';
        const emojiFavicon = document.createElement('div');
        emojiFavicon.className = 'emoji-favicon';
        emojiFavicon.textContent = saved.emoji;
        faviconBox.appendChild(emojiFavicon);
      } else {
        currentFavicon.style.display = 'block';
        currentFavicon.src = activeTab.favIconUrl || '';
      }
    });
  });

  const searchInput = document.querySelector('.search-input');
  const searchClear = document.querySelector('.search-clear');

  let searchTimer;
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const keyword = e.target.value;

    searchClear.style.display = keyword ? 'flex' : 'none';

    searchTimer = setTimeout(() => {
      if (!keyword.trim()) {
        clearSearch(searchInput, emojiContent);
        showEmojiCategory('frequently');
        updateActiveTab('frequently');
        return;
      }

      setSearchMode(true);
      const { results } = searchEmojis(keyword);

      emojiContent.innerHTML = '';
      emojiContent.appendChild(buildSearchResultsHTML(results));
    }, 300);
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchClear.style.display = 'none';
    clearSearch(searchInput, emojiContent);
    showEmojiCategory('frequently');
    updateActiveTab('frequently');
  });

  async function showEmojiCategory(categoryName) {
    if (isInSearchMode()) {
      return;
    }

    if (categoryName === 'frequently') {
      try {
        const result = await chrome.storage.local.get(['frequentlyUsedEmojis']);
        const frequentlyUsed = result.frequentlyUsedEmojis || [];
        EMOJI_CATEGORIES.frequently = frequentlyUsed.map(item => item.emoji);
      } catch (error) {
        console.error('Failed to load frequently used emojis:', error);
        EMOJI_CATEGORIES.frequently = [];
      }
    }

    emojiContent.innerHTML = '';

    Object.keys(EMOJI_CATEGORIES).forEach(category => {
      const categoryDiv = document.createElement('div');
      categoryDiv.className = 'emoji-category';
      categoryDiv.dataset.category = category;

      const titleDiv = document.createElement('div');
      titleDiv.className = 'category-title';
      titleDiv.textContent = chrome.i18n.getMessage(`emoji_category_${category}`) || category;
      categoryDiv.appendChild(titleDiv);

      const emojiGrid = document.createElement('div');
      emojiGrid.className = 'emoji-grid';

      EMOJI_CATEGORIES[category].forEach(emoji => {
        const emojiItem = document.createElement('div');
        emojiItem.className = 'emoji-item';
        emojiItem.textContent = emoji;
        emojiItem.dataset.emoji = emoji;
        emojiGrid.appendChild(emojiItem);
      });

      categoryDiv.appendChild(emojiGrid);
      emojiContent.appendChild(categoryDiv);
    });

    const loadingSpinner = emojiContent.querySelector('.loading-spinner');
    if (loadingSpinner) {
      loadingSpinner.remove();
    }

    const selectedCategory = emojiContent.querySelector(`[data-category="${categoryName}"]`);
    if (selectedCategory) {
      selectedCategory.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  }

  emojiContent.addEventListener('click', (event) => {
    const emojiItem = event.target.closest('.emoji-item');
    if (emojiItem) {
      const emoji = emojiItem.dataset.emoji;
      if (emoji) {
        selectEmoji(emoji);
      }
    }
  });

  function selectEmoji(emoji) {
    faviconBox.querySelector('.emoji-favicon')?.remove();
    currentFavicon.style.display = 'none';

    const emojiFavicon = document.createElement('div');
    emojiFavicon.className = 'emoji-favicon';
    emojiFavicon.textContent = emoji;
    faviconBox.appendChild(emojiFavicon);

    selectedEmoji = emoji;

    addToFrequentlyUsed(emoji);

    if (isInSearchMode()) {
      const searchInput = document.querySelector('.search-input');
      if (searchInput) {
        searchInput.value = '';
      }
      clearSearch(document.querySelector('.search-input'), emojiContent);
    }

    updateActiveTab('frequently');

    hideEmojiPicker();
    faviconBox.classList.remove('active');
  }

  function hideEmojiPicker() {
    emojiPicker.style.display = 'none';
    faviconBox.classList.remove('active');

    if (isInSearchMode()) {
      const searchInput = document.querySelector('.search-input');
      if (searchInput) {
        searchInput.value = '';
      }
      clearSearch(document.querySelector('.search-input'), emojiContent);
    }
  }

  const emojiTabs = document.querySelector('.emoji-tabs');
  emojiTabs.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab');
    if (tab) {
      const categoryName = tab.dataset.category;
      isClickScroll = true;
      updateActiveTab(categoryName);

      const selectedCategory = emojiContent.querySelector(`[data-category="${categoryName}"]`);
      if (selectedCategory) {
        selectedCategory.scrollIntoView({ behavior: 'instant', block: 'start' });
      }

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        isClickScroll = false;
      }, 500);
    }
  });

  let scrollTimer = null;

  emojiContent.addEventListener('scroll', () => {
    if (isClickScroll) return;

    if (scrollTimer) return;

    scrollTimer = setTimeout(() => {
      const containerRect = emojiContent.getBoundingClientRect();
      const containerTop = containerRect.top;

      const categories = emojiContent.querySelectorAll('.emoji-category');
      let visibleCategory = null;

      for (const category of categories) {
        const rect = category.getBoundingClientRect();
        const relativeTop = rect.top - containerTop;

        if (relativeTop <= 10) {
          visibleCategory = category.dataset.category;
        }
      }

      if (visibleCategory) {
        updateActiveTab(visibleCategory);
      }

      scrollTimer = null;
    }, 100);
  });

  function updateActiveTab(categoryName) {
    const tabs = document.querySelectorAll('.emoji-tabs .tab');
    tabs.forEach(tab => {
      if (tab.dataset.category === categoryName) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });
  }

  document.addEventListener('click', function(event) {
    const isClickInside = faviconBox.contains(event.target) ||
                         emojiPicker.contains(event.target);
    if (!isClickInside) {
      hideEmojiPicker();
    }
  });

  function initEmojiTabs() {
    const emojiTabs = document.querySelector('.emoji-tabs');
    if (!emojiTabs) return;

    emojiTabs.innerHTML = '';

    const categories = [
      { id: 'frequently', emoji: '🕒' },
      { id: 'smileys', emoji: '😀' },
      { id: 'animals', emoji: '🐱' },
      { id: 'food', emoji: '🍎' },
      { id: 'activity', emoji: '⚽' },
      { id: 'travel', emoji: '🚗' },
      { id: 'objects', emoji: '💡' },
      { id: 'symbols', emoji: '❤️' },
      { id: 'flags', emoji: '🏁' }
    ];

    categories.forEach(({ id, emoji }) => {
      const tab = document.createElement('div');
      tab.className = 'tab';
      tab.dataset.category = id;
      tab.setAttribute('title', chrome.i18n.getMessage(`emoji_category_${id}`));
      tab.textContent = emoji;

      if (id === 'frequently') {
        tab.classList.add('active');
      }

      emojiTabs.appendChild(tab);
    });
  }

  initEmojiTabs();
}

// Upstream passed already-translated text here and treated every message as an error; fixed.
function showMessage(text, type = 'success') {
  const messageElement = document.getElementById('message');
  if (!messageElement) return;
  messageElement.textContent = text || '';
  messageElement.className = `message ${type}`;
  setTimeout(() => {
    messageElement.textContent = '';
    messageElement.className = 'message';
  }, 3000);
}

document.getElementById('settingsIcon').addEventListener('click', function() {
  chrome.tabs.create({ url: 'html/settings.html' });
});
