(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./genie-mesh.js'),
      require('./genie-coordinator.js')
    );
  } else {
    root.FlippGenieRenderer = factory(
      root.FlippGenieMesh,
      root.FlippGenieCoordinator
    );
  }
})(typeof self !== 'undefined' ? self : this, function (meshLib, coordLib) {
  'use strict';

  var VERT_SHADER_SRC = [
    'attribute vec2 a_pos;',
    'attribute vec2 a_uv;',
    'attribute vec4 a_shade;',
    'attribute vec2 a_rowSize;',
    'uniform vec2 u_resolution;',
    'varying vec2 v_uv;',
    'varying vec4 v_shade;',
    'varying vec2 v_screenPos;',
    'varying vec2 v_rowSize;',
    'void main() {',
    '  vec2 zeroToTwo = (a_pos / u_resolution) * 2.0;',
    '  vec2 clipSpace = zeroToTwo - 1.0;',
    '  gl_Position = vec4(clipSpace.x, -clipSpace.y, 0.0, 1.0);',
    '  v_uv = a_uv;',
    '  v_shade = a_shade;',
    '  v_screenPos = a_pos;',
    '  v_rowSize = a_rowSize;',
    '}'
  ].join('\n');

  var FRAG_SHADER_SRC = [
    'precision mediump float;',
    'uniform sampler2D u_texture;',
    'uniform float u_hasTexture;',
    'uniform vec4 u_fallbackColor;',
    'uniform vec4 u_seedColor;',
    'uniform float u_seedBlend;',
    'uniform float u_alpha;',
    'uniform float u_cornerRadius;',
    'uniform float u_plumeHeight;',
    'uniform float u_throatT;',
    'uniform vec2 u_throatCenter;',
    'uniform float u_throatRadius;',
    'uniform vec4 u_rimColor;',
    'uniform float u_rimAlpha;',
    'varying vec2 v_uv;',
    'varying vec4 v_shade;',
    'varying vec2 v_screenPos;',
    'varying vec2 v_rowSize;',
    'void main() {',
    '  vec4 baseColor = u_hasTexture > 0.5 ? texture2D(u_texture, v_uv) : u_fallbackColor;',
    '  vec3 seededRgb = mix(baseColor.rgb, u_seedColor.rgb, u_seedBlend);',
    '  vec3 shadedRgb = mix(seededRgb, v_shade.rgb, v_shade.a);',
    '  float dLeft = v_uv.x * v_rowSize.x;',
    '  float dRight = (1.0 - v_uv.x) * v_rowSize.x;',
    '  float dTop = v_uv.y * u_plumeHeight;',
    '  float dBottom = (1.0 - v_uv.y) * u_plumeHeight;',
    '  float rx = min(u_cornerRadius, 0.5 * min(v_rowSize.x, u_plumeHeight));',
    '  vec2 q = vec2(min(dLeft, dRight), min(dTop, dBottom));',
    '  vec2 d = vec2(rx) - q;',
    '  float cornerSdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - rx;',
    '  float circleSdf = length(v_screenPos - u_throatCenter) - u_throatRadius;',
    '  float upperMask = smoothstep(u_throatCenter.y + u_throatRadius, u_throatCenter.y - u_throatRadius * 0.15, v_screenPos.y);',
    '  float throatSdf = mix(cornerSdf, circleSdf, u_throatT * upperMask);',
    '  float envelopeSdf = max(cornerSdf, throatSdf);',
    '  float aaCoverage = 1.0 - smoothstep(-0.75, 0.75, envelopeSdf);',
    '  float rimLine = (1.0 - smoothstep(0.0, 1.35, abs(envelopeSdf))) * u_rimAlpha;',
    '  vec3 finalRgb = mix(shadedRgb, u_rimColor.rgb, rimLine * u_rimColor.a);',
    '  float finalAlpha = clamp(baseColor.a * u_alpha * aaCoverage, 0.0, 1.0);',
    '  if (finalAlpha <= 0.002) discard;',
    '  gl_FragColor = vec4(finalRgb * finalAlpha, finalAlpha);',
    '}'
  ].join('\n');

  function compileShader(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createWebGlProgram(gl) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER_SRC);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER_SRC);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function parseCssColorRgba(colorStr) {
    if (!colorStr) return [1, 1, 1, 1];
    var m = String(colorStr).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (m) {
      return [
        Math.min(1, parseFloat(m[1]) / 255),
        Math.min(1, parseFloat(m[2]) / 255),
        Math.min(1, parseFloat(m[3]) / 255),
        m[4] !== undefined ? Math.min(1, parseFloat(m[4])) : 1
      ];
    }
    if (colorStr[0] === '#') {
      var hex = colorStr.slice(1);
      if (hex.length === 3) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      }
      if (hex.length >= 6) {
        return [
          parseInt(hex.slice(0, 2), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255,
          1
        ];
      }
    }
    return [1, 1, 1, 1];
  }

  function createGenieOverlayRenderer(hostEl) {
    var shadowCanvas = document.createElement('canvas');
    var meshCanvas = document.createElement('canvas');
    var fxCanvas = document.createElement('canvas');

    shadowCanvas.className = 'genie-layer-canvas genie-shadow-canvas';
    meshCanvas.className = 'genie-layer-canvas genie-mesh-canvas';
    fxCanvas.className = 'genie-layer-canvas genie-fx-canvas';

    hostEl.appendChild(shadowCanvas);
    hostEl.appendChild(meshCanvas);
    hostEl.appendChild(fxCanvas);

    var shadowCtx = shadowCanvas.getContext('2d');
    var fxCtx = fxCanvas.getContext('2d');
    var gl = null;
    try {
      gl = meshCanvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false
      }) || meshCanvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: true });
    } catch (_) {
      gl = null;
    }

    var program = gl ? createWebGlProgram(gl) : null;
    var hasWebGL = Boolean(gl && program);

    // Pre-allocate reusable mesh solver workspace & row-size buffer
    var workspace = meshLib.createMeshWorkspace(meshLib.DEFAULT_COLS, meshLib.DEFAULT_ROWS);
    var rowSizes = new Float32Array(workspace.vertexCount * 2);

    // Pre-allocate reusable WebGL buffers and texture map
    var posBuffer = null;
    var uvBuffer = null;
    var shadeBuffer = null;
    var rowSizeBuffer = null;
    var indexBuffer = null;
    var fallbackTex = null;
    var textureCache = new WeakMap();
    var locations = {};

    if (hasWebGL) {
      gl.useProgram(program);
      locations = {
        a_pos: gl.getAttribLocation(program, 'a_pos'),
        a_uv: gl.getAttribLocation(program, 'a_uv'),
        a_shade: gl.getAttribLocation(program, 'a_shade'),
        a_rowSize: gl.getAttribLocation(program, 'a_rowSize'),
        u_resolution: gl.getUniformLocation(program, 'u_resolution'),
        u_texture: gl.getUniformLocation(program, 'u_texture'),
        u_hasTexture: gl.getUniformLocation(program, 'u_hasTexture'),
        u_fallbackColor: gl.getUniformLocation(program, 'u_fallbackColor'),
        u_seedColor: gl.getUniformLocation(program, 'u_seedColor'),
        u_seedBlend: gl.getUniformLocation(program, 'u_seedBlend'),
        u_alpha: gl.getUniformLocation(program, 'u_alpha'),
        u_cornerRadius: gl.getUniformLocation(program, 'u_cornerRadius'),
        u_plumeHeight: gl.getUniformLocation(program, 'u_plumeHeight'),
        u_throatT: gl.getUniformLocation(program, 'u_throatT'),
        u_throatCenter: gl.getUniformLocation(program, 'u_throatCenter'),
        u_throatRadius: gl.getUniformLocation(program, 'u_throatRadius'),
        u_rimColor: gl.getUniformLocation(program, 'u_rimColor'),
        u_rimAlpha: gl.getUniformLocation(program, 'u_rimAlpha')
      };

      posBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, workspace.vertices.byteLength, gl.DYNAMIC_DRAW);

      uvBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, workspace.uvs, gl.STATIC_DRAW);

      shadeBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, shadeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, workspace.colors.byteLength, gl.DYNAMIC_DRAW);

      rowSizeBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rowSizeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, rowSizes.byteLength, gl.DYNAMIC_DRAW);

      indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, workspace.indices, gl.STATIC_DRAW);

      fallbackTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fallbackTex);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255])
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    var currentWidth = 0;
    var currentHeight = 0;
    var currentDpr = 1;

    function syncSize(vw, vh, dpr) {
      var targetW = Math.round(vw * dpr);
      var targetH = Math.round(vh * dpr);
      if (targetW === currentWidth && targetH === currentHeight && dpr === currentDpr) {
        return;
      }
      currentWidth = targetW;
      currentHeight = targetH;
      currentDpr = dpr;
      shadowCanvas.width = targetW;
      shadowCanvas.height = targetH;
      meshCanvas.width = targetW;
      meshCanvas.height = targetH;
      fxCanvas.width = targetW;
      fxCanvas.height = targetH;
      if (hasWebGL) {
        gl.viewport(0, 0, targetW, targetH);
      }
    }

    function traceEnvelopeContour(ctx, ws, offsetX, offsetY) {
      var vCols = ws.vCols;
      var vRows = ws.vRows;
      var verts = ws.vertices;
      var r = Math.max(0, ws.meta.cornerRadius);

      ctx.beginPath();
      var tlX = verts[0] + offsetX;
      var tlY = verts[1] + offsetY;
      var trX = verts[(vCols - 1) * 2] + offsetX;
      var trY = verts[(vCols - 1) * 2 + 1] + offsetY;
      var blIdx = (vRows - 1) * vCols * 2;
      var brIdx = (vRows * vCols - 1) * 2;
      var blX = verts[blIdx] + offsetX;
      var blY = verts[blIdx + 1] + offsetY;
      var brX = verts[brIdx] + offsetX;
      var brY = verts[brIdx + 1] + offsetY;

      var topR = Math.min(r, Math.max(0, (trX - tlX) * 0.48), Math.max(0, (blY - tlY) * 0.48));
      ctx.moveTo(tlX + topR, tlY);
      ctx.lineTo(trX - topR, trY);
      if (topR > 0.5) ctx.quadraticCurveTo(trX, trY, trX, trY + topR);

      var row;
      for (row = 1; row < vRows - 1; row++) {
        var rIdx = (row * vCols + (vCols - 1)) * 2;
        ctx.lineTo(verts[rIdx] + offsetX, verts[rIdx + 1] + offsetY);
      }

      var botR = Math.min(r, Math.max(0, (brX - blX) * 0.48), Math.max(0, (brY - tlY) * 0.48));
      if (botR > 0.5) {
        ctx.lineTo(brX, brY - botR);
        ctx.quadraticCurveTo(brX, brY, brX - botR, brY);
        ctx.lineTo(blX + botR, blY);
        ctx.quadraticCurveTo(blX, blY, blX, blY - botR);
      } else {
        ctx.lineTo(brX, brY);
        ctx.lineTo(blX, blY);
      }

      for (row = vRows - 2; row >= 1; row--) {
        var lIdx = row * vCols * 2;
        ctx.lineTo(verts[lIdx] + offsetX, verts[lIdx + 1] + offsetY);
      }

      if (topR > 0.5) {
        ctx.lineTo(tlX, tlY + topR);
        ctx.quadraticCurveTo(tlX, tlY, tlX + topR, tlY);
      }
      ctx.closePath();
    }

    function getTextureForSnapshot(snap) {
      if (!hasWebGL || !coordLib.isSnapshotUsable(snap)) return null;
      var cached = textureCache.get(snap);
      if (cached) return cached;
      try {
        var tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snap.surface);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        textureCache.set(snap, tex);
        return tex;
      } catch (_) {
        return null;
      }
    }

    function fillRowSizesBuffer(ws) {
      var vCols = ws.vCols;
      var vRows = ws.vRows;
      var left = ws.leftEdgeX;
      var right = ws.rightEdgeX;
      var h = Math.max(1, ws.meta.envelopeBottomY - ws.meta.envelopeTopY);
      for (var r = 0; r < vRows; r++) {
        var rowW = Math.max(1, right[r] - left[r]);
        for (var c = 0; c < vCols; c++) {
          var ptr = (r * vCols + c) * 2;
          rowSizes[ptr] = rowW;
          rowSizes[ptr + 1] = h;
        }
      }
    }

    function renderShadow(plume, ws, dpr) {
      if (!shadowCtx || ws.meta.shadowAlpha <= 0.005) return;
      shadowCtx.save();
      shadowCtx.scale(dpr, dpr);
      shadowCtx.shadowColor = 'rgba(8, 10, 20, ' + ws.meta.shadowAlpha.toFixed(3) + ')';
      shadowCtx.shadowBlur = 16;
      shadowCtx.shadowOffsetX = ws.meta.shadowOffsetX;
      shadowCtx.shadowOffsetY = ws.meta.shadowOffsetY;
      shadowCtx.fillStyle = 'rgba(8, 10, 20, 0.015)';
      traceEnvelopeContour(shadowCtx, ws, 0, 0);
      shadowCtx.fill();
      shadowCtx.restore();
    }

    function renderPlumeWebGL(plume, ws, vw, vh, darkMode) {
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      fillRowSizesBuffer(ws);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, ws.vertices);
      gl.enableVertexAttribArray(locations.a_pos);
      gl.vertexAttribPointer(locations.a_pos, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
      gl.enableVertexAttribArray(locations.a_uv);
      gl.vertexAttribPointer(locations.a_uv, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, shadeBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, ws.colors);
      gl.enableVertexAttribArray(locations.a_shade);
      gl.vertexAttribPointer(locations.a_shade, 4, gl.UNSIGNED_BYTE, true, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, rowSizeBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, rowSizes);
      gl.enableVertexAttribArray(locations.a_rowSize);
      gl.vertexAttribPointer(locations.a_rowSize, 2, gl.FLOAT, false, 0, 0);

      var tex = getTextureForSnapshot(plume.snapshot);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex || fallbackTex);
      gl.uniform1i(locations.u_texture, 0);
      gl.uniform1f(locations.u_hasTexture, tex ? 1.0 : 0.0);

      var fb = parseCssColorRgba(plume.fallbackColor);
      gl.uniform4f(locations.u_fallbackColor, fb[0], fb[1], fb[2], fb[3]);

      var seed = plume.seedColor || [139, 92, 246];
      gl.uniform4f(locations.u_seedColor, seed[0] / 255, seed[1] / 255, seed[2] / 255, 1.0);
      gl.uniform1f(locations.u_seedBlend, ws.meta.seedBlend);
      gl.uniform1f(locations.u_alpha, ws.meta.alpha);
      gl.uniform1f(locations.u_cornerRadius, ws.meta.cornerRadius);
      gl.uniform1f(locations.u_plumeHeight, Math.max(1, ws.meta.envelopeBottomY - ws.meta.envelopeTopY));
      gl.uniform1f(locations.u_throatT, ws.meta.throatT);
      gl.uniform2f(locations.u_throatCenter, ws.meta.throatCenterX, ws.meta.throatCenterY);
      gl.uniform1f(locations.u_throatRadius, ws.meta.throatRadius);

      if (darkMode) {
        gl.uniform4f(locations.u_rimColor, 1.0, 1.0, 1.0, 0.22);
      } else {
        gl.uniform4f(locations.u_rimColor, 0.05, 0.05, 0.05, 0.18);
      }
      gl.uniform1f(locations.u_rimAlpha, ws.meta.rimAlpha);
      gl.uniform2f(locations.u_resolution, vw, vh);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.drawElements(gl.TRIANGLES, workspace.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    function renderPlumeCanvasFallback(plume, ws, vw, vh, dpr, darkMode) {
      if (!fxCtx) return;
      fxCtx.save();
      fxCtx.scale(dpr, dpr);
      fxCtx.globalAlpha = ws.meta.alpha;
      traceEnvelopeContour(fxCtx, ws, 0, 0);
      fxCtx.clip();

      var topY = ws.meta.envelopeTopY;
      var botY = ws.meta.envelopeBottomY;
      var midRow = Math.floor(ws.rows * 0.5);
      var lX = Math.min(ws.leftEdgeX[0], ws.leftEdgeX[midRow], ws.leftEdgeX[ws.rows]);
      var rX = Math.max(ws.rightEdgeX[0], ws.rightEdgeX[midRow], ws.rightEdgeX[ws.rows]);
      if (coordLib.isSnapshotUsable(plume.snapshot)) {
        fxCtx.drawImage(plume.snapshot.surface, lX, topY, Math.max(1, rX - lX), Math.max(1, botY - topY));
      } else {
        fxCtx.fillStyle = plume.fallbackColor || '#ffffff';
        fxCtx.fillRect(0, 0, vw, vh);
      }

      if (ws.meta.seedBlend > 0.01) {
        var seed = plume.seedColor || [139, 92, 246];
        fxCtx.fillStyle = 'rgba(' + seed[0] + ',' + seed[1] + ',' + seed[2] + ',' + ws.meta.seedBlend.toFixed(3) + ')';
        fxCtx.fillRect(0, 0, vw, vh);
      }

      fxCtx.restore();

      if (ws.meta.rimAlpha > 0.01) {
        fxCtx.save();
        fxCtx.scale(dpr, dpr);
        fxCtx.strokeStyle = darkMode
          ? 'rgba(255,255,255,' + (0.22 * ws.meta.rimAlpha).toFixed(3) + ')'
          : 'rgba(13,13,13,' + (0.18 * ws.meta.rimAlpha).toFixed(3) + ')';
        fxCtx.lineWidth = 1.25;
        traceEnvelopeContour(fxCtx, ws, 0, 0);
        fxCtx.stroke();
        fxCtx.restore();
      }
    }

    function renderGulpRipple(ripple, dpr) {
      if (!fxCtx || !ripple || !ripple.anchorRect) return;
      var rect = ripple.anchorRect;
      var cx = rect.x + rect.width * 0.5;
      var cy = rect.y + rect.height * 0.5;
      var baseR = Math.min(rect.width, rect.height) * 0.5;
      var p = ripple.progress;
      var easeOut = 1 - Math.pow(1 - p, 2.2);

      fxCtx.save();
      fxCtx.scale(dpr, dpr);

      // 1. Collapsing translucent accent core orb ("gulp")
      if (p < 0.72) {
        var gulpT = p / 0.72;
        var orbR = Math.max(0.1, baseR * (1.05 - gulpT));
        var orbAlpha = 0.45 * (1 - gulpT);
        fxCtx.fillStyle = 'rgba(139, 92, 246, ' + orbAlpha.toFixed(3) + ')';
        fxCtx.beginPath();
        fxCtx.arc(cx, cy, orbR, 0, Math.PI * 2);
        fxCtx.fill();
      }

      // 2. Expanding concentric accent ring
      var midR = baseR * (0.65 + easeOut * 1.9);
      var midAlpha = 0.72 * (1 - p);
      fxCtx.strokeStyle = 'rgba(139, 92, 246, ' + midAlpha.toFixed(3) + ')';
      fxCtx.lineWidth = 2.4 * (1 - p * 0.7);
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, midR, 0, Math.PI * 2);
      fxCtx.stroke();

      // 3. Crisp hairline outer ring
      var outerP = Math.max(0, (p - 0.06) / 0.94);
      var outerEase = 1 - Math.pow(1 - outerP, 2);
      var outerR = baseR * (0.9 + outerEase * 2.5);
      var outerAlpha = 0.50 * (1 - outerP);
      if (outerAlpha > 0.01) {
        fxCtx.strokeStyle = 'rgba(13, 13, 13, ' + outerAlpha.toFixed(3) + ')';
        fxCtx.lineWidth = 1.0;
        fxCtx.beginPath();
        fxCtx.arc(cx, cy, outerR, 0, Math.PI * 2);
        fxCtx.stroke();
      }

      fxCtx.restore();
    }

    function renderFrame(state, viewportW, viewportH, dpr, darkMode) {
      var vw = Math.max(1, viewportW);
      var vh = Math.max(1, viewportH);
      var scale = Math.min(dpr || 1, 2);
      syncSize(vw, vh, scale);

      if (shadowCtx) {
        shadowCtx.clearRect(0, 0, currentWidth, currentHeight);
      }
      if (fxCtx) {
        fxCtx.clearRect(0, 0, currentWidth, currentHeight);
      }
      if (hasWebGL) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }

      var plumes = [];
      for (var i = 0; i < state.drainingPlumes.length; i++) {
        plumes.push(state.drainingPlumes[i]);
      }
      if (state.activePlume) {
        plumes.push(state.activePlume);
      }

      for (var j = 0; j < plumes.length; j++) {
        var pl = plumes[j];
        meshLib.solveGenieMesh(workspace, {
          direction: pl.meshDirection,
          progress: pl.progress,
          viewportW: vw,
          viewportH: vh,
          anchorRect: pl.anchorRect,
          cardCornerRadius: pl.cardCornerRadius,
          darkMode: darkMode
        });

        renderShadow(pl, workspace, scale);

        if (hasWebGL) {
          renderPlumeWebGL(pl, workspace, vw, vh, darkMode);
        } else {
          renderPlumeCanvasFallback(pl, workspace, vw, vh, scale, darkMode);
        }
      }

      if (state.activeRipple) {
        renderGulpRipple(state.activeRipple, scale);
      }
    }

    return {
      hasWebGL: hasWebGL,
      prepareSnapshot: getTextureForSnapshot,
      renderFrame: renderFrame,
      clear: function () {
        if (shadowCtx && currentWidth > 0) shadowCtx.clearRect(0, 0, currentWidth, currentHeight);
        if (fxCtx && currentWidth > 0) fxCtx.clearRect(0, 0, currentWidth, currentHeight);
        if (hasWebGL) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
      }
    };
  }

  return {
    createGenieOverlayRenderer: createGenieOverlayRenderer,
    parseCssColorRgba: parseCssColorRgba
  };
});
