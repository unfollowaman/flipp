const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const meshLib = require('../js/genie-mesh.js');
const coordLib = require('../js/genie-coordinator.js');
const navLib = require('../js/genie-navigation.js');

const ROOT = path.resolve(__dirname, '..');

test('Mesh grid dimensions and curve timings match specification', () => {
  const ws = meshLib.createMeshWorkspace();
  assert.equal(ws.cols, 24);
  assert.equal(ws.rows, 40);
  assert.equal(ws.vCols, 25);
  assert.equal(ws.vRows, 41);
  assert.equal(ws.vertexCount, 25 * 41);
  assert.equal(ws.indexCount, 24 * 40 * 6);
  assert.equal(meshLib.GENIE_DURATION_MS, 380);
  assert.equal(coordLib.GULP_RIPPLE_DURATION_MS, 230);
});

test('Forward Genie curves: Stage 1 pinch vs Stage 2 vacuum slide and tail alpha fade', () => {
  const start = meshLib.getForwardCurves(0);
  assert.equal(start.pinchT, 0);
  assert.equal(start.topCollapseT, 0);
  assert.equal(start.slideT, 0);
  assert.equal(start.tailAlpha, 1);

  // At 0.14 slide has not begun, pinch is active
  const at14 = meshLib.getForwardCurves(0.14);
  assert.ok(at14.pinchT > 0.7);
  assert.equal(at14.slideT, 0);
  assert.ok(at14.topCollapseT > 0);
  assert.equal(at14.throatT, 0);

  // At 0.36 pinch is 1.0 (Stage 1 complete), slide + throat are advancing
  const at36 = meshLib.getForwardCurves(0.36);
  assert.equal(at36.pinchT, 1);
  assert.ok(at36.slideT > 0 && at36.slideT < 0.2);
  assert.ok(at36.throatT > 0.5 && at36.throatT < 1);

  // At 0.50 topCollapse and throat reach 1.0
  const at50 = meshLib.getForwardCurves(0.50);
  assert.equal(at50.topCollapseT, 1);
  assert.equal(at50.throatT, 1);

  // Tail fades over last 10% (0.90 -> 1.00)
  assert.ok(Math.abs(meshLib.getForwardCurves(0.90).tailAlpha - 1) < 1e-12);
  assert.ok(Math.abs(meshLib.getForwardCurves(0.95).tailAlpha - 0.5) < 1e-6);
  assert.ok(Math.abs(meshLib.getForwardCurves(1.00).tailAlpha) < 1e-12);
});

test('Reverse Genie curves: rapid shoot/flare, waist uncurl, alpha fade-in, and 0..24% seed blend', () => {
  const start = meshLib.getReverseCurves(0);
  assert.equal(start.shootT, 0);
  assert.equal(start.flareT, 0);
  assert.equal(start.waistT, 0);
  assert.ok(Math.abs(start.alpha - 0.35) < 1e-6);
  assert.equal(start.seedBlend, 1);

  const at08 = meshLib.getReverseCurves(0.08);
  assert.ok(Math.abs(at08.alpha - 1.0) < 1e-6);

  const at16 = meshLib.getReverseCurves(0.16);
  assert.equal(at16.waistT, 0);
  assert.ok(at16.flareT > 0.5);
  assert.ok(at16.seedBlend > 0.1 && at16.seedBlend < 0.5);

  const at24 = meshLib.getReverseCurves(0.24);
  assert.equal(at24.seedBlend, 0);

  const at45 = meshLib.getReverseCurves(0.45);
  assert.equal(at45.flareT, 1);

  const at84 = meshLib.getReverseCurves(0.84);
  assert.equal(at84.shootT, 1);

  const end = meshLib.getReverseCurves(1);
  assert.equal(end.shootT, 1);
  assert.equal(end.flareT, 1);
  assert.equal(end.waistT, 1);
  assert.ok(Math.abs(end.bowEnvelope) < 1e-12);
});

