(function () {
    'use strict';
    if (window.jellyfinShortsNavigation) return;
    window.jellyfinShortsNavigation = true;
    var scheduled = false;
    var retry;
    var selector = '[data-shorts-navigation]';
    var style = document.createElement('style');
    style.textContent = '.shorts-navbar-button[data-shorts-navigation]{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:48px;height:48px;padding:12px;box-sizing:border-box;border:0;border-radius:50%;background:transparent;color:inherit;text-decoration:none;cursor:pointer;vertical-align:middle}.shorts-navbar-button[data-shorts-navigation]:hover{background:rgba(255,255,255,.12)}.shorts-navbar-button[data-shorts-navigation]:focus-visible{outline:2px solid currentColor;outline-offset:-3px}.shorts-navbar-button[data-shorts-navigation]>svg{display:block;width:24px;height:24px;flex-shrink:0;fill:currentColor}';
    document.head.appendChild(style);
    function createLink(modern) {
        var link = document.createElement('a');
        link.href = '#/userpluginsettings.html?pageUrl=/Shorts/Page';
        link.className = modern
            ? 'MuiButtonBase-root MuiIconButton-root MuiIconButton-colorInherit shorts-navbar-button'
            : 'headerButton headerButtonRight paper-icon-button-light emby-button shorts-navbar-button';
        link.dataset.shortsNavigation = 'true';
        link.setAttribute('aria-label', 'Shorts');
        link.title = 'Shorts';
        var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        icon.setAttribute('viewBox', '0 0 24 24');
        icon.setAttribute('aria-hidden', 'true');
        icon.setAttribute('focusable', 'false');
        var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M6 1h12a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm0 2v2h3V3H6zm5 0v2h2V3h-2zm4 0v2h3V3h-3zM6 19v2h3v-2H6zm5 0v2h2v-2h-2zm4 0v2h3v-2h-3zM6 7v10h12V7H6zm4 2 6 3-6 3V9z');
        path.setAttribute('fill-rule', 'evenodd');
        icon.appendChild(path);
        link.appendChild(icon);
        return link;
    }
    function sync() {
        clearTimeout(retry);
        var api = window.ApiClient;
        if (!api || !api.getCurrentUserId) { retry = setTimeout(sync, 250); return; }
        var signedIn;
        try { signedIn = api.getCurrentUserId(); } catch (_) { retry = setTimeout(sync, 250); return; }
        if (!signedIn) {
            document.querySelectorAll(selector).forEach(function (link) { link.remove(); });
            return;
        }
        var targets = new Map();
        document.querySelectorAll('.headerRight').forEach(function (header) { targets.set(header, false); });
        // Modern Jellyfin uses an MUI toolbar rather than .headerRight. Insert in
        // the actions group immediately before the profile button's group.
        document.querySelectorAll('.MuiAppBar-root .MuiToolbar-root').forEach(function (toolbar) {
            var profile = toolbar.querySelector('[aria-controls="app-user-menu"]');
            if (!profile) return;
            var group = profile;
            while (group.parentElement && group.parentElement !== toolbar) group = group.parentElement;
            var actions = group.previousElementSibling;
            if (actions && actions.matches('div') && actions.querySelector('button,a')) targets.set(actions, true);
            else targets.set(toolbar, true);
        });
        targets.forEach(function (modern, target) {
            if (!target.querySelector(selector)) target.prepend(createLink(modern));
        });
    }
    new MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(function () { scheduled = false; sync(); });
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', sync);
    sync();
})();
