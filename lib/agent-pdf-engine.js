(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('pdf-lib'));
  } else {
    root.FlippPdfEngine = factory(root.PDFLib);
  }
})(typeof self !== 'undefined' ? self : this, function (defaultPdfLib) {
  'use strict';

  var MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
  var MAX_TOTAL_INPUT_BYTES = 50 * 1024 * 1024; // 50 MB per request
  var MAX_SPLIT_OUTPUTS = 50;
  var MAX_TEXT_CHARS = 500000;

  function AgentToolError(code, message, status, hint) {
    var err = new Error(message);
    err.name = 'AgentToolError';
    err.code = code || 'TOOL_ERROR';
    err.status = status || 400;
    err.hint = hint || '';
    return err;
  }

  function decodeBase64ToBytes(rawInput, label) {
    if (rawInput instanceof Uint8Array) {
      if (rawInput.byteLength > MAX_SINGLE_FILE_BYTES) {
        throw new AgentToolError(
          'FILE_TOO_LARGE',
          label + ' exceeds the 25 MB per-file limit.',
          413,
          'Split or compress the document before processing.'
        );
      }
      return rawInput;
    }
    if (typeof ArrayBuffer !== 'undefined' && rawInput instanceof ArrayBuffer) {
      return decodeBase64ToBytes(new Uint8Array(rawInput), label);
    }
    if (typeof rawInput !== 'string' || !rawInput.trim()) {
      throw new AgentToolError(
        'INVALID_INPUT',
        label + ' must be a non-empty base64 string (or data URL).',
        400,
        'Provide base64-encoded bytes in dataBase64.'
      );
    }

    var b64 = rawInput.trim();
    var commaIdx = b64.indexOf(',');
    if (b64.slice(0, 5) === 'data:' && commaIdx !== -1) {
      b64 = b64.slice(commaIdx + 1);
    }
    b64 = b64.replace(/\s+/g, '');

    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1) {
      throw new AgentToolError(
        'INVALID_BASE64',
        label + ' contains invalid base64 characters.',
        400,
        'Ensure the file payload is standard base64 encoded.'
      );
    }

    var estimatedBytes = Math.floor((b64.length * 3) / 4);
    if (estimatedBytes > MAX_SINGLE_FILE_BYTES) {
      throw new AgentToolError(
        'FILE_TOO_LARGE',
        label + ' exceeds the 25 MB per-file limit.',
        413,
        'Split or compress the document before processing.'
      );
    }

    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }

    var binStr = atob(b64);
    var out = new Uint8Array(binStr.length);
    for (var i = 0; i < binStr.length; i++) {
      out[i] = binStr.charCodeAt(i);
    }
    return out;
  }

  function encodeBytesToBase64(uint8) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(uint8).toString('base64');
    }
    var chunk = 0x8000;
    var parts = [];
    for (var i = 0; i < uint8.length; i += chunk) {
      parts.push(String.fromCharCode.apply(null, uint8.subarray(i, i + chunk)));
    }
    return btoa(parts.join(''));
  }

  function assertPdfMagic(bytes, label) {
    if (!bytes || bytes.length < 5) {
      throw new AgentToolError('INVALID_PDF', label + ' is empty or not a valid PDF.', 400);
    }
    // Check for "%PDF-" within first 1024 bytes (per PDF spec)
    var limit = Math.min(bytes.length - 5, 1024);
    for (var i = 0; i <= limit; i++) {
      if (
        bytes[i] === 0x25 && // %
        bytes[i + 1] === 0x50 && // P
        bytes[i + 2] === 0x44 && // D
        bytes[i + 3] === 0x46 && // F
        bytes[i + 4] === 0x2d // -
      ) {
        return;
      }
    }
    throw new AgentToolError(
      'INVALID_PDF',
      label + ' does not appear to be a valid PDF file (missing %PDF- header).',
      400,
      'Ensure you pass valid PDF bytes.'
    );
  }

  function detectImageType(bytes, mimeHint, filenameHint) {
    if (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'png';
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpg';
    }
    var lower = String(mimeHint || filenameHint || '').toLowerCase();
    if (lower.includes('png')) return 'png';
    if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
    throw new AgentToolError(
      'UNSUPPORTED_IMAGE',
      'Image must be a valid PNG or JPEG file.',
      400,
      'Provide PNG or JPEG bytes in dataBase64.'
    );
  }

  function parseHexRgb(hex, pdfLib) {
    var clean = String(hex || '#111111').trim().replace(/^#/, '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
      return pdfLib.rgb(0.07, 0.07, 0.07);
    }
    return pdfLib.rgb(
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255
    );
  }

  function clampNum(val, min, max, fallback) {
    var n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function safeFilename(name, fallback) {
    var base = String(name || fallback || 'output.pdf')
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .replace(/^_+/, '');
    return base || fallback || 'output.pdf';
  }

  function getLib(overrideLib) {
    var lib = overrideLib || defaultPdfLib || (typeof window !== 'undefined' && window.PDFLib);
    if (!lib || !lib.PDFDocument) {
      throw new AgentToolError(
        'ENGINE_UNAVAILABLE',
        'PDF engine (pdf-lib) is not loaded.',
        503,
        'Wait for page scripts to finish loading or check server dependencies.'
      );
    }
    return lib;
  }

  async function loadPdfStrict(bytes, lib, label, ignoreEncryption) {
    assertPdfMagic(bytes, label);
    try {
      return await lib.PDFDocument.load(bytes, {
        ignoreEncryption: Boolean(ignoreEncryption),
        updateMetadata: false
      });
    } catch (err) {
      var msg = err && err.message ? err.message : 'Failed to parse PDF.';
      if (/encrypted/i.test(msg)) {
        throw new AgentToolError(
          'ENCRYPTED_PDF',
          label + ' is password-encrypted and cannot be opened without decryption.',
          422,
          'Provide an unencrypted PDF or unlock it first.'
        );
      }
      throw new AgentToolError('INVALID_PDF', label + ' could not be parsed: ' + msg, 400);
    }
  }

  function wrapLines(text, maxWidthPt, font, fontSize) {
    var paragraphs = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var lines = [];
    for (var p = 0; p < paragraphs.length; p++) {
      var para = paragraphs[p];
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      var words = para.split(/\s+/);
      var current = '';
      for (var w = 0; w < words.length; w++) {
        var word = words[w];
        var candidate = current ? current + ' ' + word : word;
        var width = font.widthOfTextAtSize(candidate, fontSize);
        if (width > maxWidthPt && current) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }

  var TOOL_DEFINITIONS = [
    {
      id: 'inspect-pdf',
      mcpName: 'inspect_pdf',
      title: 'Inspect PDF Metadata & Pages',
      category: 'utility',
      webUrl: '/tools/',
      description: 'Inspects a PDF document and returns page count, per-page dimensions (pt), rotation, and metadata.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded PDF file contents.' },
          filename: { type: 'string', description: 'Optional original filename.' }
        }
      }
    },
    {
      id: 'merge-pdf',
      mcpName: 'merge_pdf',
      title: 'Merge PDFs',
      category: 'organize',
      webUrl: '/tools/merge-pdf/',
      description: 'Combines two or more PDF documents in the provided order into a single PDF.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['files'],
        properties: {
          files: {
            type: 'array',
            minItems: 2,
            maxItems: 50,
            description: 'Ordered array of PDF objects to merge.',
            items: {
              type: 'object',
              required: ['dataBase64'],
              properties: {
                filename: { type: 'string' },
                dataBase64: { type: 'string' }
              }
            }
          },
          outputFilename: { type: 'string', description: 'Optional output filename (default: merged.pdf).' }
        }
      }
    },
    {
      id: 'split-pdf',
      mcpName: 'split_pdf',
      title: 'Split PDF',
      category: 'organize',
      webUrl: '/tools/split-pdf/',
      description: 'Extracts a specific page range or splits a PDF into chunks of N pages.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          mode: { type: 'string', enum: ['range', 'every_n'], default: 'range', description: 'Split by single page range or fixed page chunks.' },
          startPage: { type: 'integer', minimum: 1, description: '1-based start page for range mode.' },
          endPage: { type: 'integer', minimum: 1, description: '1-based inclusive end page for range mode.' },
          everyN: { type: 'integer', minimum: 1, maximum: 500, description: 'Pages per chunk when mode is every_n.' }
        }
      }
    },
    {
      id: 'delete-pdf-pages',
      mcpName: 'delete_pdf_pages',
      title: 'Delete PDF Pages',
      category: 'organize',
      webUrl: '/tools/delete-pdf-pages/',
      description: 'Removes specified 1-based page numbers from a PDF document.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64', 'pagesToDelete'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          pagesToDelete: {
            type: 'array',
            minItems: 1,
            items: { type: 'integer', minimum: 1 },
            description: 'Array of 1-based page numbers to remove.'
          },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'rearrange-pdf',
      mcpName: 'rearrange_pdf',
      title: 'Rearrange & Rotate PDF Pages',
      category: 'organize',
      webUrl: '/tools/rearrange-pdf/',
      description: 'Reorders and optionally rotates pages of a PDF using a 1-based page order list.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64', 'order'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          order: {
            type: 'array',
            minItems: 1,
            items: { type: 'integer', minimum: 1 },
            description: 'Target order of 1-based source page numbers (e.g., [3, 1, 2]).'
          },
          rotations: {
            type: 'object',
            description: 'Optional map of 1-based page number string to clockwise rotation degrees (0, 90, 180, 270).'
          },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'compress-pdf',
      mcpName: 'compress_pdf',
      title: 'Compress PDF Structure',
      category: 'optimize',
      webUrl: '/tools/compress-pdf/',
      description: 'Re-packs PDF streams cleanly with object streams enabled to reduce structural overhead.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'add-watermark',
      mcpName: 'add_watermark',
      title: 'Add Text Watermark to PDF',
      category: 'edit',
      webUrl: '/tools/add-watermark/',
      description: 'Overlays a customizable text watermark across all pages of a PDF.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64', 'text'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          text: { type: 'string', minLength: 1, maxLength: 120, description: 'Watermark text.' },
          opacity: { type: 'number', minimum: 0.05, maximum: 1, default: 0.3 },
          fontSize: { type: 'number', minimum: 8, maximum: 144, default: 42 },
          rotation: { type: 'number', minimum: -180, maximum: 180, default: -35 },
          colorHex: { type: 'string', default: '#666666' },
          position: { type: 'string', enum: ['center', 'top', 'bottom'], default: 'center' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'add-page-numbers',
      mcpName: 'add_page_numbers',
      title: 'Add Page Numbers to PDF',
      category: 'edit',
      webUrl: '/tools/add-page-numbers/',
      description: 'Stamps sequential page numbers onto every page of a PDF document.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          position: {
            type: 'string',
            enum: ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'],
            default: 'bottom-center'
          },
          format: { type: 'string', enum: ['number', 'page_of_total', 'page_dash'], default: 'page_of_total' },
          startNumber: { type: 'integer', minimum: 1, default: 1 },
          fontSize: { type: 'number', minimum: 6, maximum: 48, default: 11 },
          colorHex: { type: 'string', default: '#111111' },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'text-to-pdf',
      mcpName: 'text_to_pdf',
      title: 'Convert Text to PDF',
      category: 'convert',
      webUrl: '/tools/text-to-pdf/',
      description: 'Generates a cleanly paginated multi-page PDF from plain text.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: {
          text: { type: 'string', minLength: 1, description: 'Plain text content to render into PDF.' },
          title: { type: 'string', description: 'Optional PDF document title metadata.' },
          pageSize: { type: 'string', enum: ['A4', 'Letter'], default: 'A4' },
          fontSize: { type: 'number', minimum: 8, maximum: 36, default: 12 },
          margin: { type: 'number', minimum: 18, maximum: 120, default: 48 },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'images-to-pdf',
      mcpName: 'images_to_pdf',
      title: 'Convert Images to PDF',
      category: 'convert',
      webUrl: '/tools/images-to-pdf/',
      description: 'Combines one or more PNG or JPEG images into a single PDF document.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['images'],
        properties: {
          images: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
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
          pageSize: { type: 'string', enum: ['fit', 'A4', 'Letter'], default: 'fit' },
          margin: { type: 'number', minimum: 0, maximum: 96, default: 24 },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'sign-pdf',
      mcpName: 'sign_pdf',
      title: 'Sign PDF',
      category: 'edit-sign',
      webUrl: '/tools/sign-pdf/',
      description: 'Places an image signature (PNG/JPEG) or typed signature text onto a PDF page.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          signatureImageBase64: { type: 'string', description: 'Optional PNG/JPEG signature image base64.' },
          signatureText: { type: 'string', description: 'Fallback or typed signature text.' },
          pageNumber: { type: 'integer', minimum: 1, default: 1 },
          x: { type: 'number', default: 72, description: 'Distance from left edge in PDF points.' },
          y: { type: 'number', default: 72, description: 'Distance from bottom edge in PDF points.' },
          width: { type: 'number', minimum: 24, maximum: 600, default: 160 },
          height: { type: 'number', minimum: 16, maximum: 400, default: 56 },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'edit-pdf',
      mcpName: 'edit_pdf',
      title: 'Annotate & Edit PDF',
      category: 'edit-sign',
      webUrl: '/tools/edit-pdf/',
      description: 'Adds structured text or rectangle/highlight annotations onto PDF pages.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64', 'annotations'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded source PDF.' },
          annotations: {
            type: 'array',
            minItems: 1,
            maxItems: 200,
            items: {
              type: 'object',
              required: ['type', 'pageNumber', 'x', 'y'],
              properties: {
                type: { type: 'string', enum: ['text', 'rect'] },
                pageNumber: { type: 'integer', minimum: 1 },
                x: { type: 'number' },
                y: { type: 'number' },
                text: { type: 'string' },
                fontSize: { type: 'number', minimum: 6, maximum: 96 },
                width: { type: 'number', minimum: 1, maximum: 2000 },
                height: { type: 'number', minimum: 1, maximum: 2000 },
                colorHex: { type: 'string' },
                opacity: { type: 'number', minimum: 0.05, maximum: 1 }
              }
            }
          },
          outputFilename: { type: 'string' }
        }
      }
    },
    {
      id: 'unlock-pdf',
      mcpName: 'unlock_pdf',
      title: 'Unlock Restricted PDF',
      category: 'security',
      webUrl: '/tools/unlock-pdf/',
      description: 'Removes owner-permission restrictions from PDF files when readable without a user open password.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['dataBase64'],
        properties: {
          dataBase64: { type: 'string', description: 'Base64-encoded PDF.' },
          outputFilename: { type: 'string' }
        }
      }
    }
  ];

  async function executeTool(toolId, input, overrideLib) {
    var lib = getLib(overrideLib);
    var params = input && typeof input === 'object' ? input : {};
    var normalizedId = String(toolId || '').trim().replace(/_/g, '-');

    if (normalizedId === 'inspect-pdf') {
      var inspectBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var inspectDoc = await loadPdfStrict(inspectBytes, lib, 'dataBase64', true);
      var pages = inspectDoc.getPages().map(function (page, idx) {
        var size = page.getSize();
        var rot = page.getRotation ? page.getRotation().angle : 0;
        return {
          index: idx,
          pageNumber: idx + 1,
          widthPt: Math.round(size.width * 100) / 100,
          heightPt: Math.round(size.height * 100) / 100,
          rotation: rot
        };
      });
      return {
        ok: true,
        tool: 'inspect-pdf',
        meta: {
          filename: safeFilename(params.filename, 'document.pdf'),
          byteLength: inspectBytes.byteLength,
          pageCount: pages.length,
          title: inspectDoc.getTitle() || null,
          author: inspectDoc.getAuthor() || null,
          subject: inspectDoc.getSubject() || null,
          creator: inspectDoc.getCreator() || null,
          producer: inspectDoc.getProducer() || null,
          isEncrypted: Boolean(inspectDoc.isEncrypted),
          pages: pages
        }
      };
    }

    if (normalizedId === 'merge-pdf') {
      if (!Array.isArray(params.files) || params.files.length < 2) {
        throw new AgentToolError(
          'INVALID_INPUT',
          'merge-pdf requires at least 2 files in the files array.',
          400,
          'Pass files: [{ dataBase64 }, { dataBase64 }].'
        );
      }
      if (params.files.length > 50) {
        throw new AgentToolError('TOO_MANY_FILES', 'Maximum 50 PDFs can be merged per call.', 400);
      }
      var merged = await lib.PDFDocument.create();
      var totalBytes = 0;
      for (var i = 0; i < params.files.length; i++) {
        var item = params.files[i];
        var bytes = decodeBase64ToBytes(item && item.dataBase64, 'files[' + i + ']');
        totalBytes += bytes.byteLength;
        if (totalBytes > MAX_TOTAL_INPUT_BYTES) {
          throw new AgentToolError('PAYLOAD_TOO_LARGE', 'Combined input exceeds 50 MB limit.', 413);
        }
        var srcDoc = await loadPdfStrict(bytes, lib, 'files[' + i + ']');
        var copied = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
        for (var j = 0; j < copied.length; j++) {
          merged.addPage(copied[j]);
        }
      }
      var outBytes = await merged.save();
      var outName = safeFilename(params.outputFilename, 'merged.pdf');
      return {
        ok: true,
        tool: 'merge-pdf',
        output: {
          filename: outName,
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(outBytes),
          byteLength: outBytes.byteLength
        },
        meta: {
          inputCount: params.files.length,
          pageCount: merged.getPageCount()
        }
      };
    }

    if (normalizedId === 'split-pdf') {
      var splitBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var splitSrc = await loadPdfStrict(splitBytes, lib, 'dataBase64');
      var total = splitSrc.getPageCount();
      var mode = params.mode === 'every_n' ? 'every_n' : 'range';
      var outputs = [];

      if (mode === 'every_n') {
        var everyN = Math.floor(clampNum(params.everyN, 1, total, 1));
        var chunkCount = Math.ceil(total / everyN);
        if (chunkCount > MAX_SPLIT_OUTPUTS) {
          throw new AgentToolError(
            'TOO_MANY_OUTPUTS',
            'Split operation would produce ' + chunkCount + ' PDFs (limit is ' + MAX_SPLIT_OUTPUTS + ').',
            400,
            'Increase everyN or use range mode.'
          );
        }
        for (var start = 0; start < total; start += everyN) {
          var end = Math.min(start + everyN, total);
          var indices = [];
          for (var k = start; k < end; k++) indices.push(k);
          var chunkDoc = await lib.PDFDocument.create();
          var chunkPages = await chunkDoc.copyPages(splitSrc, indices);
          chunkPages.forEach(function (p) { chunkDoc.addPage(p); });
          var chunkOut = await chunkDoc.save();
          outputs.push({
            filename: 'split_pages_' + (start + 1) + '-' + end + '.pdf',
            mimeType: 'application/pdf',
            dataBase64: encodeBytesToBase64(chunkOut),
            byteLength: chunkOut.byteLength,
            pageRange: [start + 1, end]
          });
        }
      } else {
        var sPage = Math.floor(clampNum(params.startPage, 1, total, 1));
        var ePage = Math.floor(clampNum(params.endPage, sPage, total, total));
        var rangeIndices = [];
        for (var r = sPage - 1; r <= ePage - 1; r++) rangeIndices.push(r);
        var rangeDoc = await lib.PDFDocument.create();
        var rangePages = await rangeDoc.copyPages(splitSrc, rangeIndices);
        rangePages.forEach(function (p) { rangeDoc.addPage(p); });
        var rangeOut = await rangeDoc.save();
        outputs.push({
          filename: 'split_pages_' + sPage + '-' + ePage + '.pdf',
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(rangeOut),
          byteLength: rangeOut.byteLength,
          pageRange: [sPage, ePage]
        });
      }

      return {
        ok: true,
        tool: 'split-pdf',
        outputs: outputs,
        output: outputs[0],
        meta: {
          sourcePageCount: total,
          outputCount: outputs.length
        }
      };
    }

    if (normalizedId === 'delete-pdf-pages') {
      var delBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var delSrc = await loadPdfStrict(delBytes, lib, 'dataBase64');
      var delTotal = delSrc.getPageCount();
      if (!Array.isArray(params.pagesToDelete) || params.pagesToDelete.length === 0) {
        throw new AgentToolError('INVALID_INPUT', 'pagesToDelete must be a non-empty array of 1-based page numbers.', 400);
      }
      var deleteSet = new Set();
      for (var d = 0; d < params.pagesToDelete.length; d++) {
        var pn = Number(params.pagesToDelete[d]);
        if (!Number.isInteger(pn) || pn < 1 || pn > delTotal) {
          throw new AgentToolError('INVALID_PAGE', 'Invalid page number ' + params.pagesToDelete[d] + ' (document has ' + delTotal + ' pages).', 400);
        }
        deleteSet.add(pn - 1);
      }
      var keepIndices = [];
      for (var idx = 0; idx < delTotal; idx++) {
        if (!deleteSet.has(idx)) keepIndices.push(idx);
      }
      if (keepIndices.length === 0) {
        throw new AgentToolError('EMPTY_DOCUMENT', 'Cannot delete every page from a PDF.', 400);
      }
      var delOutDoc = await lib.PDFDocument.create();
      var keptPages = await delOutDoc.copyPages(delSrc, keepIndices);
      keptPages.forEach(function (p) { delOutDoc.addPage(p); });
      var delOut = await delOutDoc.save();
      return {
        ok: true,
        tool: 'delete-pdf-pages',
        output: {
          filename: safeFilename(params.outputFilename, 'pages-deleted.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(delOut),
          byteLength: delOut.byteLength
        },
        meta: {
          originalPageCount: delTotal,
          deletedCount: deleteSet.size,
          pageCount: delOutDoc.getPageCount()
        }
      };
    }

    if (normalizedId === 'rearrange-pdf') {
      var reBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var reSrc = await loadPdfStrict(reBytes, lib, 'dataBase64');
      var reTotal = reSrc.getPageCount();
      if (!Array.isArray(params.order) || params.order.length === 0) {
        throw new AgentToolError('INVALID_INPUT', 'order must be a non-empty array of 1-based page numbers.', 400);
      }
      var targetIndices = [];
      for (var o = 0; o < params.order.length; o++) {
        var pageNum = Number(params.order[o]);
        if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > reTotal) {
          throw new AgentToolError('INVALID_PAGE', 'Page ' + params.order[o] + ' out of bounds (1..' + reTotal + ').', 400);
        }
        targetIndices.push(pageNum - 1);
      }
      var reDoc = await lib.PDFDocument.create();
      var reCopied = await reDoc.copyPages(reSrc, targetIndices);
      var rotations = params.rotations && typeof params.rotations === 'object' ? params.rotations : {};
      for (var rc = 0; rc < reCopied.length; rc++) {
        var page = reCopied[rc];
        var origNumStr = String(params.order[rc]);
        var deg = Number(rotations[origNumStr]);
        if (Number.isFinite(deg) && deg % 90 === 0 && deg !== 0) {
          var existingAngle = page.getRotation ? page.getRotation().angle : 0;
          page.setRotation(lib.degrees((existingAngle + deg) % 360));
        }
        reDoc.addPage(page);
      }
      var reOut = await reDoc.save();
      return {
        ok: true,
        tool: 'rearrange-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'rearranged.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(reOut),
          byteLength: reOut.byteLength
        },
        meta: {
          pageCount: reDoc.getPageCount()
        }
      };
    }

    if (normalizedId === 'compress-pdf') {
      var cmpBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var cmpDoc = await loadPdfStrict(cmpBytes, lib, 'dataBase64');
      var cmpOut = await cmpDoc.save({ useObjectStreams: true, addDefaultPage: false });
      var savedBytes = Math.max(0, cmpBytes.byteLength - cmpOut.byteLength);
      return {
        ok: true,
        tool: 'compress-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'compressed.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(cmpOut),
          byteLength: cmpOut.byteLength
        },
        meta: {
          originalBytes: cmpBytes.byteLength,
          compressedBytes: cmpOut.byteLength,
          savedBytes: savedBytes,
          reductionPercent: cmpBytes.byteLength > 0 ? Math.round((savedBytes / cmpBytes.byteLength) * 1000) / 10 : 0,
          pageCount: cmpDoc.getPageCount()
        }
      };
    }

    if (normalizedId === 'add-watermark') {
      var wmBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var wmText = String(params.text || '').trim();
      if (!wmText || wmText.length > 120) {
        throw new AgentToolError('INVALID_INPUT', 'Watermark text must be 1 to 120 characters.', 400);
      }
      var wmDoc = await loadPdfStrict(wmBytes, lib, 'dataBase64');
      var wmFont = await wmDoc.embedFont(lib.StandardFonts.HelveticaBold);
      var wmOpacity = clampNum(params.opacity, 0.05, 1, 0.3);
      var wmSize = clampNum(params.fontSize, 8, 144, 42);
      var wmRot = clampNum(params.rotation, -180, 180, -35);
      var wmColor = parseHexRgb(params.colorHex || '#666666', lib);
      var wmPos = params.position || 'center';

      var wmPages = wmDoc.getPages();
      for (var wp = 0; wp < wmPages.length; wp++) {
        var page = wmPages[wp];
        var sz = page.getSize();
        var textW = wmFont.widthOfTextAtSize(wmText, wmSize);
        var x = Math.max(16, (sz.width - textW) * 0.5);
        var y = sz.height * 0.5;
        if (wmPos === 'top') y = sz.height - wmSize - 36;
        else if (wmPos === 'bottom') y = 36;
        page.drawText(wmText, {
          x: x,
          y: y,
          size: wmSize,
          font: wmFont,
          color: wmColor,
          opacity: wmOpacity,
          rotate: lib.degrees(wmRot)
        });
      }
      var wmOut = await wmDoc.save();
      return {
        ok: true,
        tool: 'add-watermark',
        output: {
          filename: safeFilename(params.outputFilename, 'watermarked.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(wmOut),
          byteLength: wmOut.byteLength
        },
        meta: { pageCount: wmPages.length }
      };
    }

    if (normalizedId === 'add-page-numbers') {
      var pnBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var pnDoc = await loadPdfStrict(pnBytes, lib, 'dataBase64');
      var pnFont = await pnDoc.embedFont(lib.StandardFonts.Helvetica);
      var pnSize = clampNum(params.fontSize, 6, 48, 11);
      var pnStart = Math.floor(clampNum(params.startNumber, 1, 100000, 1));
      var pnPos = params.position || 'bottom-center';
      var pnFmt = params.format || 'page_of_total';
      var pnColor = parseHexRgb(params.colorHex || '#111111', lib);
      var pnPages = pnDoc.getPages();
      var totalCount = pnPages.length;

      for (var pi = 0; pi < pnPages.length; pi++) {
        var pg = pnPages[pi];
        var pgSize = pg.getSize();
        var displayNum = pnStart + pi;
        var label = String(displayNum);
        if (pnFmt === 'page_of_total') {
          label = 'Page ' + displayNum + ' of ' + (pnStart + totalCount - 1);
        } else if (pnFmt === 'page_dash') {
          label = '- ' + displayNum + ' -';
        }
        var tw = pnFont.widthOfTextAtSize(label, pnSize);
        var marginX = 32;
        var marginY = 24;
        var px = (pgSize.width - tw) * 0.5;
        if (pnPos.endsWith('left')) px = marginX;
        else if (pnPos.endsWith('right')) px = Math.max(marginX, pgSize.width - tw - marginX);
        var py = pnPos.startsWith('top') ? pgSize.height - marginY - pnSize : marginY;
        pg.drawText(label, { x: px, y: py, size: pnSize, font: pnFont, color: pnColor });
      }
      var pnOut = await pnDoc.save();
      return {
        ok: true,
        tool: 'add-page-numbers',
        output: {
          filename: safeFilename(params.outputFilename, 'numbered.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(pnOut),
          byteLength: pnOut.byteLength
        },
        meta: { pageCount: totalCount }
      };
    }

    if (normalizedId === 'text-to-pdf') {
      var rawText = typeof params.text === 'string' ? params.text : '';
      if (!rawText.trim()) {
        throw new AgentToolError('INVALID_INPUT', 'text must be a non-empty string.', 400);
      }
      if (rawText.length > MAX_TEXT_CHARS) {
        throw new AgentToolError('PAYLOAD_TOO_LARGE', 'text exceeds 500,000 character limit.', 413);
      }
      var txtDoc = await lib.PDFDocument.create();
      if (params.title) txtDoc.setTitle(String(params.title).slice(0, 200));
      var txtFont = await txtDoc.embedFont(lib.StandardFonts.Helvetica);
      var txtFontSize = clampNum(params.fontSize, 8, 36, 12);
      var margin = clampNum(params.margin, 18, 120, 48);
      var pageDims = String(params.pageSize || '').toLowerCase() === 'letter' ? [612, 792] : [595.28, 841.89];
      var maxTextW = pageDims[0] - margin * 2;
      var lineHeight = txtFontSize * 1.45;
      var lines = wrapLines(rawText, maxTextW, txtFont, txtFontSize);

      var curPage = txtDoc.addPage(pageDims);
      var curY = pageDims[1] - margin - txtFontSize;
      for (var li = 0; li < lines.length; li++) {
        if (curY < margin) {
          curPage = txtDoc.addPage(pageDims);
          curY = pageDims[1] - margin - txtFontSize;
        }
        if (lines[li]) {
          curPage.drawText(lines[li], {
            x: margin,
            y: curY,
            size: txtFontSize,
            font: txtFont,
            color: lib.rgb(0.07, 0.07, 0.07)
          });
        }
        curY -= lineHeight;
      }
      var txtOut = await txtDoc.save();
      return {
        ok: true,
        tool: 'text-to-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'document.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(txtOut),
          byteLength: txtOut.byteLength
        },
        meta: { pageCount: txtDoc.getPageCount(), lineCount: lines.length }
      };
    }

    if (normalizedId === 'images-to-pdf') {
      if (!Array.isArray(params.images) || params.images.length === 0) {
        throw new AgentToolError('INVALID_INPUT', 'images must be a non-empty array of PNG or JPEG objects.', 400);
      }
      if (params.images.length > 50) {
        throw new AgentToolError('TOO_MANY_FILES', 'Maximum 50 images allowed per call.', 400);
      }
      var imgDoc = await lib.PDFDocument.create();
      var imgMargin = clampNum(params.margin, 0, 96, 24);
      var sizePref = params.pageSize || 'fit';
      var totalImgBytes = 0;

      for (var im = 0; im < params.images.length; im++) {
        var imgObj = params.images[im];
        var imgBytes = decodeBase64ToBytes(imgObj && imgObj.dataBase64, 'images[' + im + ']');
        totalImgBytes += imgBytes.byteLength;
        if (totalImgBytes > MAX_TOTAL_INPUT_BYTES) {
          throw new AgentToolError('PAYLOAD_TOO_LARGE', 'Combined image payload exceeds 50 MB limit.', 413);
        }
        var kind = detectImageType(imgBytes, imgObj && imgObj.mimeType, imgObj && imgObj.filename);
        var embedded = kind === 'png' ? await imgDoc.embedPng(imgBytes) : await imgDoc.embedJpg(imgBytes);

        if (sizePref === 'fit') {
          var pw = embedded.width + imgMargin * 2;
          var ph = embedded.height + imgMargin * 2;
          var pgFit = imgDoc.addPage([pw, ph]);
          pgFit.drawImage(embedded, {
            x: imgMargin,
            y: imgMargin,
            width: embedded.width,
            height: embedded.height
          });
        } else {
          var dims = String(sizePref || '').toLowerCase() === 'letter' ? [612, 792] : [595.28, 841.89];
          var pgStd = imgDoc.addPage(dims);
          var availW = Math.max(10, dims[0] - imgMargin * 2);
          var availH = Math.max(10, dims[1] - imgMargin * 2);
          var scale = Math.min(availW / embedded.width, availH / embedded.height);
          var drawW = embedded.width * scale;
          var drawH = embedded.height * scale;
          pgStd.drawImage(embedded, {
            x: (dims[0] - drawW) * 0.5,
            y: (dims[1] - drawH) * 0.5,
            width: drawW,
            height: drawH
          });
        }
      }
      var imgOut = await imgDoc.save();
      return {
        ok: true,
        tool: 'images-to-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'images.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(imgOut),
          byteLength: imgOut.byteLength
        },
        meta: { pageCount: imgDoc.getPageCount(), imageCount: params.images.length }
      };
    }

    if (normalizedId === 'sign-pdf') {
      var signBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      if (!params.signatureImageBase64 && !params.signatureText) {
        throw new AgentToolError(
          'INVALID_INPUT',
          'Provide either signatureImageBase64 (PNG/JPEG) or signatureText.',
          400
        );
      }
      var signDoc = await loadPdfStrict(signBytes, lib, 'dataBase64');
      var signCount = signDoc.getPageCount();
      var targetPg = Math.floor(clampNum(params.pageNumber, 1, signCount, 1));
      var signPage = signDoc.getPage(targetPg - 1);
      var signPgSize = signPage.getSize();
      var sx = clampNum(params.x, 0, Math.max(0, signPgSize.width - 10), 72);
      var sy = clampNum(params.y, 0, Math.max(0, signPgSize.height - 10), 72);

      if (params.signatureImageBase64) {
        var sigImgBytes = decodeBase64ToBytes(params.signatureImageBase64, 'signatureImageBase64');
        var sigKind = detectImageType(sigImgBytes, '', '');
        var sigEmb = sigKind === 'png' ? await signDoc.embedPng(sigImgBytes) : await signDoc.embedJpg(sigImgBytes);
        var sw = clampNum(params.width, 24, 600, 160);
        var sh = clampNum(params.height, 16, 400, 56);
        signPage.drawImage(sigEmb, { x: sx, y: sy, width: sw, height: sh });
      } else {
        var sigFont = await signDoc.embedFont(lib.StandardFonts.TimesRomanItalic);
        var sigTxt = String(params.signatureText).slice(0, 100);
        signPage.drawText(sigTxt, {
          x: sx,
          y: sy,
          size: 24,
          font: sigFont,
          color: lib.rgb(0.05, 0.12, 0.35)
        });
      }
      var signOut = await signDoc.save();
      return {
        ok: true,
        tool: 'sign-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'signed.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(signOut),
          byteLength: signOut.byteLength
        },
        meta: { signedPage: targetPg, pageCount: signCount }
      };
    }

    if (normalizedId === 'edit-pdf') {
      var edBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      if (!Array.isArray(params.annotations) || params.annotations.length === 0) {
        throw new AgentToolError('INVALID_INPUT', 'annotations must be a non-empty array.', 400);
      }
      if (params.annotations.length > 200) {
        throw new AgentToolError('INVALID_INPUT', 'Maximum 200 annotations allowed per call.', 400);
      }
      var edDoc = await loadPdfStrict(edBytes, lib, 'dataBase64');
      var edFont = await edDoc.embedFont(lib.StandardFonts.Helvetica);
      var edCount = edDoc.getPageCount();

      for (var ai = 0; ai < params.annotations.length; ai++) {
        var ann = params.annotations[ai];
        var pgNum = Number(ann && ann.pageNumber);
        if (!Number.isInteger(pgNum) || pgNum < 1 || pgNum > edCount) {
          throw new AgentToolError('INVALID_PAGE', 'Annotation ' + ai + ' pageNumber out of range (1..' + edCount + ').', 400);
        }
        var targetPage = edDoc.getPage(pgNum - 1);
        var color = parseHexRgb(ann.colorHex || '#111111', lib);
        var op = clampNum(ann.opacity, 0.05, 1, 1);
        var ax = Number(ann.x) || 0;
        var ay = Number(ann.y) || 0;

        if (ann.type === 'rect') {
          targetPage.drawRectangle({
            x: ax,
            y: ay,
            width: clampNum(ann.width, 1, 2000, 120),
            height: clampNum(ann.height, 1, 2000, 24),
            color: color,
            opacity: op
          });
        } else {
          targetPage.drawText(String(ann.text || '').slice(0, 2000), {
            x: ax,
            y: ay,
            size: clampNum(ann.fontSize, 6, 96, 14),
            font: edFont,
            color: color,
            opacity: op
          });
        }
      }
      var edOut = await edDoc.save();
      return {
        ok: true,
        tool: 'edit-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'edited.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(edOut),
          byteLength: edOut.byteLength
        },
        meta: { appliedAnnotations: params.annotations.length, pageCount: edCount }
      };
    }

    if (normalizedId === 'unlock-pdf') {
      var unBytes = decodeBase64ToBytes(params.dataBase64, 'dataBase64');
      var unDoc = await loadPdfStrict(unBytes, lib, 'dataBase64', true);
      var unOut = await unDoc.save();
      return {
        ok: true,
        tool: 'unlock-pdf',
        output: {
          filename: safeFilename(params.outputFilename, 'unlocked.pdf'),
          mimeType: 'application/pdf',
          dataBase64: encodeBytesToBase64(unOut),
          byteLength: unOut.byteLength
        },
        meta: { pageCount: unDoc.getPageCount(), wasEncrypted: Boolean(unDoc.isEncrypted) }
      };
    }

    throw new AgentToolError(
      'UNKNOWN_TOOL',
      'Unknown or unsupported tool: ' + toolId,
      404,
      'Call GET /api/v1/tools or MCP tools/list for available tools.'
    );
  }

  return {
    TOOL_DEFINITIONS: TOOL_DEFINITIONS,
    AgentToolError: AgentToolError,
    executeTool: executeTool,
    decodeBase64ToBytes: decodeBase64ToBytes,
    encodeBytesToBase64: encodeBytesToBase64
  };
});