test('Forward & Reverse Genie preserve exact boundary endpoints and strict monotonic Y across all 25 columns', () => {
  const ws = meshLib.createMeshWorkspace();
  const vw = 1280;
  const vh = 800;
  const backRect = { x: 24, y: 14, width: 36, height: 36 };
  const cardRect = { x: 140, y: 520, width: 380, height: 150 };

  // Forward p=0 starts full screen with cornerRadius=0
  meshLib.solveForwardGenieMesh(ws, {
    progress: 0,
    viewportW: vw,
    viewportH: vh,
    anchorRect: backRect,
    darkMode: false
  });
  assert.ok(Math.abs(ws.vertices[0] - 0) < 1e-4);
  assert.ok(Math.abs(ws.vertices[1] - 0) < 1e-4);
  assert.ok(Math.abs(ws.vertices[(ws.vertexCount - 1) * 2] - vw) < 1e-4);
  assert.ok(Math.abs(ws.vertices[(ws.vertexCount - 1) * 2 + 1] - vh) < 1e-4);
  assert.equal(ws.meta.cornerRadius, 0);

  // Forward p=1 collapses completely into Back button nozzle and morphs cornerRadius to circular nozzle radius
  meshLib.solveForwardGenieMesh(ws, {
    progress: 1,
    viewportW: vw,
    viewportH: vh,
    anchorRect: backRect,
    darkMode: false
  });
  assert.ok(Math.abs(ws.vertices[0] - backRect.x) < 1e-4);
  assert.ok(Math.abs(ws.vertices[(ws.vCols - 1) * 2] - (backRect.x + backRect.width)) < 1e-4);
  assert.ok(Math.abs(ws.meta.cornerRadius - 18) < 1e-4);

  // Monotonicity sweep across 101 samples in both directions + bowing direction check
  for (let i = 0; i <= 100; i++) {
    const p = i / 100;
    meshLib.solveForwardGenieMesh(ws, {
      progress: p,
      viewportW: vw,
      viewportH: vh,
      anchorRect: backRect,
      darkMode: false
    });
    assert.equal(meshLib.verifyColumnMonotonicity(ws), true, `Forward monotonic at p=${p}`);

    meshLib.solveReverseGenieMesh(ws, {
      progress: p,
      viewportW: vw,
      viewportH: vh,
      anchorRect: cardRect,
      cardCornerRadius: 16,
      darkMode: false
    });
    assert.equal(meshLib.verifyColumnMonotonicity(ws), true, `Reverse monotonic at p=${p}`);
  }

  // Forward Stage 1 (p=0.10): bowEnvelope scaled down so top remains anchored; mid-flight nozzle column leads lateral edge
  meshLib.solveForwardGenieMesh(ws, {
    progress: 0.50,
    viewportW: vw,
    viewportH: vh,
    anchorRect: backRect,
    darkMode: false
  });
  const midRow = 20;
  const nozzleColY = ws.vertices[(midRow * ws.vCols + 1) * 2 + 1];
  const farRightColY = ws.vertices[(midRow * ws.vCols + ws.cols) * 2 + 1];
  assert.ok(nozzleColY < farRightColY, 'Nozzle-aligned column must lead upward ahead of far lateral edge');

  // Reverse endpoints: p=0 matches card corners & radius 16; p=1 settles crisp flat rectangle radius 0
  meshLib.solveReverseGenieMesh(ws, {
    progress: 0,
    viewportW: vw,
    viewportH: vh,
    anchorRect: cardRect,
    cardCornerRadius: 16,
    darkMode: false
  });
  assert.ok(Math.abs(ws.vertices[0] - cardRect.x) < 1e-4);
  assert.ok(Math.abs(ws.vertices[1] - cardRect.y) < 1e-4);
  assert.ok(Math.abs(ws.meta.cornerRadius - 16) < 1e-4);

  meshLib.solveReverseGenieMesh(ws, {
    progress: 1,
    viewportW: vw,
    viewportH: vh,
    anchorRect: cardRect,
    cardCornerRadius: 16,
    darkMode: false
  });
  assert.ok(Math.abs(ws.vertices[0] - 0) < 1e-4);
  assert.ok(Math.abs(ws.vertices[1] - 0) < 1e-4);
  assert.ok(Math.abs(ws.vertices[(ws.vertexCount - 1) * 2] - vw) < 1e-4);
  assert.ok(Math.abs(ws.vertices[(ws.vertexCount - 1) * 2 + 1] - vh) < 1e-4);
  assert.equal(ws.meta.cornerRadius, 0);
});

