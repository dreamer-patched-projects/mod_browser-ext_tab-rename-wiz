# Notice

This project is a modified version of windsgone/TabRenameWiz (https://github.com/windsgone/TabRenameWiz), version 1.4.0, commit 46a9a04482d3eea4b2254cbd2c5a685fb901dd4a.

The upstream README states "MIT License". The upstream repository does not include a LICENSE file or a named copyright holder. This notice preserves that attribution. Treat the licensing as unconfirmed until the upstream author supplies license text.

## Changes from upstream

### Phase 1 (7b60f1b)

- background.js: title guard (a MutationObserver on the document head re-applies the saved title if a site rewrites it).
- background.js: navigation events from sub-frames are ignored, so an iframe URL can no longer rename the tab.
- urlMatcher.js: saved URLs are HTML-escaped before rendering in the popup.
- settings.js: the settings table is built with textContent and DOM nodes instead of innerHTML.

### Phase 2 (1b57e36, version 1.5.0)

- Rules are saved under the URL without query string, fragment or userinfo (scheme, host and path only). Matching checks both the full and the stripped page URL, so existing rules keep working.
- Regex match rule (lowest priority). Invalid patterns never match, and the popup refuses to save them.
- New utils/matching.js holds the matching logic, the title guard and URL normalization. The background script is now an ES module.
- popup.js: applies the title guard on save, so a rename holds immediately. Removed dead code (saveSettings, getOriginalState, a duplicate matcher). Fixed showMessage, which blanked all status messages and marked every message as an error.
- settings.js: export rules to JSON, import rules from JSON (validated: known rule types only, string fields only, prototype keys rejected), and a tool that removes query strings from already-saved rules.
- manifest.json: background type module.

### Phase 3 (b6d2783, version 1.5.1)

- "Rename tab..." item in the page right-click menu, and in the tab strip menu on Chrome 150 and newer. One menu item only.
- Keyboard shortcut Alt+Shift+R opens the rename popup (changeable at chrome://extensions/shortcuts).
- New permission: contextMenus.

## Not changed

- Other permissions, including <all_urls> host access. Narrowing it needs a per-site permission flow and is deferred.
- Storage format (chrome.storage.local: tabHistory, faviconHistory, frequentlyUsedEmojis). Imported and exported files use the same shape.
- No network code was added; the extension still makes no requests of its own.

## Status

- Version 1.5.1 was loaded unpacked and tested by the owner on 2026-12-16; rename, the right-click item and the title guard worked. The project is treated as feature complete.

## Known limits

- The popup's rule selector has five options; the stylesheet was written for four, so the layout may need a CSS tweak.
- The label for the regex option falls back to English because no locale entry was added.
- Rules saved in older versions keep their query strings until you run "Remove query strings from saved rules" in settings.
- A badly written regex can be slow, because it runs in the extension on every page event.
- The context menu is created on install or update, so reload the extension after changing the code.
