(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FlippAgent = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BROWSER_TOOLS = [
    {
      id: 'inspect-pdf',
      mcpName: 'inspect_pdf',
      title: 'Inspect PDF Metadata & Pages',
      description: 'Reads page count, page dimensions (pt), rotation, and PDF metadata locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded PDF file contents.' },
          filename: { type: 'string' }
        }
      }
    },
    {
      id: 'merge-pdf',
      mcpName: 'merge_pdf',
      title: 'Merge PDFs',
      description: 'Combines two or more PDF files in order locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['files'],
        properties: {
          files: {
            type: 'array',
            minItems: 2,
            items: {
              type: 'object',
              required: ['dataBase64'],
              properties: {
                filename: { type: 'string' },
                dataBase64: { type: 'string' }
              }
            }
          },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'split-pdf',
      mcpName: 'split_pdf',
      title: 'Split PDF',
      description: 'Extracts a 1-based page range or chunks a PDF locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          mode: { type: 'string', enum: ['range', 'every_n'] },
          startPage: { type: 'integer', minimum: 1 },
          endPage: { type: 'integer', minimum: 1 },
          everyN: { type: 'integer', minimum: 1 }
        }
      }
    },
    {
      id: 'delete-pdf-pages',
      mcpName: 'delete_pdf_pages',
      title: 'Delete PDF Pages',
      description: 'Deletes specified 1-based page numbers locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64', 'pagesToDelete'],
        properties: {
          dataBase64: { type: 'string' },
          pagesToDelete: { type: 'array', items: { type: 'integer', minimum: 1 } },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'rearrange-pdf',
      mcpName: 'rearrange_pdf',
      title: 'Rearrange PDF Pages',
      description: 'Reorders and optionally rotates pages locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64', 'order'],
        properties: {
          dataBase64: { type: 'string' },
          order: { type: 'array', items: { type: 'integer', minimum: 1 } },
          rotations: { type: 'object' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'compress-pdf',
      mcpName: 'compress_pdf',
      title: 'Compress PDF',
      description: 'Compresses PDF structure locally in the browser using object streams.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'add-watermark',
      mcpName: 'add_watermark',
      title: 'Add Watermark to PDF',
      description: 'Adds a customizable text watermark to every page locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64', 'text'],
        properties: {
          dataBase64: { type: 'string' },
          text: { type: 'string' },
          opacity: { type: 'number' },
          fontSize: { type: 'number' },
          rotation: { type: 'number' },
          colorHex: { type: 'string' },
          position: { type: 'string', enum: ['center', 'top', 'bottom'] },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'add-page-numbers',
      mcpName: 'add_page_numbers',
      title: 'Add Page Numbers',
      description: 'Inserts sequential page numbers locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          position: { type: 'string', enum: ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'] },
          format: { type: 'string', enum: ['number', 'page_of_total', 'page_dash'] },
          startNumber: { type: 'integer', minimum: 1 },
          fontSize: { type: 'number' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'text-to-pdf',
      mcpName: 'text_to_pdf',
      title: 'Text to PDF',
      description: 'Converts plain text into a paginated PDF locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string' },
          title: { type: 'string' },
          pageSize: { type: 'string', enum: ['A4', 'Letter'] },
          fontSize: { type: 'number' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'images-to-pdf',
      mcpName: 'images_to_pdf',
      title: 'Images to PDF',
      description: 'Converts PNG/JPEG images into a PDF locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['images'],
        properties: {
          images: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['dataBase64'],
              properties: {
                filename: { type: 'string' },
                mimeType: { type: 'string' },
                dataBase64: { type: 'string' }
              }
            }
          },
          pageSize: { type: 'string', enum: ['fit', 'A4', 'Letter'] },
          margin: { type: 'number' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'sign-pdf',
      mcpName: 'sign_pdf',
      title: 'Sign PDF',
      description: 'Stamps a signature image or signature text onto a PDF page locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          signatureImageBase64: { type: 'string' },
          signatureText: { type: 'string' },
          pageNumber: { type: 'integer', minimum: 1 },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'edit-pdf',
      mcpName: 'edit_pdf',
      title: 'Edit PDF',
      description: 'Adds text or rectangle annotations onto PDF pages locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64', 'annotations'],
        properties: {
          dataBase64: { type: 'string' },
          annotations: { type: 'array' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'unlock-pdf',
      mcpName: 'unlock_pdf',
      title: 'Unlock PDF',
      description: 'Removes owner permission restrictions from PDFs locally in the browser.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'pdf-to-text',
      mcpName: 'pdf_to_text',
      title: 'Extract Text from PDF',
      description: 'Extracts plain text page-by-page locally in the browser via PDF.js.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' }
        }
      }
    },
    {
      id: 'pdf-to-png',
      mcpName: 'pdf_to_png',
      title: 'PDF to PNG Images',
      description: 'Renders PDF pages to PNG data URLs locally in the browser via PDF.js.',
      inputSchema: {
        type: 'object',
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string' },
          scale: { type: 'number', default: 1.5 },
          maxPages: { type: 'integer', default: 10 }
        }
      }
    }
  ];

  function decodeBase64(b64Input) {
    if (b64Input instanceof Uint8Array) return b64Input;
    var raw = String(b64Input || '').trim();
    var comma = raw.indexOf(',');
    if (raw.slice(0, 5) === 'data:' && comma !== -1) {
      raw = raw.slice(comma + 1);
    }
    raw = raw.replace(/\s+/g, '');
    var bin = atob(raw);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function encodeBase64(bytes) {
    var chunk = 0x8000;
    var out = [];
    for (var i = 0; i < bytes.length; i += chunk) {
      out.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
    }
    return btoa(out.join(''));
  }

  function parseHexRgb(hex, lib) {
    var clean = String(hex || '#111111').trim().replace(/^#/, '');
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return lib.rgb(0.07, 0.07, 0.07);
    return lib.rgb(
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255
    );
  }

  function clampNum(v, min, max, fb) {
    var n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  }

  function getCurrentToolSlug() {
    if (typeof window === 'undefined' || !window.location) return null;
    var m = String(window.location.pathname || '').match(/\/tools\/([^/]+)\/?/);
    return m ? m[1] : null;
  }

  async function invokeViaPdfJs(id, params) {
    var pdfjs = typeof window !== 'undefined' && (window['pdfjs-dist/build/pdf'] || window.pdfjsLib);
    if (!pdfjs || typeof pdfjs.getDocument !== 'function') {
      return {
        ok: false,
        error: {
          code: 'PDFJS_UNAVAILABLE_ON_PAGE',
          message: 'PDF.js is not loaded on this page.',
          hint: 'Navigate to /tools/pdf-to-text/ or /tools/pdf-to-png/.'
        }
      };
    }

    var bytes = decodeBase64(params.dataBase64);
    var doc = await pdfjs.getDocument({ data: bytes }).promise;
    try {
      if (id === 'pdf-to-text') {
        var pageTexts = [];
        for (var p = 1; p <= doc.numPages; p++) {
          var page = await doc.getPage(p);
          var content = await page.getTextContent();
          var text = (content.items || []).map(function (it) { return it.str || ''; }).join(' ');
          pageTexts.push({ pageNumber: p, text: text });
        }
        return {
          ok: true,
          tool: 'pdf-to-text',
          text: pageTexts.map(function (x) { return x.text; }).join('\n\n'),
          pages: pageTexts,
          meta: { pageCount: doc.numPages, execution: 'browser-local' }
        };
      }

      if (id === 'pdf-to-png') {
        var scale = clampNum(params.scale, 0.5, 3, 1.5);
        var maxPages = Math.min(doc.numPages, Math.max(1, Math.floor(Number(params.maxPages) || 10)));
        var images = [];
        for (var pn = 1; pn <= maxPages; pn++) {
          var pg = await doc.getPage(pn);
          var vp = pg.getViewport({ scale: scale });
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          var dataUrl = canvas.toDataURL('image/png');
          canvas.width = 0;
          canvas.height = 0;
          images.push({
            pageNumber: pn,
            filename: 'page_' + pn + '.png',
            mimeType: 'image/png',
            dataBase64: dataUrl.split(',')[1],
            width: Math.round(vp.width),
            height: Math.round(vp.height)
          });
        }
        return {
          ok: true,
          tool: 'pdf-to-png',
          outputs: images,
          meta: { pageCount: doc.numPages, renderedPages: images.length, execution: 'browser-local' }
        };
      }
    } finally {
      if (typeof doc.destroy === 'function') {
        try { await doc.destroy(); } catch (_) {}
      }
    }
    return { ok: false, error: { code: 'UNKNOWN_TOOL', message: 'Unsupported PDF.js tool: ' + id } };
  }

  async function invokeViaPdfLib(id, params) {
    var lib = typeof window !== 'undefined' && window.PDFLib;
    if (!lib || !lib.PDFDocument) {
      return null;
    }

    if (id === 'inspect-pdf') {
      var inBytes = decodeBase64(params.dataBase64);
      var doc = await lib.PDFDocument.load(inBytes, { ignoreEncryption: true, updateMetadata: false });
      var pages = doc.getPages().map(function (page, idx) {
        var sz = page.getSize();
        return {
          index: idx,
          pageNumber: idx + 1,
          widthPt: Math.round(sz.width * 100) / 100,
          heightPt: Math.round(sz.height * 100) / 100,
          rotation: page.getRotation ? page.getRotation().angle : 0
        };
      });
      return {
        ok: true,
        tool: 'inspect-pdf',
        meta: {
          byteLength: inBytes.byteLength,
          pageCount: pages.length,
          title: doc.getTitle() || null,
          author: doc.getAuthor() || null,
          pages: pages,
          execution: 'browser-local'
        }
      };
    }

    if (id === 'merge-pdf') {
      var files = Array.isArray(params.files) ? params.files : [];
      if (files.length < 2) throw new Error('merge-pdf requires at least 2 files.');
      var merged = await lib.PDFDocument.create();
      for (var i = 0; i < files.length; i++) {
        var src = await lib.PDFDocument.load(decodeBase64(files[i].dataBase64), { updateMetadata: false });
        var copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach(function (p) { merged.addPage(p); });
      }
      var out = await merged.save();
      return {
        ok: true,
        tool: 'merge-pdf',
        output: {
          filename: params.outputFilename || 'merged.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBase64(out),
          byteLength: out.byteLength
        },
        meta: { inputCount: files.length, pageCount: merged.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'split-pdf') {
      var splitSrc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var total = splitSrc.getPageCount();
      var outputs = [];
      if (params.mode === 'every_n') {
        var everyN = Math.floor(clampNum(params.everyN, 1, total, 1));
        for (var s = 0; s < total; s += everyN) {
          var e = Math.min(s + everyN, total);
          var idxs = [];
          for (var k = s; k < e; k++) idxs.push(k);
          var chunkDoc = await lib.PDFDocument.create();
          (await chunkDoc.copyPages(splitSrc, idxs)).forEach(function (p) { chunkDoc.addPage(p); });
          var chunkBytes = await chunkDoc.save();
          outputs.push({
            filename: 'split_pages_' + (s + 1) + '-' + e + '.pdf',
            mimeType: 'application/pdf',
            dataBase64: encodeBase64(chunkBytes),
            byteLength: chunkBytes.byteLength,
            pageRange: [s + 1, e]
          });
        }
      } else {
        var sp = Math.floor(clampNum(params.startPage, 1, total, 1));
        var ep = Math.floor(clampNum(params.endPage, sp, total, total));
        var rIdxs = [];
        for (var r = sp - 1; r <= ep - 1; r++) rIdxs.push(r);
        var rDoc = await lib.PDFDocument.create();
        (await rDoc.copyPages(splitSrc, rIdxs)).forEach(function (p) { rDoc.addPage(p); });
        var rBytes = await rDoc.save();
        outputs.push({
          filename: 'split_pages_' + sp + '-' + ep + '.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBase64(rBytes),
          byteLength: rBytes.byteLength,
          pageRange: [sp, ep]
        });
      }
      return {
        ok: true,
        tool: 'split-pdf',
        outputs: outputs,
        output: outputs[0],
        meta: { sourcePageCount: total, outputCount: outputs.length, execution: 'browser-local' }
      };
    }

    if (id === 'delete-pdf-pages') {
      var delSrc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var delTotal = delSrc.getPageCount();
      var delSet = new Set((params.pagesToDelete || []).map(function (n) { return Number(n) - 1; }));
      var keep = [];
      for (var d = 0; d < delTotal; d++) if (!delSet.has(d)) keep.push(d);
      if (keep.length === 0) throw new Error('Cannot delete all pages from a PDF.');
      var delDoc = await lib.PDFDocument.create();
      (await delDoc.copyPages(delSrc, keep)).forEach(function (p) { delDoc.addPage(p); });
      var delOut = await delDoc.save();
      return {
        ok: true,
        tool: 'delete-pdf-pages',
        output: {
          filename: params.outputFilename || 'pages-deleted.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBase64(delOut),
          byteLength: delOut.byteLength
        },
        meta: { originalPageCount: delTotal, pageCount: delDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'rearrange-pdf') {
      var reSrc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var order = Array.isArray(params.order) ? params.order : [];
      var reDoc = await lib.PDFDocument.create();
      var copiedPages = await reDoc.copyPages(reSrc, order.map(function (n) { return Number(n) - 1; }));
      var rots = params.rotations || {};
      copiedPages.forEach(function (pg, idx) {
        var deg = Number(rots[String(order[idx])]);
        if (Number.isFinite(deg) && deg % 90 === 0 && deg !== 0) {
          var prev = pg.getRotation ? pg.getRotation().angle : 0;
          pg.setRotation(lib.degrees((prev + deg) % 360));
        }
        reDoc.addPage(pg);
      });
      var reOut = await reDoc.save();
      return {
        ok: true,
        tool: 'rearrange-pdf',
        output: {
          filename: params.outputFilename || 'rearranged.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBase64(reOut),
          byteLength: reOut.byteLength
        },
        meta: { pageCount: reDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'compress-pdf') {
      var cBytes = decodeBase64(params.dataBase64);
      var cDoc = await lib.PDFDocument.load(cBytes, { updateMetadata: false });
      var cOut = await cDoc.save({ useObjectStreams: true, addDefaultPage: false });
      return {
        ok: true,
        tool: 'compress-pdf',
        output: {
          filename: params.outputFilename || 'compressed.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBase64(cOut),
          byteLength: cOut.byteLength
        },
        meta: {
          originalBytes: cBytes.byteLength,
          compressedBytes: cOut.byteLength,
          pageCount: cDoc.getPageCount(),
          execution: 'browser-local'
        }
      };
    }

    if (id === 'add-watermark') {
      var wmDoc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var wmFont = await wmDoc.embedFont(lib.StandardFonts.HelveticaBold);
      var wmText = String(params.text || 'CONFIDENTIAL').slice(0, 120);
      var wmSize = clampNum(params.fontSize, 8, 144, 42);
      var wmOpacity = clampNum(params.opacity, 0.05, 1, 0.3);
      var wmRot = clampNum(params.rotation, -180, 180, -35);
      var wmColor = parseHexRgb(params.colorHex || '#666666', lib);
      var wmPos = params.position || 'center';
      wmDoc.getPages().forEach(function (pg) {
        var sz = pg.getSize();
        var tw = wmFont.widthOfTextAtSize(wmText, wmSize);
        var x = Math.max(16, (sz.width - tw) * 0.5);
        var y = wmPos === 'top' ? sz.height - wmSize - 36 : wmPos === 'bottom' ? 36 : sz.height * 0.5;
        pg.drawText(wmText, { x: x, y: y, size: wmSize, font: wmFont, color: wmColor, opacity: wmOpacity, rotate: lib.degrees(wmRot) });
      });
      var wmOut = await wmDoc.save();
      return {
        ok: true,
        tool: 'add-watermark',
        output: { filename: params.outputFilename || 'watermarked.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(wmOut), byteLength: wmOut.byteLength },
        meta: { pageCount: wmDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'add-page-numbers') {
      var pnDoc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var pnFont = await pnDoc.embedFont(lib.StandardFonts.Helvetica);
      var pnSize = clampNum(params.fontSize, 6, 48, 11);
      var pnStart = Math.floor(clampNum(params.startNumber, 1, 100000, 1));
      var pnPos = params.position || 'bottom-center';
      var pnFmt = params.format || 'page_of_total';
      var pnPages = pnDoc.getPages();
      pnPages.forEach(function (pg, idx) {
        var sz = pg.getSize();
        var num = pnStart + idx;
        var label = pnFmt === 'page_of_total' ? 'Page ' + num + ' of ' + (pnStart + pnPages.length - 1) : pnFmt === 'page_dash' ? '- ' + num + ' -' : String(num);
        var tw = pnFont.widthOfTextAtSize(label, pnSize);
        var x = pnPos.endsWith('left') ? 32 : pnPos.endsWith('right') ? Math.max(32, sz.width - tw - 32) : (sz.width - tw) * 0.5;
        var y = pnPos.startsWith('top') ? sz.height - 24 - pnSize : 24;
        pg.drawText(label, { x: x, y: y, size: pnSize, font: pnFont, color: lib.rgb(0.07, 0.07, 0.07) });
      });
      var pnOut = await pnDoc.save();
      return {
        ok: true,
        tool: 'add-page-numbers',
        output: { filename: params.outputFilename || 'numbered.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(pnOut), byteLength: pnOut.byteLength },
        meta: { pageCount: pnPages.length, execution: 'browser-local' }
      };
    }

    if (id === 'text-to-pdf') {
      var txtDoc = await lib.PDFDocument.create();
      if (params.title) txtDoc.setTitle(String(params.title).slice(0, 200));
      var txtFont = await txtDoc.embedFont(lib.StandardFonts.Helvetica);
      var fSize = clampNum(params.fontSize, 8, 36, 12);
      var dims = params.pageSize === 'Letter' ? [612, 792] : [595.28, 841.89];
      var margin = 48;
      var maxW = dims[0] - margin * 2;
      var rawLines = String(params.text || '').split(/\r?\n/);
      var wrapped = [];
      rawLines.forEach(function (para) {
        if (!para.trim()) { wrapped.push(''); return; }
        var cur = '';
        para.split(/\s+/).forEach(function (w) {
          var cand = cur ? cur + ' ' + w : w;
          if (txtFont.widthOfTextAtSize(cand, fSize) > maxW && cur) { wrapped.push(cur); cur = w; }
          else cur = cand;
        });
        if (cur) wrapped.push(cur);
      });
      var pg = txtDoc.addPage(dims);
      var yPos = dims[1] - margin - fSize;
      wrapped.forEach(function (ln) {
        if (yPos < margin) { pg = txtDoc.addPage(dims); yPos = dims[1] - margin - fSize; }
        if (ln) pg.drawText(ln, { x: margin, y: yPos, size: fSize, font: txtFont, color: lib.rgb(0.07, 0.07, 0.07) });
        yPos -= fSize * 1.45;
      });
      var txtOut = await txtDoc.save();
      return {
        ok: true,
        tool: 'text-to-pdf',
        output: { filename: params.outputFilename || 'document.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(txtOut), byteLength: txtOut.byteLength },
        meta: { pageCount: txtDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'images-to-pdf') {
      var imgs = Array.isArray(params.images) ? params.images : [];
      if (!imgs.length) throw new Error('images-to-pdf requires at least 1 image.');
      var iDoc = await lib.PDFDocument.create();
      var m = clampNum(params.margin, 0, 96, 24);
      for (var ii = 0; ii < imgs.length; ii++) {
        var b = decodeBase64(imgs[ii].dataBase64);
        var isPng = b.length >= 4 && b[0] === 0x89 && b[1] === 0x50;
        var emb = isPng ? await iDoc.embedPng(b) : await iDoc.embedJpg(b);
        var p = iDoc.addPage([emb.width + m * 2, emb.height + m * 2]);
        p.drawImage(emb, { x: m, y: m, width: emb.width, height: emb.height });
      }
      var iOut = await iDoc.save();
      return {
        ok: true,
        tool: 'images-to-pdf',
        output: { filename: params.outputFilename || 'images.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(iOut), byteLength: iOut.byteLength },
        meta: { pageCount: iDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'sign-pdf') {
      var sDoc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var tPage = sDoc.getPage(Math.floor(clampNum(params.pageNumber, 1, sDoc.getPageCount(), 1)) - 1);
      var sx = Number(params.x) || 72;
      var sy = Number(params.y) || 72;
      if (params.signatureImageBase64) {
        var sb = decodeBase64(params.signatureImageBase64);
        var sPng = sb.length >= 4 && sb[0] === 0x89 && sb[1] === 0x50;
        var sEmb = sPng ? await sDoc.embedPng(sb) : await sDoc.embedJpg(sb);
        tPage.drawImage(sEmb, { x: sx, y: sy, width: clampNum(params.width, 24, 600, 160), height: clampNum(params.height, 16, 400, 56) });
      } else {
        var sFont = await sDoc.embedFont(lib.StandardFonts.TimesRomanItalic);
        tPage.drawText(String(params.signatureText || 'Signed').slice(0, 100), { x: sx, y: sy, size: 24, font: sFont, color: lib.rgb(0.05, 0.12, 0.35) });
      }
      var sOut = await sDoc.save();
      return {
        ok: true,
        tool: 'sign-pdf',
        output: { filename: params.outputFilename || 'signed.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(sOut), byteLength: sOut.byteLength },
        meta: { pageCount: sDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'edit-pdf') {
      var eDoc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { updateMetadata: false });
      var eFont = await eDoc.embedFont(lib.StandardFonts.Helvetica);
      (params.annotations || []).forEach(function (ann) {
        var pg = eDoc.getPage(Math.floor(clampNum(ann.pageNumber, 1, eDoc.getPageCount(), 1)) - 1);
        var col = parseHexRgb(ann.colorHex || '#111111', lib);
        var op = clampNum(ann.opacity, 0.05, 1, 1);
        if (ann.type === 'rect') {
          pg.drawRectangle({ x: Number(ann.x) || 0, y: Number(ann.y) || 0, width: clampNum(ann.width, 1, 2000, 120), height: clampNum(ann.height, 1, 2000, 24), color: col, opacity: op });
        } else {
          pg.drawText(String(ann.text || '').slice(0, 2000), { x: Number(ann.x) || 0, y: Number(ann.y) || 0, size: clampNum(ann.fontSize, 6, 96, 14), font: eFont, color: col, opacity: op });
        }
      });
      var eOut = await eDoc.save();
      return {
        ok: true,
        tool: 'edit-pdf',
        output: { filename: params.outputFilename || 'edited.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(eOut), byteLength: eOut.byteLength },
        meta: { pageCount: eDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    if (id === 'unlock-pdf') {
      var uDoc = await lib.PDFDocument.load(decodeBase64(params.dataBase64), { ignoreEncryption: true, updateMetadata: false });
      var uOut = await uDoc.save();
      return {
        ok: true,
        tool: 'unlock-pdf',
        output: { filename: params.outputFilename || 'unlocked.pdf', mimeType: 'application/pdf', dataBase64: encodeBase64(uOut), byteLength: uOut.byteLength },
        meta: { pageCount: uDoc.getPageCount(), execution: 'browser-local' }
      };
    }

    return null;
  }

  async function invoke(toolId, input) {
    var normalizedId = String(toolId || '').trim().replace(/_/g, '-');
    var params = input && typeof input === 'object' ? input : {};

    try {
      if (normalizedId === 'pdf-to-text' || normalizedId === 'pdf-to-png') {
        return await invokeViaPdfJs(normalizedId, params);
      }

      var localRes = await invokeViaPdfLib(normalizedId, params);
      if (localRes) return localRes;

      if (typeof fetch === 'function') {
        var resp = await fetch('/api/v1/tools/' + encodeURIComponent(normalizedId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        });
        if (resp.headers.get('content-type') && resp.headers.get('content-type').includes('application/json')) {
          return await resp.json();
        }
      }

      return {
        ok: false,
        error: {
          code: 'ENGINE_NOT_READY',
          message: 'No local PDF library is loaded on this page for ' + normalizedId,
          hint: 'Open /tools/' + normalizedId + '/ or call POST /api/v1/tools/' + normalizedId
        }
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'BROWSER_EXECUTION_ERROR',
          message: (err && err.message) || 'Failed to execute tool in browser.'
        }
      };
    }
  }

  function listTools() {
    return BROWSER_TOOLS.slice();
  }

  function getToolSchema(toolId) {
    var norm = String(toolId || '').trim().replace(/_/g, '-');
    return BROWSER_TOOLS.find(function (t) { return t.id === norm || t.mcpName === toolId; }) || null;
  }

  async function registerWebMcpTools() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return [];
    var modelContext =
      (document.modelContext && typeof document.modelContext.registerTool === 'function' && document.modelContext) ||
      (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function' && navigator.modelContext) ||
      null;
    if (!modelContext) return [];

    var slug = getCurrentToolSlug();
    var hasPdfLib = Boolean(window.PDFLib && window.PDFLib.PDFDocument);
    var hasPdfJs = Boolean(window['pdfjs-dist/build/pdf'] || window.pdfjsLib);

    var candidates = BROWSER_TOOLS.filter(function (tool) {
      if (slug && tool.id === slug) return true;
      if (tool.id === 'inspect-pdf' && hasPdfLib) return true;
      if ((tool.id === 'pdf-to-text' || tool.id === 'pdf-to-png') && hasPdfJs && !slug) return true;
      if (!slug && hasPdfLib && tool.id !== 'pdf-to-text' && tool.id !== 'pdf-to-png') return true;
      return false;
    });

    var registeredSet = new Set();
    var registered = [];
    if (candidates.length === 0) {
      if (slug) {
        var matching = getToolSchema(slug);
        if (matching) candidates = [matching];
      } else {
        candidates = BROWSER_TOOLS.filter(function (tool) {
          return tool.id !== 'pdf-to-text' && tool.id !== 'pdf-to-png';
        });
      }
    }

    if (typeof window.__flippRegisteredWebMcp === 'object' && window.__flippRegisteredWebMcp) {
      registeredSet = window.__flippRegisteredWebMcp;
    } else {
      window.__flippRegisteredWebMcp = registeredSet;
    }

    for (var i = 0; i < candidates.length; i++) {
      (function (toolDef) {
        if (registeredSet.has(toolDef.mcpName)) return;
        try {
          var res = modelContext.registerTool({
            name: toolDef.mcpName,
            description: toolDef.description + ' Runs locally in the active browser tab when engine is loaded or via stateless memory endpoint.',
            inputSchema: toolDef.inputSchema,
            execute: async function (args) {
              return await invoke(toolDef.id, args);
            }
          });
          if (res && typeof res.then === 'function') {
            res.catch(function () {});
          }
          registeredSet.add(toolDef.mcpName);
          registered.push(toolDef.mcpName);
        } catch (_) {}
      })(candidates[i]);
    }
    return registered;
  }

  function bootstrap() {
    if (typeof document === 'undefined') return;
    registerWebMcpTools();
    if (typeof window !== 'undefined' && document.readyState !== 'complete') {
      window.addEventListener('load', function () {
        registerWebMcpTools();
      }, { once: true });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
      bootstrap();
    }
  }

  return {
    version: '1.0.0',
    listTools: listTools,
    getToolSchema: getToolSchema,
    invoke: invoke,
    registerWebMcpTools: registerWebMcpTools
  };
});
