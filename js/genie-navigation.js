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

  function parseRgbTriplet(colorStr) {
    if (!colorStr) return null;
    var m = String(colorStr).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (!m) return null;
    var a = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (a < 0.05) return null;
    return [Math.round(parseFloat(m[1])), Math.round(parseFloat(m[2])), Math.round(parseFloat(m[3]))];
  }

  function extractCardSeedColor(cardEl) {
    if (!cardEl || typeof window === 'undefined') return [139, 92, 246];
    try {
      var badge = cardEl.querySelector('.tool-card-badge, .blog-card-badge, .featured-badge');
      if (badge) {
        var badgeRgb = parseRgbTriplet(window.getComputedStyle(badge).backgroundColor);
        if (badgeRgb) return badgeRgb;
      }
      var cardRgb = parseRgbTriplet(window.getComputedStyle(cardEl).backgroundColor);
      if (cardRgb && !(cardRgb[0] > 245 && cardRgb[1] > 245 && cardRgb[2] > 245)) {
        return cardRgb;
      }
    } catch (_) {}
    return [139, 92, 246];
  }

  function extractCardCornerRadius(cardEl) {
    if (!cardEl || typeof window === 'undefined') return 16;
    try {
      var r = parseFloat(window.getComputedStyle(cardEl).borderTopLeftRadius);
      if (isFinite(r) && r > 0) return r;
    } catch (_) {}
    return 16;
  }

  function resolveParentBackUrl(pathname, logoEl) {
    var rootHref = './';
    if (logoEl && logoEl.getAttribute('href')) {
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

  function initInChildFrame(topHost) {
    var ownerId = 'child-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    var backBtn = document.getElementById('nav-back-btn');

    function reportBackAnchor() {
      if (!backBtn) return;
      topHost.registerBackAnchor(ownerId, function () {
        var r = backBtn.getBoundingClientRect();
        return rectToBox(r);
      });
    }

    reportBackAnchor();
    window.addEventListener('resize', reportBackAnchor, { passive: true });
    window.addEventListener('pagehide', function () {
      topHost.unregisterBackAnchor(ownerId);
    });

    if (backBtn) {
      backBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        topHost.requestExitFromChild(window, document, ownerId, backBtn);
      });
    }

    // Intercept related-tool/blog cards clicked inside the detail frame
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var card = e.target && e.target.closest ? e.target.closest('a.tool-card, a.blog-card') : null;
      if (!card || !card.href) return;
      var dest;
      try {
        dest = new URL(card.href, window.location.href);
      } catch (_) {
        return;
      }
      if (dest.origin !== window.location.origin) return;
      e.preventDefault();
      topHost.launchFromCard(card, dest.href, window);
    });
  }

  function initTopHost() {
    var rootOwnerId = 'root-screen';
    var anchorRegistry = coordLib.createAnchorRegistry();
    var pendingDetailLoadId = 0;
    var activeDetailFrame = null;
    var activeBackButtonRect = null;
    var originalHomeUrl = window.location.href;
    var originalHomeTitle = document.title;
    var hasPushedHistory = false;
    var exitedViaPopstate = false;
    var suppressPopstateUntil = 0;

    // Build fixed overlay host for WebGL mesh + shadow + gulp ripple
    var overlayHost = document.createElement('div');
    overlayHost.id = 'genie-transition-host';
    overlayHost.className = 'genie-transition-host';
    overlayHost.setAttribute('aria-hidden', 'true');
    overlayHost.hidden = true;
    document.body.appendChild(overlayHost);

    var renderer = renderLib.createGenieOverlayRenderer(overlayHost);

    // Lightweight top-left hit-target shown only during active Reverse Genie emergence
    // so tapping the Back area mid-flight reverses smoothly into the origin card
    var midFlightBackTrap = document.createElement('button');
    midFlightBackTrap.type = 'button';
    midFlightBackTrap.id = 'genie-midflight-back-trap';
    midFlightBackTrap.className = 'genie-midflight-back-trap';
    midFlightBackTrap.setAttribute('aria-label', 'Cancel launch and return');
    midFlightBackTrap.hidden = true;
    overlayHost.appendChild(midFlightBackTrap);

    var rafId = null;

    function syncDetailFrameVisibility(visible) {
      if (activeDetailFrame) {
        activeDetailFrame.classList.toggle('is-active', visible);
        activeDetailFrame.style.opacity = visible ? '1' : '0';
        activeDetailFrame.style.pointerEvents = visible ? 'auto' : 'none';
      }
      document.documentElement.classList.toggle('genie-detail-open', visible);
    }

    var coordinator = coordLib.createTransitionCoordinator({
      onRestoreBackdrop: function () {
        syncDetailFrameVisibility(false);
        midFlightBackTrap.hidden = true;
      },
      onCompleteEnter: function () {
        midFlightBackTrap.hidden = true;
        if (activeDetailFrame) {
          syncDetailFrameVisibility(true);
          try {
            if (activeDetailFrame.contentDocument && activeDetailFrame.contentDocument.title) {
              document.title = activeDetailFrame.contentDocument.title;
            }
          } catch (_) {}
        }
      },
      onCompleteExit: function (finishedPlume) {
        midFlightBackTrap.hidden = true;
        if (finishedPlume && (finishedPlume.mode === 'exit' || finishedPlume.mode === 'exit-reverse')) {
          if (activeDetailFrame && activeDetailFrame.parentNode) {
            activeDetailFrame.parentNode.removeChild(activeDetailFrame);
          }
          activeDetailFrame = null;
          document.title = originalHomeTitle;
          if (!exitedViaPopstate && hasPushedHistory && window.location.href !== originalHomeUrl) {
            suppressPopstateUntil = performance.now() + 350;
            try {
              window.history.back();
            } catch (_) {
              try {
                window.history.replaceState(null, '', originalHomeUrl);
              } catch (_) {}
            }
          } else if (window.location.href !== originalHomeUrl) {
            try {
              window.history.replaceState(null, '', originalHomeUrl);
            } catch (_) {}
          }
          hasPushedHistory = false;
          exitedViaPopstate = false;
        }
      }
    });

    function runTick(nowMs) {
      var res = coordinator.step(nowMs);
      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var dpr = window.devicePixelRatio || 1;

      renderer.renderFrame(res, vw, vh, dpr, isDarkMode());

      var active = res.activePlume;
      midFlightBackTrap.hidden = !(active && active.mode === 'enter' && active.progress < 0.98);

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

    // Track active card spring pop animations safely per card element
    var activePopMap = new WeakMap();
    function triggerCardPopRecoil(cardEl) {
      if (!cardEl || isReducedMotion()) return;
      var prevCancel = activePopMap.get(cardEl);
      if (prevCancel) prevCancel();

      var start = performance.now();
      var cancelled = false;
      activePopMap.set(cardEl, function () {
        cancelled = true;
        cardEl.style.transform = '';
        cardEl.style.transition = '';
        cardEl.style.willChange = '';
      });

      cardEl.style.transition = 'none';
      cardEl.style.willChange = 'transform';
      function stepPop(now) {
        if (cancelled) return;
        var elapsed = now - start;
        var scale = coordLib.evaluateCardPopScale(elapsed);
        if (elapsed >= coordLib.CARD_POP_TOTAL_MS) {
          cardEl.style.transform = '';
          cardEl.style.transition = '';
          cardEl.style.willChange = '';
          activePopMap.delete(cardEl);
          return;
        }
        cardEl.style.transform = 'scale(' + scale.toFixed(4) + ')';
        window.requestAnimationFrame(stepPop);
      }
      window.requestAnimationFrame(stepPop);
    }

    function registerRootCardAnchors() {
      anchorRegistry.unregisterCardAnchorsForOwner(rootOwnerId);
      var cards = document.querySelectorAll('a.tool-card, a.blog-card');
      for (var i = 0; i < cards.length; i++) {
        (function (card) {
          var key = card.href || card.getAttribute('href') || '';
          if (!key) return;
          anchorRegistry.registerCardAnchor(rootOwnerId, key, function () {
            if (!document.body.contains(card)) return null;
            return rectToBox(card.getBoundingClientRect());
          });
        })(cards[i]);
      }
    }

    registerRootCardAnchors();

    // Also register root-page Back button if present (e.g., cold load on /tools/, /tools/<tool>/, /blog/)
    var rootBackBtn = document.getElementById('nav-back-btn');
    if (rootBackBtn) {
      anchorRegistry.registerBackAnchor(rootOwnerId, function () {
        return rectToBox(rootBackBtn.getBoundingClientRect());
      });
    }

    function removeExistingDetailFrame() {
      if (activeDetailFrame && activeDetailFrame.parentNode) {
        activeDetailFrame.parentNode.removeChild(activeDetailFrame);
      }
      activeDetailFrame = null;
    }

    function launchFromCard(cardEl, targetUrl, sourceWin) {
      if (isReducedMotion()) {
        window.location.href = targetUrl;
        return;
      }

      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var anchorKey = cardEl.href || targetUrl;
      var measuredRect = rectToBox(cardEl.getBoundingClientRect());
      var fallbackBox = anchorRegistry.getCardAnchorRect(anchorKey, measuredRect, vw, vh);
      var seedColor = extractCardSeedColor(cardEl);
      var cornerRadius = extractCardCornerRadius(cardEl);

      // Register tapped card as persistent anchor even if launched from child view
      if (!sourceWin || sourceWin === window) {
        anchorRegistry.registerCardAnchor(rootOwnerId, anchorKey, function () {
          if (document.body.contains(cardEl)) {
            return rectToBox(cardEl.getBoundingClientRect());
          }
          return fallbackBox;
        });
      }

      triggerCardPopRecoil(cardEl);

      var curPlume = coordinator.getActivePlume();
      // Rapid same-card re-tap while reversing back: resume seamlessly with same bitmap!
      if (
        curPlume &&
        curPlume.meshDirection === 'reverse' &&
        curPlume.toProgress === 0 &&
        curPlume.anchorKey === anchorKey
      ) {
        coordinator.startEnterTransition({
          anchorKey: anchorKey,
          anchorRect: anchorRegistry.getCardAnchorRect(anchorKey, fallbackBox, vw, vh),
          cardCornerRadius: cornerRadius,
          seedColor: seedColor,
          nowMs: performance.now()
        });
        ensureAnimationLoop();
        return;
      }

      var loadToken = ++pendingDetailLoadId;
      syncDetailFrameVisibility(false);

      // Reuse or spawn fresh detail iframe hidden underneath the live backdrop until 1 frame paints
      var frame = document.createElement('iframe');
      frame.className = 'genie-detail-frame';
      frame.setAttribute('title', 'Flipp Tool View');
      frame.style.opacity = '0';
      frame.style.pointerEvents = 'none';
      frame.src = targetUrl;
      document.body.appendChild(frame);

      frame.addEventListener('load', function onFrameLoad() {
        if (loadToken !== pendingDetailLoadId) {
          if (frame.parentNode) frame.parentNode.removeChild(frame);
          return;
        }

        var cWin = frame.contentWindow;
        var cDoc = frame.contentDocument;
        if (!cWin || !cDoc) {
          window.location.href = targetUrl;
          return;
        }

        // Wait 1 rendered animation frame inside the detail view (withFrameNanos equivalent)
        var schedule = cWin.requestAnimationFrame || window.requestAnimationFrame;
        schedule(function () {
          if (loadToken !== pendingDetailLoadId) {
            if (frame.parentNode) frame.parentNode.removeChild(frame);
            return;
          }

          if (activeDetailFrame && activeDetailFrame !== frame) {
            removeExistingDetailFrame();
          }
          activeDetailFrame = frame;

          var curW = window.innerWidth || vw;
          var curH = window.innerHeight || vh;
          var liveAnchor = anchorRegistry.getCardAnchorRect(anchorKey, fallbackBox, curW, curH);
          var snapshot = snapLib.captureDocumentSnapshot(cDoc, cWin, curW, curH);
          var fallbackBg = snapLib.resolveFallbackBackground(cDoc, cWin);
          if (snapshot && renderer.prepareSnapshot) {
            renderer.prepareSnapshot(snapshot);
          }

          try {
            if (!hasPushedHistory) {
              window.history.pushState({ genieDetail: true, targetUrl: targetUrl }, '', targetUrl);
              hasPushedHistory = true;
            } else {
              window.history.replaceState({ genieDetail: true, targetUrl: targetUrl }, '', targetUrl);
            }
          } catch (_) {}

          coordinator.startEnterTransition({
            anchorKey: anchorKey,
            anchorRect: liveAnchor,
            cardCornerRadius: cornerRadius,
            seedColor: seedColor,
            fallbackColor: fallbackBg,
            snapshot: snapshot,
            nowMs: performance.now()
          });
          ensureAnimationLoop();
        });
      });

      frame.addEventListener('error', function () {
        if (loadToken === pendingDetailLoadId) {
          window.location.href = targetUrl;
        }
      });
    }

    function requestExitFromChild(childWin, childDoc, ownerId, backBtnEl) {
      if (isReducedMotion()) {
        if (hasPushedHistory) {
          window.history.back();
        } else {
          window.location.href = resolveParentBackUrl(childWin.location.pathname, childDoc.querySelector('a.logo'));
        }
        return;
      }

      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var backRect = backBtnEl ? rectToBox(backBtnEl.getBoundingClientRect()) : null;
      var normAnchor = meshLib.normalizeAnchorRect(
        backRect || anchorRegistry.getBackAnchorRect(vw, vh),
        vw,
        vh
      );
      activeBackButtonRect = normAnchor;

      var snapshot = snapLib.captureDocumentSnapshot(childDoc, childWin, vw, vh);
      var fallbackBg = snapLib.resolveFallbackBackground(childDoc, childWin);
      if (snapshot && renderer.prepareSnapshot) {
        renderer.prepareSnapshot(snapshot);
      }

      coordinator.startExitTransition({
        anchorKey: ownerId || 'child-back',
        anchorRect: normAnchor,
        fallbackColor: fallbackBg,
        snapshot: snapshot,
        nowMs: performance.now()
      });
      ensureAnimationLoop();
    }

    function triggerColdDirectExit(backBtnEl) {
      var parentUrl = resolveParentBackUrl(window.location.pathname, document.querySelector('a.logo'));
      if (isReducedMotion()) {
        window.location.href = parentUrl;
        return;
      }

      var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      var vh = window.innerHeight || document.documentElement.clientHeight || 720;
      var backRect = backBtnEl ? rectToBox(backBtnEl.getBoundingClientRect()) : null;
      var normAnchor = meshLib.normalizeAnchorRect(backRect, vw, vh);

      var detailSnapshot = snapLib.captureDocumentSnapshot(document, window, vw, vh);
      var fallbackBg = snapLib.resolveFallbackBackground(document, window);

      // Load parent screen behind overlay as live backdrop before running Forward Genie suction
      var bgFrame = document.createElement('iframe');
      bgFrame.className = 'genie-backdrop-frame';
      bgFrame.setAttribute('title', 'Flipp Parent Backdrop');
      bgFrame.src = parentUrl;
      document.body.appendChild(bgFrame);

      var handled = false;
      var fallbackTimer = setTimeout(function () {
        if (!handled) {
          handled = true;
          window.location.href = parentUrl;
        }
      }, 900);

      bgFrame.addEventListener('load', function () {
        if (handled) return;
        handled = true;
        clearTimeout(fallbackTimer);

        var cWin = bgFrame.contentWindow;
        var raf = (cWin && cWin.requestAnimationFrame) || window.requestAnimationFrame;
        raf(function () {
          bgFrame.classList.add('is-visible');
          document.documentElement.classList.add('genie-exiting-cold');

          // Hide current document children except backdrop frame + overlay host so backdrop stays live behind mesh
          var kids = document.body.children;
          for (var i = 0; i < kids.length; i++) {
            var el = kids[i];
            if (el !== bgFrame && el !== overlayHost) {
              el.style.visibility = 'hidden';
            }
          }

          coordinator.startExitTransition({
            anchorKey: 'cold-back',
            anchorRect: normAnchor,
            fallbackColor: fallbackBg,
            snapshot: detailSnapshot,
            nowMs: performance.now(),
            onComplete: function () {
              // Promote seamless navigation once full 230ms Gulp Ripple completes
              setTimeout(function () {
                window.location.replace(parentUrl);
              }, coordLib.GULP_RIPPLE_DURATION_MS);
            }
          });
          ensureAnimationLoop();
        });
      });
    }

    midFlightBackTrap.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var active = coordinator.getActivePlume();
      if (active && active.mode === 'enter') {
        coordinator.startExitTransition({
          anchorKey: active.anchorKey,
          anchorRect: active.anchorRect,
          nowMs: performance.now()
        });
        ensureAnimationLoop();
      }
    });

    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var active = coordinator.getActivePlume();
      if (active && active.mode === 'enter') {
        e.preventDefault();
        coordinator.startExitTransition({
          anchorKey: active.anchorKey,
          anchorRect: active.anchorRect,
          nowMs: performance.now()
        });
        ensureAnimationLoop();
      }
    });

    window.addEventListener('popstate', function () {
      if (performance.now() < suppressPopstateUntil) return;
      var active = coordinator.getActivePlume();
      if (active && active.mode === 'enter') {
        exitedViaPopstate = true;
        coordinator.startExitTransition({
          anchorKey: active.anchorKey,
          anchorRect: active.anchorRect,
          nowMs: performance.now()
        });
        ensureAnimationLoop();
        return;
      }
      if (activeDetailFrame && activeDetailFrame.contentDocument && activeDetailFrame.contentWindow) {
        exitedViaPopstate = true;
        var btn = activeDetailFrame.contentDocument.getElementById('nav-back-btn');
        requestExitFromChild(
          activeDetailFrame.contentWindow,
          activeDetailFrame.contentDocument,
          'popstate',
          btn
        );
      }
    });

    // Root clicks on launcher cards (Home /, Directory /tools/, /blog/)
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var card = e.target && e.target.closest ? e.target.closest('a.tool-card, a.blog-card') : null;
      if (!card || !card.href) return;
      var dest;
      try {
        dest = new URL(card.href, window.location.href);
      } catch (_) {
        return;
      }
      if (dest.origin !== window.location.origin) return;
      e.preventDefault();
      launchFromCard(card, dest.href, window);
    });

    // Root Back button click on non-home pages loaded directly
    if (rootBackBtn) {
      rootBackBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        triggerColdDirectExit(rootBackBtn);
      });
    }

    var hostApi = {
      coordinator: coordinator,
      anchorRegistry: anchorRegistry,
      registerBackAnchor: anchorRegistry.registerBackAnchor,
      unregisterBackAnchor: anchorRegistry.unregisterBackAnchor,
      requestExitFromChild: requestExitFromChild,
      launchFromCard: launchFromCard,
      getActiveBackAnchorRect: function () { return activeBackButtonRect; }
    };
    window[HOST_GLOBAL_KEY] = hostApi;
    return hostApi;
  }

  function bootstrap() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    try {
      if (window.parent && window.parent !== window && window.parent[HOST_GLOBAL_KEY]) {
        return initInChildFrame(window.parent[HOST_GLOBAL_KEY]);
      }
    } catch (_) {
      // Cross-origin fallback: run standalone
    }
    if (!window[HOST_GLOBAL_KEY]) {
      return initTopHost();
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
    extractCardSeedColor: extractCardSeedColor,
    extractCardCornerRadius: extractCardCornerRadius,
    resolveParentBackUrl: resolveParentBackUrl
  };
});
