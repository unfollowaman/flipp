(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./genie-mesh.js'),
      require('./genie-coordinator.js'),
      require('./genie-snapshot.js'),
      require('./genie-renderer.js')
    );
  } else {
    root.FlippGenieNavigation = factory(
      root.FlippGenieMesh,
      root.FlippGenieCoordinator,
      root.FlippGenieSnapshot,
      root.FlippGenieRenderer
    );
  }
})(typeof self !== 'undefined' ? self : this, function (meshLib, coordLib, snapLib, renderLib) {
  'use strict';

  var HOST_GLOBAL_KEY = '__flippGenieHost';

  function isReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function isDarkMode() {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }

  function rectToBox(r) {
    if (!r) return null;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }

  function resolveParentBackUrl(pathname, logoEl, referrer) {
    if (referrer && typeof window !== 'undefined' && window.location && window.location.href) {
      try {
        var curUrl = new URL(window.location.href);
        var refUrl = new URL(referrer, curUrl.href);
        if (refUrl.origin === curUrl.origin && refUrl.href !== curUrl.href) {
          return refUrl.href;
        }
      } catch (_) {}
    }
    var rootHref = './';
    if (logoEl && typeof logoEl.getAttribute === 'function' && logoEl.getAttribute('href')) {
      rootHref = logoEl.getAttribute('href');
    }
    var p = pathname || '/';
    if (/\/tools\/[^/]+/i.test(p)) {
      return new URL('../', window.location.href).href;
    }
    if (/\/blog\/[^/]+/i.test(p)) {
      return new URL('../', window.location.href).href;
    }
    return new URL(rootHref, window.location.href).href;
  }

  function initBackExitHost() {
    var backBtn = document.getElementById('nav-back-btn');
    if (!backBtn) return null;

    var rootOwnerId = 'back-exit-screen';
    var anchorRegistry = coordLib.createAnchorRegistry();
    var activeBackButtonRect = null;
    var exitInProgress = false;
    var prewarmedFrame = null;
    var prewarmedLoaded = false;

    var overlayHost = document.createElement('div');
    overlayHost.id = 'genie-transition-host';
    overlayHost.className = 'genie-transition-host';
    overlayHost.setAttribute('aria-hidden', 'true');
    overlayHost.hidden = true;
    document.body.appendChild(overlayHost);

    var renderer = renderLib.createGenieOverlayRenderer(overlayHost);
    var rafId = null;

    var coordinator = coordLib.createTransitionCoordinator({
      onRestoreBackdrop: function () {},
      onCompleteEnter: function () {},
      onCompleteExit: function () {}
    });

    function runTick(nowMs) {
      var res = coordinator.step(nowMs);
      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var dpr = window.devicePixelRatio || 1;

      renderer.renderFrame(res, vw, vh, dpr, isDarkMode());

      if (res.hasWork) {
        overlayHost.hidden = false;
        rafId = window.requestAnimationFrame(runTick);
      } else {
        renderer.clear();
        overlayHost.hidden = true;
        rafId = null;
      }
    }

    function ensureAnimationLoop() {
      overlayHost.hidden = false;
      if (!rafId) {
        rafId = window.requestAnimationFrame(runTick);
      }
    }

    anchorRegistry.registerBackAnchor(rootOwnerId, function () {
      return rectToBox(backBtn.getBoundingClientRect());
    });

    function getTargetParentUrl() {
      return resolveParentBackUrl(
        window.location.pathname,
        document.querySelector('a.logo'),
        document.referrer
      );
    }

    function ensureBackdropFrame(parentUrl) {
      if (prewarmedFrame && prewarmedFrame.dataset.parentUrl === parentUrl) {
        return prewarmedFrame;
      }
      if (prewarmedFrame && prewarmedFrame.parentNode) {
        prewarmedFrame.parentNode.removeChild(prewarmedFrame);
      }
      prewarmedLoaded = false;
      var bgFrame = document.createElement('iframe');
      bgFrame.className = 'genie-backdrop-frame';
      bgFrame.setAttribute('title', 'Flipp Parent Backdrop');
      bgFrame.dataset.parentUrl = parentUrl;
      bgFrame.src = parentUrl;
      bgFrame.addEventListener('load', function () {
        prewarmedLoaded = true;
      });
      document.body.appendChild(bgFrame);
      prewarmedFrame = bgFrame;
      return bgFrame;
    }

    function triggerBackExit(backBtnEl) {
      if (exitInProgress) return;
      var parentUrl = getTargetParentUrl();

      if (isReducedMotion()) {
        exitInProgress = true;
        window.location.href = parentUrl;
        return;
      }

      exitInProgress = true;

      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var measuredRect = backBtnEl ? rectToBox(backBtnEl.getBoundingClientRect()) : null;
      var normAnchor = meshLib.normalizeAnchorRect(
        measuredRect || anchorRegistry.getBackAnchorRect(vw, vh),
        vw,
        vh
      );
      activeBackButtonRect = normAnchor;

      var detailSnapshot = snapLib.captureDocumentSnapshot(document, window, vw, vh);
      var fallbackBg = snapLib.resolveFallbackBackground(document, window);
      if (detailSnapshot && renderer.prepareSnapshot) {
        renderer.prepareSnapshot(detailSnapshot);
      }

      var bgFrame = ensureBackdropFrame(parentUrl);
      var started = false;

      function startForwardSuction() {
        if (started) return;
        started = true;
        clearTimeout(fallbackTimer);

        var cWin = bgFrame.contentWindow;
        var raf = (cWin && cWin.requestAnimationFrame) || window.requestAnimationFrame;
        raf(function () {
          bgFrame.classList.add('is-visible');
          document.documentElement.classList.add('genie-exiting-cold');

          // Hide active page nodes except live backdrop frame + WebGL overlay host
          var kids = document.body.children;
          for (var i = 0; i < kids.length; i++) {
            var el = kids[i];
            if (el !== bgFrame && el !== overlayHost) {
              el.style.visibility = 'hidden';
            }
          }

          coordinator.startExitTransition({
            anchorKey: rootOwnerId,
            anchorRect: normAnchor,
            fallbackColor: fallbackBg,
            snapshot: detailSnapshot,
            nowMs: performance.now(),
            onComplete: function () {
              // Keep live backdrop visible through full 230ms Gulp Ripple before navigating
              setTimeout(function () {
                window.location.href = parentUrl;
              }, coordLib.GULP_RIPPLE_DURATION_MS);
            }
          });
          ensureAnimationLoop();
        });
      }

      var fallbackTimer = setTimeout(function () {
        if (!started) {
          started = true;
          window.location.href = parentUrl;
        }
      }, 1200);

      if (prewarmedLoaded) {
        startForwardSuction();
      } else {
        bgFrame.addEventListener('load', startForwardSuction, { once: true });
      }
    }

    if (backBtn) {
      // Pre-warm parent backdrop quietly on press so Forward Genie begins instantaneously on click
      backBtn.addEventListener('pointerdown', function () {
        if (!isReducedMotion() && !exitInProgress) {
          ensureBackdropFrame(getTargetParentUrl());
        }
      }, { passive: true });

      backBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        triggerBackExit(backBtn);
      });
    }

    var hostApi = {
      coordinator: coordinator,
      anchorRegistry: anchorRegistry,
      registerBackAnchor: anchorRegistry.registerBackAnchor,
      unregisterBackAnchor: anchorRegistry.unregisterBackAnchor,
      triggerBackExit: triggerBackExit,
      getActiveBackAnchorRect: function () { return activeBackButtonRect; }
    };
    window[HOST_GLOBAL_KEY] = hostApi;
    return hostApi;
  }

  function bootstrap() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    if (!window[HOST_GLOBAL_KEY]) {
      return initBackExitHost();
    }
    return window[HOST_GLOBAL_KEY];
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
      bootstrap();
    }
  }

  return {
    bootstrap: bootstrap,
    resolveParentBackUrl: resolveParentBackUrl
  };
});