test('Safe top-left fallback rect when anchor measurement is missing or degenerate', () => {
  const fb = meshLib.normalizeAnchorRect(null, 1280, 800);
  assert.deepEqual(fb, meshLib.FALLBACK_BACK_ANCHOR);

  const zero = meshLib.normalizeAnchorRect({ x: 0, y: 0, width: 0, height: 0 }, 1280, 800);
  assert.deepEqual(zero, meshLib.FALLBACK_BACK_ANCHOR);
});

test('Fold shading is zero-alpha when flat and stronger along rims in Dark Mode mid-flight', () => {
  const ws = meshLib.createMeshWorkspace();
  const rect = { x: 24, y: 14, width: 36, height: 36 };

  meshLib.solveForwardGenieMesh(ws, { progress: 0, viewportW: 1280, viewportH: 800, anchorRect: rect, darkMode: false });
  for (let i = 0; i < ws.vertexCount; i++) {
    assert.equal((meshLib.getPackedVertexArgb(ws, i) >>> 24) & 0xff, 0, 'Zero fold alpha at flat p=0');
  }

  meshLib.solveForwardGenieMesh(ws, { progress: 0.45, viewportW: 1280, viewportH: 800, anchorRect: rect, darkMode: false });
  const lightRimAlpha = (meshLib.getPackedVertexArgb(ws, 5 * ws.vCols + 0) >>> 24) & 0xff;
  const lightSpineAlpha = (meshLib.getPackedVertexArgb(ws, 5 * ws.vCols + 12) >>> 24) & 0xff;
  assert.ok(lightRimAlpha > 0, 'Pinched outer rim should have darkening alpha');
  assert.ok(lightSpineAlpha > 0, 'Center spine should have lifted sheen alpha');

  meshLib.solveForwardGenieMesh(ws, { progress: 0.45, viewportW: 1280, viewportH: 800, anchorRect: rect, darkMode: true });
  const darkRimAlpha = (meshLib.getPackedVertexArgb(ws, 5 * ws.vCols + 0) >>> 24) & 0xff;
  assert.ok(darkRimAlpha > lightRimAlpha, 'Dark mode rim darkening must be stronger than light mode');
});

test('Card Pop recoil hits 0.93 at 55ms and overshoots underdamped with dampingRatio 0.50', () => {
  assert.equal(coordLib.evaluateCardPopScale(0), 1);
  const at55 = coordLib.evaluateCardPopScale(55);
  assert.ok(Math.abs(at55 - 0.93) < 0.005, `Expected ~0.93 at 55ms, got ${at55}`);
  assert.equal(coordLib.CARD_POP_DAMPING_RATIO, 0.50);

  let maxOvershoot = 0;
  for (let t = 60; t <= coordLib.CARD_POP_TOTAL_MS; t += 5) {
    maxOvershoot = Math.max(maxOvershoot, coordLib.evaluateCardPopScale(t));
  }
  assert.ok(maxOvershoot > 1.005, `Expected underdamped spring overshoot > 1.0, got ${maxOvershoot}`);
  assert.equal(coordLib.evaluateCardPopScale(coordLib.CARD_POP_TOTAL_MS), 1);
});

