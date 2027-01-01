(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./genie-coordinator.js'));
  } else {
    root.FlippGenieSnapshot = factory(root.FlippGenieCoordinator);
  }
})(typeof self !== 'undefined' ? self : this, function (coordLib) {
  'use strict';

  function parseShadowOffset(boxShadow) {
    if (!boxShadow || boxShadow === 'none') return null;
    // Handle clean hard shadows like "rgb(13, 13, 13) 4px 4px 0px 0px"
    var match = boxShadow.match(/^(rgba?\([^)]+\))\s+(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/);
    if (!match) return null;
    var blur = parseFloat(match[4]) || 0;
    return {
      color: match[1],
      offsetX: parseFloat(match[2]) || 0,
      offsetY: parseFloat(match[3]) || 0,
      blur: blur
    };
  }

  function traceRoundedRect(ctx, x, y, w, h, radii) {
    var rTL = Math.min(radii[0] || 0, w * 0.5, h * 0.5);
    var rTR = Math.min(radii[1] || 0, w * 0.5, h * 0.5);
    var rBR = Math.min(radii[2] || 0, w * 0.5, h * 0.5);
    var rBL = Math.min(radii[3] || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rTL, y);
    ctx.lineTo(x + w - rTR, y);
    if (rTR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
    ctx.lineTo(x + w, y + h - rBR);
    if (rBR > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
    ctx.lineTo(x + rBL, y + h);
    if (rBL > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
    ctx.lineTo(x, y + rTL);
    if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
    ctx.closePath();
  }

  function getRadii(cs) {
    return [
      parseFloat(cs.borderTopLeftRadius) || 0,
      parseFloat(cs.borderTopRightRadius) || 0,
      parseFloat(cs.borderBottomRightRadius) || 0,
      parseFloat(cs.borderBottomLeftRadius) || 0
    ];
  }

  function paintElementTree(ctx, el, win, doc, vw, vh, range) {
    if (!el || el.nodeType !== 1) return;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'LINK' || tag === 'META') return;
    if (el.hidden) return;
    if (el.id === 'genie-transition-host') return;

    var cs = win.getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden') return;
    var opacity = parseFloat(cs.opacity);
    if (opacity <= 0.01) return;

    var rect = el.getBoundingClientRect();
    var isRoot = tag === 'HTML' || tag === 'BODY';
    if (!isRoot && (rect.width <= 0 || rect.height <= 0)) return;
    if (!isRoot && (rect.bottom < -20 || rect.top > vh + 20 || rect.right < -20 || rect.left > vw + 20)) {
      return;
    }

    var needAlphaRestore = opacity < 0.99;
    if (needAlphaRestore) {
      ctx.save();
      ctx.globalAlpha *= opacity;
    }

    var x = rect.left;
    var y = rect.top;
    var w = rect.width;
    var h = rect.height;
    var radii = getRadii(cs);

    // Shadow (hard neo-brutalist or soft)
    var shadow = parseShadowOffset(cs.boxShadow);
    if (shadow && (shadow.offsetX !== 0 || shadow.offsetY !== 0 || shadow.blur > 0)) {
      ctx.save();
      ctx.fillStyle = shadow.color;
      if (shadow.blur > 0) {
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur;
        ctx.shadowOffsetX = shadow.offsetX;
        ctx.shadowOffsetY = shadow.offsetY;
        traceRoundedRect(ctx, x, y, w, h, radii);
        ctx.fill();
      } else {
        traceRoundedRect(ctx, x + shadow.offsetX, y + shadow.offsetY, w, h, radii);
        ctx.fill();
      }
      ctx.restore();
    }

    // Background fill
    var bg = cs.backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
      ctx.fillStyle = bg;
      traceRoundedRect(ctx, x, y, w, h, radii);
      ctx.fill();
    }

    // Border
    var bTop = parseFloat(cs.borderTopWidth) || 0;
    var bLeft = parseFloat(cs.borderLeftWidth) || 0;
    var bRight = parseFloat(cs.borderRightWidth) || 0;
    var bBottom = parseFloat(cs.borderBottomWidth) || 0;
    var maxBorder = Math.max(bTop, bLeft, bRight, bBottom);
    if (maxBorder > 0 && cs.borderTopStyle !== 'none') {
      ctx.save();
      ctx.strokeStyle = cs.borderTopColor || '#0d0d0d';
      ctx.lineWidth = maxBorder;
      var inset = maxBorder * 0.5;
      traceRoundedRect(
        ctx,
        x + inset,
        y + inset,
        Math.max(0, w - maxBorder),
        Math.max(0, h - maxBorder),
        radii.map(function (r) { return Math.max(0, r - inset); })
      );
      ctx.stroke();
      ctx.restore();
    }

    // Embedded visual media (<canvas>, loaded <img>, inline <svg>, form inputs)
    if (tag === 'CANVAS' && el.width > 0 && el.height > 0) {
      try {
        ctx.drawImage(el, x, y, w, h);
      } catch (_) {}
    } else if (tag === 'IMG' && el.complete && el.naturalWidth > 0) {
      try {
        var fit = cs.objectFit;
        if (fit === 'contain' || fit === 'scale-down') {
          var scale = Math.min(w / el.naturalWidth, h / el.naturalHeight);
          if (fit === 'scale-down') scale = Math.min(1, scale);
          var dw = el.naturalWidth * scale;
          var dh = el.naturalHeight * scale;
          ctx.drawImage(el, x + (w - dw) * 0.5, y + (h - dh) * 0.5, dw, dh);
        } else {
          ctx.drawImage(el, x, y, w, h);
        }
      } catch (_) {}
    } else if (tag === 'svg' || tag === 'SVG') {
      paintInlineSvg(ctx, el, win, cs, x, y, w, h);
      if (needAlphaRestore) {
        ctx.restore();
      }
      return;
    } else if (tag === 'INPUT' || tag === 'TEXTAREA') {
      var val = el.value || el.placeholder || '';
      if (val) {
        ctx.save();
        ctx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        ctx.fillStyle = el.value ? cs.color : '#888888';
        ctx.textBaseline = 'middle';
        var padL = parseFloat(cs.paddingLeft) || 8;
        ctx.fillText(val, x + padL, y + h * 0.5, Math.max(10, w - padL * 2));
        ctx.restore();
      }
    }

    var needClipRestore = false;
    if (!isRoot && (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) {
      ctx.save();
      traceRoundedRect(ctx, x, y, w, h, radii);
      ctx.clip();
      needClipRestore = true;
    }

    // Paint child nodes in DOM order (text + elements)
    var children = el.childNodes;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.nodeType === 1) {
        paintElementTree(ctx, child, win, doc, vw, vh, range);
      } else if (child.nodeType === 3) {
        var text = child.nodeValue;
        if (!text || !text.trim()) continue;
        paintTextNode(ctx, child, cs, range, vh, vw);
      }
    }

    if (needClipRestore) {
      ctx.restore();
    }
    if (needAlphaRestore) {
      ctx.restore();
    }
  }

  function resolveSvgColor(raw, currentColor) {
    if (!raw || raw === 'none') return null;
    if (raw === 'currentColor') return currentColor || '#0d0d0d';
    return raw;
  }

  function paintInlineSvg(ctx, svgEl, win, rootCs, x, y, w, h) {
    if (typeof Path2D === 'undefined') return;
    var vb = svgEl.viewBox && svgEl.viewBox.baseVal;
    var vbX = vb && vb.width > 0 ? vb.x : 0;
    var vbY = vb && vb.height > 0 ? vb.y : 0;
    var vbW = vb && vb.width > 0 ? vb.width : (parseFloat(svgEl.getAttribute('width')) || w || 24);
    var vbH = vb && vb.height > 0 ? vb.height : (parseFloat(svgEl.getAttribute('height')) || h || 24);
    if (vbW <= 0 || vbH <= 0) return;

    var sx = w / vbW;
    var sy = h / vbH;
    var currentColor = (rootCs && rootCs.color) || '#0d0d0d';
    var rootFill = svgEl.getAttribute('fill') || '';
    var rootStroke = svgEl.getAttribute('stroke') || '';
    var rootStrokeW = parseFloat(svgEl.getAttribute('stroke-width')) || 2;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.translate(-vbX, -vbY);
    ctx.lineCap = svgEl.getAttribute('stroke-linecap') || 'round';
    ctx.lineJoin = svgEl.getAttribute('stroke-linejoin') || 'round';

    var shapes = svgEl.querySelectorAll('path, circle, rect, line, polyline, polygon');
    for (var i = 0; i < shapes.length; i++) {
      var sh = shapes[i];
      var sTag = sh.tagName.toLowerCase();
      var scs = null;
      try { scs = win.getComputedStyle(sh); } catch (_) {}

      var fillAttr = sh.getAttribute('fill');
      var fillVal = fillAttr !== null ? fillAttr : (scs && scs.fill !== 'rgb(0, 0, 0)' ? scs.fill : rootFill);
      var strokeAttr = sh.getAttribute('stroke');
      var strokeVal = strokeAttr !== null ? strokeAttr : (scs && scs.stroke && scs.stroke !== 'none' ? scs.stroke : rootStroke);

      var fillColor = resolveSvgColor(fillVal, currentColor);
      var strokeColor = resolveSvgColor(strokeVal, currentColor);
      var sw = parseFloat(sh.getAttribute('stroke-width')) || (scs ? parseFloat(scs.strokeWidth) : 0) || rootStrokeW;

      var path = null;
      if (sTag === 'path') {
        var d = sh.getAttribute('d');
        if (d) path = new Path2D(d);
      } else if (sTag === 'circle') {
        path = new Path2D();
        path.arc(
          parseFloat(sh.getAttribute('cx')) || 0,
          parseFloat(sh.getAttribute('cy')) || 0,
          Math.max(0, parseFloat(sh.getAttribute('r')) || 0),
          0,
          Math.PI * 2
        );
      } else if (sTag === 'rect') {
        path = new Path2D();
        path.rect(
          parseFloat(sh.getAttribute('x')) || 0,
          parseFloat(sh.getAttribute('y')) || 0,
          parseFloat(sh.getAttribute('width')) || 0,
          parseFloat(sh.getAttribute('height')) || 0
        );
      } else if (sTag === 'line') {
        path = new Path2D();
        path.moveTo(parseFloat(sh.getAttribute('x1')) || 0, parseFloat(sh.getAttribute('y1')) || 0);
        path.lineTo(parseFloat(sh.getAttribute('x2')) || 0, parseFloat(sh.getAttribute('y2')) || 0);
      } else if (sTag === 'polyline' || sTag === 'polygon') {
        var pts = (sh.getAttribute('points') || '').trim().split(/[\s,]+/);
        if (pts.length >= 4) {
          path = new Path2D();
          path.moveTo(parseFloat(pts[0]) || 0, parseFloat(pts[1]) || 0);
          for (var k = 2; k + 1 < pts.length; k += 2) {
            path.lineTo(parseFloat(pts[k]) || 0, parseFloat(pts[k + 1]) || 0);
          }
          if (sTag === 'polygon') path.closePath();
        }
      }

      if (!path) continue;
      if (fillColor && fillVal !== 'none') {
        ctx.fillStyle = fillColor;
        ctx.fill(path);
      }
      if (strokeColor && strokeVal !== 'none') {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = sw;
        ctx.stroke(path);
      }
    }

    ctx.restore();
  }

  function paintTextNode(ctx, textNode, cs, range, vh, vw) {
    var raw = textNode.nodeValue;
    var trimmed = raw.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;

    try {
      range.selectNodeContents(textNode);
    } catch (_) {
      return;
    }

    var bounds = range.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    if (bounds.bottom < 0 || bounds.top > vh || bounds.right < 0 || bounds.left > vw) return;

    ctx.save();
    ctx.font = (cs.fontStyle !== 'normal' ? cs.fontStyle + ' ' : '') + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    ctx.fillStyle = cs.color || '#0d0d0d';
    ctx.textBaseline = 'top';

    var rects = range.getClientRects();
    if (rects.length <= 1) {
      var rx = rects.length === 1 ? rects[0].left : bounds.left;
      var ry = rects.length === 1 ? rects[0].top : bounds.top;
      ctx.fillText(trimmed, rx, ry, Math.max(bounds.width + 6, 40));
      ctx.restore();
      return;
    }

    // Multi-line text: measure line rects by walking word offsets accurately
    var words = raw.match(/\S+/g);
    if (!words || !words.length) {
      ctx.restore();
      return;
    }

    var lineTop = rects[0].top;
    var lineLeft = rects[0].left;
    var lineWidth = Math.max(bounds.width, 40);
    var fontSize = parseFloat(cs.fontSize) || 16;
    var lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.4;
    var currentLine = '';
    var lines = [];

    for (var w = 0; w < words.length; w++) {
      var candidate = currentLine ? currentLine + ' ' + words[w] : words[w];
      if (ctx.measureText(candidate).width > lineWidth + 2 && currentLine) {
        lines.push(currentLine);
        currentLine = words[w];
      } else {
        currentLine = candidate;
      }
    }
    if (currentLine) lines.push(currentLine);

    for (var l = 0; l < lines.length; l++) {
      var yPos = lineTop + l * lineHeight;
      if (yPos > vh + 20) break;
      ctx.fillText(lines[l], lineLeft, yPos);
    }

    ctx.restore();
  }

  function resolveFallbackBackground(doc, win) {
    if (!doc || !win) return '#ffffff';
    try {
      var bodyBg = win.getComputedStyle(doc.body).backgroundColor;
      if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
        return bodyBg;
      }
      var htmlBg = win.getComputedStyle(doc.documentElement).backgroundColor;
      if (htmlBg && htmlBg !== 'rgba(0, 0, 0, 0)' && htmlBg !== 'transparent') {
        return htmlBg;
      }
    } catch (_) {}
    return '#ffffff';
  }

  function captureDocumentSnapshot(targetDoc, targetWin, viewportW, viewportH) {
    var doc = targetDoc || document;
    var win = targetWin || window;
    var vw = Math.max(1, viewportW || win.innerWidth || 1280);
    var vh = Math.max(1, viewportH || win.innerHeight || 720);
    var dpr = Math.min(win.devicePixelRatio || 1, 2);

    try {
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.scale(dpr, dpr);
      ctx.fillStyle = resolveFallbackBackground(doc, win);
      ctx.fillRect(0, 0, vw, vh);

      var range = doc.createRange();
      paintElementTree(ctx, doc.body, win, doc, vw, vh, range);
      if (typeof range.detach === 'function') {
        range.detach();
      }

      if (coordLib && typeof coordLib.createSnapshotHandle === 'function') {
        return coordLib.createSnapshotHandle(canvas, function (h) {
          if (h && h.surface) {
            h.surface.width = 0;
            h.surface.height = 0;
          }
        });
      }
      return {
        surface: canvas,
        width: canvas.width,
        height: canvas.height,
        refCount: 0,
        disposed: false
      };
    } catch (_) {
      return null;
    }
  }

  return {
    captureDocumentSnapshot: captureDocumentSnapshot,
    resolveFallbackBackground: resolveFallbackBackground
  };
});
