# Notice

This project is a modified version of windsgone/TabRenameWiz (https://github.com/windsgone/TabRenameWiz), version 1.4.0, commit 46a9a04482d3eea4b2254cbd2c5a685fb901dd4a.

The upstream README states "MIT License". The upstream repository does not include a LICENSE file or a named copyright holder. This notice preserves that attribution. Treat the licensing as unconfirmed until the upstream author supplies license text.

## Changes from upstream (phase 1)

- background.js: title guard (a MutationObserver on the document head re-applies the saved title if a site rewrites it).
- background.js: navigation events from sub-frames are ignored, so an iframe URL can no longer rename the tab.
- urlMatcher.js: saved URLs are HTML-escaped before rendering in the popup.
- settings.js: the settings table is built with textContent and DOM nodes instead of innerHTML.

## Not changed

- Permissions (tabs, scripting, activeTab, storage, webNavigation, <all_urls>).
- Storage format (chrome.storage.local: tabHistory, faviconHistory, frequentlyUsedEmojis).
- No network code was added; the extension still makes no requests of its own.

## Planned (phase 2)

- Strip query strings and fragments before saving URLs.
- Regex match mode.
- JSON import and export of rules.
- Narrow host access.