test('Owner-ID anchor registry prevents stale unregister from clearing newer owner', () => {
  const reg = coordLib.createAnchorRegistry();
  reg.registerBackAnchor('owner-A', () => ({ x: 10, y: 10, width: 36, height: 36 }));
  assert.equal(reg.getBackAnchorOwner(), 'owner-A');

  reg.registerBackAnchor('owner-B', () => ({ x: 80, y: 14, width: 40, height: 40 }));
  assert.equal(reg.getBackAnchorOwner(), 'owner-B');

  // Unregistering older owner-A must NOT clobber owner-B
  reg.unregisterBackAnchor('owner-A');
  assert.equal(reg.getBackAnchorOwner(), 'owner-B');
  const live = reg.getBackAnchorRect(1280, 800);
  assert.equal(live.x, 80);

  reg.unregisterBackAnchor('owner-B');
  assert.equal(reg.getBackAnchorOwner(), null);
});

test('Transition coordinator handles mid-flight Back reversal, rapid re-tap resume, multi-tap draining, and Gulp Ripple', () => {
  let backdropRestores = 0;
  let exitsCompleted = 0;
  let ripplesTriggered = 0;

  const coord = coordLib.createTransitionCoordinator({
    onRestoreBackdrop: () => { backdropRestores++; },
    onCompleteExit: () => { exitsCompleted++; },
    onTriggerGulpRipple: () => { ripplesTriggered++; }
  });

  // 1. Mid-flight Back reversal during expanding Reverse Genie
  const snapA = coordLib.createSnapshotHandle({ width: 100, height: 100 });
  coord.startEnterTransition({
    anchorKey: 'card-a',
    anchorRect: { x: 100, y: 400, width: 300, height: 120 },
    snapshot: snapA,
    nowMs: 1000
  });
  coord.step(1190); // 50% of 380ms
  const activeMid = coord.getActivePlume();
  assert.ok(Math.abs(activeMid.progress - 0.5) < 1e-6);

  const reversed = coord.startExitTransition({
    anchorKey: 'card-a',
    anchorRect: { x: 100, y: 400, width: 300, height: 120 },
    nowMs: 1190
  });
  assert.equal(reversed.mode, 'exit-reverse');
  assert.equal(reversed.toProgress, 0);
  assert.equal(backdropRestores, 1);
  assert.ok(reversed.durationMs >= 95 && reversed.durationMs <= 380);
  assert.equal(coordLib.isSnapshotUsable(snapA), true);

  // 2. Rapid re-tap on SAME card while reversing back -> smoothly resume toward 1.0
  coord.step(1235);
  const resumed = coord.startEnterTransition({
    anchorKey: 'card-a',
    anchorRect: { x: 100, y: 400, width: 300, height: 120 },
    nowMs: 1235
  });
  assert.equal(resumed.mode, 'enter');
  assert.equal(resumed.toProgress, 1);
  assert.equal(coordLib.isSnapshotUsable(snapA), true);

  // 3. Rapid tap on DIFFERENT card -> old plume moves to draining (60..140ms), both coexist without premature bitmap disposal
  const snapB = coordLib.createSnapshotHandle({ width: 100, height: 100 });
  const plumeB = coord.startEnterTransition({
    anchorKey: 'card-b',
    anchorRect: { x: 500, y: 400, width: 300, height: 120 },
    snapshot: snapB,
    nowMs: 1260
  });
  assert.equal(coord.getDrainingPlumes().length, 1);
  assert.equal(coord.getDrainingPlumes()[0].isDraining, true);
  assert.ok(coord.getDrainingPlumes()[0].durationMs >= 60 && coord.getDrainingPlumes()[0].durationMs <= 140);
  assert.equal(coordLib.isSnapshotUsable(snapA), true, 'Old bitmap must remain usable while draining');
  assert.equal(coordLib.isSnapshotUsable(snapB), true);
  assert.equal(plumeB.anchorKey, 'card-b');

  // After draining completes, snapA is safely disposed while snapB stays usable
  coord.step(1450);
  assert.equal(coord.getDrainingPlumes().length, 0);
  assert.equal(snapA.disposed, true);
  assert.equal(coordLib.isSnapshotUsable(snapB), true);

  // Complete plumeB enter, then trigger Forward Exit & verify 230ms Gulp Ripple lifecycle
  coord.step(1700);
  assert.equal(snapB.disposed, true);

  const snapExit = coordLib.createSnapshotHandle({ width: 100, height: 100 });
  coord.startExitTransition({
    anchorKey: 'back-btn',
    anchorRect: { x: 20, y: 12, width: 36, height: 36 },
    snapshot: snapExit,
    nowMs: 2000
  });
  const sEnd = coord.step(2380);
  assert.equal(exitsCompleted, 1);
  assert.equal(ripplesTriggered, 1);
  assert.ok(sEnd.activeRipple, 'Gulp ripple should start immediately when Forward Genie completes');
  const sMidRipple = coord.step(2495);
  assert.ok(Math.abs(sMidRipple.activeRipple.progress - 0.5) < 1e-6);
  const sDoneRipple = coord.step(2610);
  assert.equal(sDoneRipple.activeRipple, null);
});

