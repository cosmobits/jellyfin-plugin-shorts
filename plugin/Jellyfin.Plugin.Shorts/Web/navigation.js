(function () {
    'use strict';
    if (window.jellyfinShortsNavigation) return;
    window.jellyfinShortsNavigation = true;
    function sync() {
        var api = window.ApiClient;
        var signedIn = api && api.getCurrentUserId && api.getCurrentUserId();
        document.querySelectorAll('.headerRight').forEach(function (header) {
            var existing = header.querySelector('[data-shorts-navigation]');
            if (!signedIn) { if (existing) existing.remove(); return; }
            if (existing) return;
            var link = document.createElement('a');
            link.href = '#/userpluginsettings.html?pageUrl=/Shorts/Page';
            link.className = 'paper-icon-button-light emby-button';
            link.dataset.shortsNavigation = 'true';
            link.setAttribute('aria-label', 'Shorts');
            link.title = 'Shorts';
            var icon = document.createElement('span');
            icon.className = 'material-icons video_library';
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = 'video_library';
            link.appendChild(icon);
            header.prepend(link);
        });
    }
    var scheduled = false;
    new MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(function () { scheduled = false; sync(); });
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', sync);
    sync();
})();
