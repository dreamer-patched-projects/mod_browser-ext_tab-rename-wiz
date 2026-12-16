// Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04). See NOTICE.md.
// Phase 1: table built with DOM nodes and textContent.
// Phase 2: export, import and "remove query strings" tools; regex rule label.

const KNOWN_RULES = ['equals', 'startsWith', 'endsWith', 'contains', 'regex'];
const BLOCKED_KEYS = ['__proto__', 'constructor', 'prototype'];

// Same behaviour as normalizeUrl in utils/matching.js (this page is loaded as a classic script, so it cannot import).
function normalizeUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.origin + u.pathname;
    }
  } catch (e) {
    // leave unchanged
  }
  return url;
}

document.addEventListener('DOMContentLoaded', function() {
  try {
    initI18n();
    document.title = chrome.i18n.getMessage('settingsTitle');
    addToolbar();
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

function addToolbar() {
  const table = document.querySelector('#historyTable');
  if (!table || document.getElementById('trwToolbar')) {
    return;
  }

  const toolbar = document.createElement('div');
  toolbar.id = 'trwToolbar';
  toolbar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0;';

  const makeButton = (label, handler) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', handler);
    toolbar.appendChild(button);
  };

  makeButton('Export rules', exportRules);
  makeButton('Import rules', () => fileInput.click());
  makeButton('Remove query strings from saved rules', scrubQueryStrings);

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'application/json,.json';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (file) {
      importRules(file);
    }
    fileInput.value = '';
  });
  toolbar.appendChild(fileInput);

  const status = document.createElement('span');
  status.id = 'trwStatus';
  toolbar.appendChild(status);

  table.parentNode.insertBefore(toolbar, table);
}

function setStatus(text) {
  const status = document.getElementById('trwStatus');
  if (status) {
    status.textContent = text;
  }
}

function exportRules() {
  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function(result) {
    const payload = {
      format: 'tab-rename-wiz-mod',
      version: 1,
      exportedAt: new Date().toISOString(),
      tabHistory: result.tabHistory || {},
      faviconHistory: result.faviconHistory || {}
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'tab-rename-rules.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus('Exported ' + Object.keys(payload.tabHistory).length + ' rules. The file contains your saved URLs.');
  });
}

function sanitizeImported(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Not a rules file');
  }
  const tabHistory = {};
  const faviconHistory = {};

  Object.entries(data.tabHistory || {}).forEach(([url, item]) => {
    if (BLOCKED_KEYS.includes(url) || !item || typeof item.newTitle !== 'string') {
      return;
    }
    tabHistory[url] = {
      newTitle: item.newTitle,
      matchRule: KNOWN_RULES.includes(item.matchRule) ? item.matchRule : 'equals',
      customUrl: typeof item.customUrl === 'string' ? item.customUrl : url,
      timestamp: Number.isFinite(item.timestamp) ? item.timestamp : Date.now()
    };
  });

  Object.entries(data.faviconHistory || {}).forEach(([url, item]) => {
    if (BLOCKED_KEYS.includes(url) || !item || typeof item.emoji !== 'string' || item.emoji.length > 16) {
      return;
    }
    faviconHistory[url] = { emoji: item.emoji };
  });

  return { tabHistory, faviconHistory };
}

function importRules(file) {
  const reader = new FileReader();
  reader.onload = function() {
    let imported;
    try {
      imported = sanitizeImported(JSON.parse(String(reader.result)));
    } catch (error) {
      setStatus('Import failed: ' + error.message);
      return;
    }
    const count = Object.keys(imported.tabHistory).length;
    if (count === 0) {
      setStatus('Import failed: no valid rules found.');
      return;
    }
    if (!confirm('Import ' + count + ' rules? Rules with the same URL will be overwritten.')) {
      return;
    }
    chrome.storage.local.get(['tabHistory', 'faviconHistory'], function(result) {
      chrome.storage.local.set({
        tabHistory: Object.assign({}, result.tabHistory || {}, imported.tabHistory),
        faviconHistory: Object.assign({}, result.faviconHistory || {}, imported.faviconHistory)
      }, function() {
        setStatus(chrome.runtime.lastError ? 'Import failed.' : 'Imported ' + count + ' rules.');
        loadHistory();
      });
    });
  };
  reader.onerror = function() {
    setStatus('Import failed: could not read the file.');
  };
  reader.readAsText(file);
}

function scrubQueryStrings() {
  chrome.storage.local.get(['tabHistory', 'faviconHistory'], function(result) {
    const tabHistory = result.tabHistory || {};
    const faviconHistory = result.faviconHistory || {};
    const newTabHistory = {};
    const newFaviconHistory = {};
    let changed = 0;

    Object.entries(tabHistory).forEach(([url, item]) => {
      if (BLOCKED_KEYS.includes(url)) {
        return;
      }
      const key = normalizeUrl(url);
      const copy = Object.assign({}, item);
      if ((copy.matchRule || 'equals') === 'equals' && typeof copy.customUrl === 'string') {
        copy.customUrl = normalizeUrl(copy.customUrl);
      }
      if (key !== url || copy.customUrl !== item.customUrl) {
        changed++;
      }
      const existing = newTabHistory[key];
      if (!existing || (copy.timestamp || 0) >= (existing.timestamp || 0)) {
        newTabHistory[key] = copy;
      }
    });

    Object.entries(faviconHistory).forEach(([url, item]) => {
      if (BLOCKED_KEYS.includes(url)) {
        return;
      }
      newFaviconHistory[normalizeUrl(url)] = item;
    });

    if (changed === 0) {
      setStatus('Nothing to change.');
      return;
    }
    if (!confirm(changed + ' rules contain query strings or fragments. Remove them? Rules that become identical are merged (the newest is kept).')) {
      return;
    }
    chrome.storage.local.set({ tabHistory: newTabHistory, faviconHistory: newFaviconHistory }, function() {
      setStatus(chrome.runtime.lastError ? 'Failed.' : 'Cleaned ' + changed + ' rules.');
      loadHistory();
    });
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
    'contains': 'matchRuleContains',
    'regex': 'matchRuleRegex'
  };

  const key = ruleKeys[rule] || ruleKeys['equals'];
  return chrome.i18n.getMessage(key) || (rule === 'regex' ? 'regex' : rule);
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
