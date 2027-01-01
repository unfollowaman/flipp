(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FlippGenieMesh = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_COLS = 24;
  var DEFAULT_ROWS = 40;
  var GENIE_DURATION_MS = 380;
  var FALLBACK_BACK_ANCHOR = { x: 20, y: 12, width: 38, height: 38 };

  function clamp01(v) {
    return v <= 0 ? 0 : v >= 1 ? 1 : v;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    var x = clamp01(t);
    return x * x * (3 - 2 * x);
  }

  function easeOutQuad(t) {
    var x = clamp01(t);
    return 1 - (1 - x) * (1 - x);
  }

  function easeOutCubic(t) {
    var x = clamp01(t);
    var inv = 1 - x;
    return 1 - inv * inv * inv;
  }

  function easeInQuad(t) {
    var x = clamp01(t);
    return x * x;
  }

  function vacuumMomentum(t) {
    var x = clamp01(t);
    return x * x * (0.40 + 0.60 * x);
  }

  function sCurveWeight(u) {
    var x = clamp01(u);
    return 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(x, 1.15));
  }

  function normalizeAnchorRect(rect, viewportW, viewportH) {
    if (
      !rect ||
      !isFinite(rect.width) ||
      !isFinite(rect.height) ||
      rect.width <= 1 ||
      rect.height <= 1 ||
      !isFinite(rect.x) ||
      !isFinite(rect.y)
    ) {
      return {
        x: FALLBACK_BACK_ANCHOR.x,
        y: FALLBACK_BACK_ANCHOR.y,
        width: FALLBACK_BACK_ANCHOR.width,
        height: FALLBACK_BACK_ANCHOR.height
      };
    }
    return {
      x: clamp(rect.x, -rect.width * 0.5, Math.max(0, viewportW - 4)),
      y: clamp(rect.y, -rect.height * 0.5, Math.max(0, viewportH - 4)),
      width: Math.max(8, rect.width),
      height: Math.max(8, rect.height)
    };
  }

  function getForwardCurves(p) {
    var progress = clamp01(p);
    var pinchT = easeOutCubic(clamp01(progress / 0.36));
    var topCollapseT = smoothstep(clamp01((progress - 0.08) / (0.50 - 0.08)));
    var slideRaw = clamp01((progress - 0.14) / (1.00 - 0.14));
    var slideT = vacuumMomentum(slideRaw);
    var bowEnvelope = Math.sin(Math.PI * progress) * (0.14 + 0.86 * slideT);
    var tailAlpha = 1 - clamp01((progress - 0.90) / 0.10);
    var throatT = smoothstep(clamp01((progress - 0.14) / (0.50 - 0.14)));
    var cornerT = smoothstep(clamp01((progress - 0.10) / 0.80));
    return {
      progress: progress,
      pinchT: pinchT,
      topCollapseT: topCollapseT,
      slideRaw: slideRaw,
      slideT: slideT,
      bowEnvelope: bowEnvelope,
      tailAlpha: tailAlpha,
      throatT: throatT,
      cornerT: cornerT
    };
  }

  function getReverseCurves(p) {
    var progress = clamp01(p);
    var shootT = easeOutCubic(clamp01(progress / 0.84));
    var flareT = easeOutQuad(clamp01(progress / 0.45));
    var waistT = easeOutCubic(clamp01((progress - 0.16) / (1.00 - 0.16)));
    var bowEnvelope = Math.sin(Math.PI * progress);
    var alpha = lerp(0.35, 1.0, clamp01(progress / 0.08));
    var seedBlend = 1 - smoothstep(clamp01(progress / 0.24));
    var cornerT = easeOutCubic(progress);
    return {
      progress: progress,
      shootT: shootT,
      flareT: flareT,
      waistT: waistT,
      bowEnvelope: bowEnvelope,
      alpha: alpha,
      seedBlend: seedBlend,
      cornerT: cornerT
    };
  }

  function createMeshWorkspace(cols, rows) {
    var cCount = cols || DEFAULT_COLS;
    var rCount = rows || DEFAULT_ROWS;
    var vCols = cCount + 1;
    var vRows = rCount + 1;
    var vertexCount = vCols * vRows;

    var vertices = new Float32Array(vertexCount * 2);
    var uvs = new Float32Array(vertexCount * 2);
    var colors = new Uint8Array(vertexCount * 4);
    var indices = new Uint16Array(cCount * rCount * 6);

    var leftEdgeX = new Float32Array(vRows);
    var rightEdgeX = new Float32Array(vRows);
    var rowCenterY = new Float32Array(vRows);
    var rowTopY = new Float32Array(vCols);
    var rowBottomY = new Float32Array(vCols);

    var r, c, idx;
    for (r = 0; r < vRows; r++) {
      var v = r / rCount;
      for (c = 0; c < vCols; c++) {
        idx = (r * vCols + c) * 2;
        uvs[idx] = c / cCount;
        uvs[idx + 1] = v;
      }
    }

    var triPtr = 0;
    for (r = 0; r < rCount; r++) {
      for (c = 0; c < cCount; c++) {
        var i0 = r * vCols + c;
        var i1 = i0 + 1;
        var i2 = (r + 1) * vCols + c;
        var i3 = i2 + 1;
        indices[triPtr++] = i0;
        indices[triPtr++] = i2;
        indices[triPtr++] = i1;
        indices[triPtr++] = i1;
        indices[triPtr++] = i2;
        indices[triPtr++] = i3;
      }
    }

    return {
      cols: cCount,
      rows: rCount,
      vCols: vCols,
      vRows: vRows,
      vertexCount: vertexCount,
      indexCount: indices.length,
      vertices: vertices,
      uvs: uvs,
      colors: colors,
      indices: indices,
      leftEdgeX: leftEdgeX,
      rightEdgeX: rightEdgeX,
      rowCenterY: rowCenterY,
      rowTopY: rowTopY,
      rowBottomY: rowBottomY,
      meta: {
        alpha: 1,
        seedBlend: 0,
        cornerRadius: 0,
        throatT: 0,
        throatCenterX: 0,
        throatCenterY: 0,
        throatRadius: 0,
        shadowAlpha: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        rimAlpha: 0,
        envelopeTopY: 0,
        envelopeBottomY: 0
      }
    };
  }

  function writeFoldShading(ws, viewportW, p, darkMode, bowEnvelope) {
    var colors = ws.colors;
    var leftEdgeX = ws.leftEdgeX;
    var rightEdgeX = ws.rightEdgeX;
    var vCols = ws.vCols;
    var vRows = ws.vRows;
    var cols = ws.cols;

    var flatEnvelope = Math.sin(Math.PI * clamp01(p));
    var r, c;
    for (r = 0; r < vRows; r++) {
      var wRatio = clamp01((rightEdgeX[r] - leftEdgeX[r]) / Math.max(1, viewportW));
      var pinchIntensity = clamp01(0.25 * bowEnvelope + 0.95 * (1 - wRatio)) * flatEnvelope;
      for (c = 0; c < vCols; c++) {
        var cx = (c / cols - 0.5) * 2; // -1..1
        var c2 = cx * cx;
        var ptr = (r * vCols + c) * 4;

        if (pinchIntensity <= 0.001) {
          colors[ptr] = 0;
          colors[ptr + 1] = 0;
          colors[ptr + 2] = 0;
          colors[ptr + 3] = 0;
          continue;
        }

        if (c2 >= 0.28) {
          // Darken curving left/right pinched rims for concavity depth
          var rimWeight = clamp01((c2 - 0.28) / 0.72);
          var maxRimAlpha = darkMode ? 0.34 : 0.20;
          colors[ptr] = 8;
          colors[ptr + 1] = 10;
          colors[ptr + 2] = 18;
          colors[ptr + 3] = Math.round(255 * maxRimAlpha * rimWeight * pinchIntensity);
        } else if (c2 <= 0.16) {
          // Restrained lifted sheen along flat center spine
          var spineWeight = 1 - c2 / 0.16;
          var maxSpineAlpha = darkMode ? 0.11 : 0.15;
          colors[ptr] = 255;
          colors[ptr + 1] = 255;
          colors[ptr + 2] = 255;
          colors[ptr + 3] = Math.round(255 * maxSpineAlpha * spineWeight * pinchIntensity);
        } else {
          // Neutral hinge band keeps rim/spine transition clean
          colors[ptr] = 0;
          colors[ptr + 1] = 0;
          colors[ptr + 2] = 0;
          colors[ptr + 3] = 0;
        }
      }
    }
  }

  function solveForwardGenieMesh(ws, opts) {
    var viewportW = Math.max(1, opts.viewportW);
    var viewportH = Math.max(1, opts.viewportH);
    var darkMode = Boolean(opts.darkMode);
    var anchor = normalizeAnchorRect(opts.anchorRect, viewportW, viewportH);
    var curves = getForwardCurves(opts.progress);

    var cols = ws.cols;
    var rows = ws.rows;
    var vCols = ws.vCols;
    var vRows = ws.vRows;
    var vertices = ws.vertices;
    var leftEdgeX = ws.leftEdgeX;
    var rightEdgeX = ws.rightEdgeX;
    var rowCenterY = ws.rowCenterY;

    var nozzleLeft = anchor.x;
    var nozzleRight = anchor.x + anchor.width;
    var nozzleCenterX = anchor.x + anchor.width * 0.5;
    var nozzleY = anchor.y + anchor.height * 0.5;
    var nozzleRadius = Math.min(anchor.width, anchor.height) * 0.5;
    var anchorNormU = clamp01(nozzleCenterX / viewportW);
    var maxColDist = Math.max(anchorNormU, 1 - anchorNormU, 0.001);
    var maxBowPx = Math.min(viewportH * 0.16, 130);

    var r, c, ptr;
    for (r = 0; r < vRows; r++) {
      var v = r / rows;
      var yOrig = v * viewportH;
      var baseY;
      if (yOrig <= nozzleY) {
        var topM = Math.max(curves.topCollapseT, curves.slideT);
        baseY = lerp(yOrig, nozzleY, topM);
      } else {
        baseY = lerp(yOrig, nozzleY, curves.slideT);
      }
      rowCenterY[r] = baseY;

      var funnelSpan = Math.max(1, viewportH - nozzleY);
      var uHeight = clamp01((baseY - nozzleY) / funnelSpan);
      var sW = sCurveWeight(uHeight);

      var neckL = lerp(0, nozzleLeft, curves.pinchT);
      var neckR = lerp(viewportW, nozzleRight, curves.pinchT);
      // Far bottom tail softly follows Stage 2 once neck is pinched
      var farCompression = Math.pow(curves.slideRaw, 2.2) * 0.25;
      var farL = lerp(0, nozzleLeft, farCompression);
      var farR = lerp(viewportW, nozzleRight, farCompression);

      leftEdgeX[r] = lerp(neckL, farL, sW);
      rightEdgeX[r] = lerp(neckR, farR, sW);
    }

    // Populate vertices with per-column vacuum bowing + strict monotonic Y clamping
    for (c = 0; c < vCols; c++) {
      var uCol = c / cols;
      var distNorm = clamp01(Math.abs(uCol - anchorNormU) / maxColDist);
      // Columns aligned with nozzle lead upward (negative delta), lateral edges trail (+delta)
      var colBias = Math.pow(distNorm, 1.15) - 0.18 * (1 - distNorm);
      var prevY = -Infinity;

      for (r = 0; r < vRows; r++) {
        var rowBaseY = rowCenterY[r];
        var vFrac = r / rows;
        var rowEnv = Math.sin(Math.PI * vFrac);
        var yVal = rowBaseY + colBias * maxBowPx * curves.bowEnvelope * rowEnv;
        yVal = clamp(yVal, 0, viewportH);
        if (yVal < prevY) {
          yVal = prevY;
        }
        prevY = yVal;

        var xVal = lerp(leftEdgeX[r], rightEdgeX[r], uCol);
        ptr = (r * vCols + c) * 2;
        vertices[ptr] = xVal;
        vertices[ptr + 1] = yVal;
      }
    }

    writeFoldShading(ws, viewportW, curves.progress, darkMode, curves.bowEnvelope);

    var altitude = Math.sin(Math.PI * curves.progress);
    ws.meta.alpha = curves.tailAlpha;
    ws.meta.seedBlend = 0;
    ws.meta.cornerRadius = lerp(0, nozzleRadius, curves.cornerT);
    ws.meta.throatT = curves.throatT;
    ws.meta.throatCenterX = nozzleCenterX;
    ws.meta.throatCenterY = nozzleY;
    ws.meta.throatRadius = nozzleRadius;
    ws.meta.shadowAlpha = (darkMode ? 0.42 : 0.24) * altitude * curves.tailAlpha;
    ws.meta.shadowOffsetX = 4 * altitude;
    ws.meta.shadowOffsetY = 10 * altitude;
    ws.meta.rimAlpha = altitude * curves.tailAlpha;
    ws.meta.envelopeTopY = rowCenterY[0];
    ws.meta.envelopeBottomY = rowCenterY[rows];
    return ws;
  }

  function solveReverseGenieMesh(ws, opts) {
    var viewportW = Math.max(1, opts.viewportW);
    var viewportH = Math.max(1, opts.viewportH);
    var darkMode = Boolean(opts.darkMode);
    var cardCornerRadius = isFinite(opts.cardCornerRadius) ? opts.cardCornerRadius : 16;
    var anchor = normalizeAnchorRect(opts.anchorRect, viewportW, viewportH);
    var curves = getReverseCurves(opts.progress);

    var cols = ws.cols;
    var rows = ws.rows;
    var vCols = ws.vCols;
    var vRows = ws.vRows;
    var vertices = ws.vertices;
    var leftEdgeX = ws.leftEdgeX;
    var rightEdgeX = ws.rightEdgeX;
    var rowCenterY = ws.rowCenterY;

    var anchorLeft = anchor.x;
    var anchorRight = anchor.x + anchor.width;
    var anchorTop = anchor.y;
    var anchorBottom = anchor.y + anchor.height;
    var anchorCenterX = anchor.x + anchor.width * 0.5;
    var anchorCenterY = anchor.y + anchor.height * 0.5;
    var anchorNormU = clamp01(anchorCenterX / viewportW);
    var maxColDist = Math.max(anchorNormU, 1 - anchorNormU, 0.001);
    var maxBowPx = Math.min(viewportH * 0.14, 110);

    var topY = lerp(anchorTop, 0, curves.shootT);
    var bottomY = lerp(anchorBottom, viewportH, curves.shootT);

    // Leading edge flares wide early (0 -> 0.45); bottle waist uncurls smoothly (0.16 -> 1.0)
    var flareL = lerp(anchorLeft, 0, curves.flareT);
    var flareR = lerp(anchorRight, viewportW, curves.flareT);
    var waistL = lerp(anchorLeft, 0, curves.waistT);
    var waistR = lerp(anchorRight, viewportW, curves.waistT);
    var crownIsTop = anchorCenterY >= viewportH * 0.35;

    var r, c, ptr;
    for (r = 0; r < vRows; r++) {
      var v = r / rows;
      rowCenterY[r] = lerp(topY, bottomY, v);

      var u = crownIsTop ? v : 1 - v;
      var sW = sCurveWeight(u);
      leftEdgeX[r] = lerp(flareL, waistL, sW);
      rightEdgeX[r] = lerp(flareR, waistR, sW);
    }

    // Columns aligned with anchor get a subtle vertical head start while lateral edges trail
    var travelDir = crownIsTop ? -1 : 1;
    for (c = 0; c < vCols; c++) {
      var uCol = c / cols;
      var distNorm = clamp01(Math.abs(uCol - anchorNormU) / maxColDist);
      var colBias = Math.pow(distNorm, 1.15) - 0.16 * (1 - distNorm);
      var prevY = -Infinity;

      for (r = 0; r < vRows; r++) {
        var rowBaseY = rowCenterY[r];
        var vFrac = r / rows;
        var rowEnv = Math.sin(Math.PI * vFrac);
        var yVal = rowBaseY - travelDir * colBias * maxBowPx * curves.bowEnvelope * rowEnv;
        yVal = clamp(yVal, 0, viewportH);
        if (yVal < prevY) {
          yVal = prevY;
        }
        prevY = yVal;

        var xVal = lerp(leftEdgeX[r], rightEdgeX[r], uCol);
        ptr = (r * vCols + c) * 2;
        vertices[ptr] = xVal;
        vertices[ptr + 1] = yVal;
      }
    }

    writeFoldShading(ws, viewportW, curves.progress, darkMode, curves.bowEnvelope);

    var altitude = Math.sin(Math.PI * curves.progress);
    ws.meta.alpha = curves.alpha;
    ws.meta.seedBlend = curves.seedBlend;
    ws.meta.cornerRadius = lerp(cardCornerRadius, 0, curves.cornerT);
    ws.meta.throatT = 0;
    ws.meta.throatCenterX = anchorCenterX;
    ws.meta.throatCenterY = anchorCenterY;
    ws.meta.throatRadius = Math.min(anchor.width, anchor.height) * 0.5;
    ws.meta.shadowAlpha = (darkMode ? 0.42 : 0.24) * altitude * curves.alpha;
    ws.meta.shadowOffsetX = 4 * altitude;
    ws.meta.shadowOffsetY = 10 * altitude;
    ws.meta.rimAlpha = altitude * curves.alpha;
    ws.meta.envelopeTopY = topY;
    ws.meta.envelopeBottomY = bottomY;
    return ws;
  }

  function solveGenieMesh(ws, opts) {
    if (opts && opts.direction === 'reverse') {
      return solveReverseGenieMesh(ws, opts);
    }
    return solveForwardGenieMesh(ws, opts);
  }

  function getPackedVertexArgb(ws, vertexIndex) {
    var ptr = vertexIndex * 4;
    var r = ws.colors[ptr];
    var g = ws.colors[ptr + 1];
    var b = ws.colors[ptr + 2];
    var a = ws.colors[ptr + 3];
    return (((a & 0xff) << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff)) >>> 0;
  }

  function verifyColumnMonotonicity(ws) {
    var vCols = ws.vCols;
    var vRows = ws.vRows;
    var vertices = ws.vertices;
    for (var c = 0; c < vCols; c++) {
      var prevY = -Infinity;
      for (var r = 0; r < vRows; r++) {
        var y = vertices[(r * vCols + c) * 2 + 1];
        if (y + 1e-5 < prevY) {
          return false;
        }
        prevY = y;
      }
    }
    return true;
  }

  return {
    DEFAULT_COLS: DEFAULT_COLS,
    DEFAULT_ROWS: DEFAULT_ROWS,
    GENIE_DURATION_MS: GENIE_DURATION_MS,
    FALLBACK_BACK_ANCHOR: FALLBACK_BACK_ANCHOR,
    clamp01: clamp01,
    clamp: clamp,
    lerp: lerp,
    smoothstep: smoothstep,
    easeOutQuad: easeOutQuad,
    easeOutCubic: easeOutCubic,
    easeInQuad: easeInQuad,
    vacuumMomentum: vacuumMomentum,
    sCurveWeight: sCurveWeight,
    normalizeAnchorRect: normalizeAnchorRect,
    getForwardCurves: getForwardCurves,
    getReverseCurves: getReverseCurves,
    createMeshWorkspace: createMeshWorkspace,
    solveForwardGenieMesh: solveForwardGenieMesh,
    solveReverseGenieMesh: solveReverseGenieMesh,
    solveGenieMesh: solveGenieMesh,
    getPackedVertexArgb: getPackedVertexArgb,
    verifyColumnMonotonicity: verifyColumnMonotonicity
  };
});
