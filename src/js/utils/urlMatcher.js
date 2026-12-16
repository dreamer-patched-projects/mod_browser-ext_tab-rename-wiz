/**
 * URL match rules and the match-rule UI.
 * Modified from windsgone/TabRenameWiz 1.4.0 (46a9a04): saved URLs are HTML-escaped. See NOTICE.md.
 */

const MATCH_RULES = {
  EQUALS: 'equals',
  STARTS_WITH: 'startsWith',
  ENDS_WITH: 'endsWith',
  CONTAINS: 'contains'
};

const MATCH_RULE_I18N_KEYS = {
  [MATCH_RULES.EQUALS]: 'matchRuleEquals',
  [MATCH_RULES.STARTS_WITH]: 'matchRuleStartsWith',
  [MATCH_RULES.ENDS_WITH]: 'matchRuleEndsWith',
  [MATCH_RULES.CONTAINS]: 'matchRuleContains'
};

const DEFAULT_I18N_TEXTS = {
  matchRuleEquals: 'is',
  matchRuleStartsWith: 'starts with',
  matchRuleEndsWith: 'ends with',
  matchRuleContains: 'contains',
  urlMatchRuleTitle: 'URL',
  urlMatchRuleExpand: 'Edit rule',
  urlMatchRuleCollapse: 'Collapse',
  urlMatchRuleCondition: 'Condition',
  urlMatchRuleAddress: 'URL address',
  urlMatchRuleMatched: 'Matched from rule',
  rulePriorityInfo: 'Higher priority rules will be applied first.'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMatchRuleText(rule) {
  const key = MATCH_RULE_I18N_KEYS[rule] || MATCH_RULE_I18N_KEYS[MATCH_RULES.EQUALS];
  return chrome.i18n.getMessage(key) || DEFAULT_I18N_TEXTS[key];
}

function isUrlMatched(currentUrl, targetUrl, matchRule) {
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
    case MATCH_RULES.EQUALS:
    default:
      return currentUrl === targetUrl;
  }
}

function createUrlMatcherUI(container, initialState = {}, onChange = () => {}) {
  const state = {
    matchRule: initialState.matchRule || MATCH_RULES.EQUALS,
    customUrl: initialState.customUrl || '',
    expanded: false,
    isMatched: initialState.isMatched || false,
    currentUrl: initialState.currentUrl || '',
    ...initialState
  };

  const matcherContainer = document.createElement('div');
  matcherContainer.className = 'url-matcher';

  updateUI();

  container.prepend(matcherContainer);

  function updateUI() {
    if (state.expanded) {
      matcherContainer.innerHTML = `
        <div class="url-matcher-header">
          <span data-i18n="urlMatchRuleTitle">${getI18nText('urlMatchRuleTitle')}</span>
          <button type="button" class="url-matcher-collapse">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="18 15 12 9 6 15"></polyline>
            </svg>
          </button>
        </div>
        <div class="url-matcher-radio-group">
          ${Object.values(MATCH_RULES).map(rule => `
            <label class="url-matcher-radio ${state.matchRule === rule ? 'active' : ''}">
              <input type="radio" name="matchRule" value="${rule}" ${state.matchRule === rule ? 'checked' : ''}>
              <span data-i18n="${MATCH_RULE_I18N_KEYS[rule]}">${getMatchRuleText(rule)}</span>
            </label>
          `).join('')}
        </div>
        <div class="url-matcher-url">
          <input type="text" class="url-matcher-input" value="${escapeHtml(state.customUrl)}" placeholder="https://">
        </div>
        <div class="url-matcher-divider" style="width: 310px; height: 1px; background-color: #F8F8F8; margin: 15px auto;"></div>
      `;

      matcherContainer.querySelector('.url-matcher-collapse').addEventListener('click', collapse);

      matcherContainer.querySelectorAll('input[name="matchRule"]').forEach(radio => {
        radio.addEventListener('change', function() {
          state.matchRule = this.value;
          updateRadioButtons();
          onChange(state);
        });
      });

      const urlInput = matcherContainer.querySelector('.url-matcher-input');
      urlInput.addEventListener('input', function() {
        state.customUrl = this.value;
        onChange(state);
      });

    } else {
      matcherContainer.innerHTML = `
        <div class="url-matcher-collapsed">
          <span class="url-matcher-title" data-i18n="urlMatchRuleTitle">${getI18nText('urlMatchRuleTitle')}</span>
          <span class="url-matcher-rule" data-i18n="${MATCH_RULE_I18N_KEYS[state.matchRule]}">${getMatchRuleText(state.matchRule)}</span>
          <span class="url-matcher-value">${escapeHtml(state.customUrl)}</span>
          <button type="button" class="url-matcher-expand">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
        </div>
      `;

      matcherContainer.querySelector('.url-matcher-expand').addEventListener('click', expand);
    }
  }

  function updateRadioButtons() {
    matcherContainer.querySelectorAll('.url-matcher-radio').forEach(label => {
      const radio = label.querySelector('input');
      if (radio.value === state.matchRule) {
        label.classList.add('active');
      } else {
        label.classList.remove('active');
      }
    });
  }

  function expand() {
    state.expanded = true;
    updateUI();
  }

  function collapse() {
    state.expanded = false;
    updateUI();
  }

  function getI18nText(key) {
    return chrome.i18n.getMessage(key) || DEFAULT_I18N_TEXTS[key];
  }

  function setState(newState) {
    Object.assign(state, newState);
    updateUI();
  }

  function getState() {
    return { ...state };
  }

  return {
    expand,
    collapse,
    setState,
    getState,
    isMatched: (url) => isUrlMatched(url, state.customUrl, state.matchRule)
  };
}

export {
  MATCH_RULES,
  getMatchRuleText,
  isUrlMatched,
  createUrlMatcherUI
};
