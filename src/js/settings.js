// Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04): table built with DOM nodes and textContent. See NOTICE.md.

document.addEventListener('DOMContentLoaded', function() {
  try {
    initI18n();
    document.title = chrome.i18n.getMessage('settingsTitle');
    loadHistory();
  } catch (error) {
    console.error('Settings init failed:', error);
  }
});

function initI18n() {
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const message = element.getAttribute('data-i18n');
    element.textContent = chrome.i18n.getMessage(message);
  });
}

function loadHistory() {
  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function(result) {
    try {
      const history = result.tabHistory || {};
      const faviconHistory = result.faviconHistory || {};
      const tbody = document.querySelector('#historyTable tbody');

      if (!tbody) {
        return;
      }

      tbody.textContent = '';

      Object.entries(history).forEach(([url, item], index) => {
        try {
          tbody.appendChild(createTableRow(url, item, index, faviconHistory[url]));
        } catch (error) {
          console.error('Row render failed:', error);
        }
      });

      attachDeleteHandlers();
      initI18n();
    } catch (error) {
      console.error('History load failed:', error);
    }
  });
}

function isSafeImageSrc(src) {
  return typeof src === 'string' && /^(https?:|data:image\/)/i.test(src);
}

function createTableRow(url, item, index, faviconData) {
  const row = document.createElement('tr');

  const addCell = (text, className) => {
    const td = document.createElement('td');
    if (className) td.className = className;
    if (text !== undefined) td.textContent = text;
    row.appendChild(td);
    return td;
  };

  addCell(String(index + 1));
  addCell(item.originalTitle || '');
  addCell(item.newTitle || '');

  const originalCell = addCell(undefined, 'favicon-cell');
  const originalFavicon = document.createElement('div');
  originalFavicon.className = 'favicon-display';
  if (isSafeImageSrc(item.originalFaviconUrl)) {
    const img = document.createElement('img');
    img.alt = 'original favicon';
    img.src = item.originalFaviconUrl;
    originalFavicon.appendChild(img);
  }
  originalCell.appendChild(originalFavicon);

  const newCell = addCell(undefined, 'favicon-cell');
  const newFavicon = document.createElement('div');
  newFavicon.className = 'favicon-display';
  if (faviconData && faviconData.emoji) {
    const emojiDiv = document.createElement('div');
    emojiDiv.className = 'emoji-favicon';
    emojiDiv.textContent = faviconData.emoji;
    newFavicon.appendChild(emojiDiv);
  }
  newCell.appendChild(newFavicon);

  const ruleCell = addCell(undefined);
  const ruleSpan = document.createElement('span');
  ruleSpan.className = 'match-rule';
  ruleSpan.textContent = getMatchRuleText(item.matchRule || 'equals');
  ruleCell.appendChild(ruleSpan);

  addCell(item.customUrl || url);

  const deleteCell = addCell(undefined);
  const deleteButton = document.createElement('button');
  deleteButton.className = 'delete-btn';
  deleteButton.setAttribute('data-url', url);
  deleteButton.textContent = chrome.i18n.getMessage('deleteButton');
  deleteCell.appendChild(deleteButton);

  return row;
}

function getMatchRuleText(rule) {
  const ruleKeys = {
    'equals': 'matchRuleEquals',
    'startsWith': 'matchRuleStartsWith',
    'endsWith': 'matchRuleEndsWith',
    'contains': 'matchRuleContains'
  };

  const key = ruleKeys[rule] || ruleKeys['equals'];
  return chrome.i18n.getMessage(key);
}

function attachDeleteHandlers() {
  document.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      const url = this.getAttribute('data-url');

      if (url && confirm(chrome.i18n.getMessage('deleteConfirm'))) {
        deleteRecord(url);
      }
    });
  });
}

function deleteRecord(url) {
  if (!url) {
    return;
  }

  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function(result) {
    try {
      const tabHistory = result.tabHistory || {};
      const faviconHistory = result.faviconHistory || {};

      if (!(url in tabHistory)) {
        return;
      }

      delete tabHistory[url];
      delete faviconHistory[url];

      chrome.storage.local.set({
        tabHistory: tabHistory,
        faviconHistory: faviconHistory
      }, function() {
        if (chrome.runtime.lastError) {
          return;
        }
        loadHistory();
      });
    } catch (error) {
      console.error('Delete failed:', error);
    }
  });
}
