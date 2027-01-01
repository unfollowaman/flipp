(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./genie-mesh.js'));
  } else {
    root.FlippGenieCoordinator = factory(root.FlippGenieMesh);
  }
})(typeof self !== 'undefined' ? self : this, function (meshLib) {
  'use strict';

  var GENIE_DURATION_MS = (meshLib && meshLib.GENIE_DURATION_MS) || 380;
  var GULP_RIPPLE_DURATION_MS = 230;
  var CARD_POP_PRESS_MS = 55;
  var CARD_POP_MIN_SCALE = 0.93;
  var CARD_POP_DAMPING_RATIO = 0.50;
  var CARD_POP_STIFFNESS = 260; // medium-low stiffness spring (natural freq ~16.1 rad/s)
  var CARD_POP_TOTAL_MS = 290;

  function clamp01(v) {
    return v <= 0 ? 0 : v >= 1 ? 1 : v;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  /**
   * Underdamped spring curve for Tapped Launcher Card Pop:
   * Phase 1 (0..55ms): ease-in 1.0 -> 0.93
   * Phase 2 (55ms..end): spring back 0.93 -> 1.0 with dampingRatio 0.50
   */
  function evaluateCardPopScale(elapsedMs) {
    if (elapsedMs <= 0) return 1;
    if (elapsedMs >= CARD_POP_TOTAL_MS) return 1;

    if (elapsedMs < CARD_POP_PRESS_MS) {
      var tPress = clamp01(elapsedMs / CARD_POP_PRESS_MS);
      var easeIn = tPress * tPress;
      return 1 - (1 - CARD_POP_MIN_SCALE) * easeIn;
    }

    var tSec = (elapsedMs - CARD_POP_PRESS_MS) / 1000;
    var zeta = CARD_POP_DAMPING_RATIO;
    var omega0 = Math.sqrt(CARD_POP_STIFFNESS);
    var omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    var x0 = CARD_POP_MIN_SCALE - 1; // -0.07 displacement
    var exp = Math.exp(-zeta * omega0 * tSec);
    var cosTerm = Math.cos(omegaD * tSec);
    var sinTerm = Math.sin(omegaD * tSec);
    var displacement = exp * (x0 * cosTerm + ((zeta * omega0 * x0) / omegaD) * sinTerm);
    return 1 + displacement;
  }

  function createSnapshotHandle(surface, onDispose) {
    var handle = {
      surface: surface || null,
      width: surface && surface.width ? surface.width : 0,
      height: surface && surface.height ? surface.height : 0,
      refCount: 0,
      disposed: false,
      onDispose: typeof onDispose === 'function' ? onDispose : null
    };
    return handle;
  }

  function retainSnapshot(handle) {
    if (!handle || handle.disposed) return null;
    handle.refCount += 1;
    return handle;
  }

  function releaseSnapshot(handle) {
    if (!handle) return;
    handle.refCount = Math.max(0, handle.refCount - 1);
    if (handle.refCount === 0 && !handle.disposed) {
      handle.disposed = true;
      if (handle.onDispose) {
        try {
          handle.onDispose(handle);
        } catch (_) {
          // Safe teardown
        }
      }
      handle.surface = null;
    }
  }

  function isSnapshotUsable(handle) {
    return Boolean(
      handle &&
      !handle.disposed &&
      handle.surface &&
      handle.width > 0 &&
      handle.height > 0
    );
  }

  function createAnchorRegistry() {
    var backAnchor = null;
    var cardAnchors = new Map();

    return {
      registerBackAnchor: function (ownerId, getRectFn) {
        backAnchor = { ownerId: ownerId, getRect: getRectFn };
      },
      unregisterBackAnchor: function (ownerId) {
        if (backAnchor && backAnchor.ownerId === ownerId) {
          backAnchor = null;
        }
      },
      getBackAnchorOwner: function () {
        return backAnchor ? backAnchor.ownerId : null;
      },
      getBackAnchorRect: function (viewportW, viewportH) {
        var measured = null;
        if (backAnchor && typeof backAnchor.getRect === 'function') {
          try {
            measured = backAnchor.getRect();
          } catch (_) {
            measured = null;
          }
        }
        return meshLib.normalizeAnchorRect(measured, viewportW, viewportH);
      },
      registerCardAnchor: function (ownerId, key, getRectFn) {
        cardAnchors.set(key, { ownerId: ownerId, key: key, getRect: getRectFn });
      },
      unregisterCardAnchorsForOwner: function (ownerId) {
        cardAnchors.forEach(function (entry, k) {
          if (entry.ownerId === ownerId) {
            cardAnchors.delete(k);
          }
        });
      },
      getCardAnchorRect: function (key, fallbackRect, viewportW, viewportH) {
        var entry = cardAnchors.get(key);
        var measured = fallbackRect || null;
        if (entry && typeof entry.getRect === 'function') {
          try {
            var live = entry.getRect();
            if (live && live.width > 1 && live.height > 1) {
              measured = live;
            }
          } catch (_) {
            // keep fallbackRect
          }
        }
        return meshLib.normalizeAnchorRect(measured, viewportW, viewportH);
      }
    };
  }

  function createTransitionCoordinator(options) {
    var opts = options || {};
    var onRestoreBackdrop = opts.onRestoreBackdrop || function () {};
    var onCompleteEnter = opts.onCompleteEnter || function () {};
    var onCompleteExit = opts.onCompleteExit || function () {};
    var onTriggerGulpRipple = opts.onTriggerGulpRipple || function () {};
    var canConfirmExit = opts.canConfirmExit || function () { return true; };

    var nextPlumeId = 1;
    var activePlume = null;
    var drainingPlumes = [];
    var activeRipple = null;

    function createPlume(cfg) {
      var snap = cfg.snapshot ? retainSnapshot(cfg.snapshot) : null;
      return {
        id: nextPlumeId++,
        mode: cfg.mode, // 'enter' | 'exit'
        meshDirection: cfg.meshDirection, // 'reverse' | 'forward'
        anchorKey: cfg.anchorKey || '',
        anchorRect: cfg.anchorRect,
        cardCornerRadius: isFinite(cfg.cardCornerRadius) ? cfg.cardCornerRadius : 16,
        seedColor: cfg.seedColor || [139, 92, 246],
        fallbackColor: cfg.fallbackColor || '#ffffff',
        fromProgress: cfg.fromProgress,
        toProgress: cfg.toProgress,
        progress: cfg.fromProgress,
        startTimeMs: cfg.nowMs,
        durationMs: Math.max(1, cfg.durationMs),
        snapshot: snap,
        onComplete: cfg.onComplete || null
      };
    }

    function moveActiveToDraining(nowMs) {
      if (!activePlume) return;
      var old = activePlume;
      activePlume = null;

      // Briskly drain to its natural destination (60ms - 140ms)
      var remainingRatio;
      if (old.meshDirection === 'reverse') {
        // Reverse Genie or reversing-back plume: finish briskly toward destination (toProgress)
        remainingRatio = Math.abs(old.toProgress - old.progress);
      } else {
        remainingRatio = clamp01(1 - old.progress);
      }
      old.fromProgress = old.progress;
      old.startTimeMs = nowMs;
      old.durationMs = clamp(Math.round(remainingRatio * 140), 60, 140);
      old.isDraining = true;
      drainingPlumes.push(old);
    }

    function disposePlume(plume) {
      if (plume && plume.snapshot) {
        releaseSnapshot(plume.snapshot);
        plume.snapshot = null;
      }
    }

    function startEnterTransition(cfg) {
      var nowMs = isFinite(cfg.nowMs) ? cfg.nowMs : 0;

      // Same-card rapid re-tap while reversing back into origin card: smoothly resume -> 1
      if (
        activePlume &&
        activePlume.meshDirection === 'reverse' &&
        activePlume.toProgress === 0 &&
        activePlume.anchorKey &&
        activePlume.anchorKey === cfg.anchorKey
      ) {
        var curP = activePlume.progress;
        activePlume.mode = 'enter';
        activePlume.fromProgress = curP;
        activePlume.toProgress = 1;
        activePlume.startTimeMs = nowMs;
        activePlume.durationMs = clamp(Math.round((1 - curP) * GENIE_DURATION_MS), 95, GENIE_DURATION_MS);
        activePlume.onComplete = cfg.onComplete || activePlume.onComplete;
        if (cfg.snapshot && cfg.snapshot !== activePlume.snapshot) {
          var newSnap = retainSnapshot(cfg.snapshot);
          releaseSnapshot(activePlume.snapshot);
          activePlume.snapshot = newSnap;
        }
        return activePlume;
      }

      // Different card (or existing active plume): drain old plume safely without cutting off
      if (activePlume) {
        moveActiveToDraining(nowMs);
      }

      activePlume = createPlume({
        mode: 'enter',
        meshDirection: 'reverse',
        anchorKey: cfg.anchorKey,
        anchorRect: cfg.anchorRect,
        cardCornerRadius: isFinite(cfg.cardCornerRadius) ? cfg.cardCornerRadius : 16,
        seedColor: cfg.seedColor,
        fallbackColor: cfg.fallbackColor,
        fromProgress: 0,
        toProgress: 1,
        durationMs: isFinite(cfg.durationMs) ? cfg.durationMs : GENIE_DURATION_MS,
        nowMs: nowMs,
        snapshot: cfg.snapshot,
        onComplete: cfg.onComplete
      });
      return activePlume;
    }

    function startExitTransition(cfg) {
      var nowMs = isFinite(cfg.nowMs) ? cfg.nowMs : 0;
      if (!canConfirmExit()) return null;

      // Mid-flight Back reversal if Reverse Genie is currently expanding -> shrink back cleanly into origin card
      if (
        activePlume &&
        activePlume.meshDirection === 'reverse' &&
        activePlume.toProgress === 1 &&
        activePlume.progress > 0 &&
        activePlume.progress < 1
      ) {
        var curP = activePlume.progress;
        onRestoreBackdrop();
        activePlume.mode = 'exit-reverse';
        activePlume.fromProgress = curP;
        activePlume.toProgress = 0;
        activePlume.startTimeMs = nowMs;
        activePlume.durationMs = clamp(Math.round(curP * GENIE_DURATION_MS), 95, GENIE_DURATION_MS);
        activePlume.onComplete = cfg.onComplete || null;
        return activePlume;
      }

      if (activePlume) {
        moveActiveToDraining(nowMs);
      }

      onRestoreBackdrop();
      activePlume = createPlume({
        mode: 'exit',
        meshDirection: 'forward',
        anchorKey: cfg.anchorKey || 'back-button',
        anchorRect: cfg.anchorRect,
        cardCornerRadius: 0,
        seedColor: cfg.seedColor,
        fallbackColor: cfg.fallbackColor,
        fromProgress: 0,
        toProgress: 1,
        durationMs: isFinite(cfg.durationMs) ? cfg.durationMs : GENIE_DURATION_MS,
        nowMs: nowMs,
        snapshot: cfg.snapshot,
        onComplete: cfg.onComplete
      });
      return activePlume;
    }

    function triggerGulpRipple(anchorRect, nowMs) {
      activeRipple = {
        anchorRect: anchorRect,
        startTimeMs: isFinite(nowMs) ? nowMs : 0,
        durationMs: GULP_RIPPLE_DURATION_MS,
        progress: 0
      };
      onTriggerGulpRipple(activeRipple);
      return activeRipple;
    }

    function advancePlume(plume, nowMs) {
      var elapsed = Math.max(0, nowMs - plume.startTimeMs);
      var raw = clamp01(elapsed / plume.durationMs);
      plume.progress = plume.fromProgress + (plume.toProgress - plume.fromProgress) * raw;
      return raw >= 1;
    }

    function step(nowMs) {
      var completedEvents = [];

      // Advance draining plumes independently
      for (var i = drainingPlumes.length - 1; i >= 0; i--) {
        var dp = drainingPlumes[i];
        var dpDone = advancePlume(dp, nowMs);
        if (dpDone) {
          drainingPlumes.splice(i, 1);
          disposePlume(dp);
        }
      }

      // Advance primary active plume
      if (activePlume) {
        var done = advancePlume(activePlume, nowMs);
        if (done) {
          var finished = activePlume;
          activePlume = null;
          if (finished.mode === 'enter') {
            if (finished.onComplete) finished.onComplete(finished);
            onCompleteEnter(finished);
          } else {
            if (finished.mode === 'exit') {
              triggerGulpRipple(finished.anchorRect, nowMs);
            }
            if (finished.onComplete) finished.onComplete(finished);
            onCompleteExit(finished);
          }
          disposePlume(finished);
          completedEvents.push(finished.mode);
        }
      }

      // Advance Back-button gulp ripple
      if (activeRipple) {
        var rElapsed = Math.max(0, nowMs - activeRipple.startTimeMs);
        activeRipple.progress = clamp01(rElapsed / activeRipple.durationMs);
        if (activeRipple.progress >= 1) {
          activeRipple = null;
        }
      }

      return {
        hasWork: Boolean(activePlume || drainingPlumes.length > 0 || activeRipple),
        activePlume: activePlume,
        drainingPlumes: drainingPlumes,
        activeRipple: activeRipple,
        completedEvents: completedEvents
      };
    }

    function clearAll() {
      if (activePlume) {
        disposePlume(activePlume);
        activePlume = null;
      }
      while (drainingPlumes.length > 0) {
        disposePlume(drainingPlumes.pop());
      }
      activeRipple = null;
    }

    return {
      startEnterTransition: startEnterTransition,
      startExitTransition: startExitTransition,
      triggerGulpRipple: triggerGulpRipple,
      step: step,
      clearAll: clearAll,
      getActivePlume: function () { return activePlume; },
      getDrainingPlumes: function () { return drainingPlumes; },
      getActiveRipple: function () { return activeRipple; }
    };
  }

  return {
    GENIE_DURATION_MS: GENIE_DURATION_MS,
    GULP_RIPPLE_DURATION_MS: GULP_RIPPLE_DURATION_MS,
    CARD_POP_PRESS_MS: CARD_POP_PRESS_MS,
    CARD_POP_MIN_SCALE: CARD_POP_MIN_SCALE,
    CARD_POP_DAMPING_RATIO: CARD_POP_DAMPING_RATIO,
    CARD_POP_TOTAL_MS: CARD_POP_TOTAL_MS,
    evaluateCardPopScale: evaluateCardPopScale,
    createSnapshotHandle: createSnapshotHandle,
    retainSnapshot: retainSnapshot,
    releaseSnapshot: releaseSnapshot,
    isSnapshotUsable: isSnapshotUsable,
    createAnchorRegistry: createAnchorRegistry,
    createTransitionCoordinator: createTransitionCoordinator
  };
});