test('All 34 HTML pages include Genie transition scripts and 32 subpages include circular top-left #nav-back-btn', () => {
  const { getAllHtmlFiles } = require('../scripts/version-assets.js');
  const htmlFiles = getAllHtmlFiles();
  assert.equal(htmlFiles.length, 34);

  for (const absPath of htmlFiles) {
    const rel = path.relative(ROOT, absPath).replace(/\\/g, '/');
    const html = fs.readFileSync(absPath, 'utf8');

    assert.ok(html.includes('genie-mesh.js'), `${rel} should include genie-mesh.js`);
    assert.ok(html.includes('genie-coordinator.js'), `${rel} should include genie-coordinator.js`);
    assert.ok(html.includes('genie-snapshot.js'), `${rel} should include genie-snapshot.js`);
    assert.ok(html.includes('genie-renderer.js'), `${rel} should include genie-renderer.js`);
    assert.ok(html.includes('genie-navigation.js'), `${rel} should include genie-navigation.js`);

    if (rel === 'index.html' || rel === '404.html') {
      assert.equal(html.includes('id="nav-back-btn"'), false, `${rel} should not render back button`);
    } else {
      assert.ok(html.includes('id="nav-back-btn"'), `${rel} subpage should render #nav-back-btn`);
    }
  }
});

test('resolveParentBackUrl maps tool/blog/top-level routes cleanly and respects same-origin referrer', () => {
  globalThis.window = { location: { href: 'https://example.com/tools/merge-pdf/' } };
  assert.equal(navLib.resolveParentBackUrl('/tools/merge-pdf/'), 'https://example.com/tools/');
  assert.equal(
    navLib.resolveParentBackUrl('/tools/merge-pdf/', null, 'https://example.com/'),
    'https://example.com/'
  );
  assert.equal(
    navLib.resolveParentBackUrl('/tools/merge-pdf/', null, 'https://other-site.com/'),
    'https://example.com/tools/'
  );
  globalThis.window.location.href = 'https://example.com/blog/local-processing/';
  assert.equal(navLib.resolveParentBackUrl('/blog/local-processing/'), 'https://example.com/blog/');
  globalThis.window.location.href = 'https://example.com/tools/';
  assert.equal(navLib.resolveParentBackUrl('/tools/', { getAttribute: () => '../' }), 'https://example.com/');
  delete globalThis.window;

  const navSrc = fs.readFileSync(path.join(ROOT, 'js/genie-navigation.js'), 'utf8');
  assert.equal(navSrc.includes('launchFromCard'), false, 'Card taps should not trigger Genie launch animation');
  assert.equal(navSrc.includes('triggerCardPopRecoil'), false, 'Card pop recoil should not run on card launch');
  assert.ok(navSrc.includes('triggerBackExit'), 'Top Back button should trigger Forward Genie exit');
});
