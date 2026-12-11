const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const srcPath = path.join(__dirname, '../js/pdf-split.js');
let src = fs.readFileSync(srcPath, 'utf8');

src = src.replace(/import\s+.*?from\s+['"][^'"]+['"];?/gs, '');

src += '\nreturn { loadPdfMetadataAndPreviews, renderPagePreview, addFiles, toggleNModeUI };\n';

test('pdf-split error handling', async (t) => {
  const elementMap = {};

  const createMockElement = (id = '') => {
    if (!elementMap[id]) {
      elementMap[id] = {
        id,
        value: '',
        style: { display: '' },
        classList: { add: () => {}, remove: () => {}, contains: () => false },
        appendChild: () => {},
        innerHTML: '',
        textContent: '',
        addEventListener: () => {},
        querySelector: () => createMockElement(),
        querySelectorAll: () => [],
      };
    }
    return elementMap[id];
  };

  const mockDocument = {
    getElementById: createMockElement,
    createElement: () => createMockElement()
  };

  const mockWindow = {
    PDFLib: {
      PDFDocument: {
        load: async () => ({
          getPageCount: () => 2
        })
      }
    },
    'pdfjs-dist/build/pdf': {
      getDocument: () => ({
        promise: Promise.resolve({
          getPage: async (num) => {
            throw new Error('Mock getPage error');
          }
        })
      })
    }
  };

  let toastMessage = null;
  let toastType = null;
  const mockShowToast = (msg, type) => {
    toastMessage = msg;
    toastType = type;
  };

  let loggedErrors = [];
  const mockConsole = {
    error: (...args) => {
      loggedErrors.push(args);
    }
  };

  const wrapper = new Function('document', 'window', 'initDropZone', 'showToast', 'Blob', 'URL', 'console', src);

  const { loadPdfMetadataAndPreviews, renderPagePreview } = wrapper(
    mockDocument,
    mockWindow,
    () => {}, // initDropZone
    mockShowToast,
    class Blob {},
    { createObjectURL: () => '', revokeObjectURL: () => '' },
    mockConsole
  );

  await t.test('renderPagePreview catches and displays error when getPage fails', async () => {
    const fakeFile = {
      name: 'test.pdf',
      arrayBuffer: async () => new ArrayBuffer(0)
    };

    // Call loadPdfMetadataAndPreviews to set pdfDocument and totalPages
    await loadPdfMetadataAndPreviews(fakeFile);

    const container = createMockElement('preview-container');
    await renderPagePreview(1, container);

    assert.strictEqual(container.textContent, 'Error rendering page');
  });

  await t.test('loadPdfMetadataAndPreviews handles error when PDFLib.PDFDocument.load fails', async () => {
    toastMessage = null;
    toastType = null;
    loggedErrors = [];

    const mockBadWindow = {
      PDFLib: {
        PDFDocument: {
          load: async () => {
            throw new Error('Malformed PDF file');
          }
        }
      },
      'pdfjs-dist/build/pdf': mockWindow['pdfjs-dist/build/pdf']
    };

    const badWrapper = wrapper(
      mockDocument,
      mockBadWindow,
      () => {},
      mockShowToast,
      class Blob {},
      { createObjectURL: () => '', revokeObjectURL: () => '' },
      mockConsole
    );

    const fakeFile = {
      name: 'corrupted.pdf',
      arrayBuffer: async () => new ArrayBuffer(0)
    };

    await badWrapper.loadPdfMetadataAndPreviews(fakeFile);

    assert.strictEqual(toastMessage, 'Failed to read PDF page count.');
    assert.strictEqual(toastType, 'error');
    assert.strictEqual(mockDocument.getElementById('split-info').textContent, 'Selected: corrupted.pdf');
    assert.strictEqual(loggedErrors.length, 1);
    assert.strictEqual(loggedErrors[0][0].message, 'Malformed PDF file');
  });

  await t.test('loadPdfMetadataAndPreviews handles error when pdfjsLib.getDocument fails', async () => {
    toastMessage = null;
    toastType = null;
    loggedErrors = [];

    const mockBadPdfJsWindow = {
      PDFLib: mockWindow.PDFLib,
      'pdfjs-dist/build/pdf': {
        getDocument: () => ({
          promise: Promise.reject(new Error('pdf.js getDocument rejected'))
        })
      }
    };

    const badWrapper = wrapper(
      mockDocument,
      mockBadPdfJsWindow,
      () => {},
      mockShowToast,
      class Blob {},
      { createObjectURL: () => '', revokeObjectURL: () => '' },
      mockConsole
    );

    const fakeFile = {
      name: 'preview-fail.pdf',
      arrayBuffer: async () => new ArrayBuffer(0)
    };

    await badWrapper.loadPdfMetadataAndPreviews(fakeFile);

    assert.strictEqual(toastMessage, 'Failed to read PDF page count.');
    assert.strictEqual(toastType, 'error');
    assert.strictEqual(mockDocument.getElementById('split-info').textContent, 'Selected: preview-fail.pdf');
    assert.strictEqual(loggedErrors.length, 1);
    assert.strictEqual(loggedErrors[0][0].message, 'pdf.js getDocument rejected');
  });
});

test('pdf-split resource cleanup', async (t) => {
  const elementMap = {};

  const createMockElement = (id = '') => {
    if (!elementMap[id]) {
      elementMap[id] = {
        id,
        value: '',
        style: { display: '' },
        classList: { add: () => {}, remove: () => {}, contains: () => false },
        appendChild: () => {},
        innerHTML: '',
        textContent: '',
        addEventListener: (event, handler) => {
          if (!elementMap[id].listeners) elementMap[id].listeners = {};
          elementMap[id].listeners[event] = handler;
        },
        querySelector: () => createMockElement(),
        querySelectorAll: () => [],
      };
    }
    return elementMap[id];
  };

  const mockDocument = {
    getElementById: (id) => createMockElement(id),
    createElement: () => createMockElement()
  };

  let cleanupCalled = false;
  let destroyCallCount = 0;

  const mockPdfDocument = {
    getPage: async (num) => ({
      getViewport: () => ({ width: 100, height: 100 }),
      render: () => ({ promise: Promise.resolve() }),
      cleanup: () => {
        cleanupCalled = true;
      }
    }),
    destroy: async () => {
      destroyCallCount++;
    }
  };

  const mockWindow = {
    PDFLib: {
      PDFDocument: {
        load: async () => ({
          getPageCount: () => 3
        })
      }
    },
    'pdfjs-dist/build/pdf': {
      getDocument: () => ({
        promise: Promise.resolve(mockPdfDocument)
      })
    }
  };

  const wrapper = new Function('document', 'window', 'initDropZone', 'showToast', 'Blob', 'URL', 'console', src);

  const { loadPdfMetadataAndPreviews, renderPagePreview } = wrapper(
    mockDocument,
    mockWindow,
    () => {},
    () => {},
    class Blob {},
    { createObjectURL: () => '', revokeObjectURL: () => '' },
    { error: () => {}, warn: () => {} }
  );

  await t.test('calls page.cleanup() after page preview render', async () => {
    cleanupCalled = false;
    const fakeFile = {
      name: 'test.pdf',
      arrayBuffer: async () => new ArrayBuffer(0)
    };
    await loadPdfMetadataAndPreviews(fakeFile);

    const container = createMockElement('preview-container');
    await renderPagePreview(1, container);

    assert.strictEqual(cleanupCalled, true);
  });

  await t.test('resets existing canvas width and height to 0 before updating preview container', async () => {
    let canvasZeroed = false;
    const existingCanvas = {
      _w: 200,
      _h: 300,
      set width(v) {
        this._w = v;
        if (v === 0) canvasZeroed = true;
      },
      get width() { return this._w; },
      set height(v) { this._h = v; },
      get height() { return this._h; }
    };

    const mockLocalMap = {};
    const createLocalElement = (id = '') => {
      const key = id || Math.random().toString();
      if (!mockLocalMap[key]) {
        mockLocalMap[key] = {
          id: key,
          value: '',
          style: {},
          classList: { add: () => {}, remove: () => {}, contains: () => false },
          appendChild: () => {},
          innerHTML: '',
          textContent: '',
          addEventListener: () => {},
          getContext: () => ({}),
          querySelector: (sel) => (sel === 'canvas' ? existingCanvas : createLocalElement()),
          querySelectorAll: () => [],
        };
      }
      return mockLocalMap[key];
    };

    const mockLocalDoc = {
      getElementById: createLocalElement,
      createElement: () => createLocalElement()
    };

    const mockLocalPdfDoc = {
      getPage: async () => ({
        getViewport: () => ({ width: 100, height: 100 }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup: () => {}
      }),
      destroy: async () => {}
    };

    const mockLocalWin = {
      PDFLib: {
        PDFDocument: {
          load: async () => ({ getPageCount: () => 5 })
        }
      },
      'pdfjs-dist/build/pdf': {
        getDocument: () => ({ promise: Promise.resolve(mockLocalPdfDoc) })
      }
    };

    const localWrapper = wrapper(
      mockLocalDoc,
      mockLocalWin,
      () => {},
      () => {},
      class Blob {},
      { createObjectURL: () => '', revokeObjectURL: () => '' },
      { error: () => {}, warn: () => {} }
    );

    const fakeFile = { name: 'test.pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    await localWrapper.loadPdfMetadataAndPreviews(fakeFile);

    const container = createLocalElement('container');
    await localWrapper.renderPagePreview(1, container);

    assert.strictEqual(canvasZeroed, true);
  });

  await t.test('discards superseded render requests when a newer render is requested', async () => {
    let renderedPages = [];
    const slowPdfDocument = {
      getPage: async (num) => {
        if (num === 1) await new Promise((r) => setTimeout(r, 30));
        return {
          getViewport: () => ({ width: 100, height: 100 }),
          render: () => ({
            promise: Promise.resolve().then(() => {
              renderedPages.push(num);
            })
          }),
          cleanup: () => {}
        };
      },
      destroy: async () => {}
    };

    const mockSlowElementMap = {};
    const createMockSlowElement = (id = '') => {
      const key = id || Math.random().toString();
      if (!mockSlowElementMap[key]) {
        mockSlowElementMap[key] = {
          id: key,
          value: '',
          style: {},
          classList: { add: () => {}, remove: () => {}, contains: () => false },
          appendChild: () => {},
          innerHTML: '',
          textContent: '',
          addEventListener: () => {},
          getContext: () => ({}),
          querySelector: () => createMockSlowElement(),
          querySelectorAll: () => [],
        };
      }
      return mockSlowElementMap[key];
    };

    const mockSlowDoc = {
      getElementById: createMockSlowElement,
      createElement: () => createMockSlowElement()
    };

    const mockSlowWindow = {
      PDFLib: {
        PDFDocument: {
          load: async () => ({
            getPageCount: () => 5
          })
        }
      },
      'pdfjs-dist/build/pdf': {
        getDocument: () => ({ promise: Promise.resolve(slowPdfDocument) })
      }
    };

    const slowWrapper = wrapper(
      mockSlowDoc,
      mockSlowWindow,
      () => {},
      () => {},
      class Blob {},
      { createObjectURL: () => '', revokeObjectURL: () => '' },
      { error: () => {}, warn: () => {} }
    );

    const fakeFile = { name: 'test.pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    await slowWrapper.loadPdfMetadataAndPreviews(fakeFile);

    const container = createMockSlowElement('preview-container');
    renderedPages = [];

    // Trigger render for page 1 then immediately page 2
    const p1 = slowWrapper.renderPagePreview(1, container);
    const p2 = slowWrapper.renderPagePreview(2, container);

    await Promise.all([p1, p2]);

    // Page 1 should have been superseded and NOT rendered
    assert.deepStrictEqual(renderedPages, [2]);
  });

  await t.test('calls pdfDocument.destroy() on reload and reset', async () => {
    const resetBtn = mockDocument.getElementById('split-reset-btn');
    if (resetBtn.listeners && resetBtn.listeners['click']) {
      resetBtn.listeners['click']();
    }

    destroyCallCount = 0;
    const fakeFile1 = { name: 'test1.pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    const fakeFile2 = { name: 'test2.pdf', arrayBuffer: async () => new ArrayBuffer(0) };

    // Initial load sets pdfDocument for the first time (destroyCallCount is 0)
    await loadPdfMetadataAndPreviews(fakeFile1);
    assert.strictEqual(destroyCallCount, 0);

    // Re-loading new file should destroy old pdfDocument (destroyCallCount becomes 1)
    await loadPdfMetadataAndPreviews(fakeFile2);
    assert.strictEqual(destroyCallCount, 1);

    // Reset button click should destroy active pdfDocument (destroyCallCount becomes 2)
    if (resetBtn.listeners && resetBtn.listeners['click']) {
      resetBtn.listeners['click']();
    }
    assert.strictEqual(destroyCallCount, 2);
  });
});

test('pdf-split N-page splitting logic', async (t) => {
  const elementMap = {};

  const createMockElement = (id = '') => {
    if (!elementMap[id]) {
      elementMap[id] = {
        id,
        value: '',
        checked: false,
        disabled: false,
        style: { display: '', opacity: '', pointerEvents: '' },
        classList: { add: () => {}, remove: () => {}, contains: () => false },
        appendChild: (child) => {
          if (!elementMap[id].children) elementMap[id].children = [];
          elementMap[id].children.push(child);
        },
        innerHTML: '',
        textContent: '',
        setAttribute: () => {},
        addEventListener: (event, handler) => {
          if (!elementMap[id].listeners) elementMap[id].listeners = {};
          elementMap[id].listeners[event] = handler;
        },
        querySelector: () => createMockElement(),
        querySelectorAll: () => [],
      };
    }
    return elementMap[id];
  };

  const mockDocument = {
    getElementById: (id) => createMockElement(id),
    createElement: (tag) => createMockElement(`created-${tag}-${Math.random()}`)
  };

  let createdDocuments = [];

  class MockPDFDocument {
    constructor(pageCount) {
      this._pageCount = pageCount;
      this.pages = Array.from({ length: pageCount }, (_, i) => ({ id: i + 1 }));
    }
    getPageCount() {
      return this._pageCount;
    }
    async copyPages(srcPdf, pageIndexes) {
      return pageIndexes.map((idx) => srcPdf.pages[idx]);
    }
    addPage(page) {
      if (!this.addedPages) this.addedPages = [];
      this.addedPages.push(page);
    }
    async save() {
      return new Uint8Array([1, 2, 3]);
    }
  }

  const mockWindow = {
    PDFLib: {
      PDFDocument: {
        load: async (buffer) => {
          return new MockPDFDocument(buffer.mockPageCount || 10);
        },
        create: async () => {
          const doc = new MockPDFDocument(0);
          createdDocuments.push(doc);
          return doc;
        }
      }
    },
    'pdfjs-dist/build/pdf': {
      getDocument: () => ({
        promise: Promise.resolve({
          getPage: async (num) => ({
            getViewport: () => ({ width: 100, height: 100 }),
            render: () => ({ promise: Promise.resolve() })
          })
        })
      })
    }
  };

  let toastMessage = null;
  const mockShowToast = (msg, type) => {
    toastMessage = msg;
  };

  const wrapper = new Function('document', 'window', 'initDropZone', 'showToast', 'Blob', 'URL', 'console', src);

  const mockConsole = { error: () => {}, warn: () => {} };

  const { loadPdfMetadataAndPreviews, addFiles } = wrapper(
    mockDocument,
    mockWindow,
    () => {},
    mockShowToast,
    class Blob { constructor(content, opts) { this.content = content; this.opts = opts; } },
    { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} },
    mockConsole
  );

  const splitBtn = mockDocument.getElementById('split-btn');
  const checkbox = mockDocument.getElementById('split-n-checkbox');
  const inputN = mockDocument.getElementById('split-n-input');

  const runSplit = async (pageCount, isNMode, nValue, startVal, endVal) => {
    createdDocuments = [];
    const buffer = new ArrayBuffer(8);
    buffer.mockPageCount = pageCount;
    const fakeFile = {
      name: 'document.pdf',
      type: 'application/pdf',
      arrayBuffer: async () => buffer
    };

    addFiles([fakeFile]);
    await loadPdfMetadataAndPreviews(fakeFile);

    checkbox.checked = isNMode;
    inputN.value = String(nValue);
    if (startVal !== undefined) {
      mockDocument.getElementById('split-range-start').value = String(startVal);
    }
    if (endVal !== undefined) {
      mockDocument.getElementById('split-range-end').value = String(endVal);
    }

    await splitBtn.listeners['click']();
    return createdDocuments;
  };

  await t.test('N = 1 produces 1 PDF per page', async () => {
    const docs = await runSplit(5, true, 1);
    assert.strictEqual(docs.length, 5);
    docs.forEach((doc) => {
      assert.strictEqual(doc.addedPages.length, 1);
    });
  });

  await t.test('N = 2 correctly groups pages into pairs', async () => {
    const docs = await runSplit(10, true, 2);
    assert.strictEqual(docs.length, 5);
    docs.forEach((doc) => {
      assert.strictEqual(doc.addedPages.length, 2);
    });
  });

  await t.test('N = 3 correctly handles a remainder', async () => {
    const docs = await runSplit(7, true, 3);
    assert.strictEqual(docs.length, 3);
    assert.strictEqual(docs[0].addedPages.length, 3);
    assert.strictEqual(docs[1].addedPages.length, 3);
    assert.strictEqual(docs[2].addedPages.length, 1);
  });

  await t.test('N equal to page count produces one PDF', async () => {
    const docs = await runSplit(5, true, 5);
    assert.strictEqual(docs.length, 1);
    assert.strictEqual(docs[0].addedPages.length, 5);
  });

  await t.test('N greater than page count produces one PDF containing all pages', async () => {
    const docs = await runSplit(5, true, 10);
    assert.strictEqual(docs.length, 1);
    assert.strictEqual(docs[0].addedPages.length, 5);
  });

  await t.test('1-page PDF produces 1 PDF when N mode is enabled', async () => {
    const docs = await runSplit(1, true, 1);
    assert.strictEqual(docs.length, 1);
    assert.strictEqual(docs[0].addedPages.length, 1);
  });

  await t.test('Default 2-part split behavior remains unchanged when checkbox is OFF', async () => {
    const docs = await runSplit(10, false, 1);
    // Note: loadPdfMetadataAndPreviews automatically sets rangeStartEl to "1" and rangeEndEl to Math.max(1, totalPages - 1) = "9"
    assert.strictEqual(docs.length, 2);
    assert.strictEqual(docs[0].addedPages.length, 9); // pages 1-9
    assert.strictEqual(docs[1].addedPages.length, 1); // page 10
  });

  await t.test('Range split preserves earlier pages in File 2 when start > 1', async () => {
    // 10 pages, range 4 to 6
    const docs = await runSplit(10, false, 1, 4, 6);
    assert.strictEqual(docs.length, 2);
    // File 1 has pages 4, 5, 6
    assert.deepStrictEqual(docs[0].addedPages.map((p) => p.id), [4, 5, 6]);
    // File 2 has remaining pages: 1, 2, 3, 7, 8, 9, 10
    assert.deepStrictEqual(docs[1].addedPages.map((p) => p.id), [1, 2, 3, 7, 8, 9, 10]);
  });

  await t.test('Range split allows ending at totalPages when start > 1', async () => {
    // 10 pages, range 8 to 10
    const docs = await runSplit(10, false, 1, 8, 10);
    assert.strictEqual(docs.length, 2);
    // File 1 has pages 8, 9, 10
    assert.deepStrictEqual(docs[0].addedPages.map((p) => p.id), [8, 9, 10]);
    // File 2 has pages 1, 2, 3, 4, 5, 6, 7
    assert.deepStrictEqual(docs[1].addedPages.map((p) => p.id), [1, 2, 3, 4, 5, 6, 7]);
  });

  await t.test('Single page extraction preserves all other pages in File 2', async () => {
    // 10 pages, extract page 5
    const docs = await runSplit(10, false, 1, 5, 5);
    assert.strictEqual(docs.length, 2);
    assert.deepStrictEqual(docs[0].addedPages.map((p) => p.id), [5]);
    assert.deepStrictEqual(docs[1].addedPages.map((p) => p.id), [1, 2, 3, 4, 6, 7, 8, 9, 10]);
  });

  await t.test('Range split rejects selection covering all pages (start = 1, end = totalPages)', async () => {
    toastMessage = null;
    const docs = await runSplit(10, false, 1, 1, 10);
    assert.strictEqual(docs.length, 0);
    assert.strictEqual(toastMessage, 'Selected range covers all pages. Choose a sub-range so the second file is not empty.');
  });
});

test('pdf-split renders visual result cards when split completes', async (t) => {
  const elementMap = {};

  const createMockElement = (id = '', tag = 'div') => {
    if (!elementMap[id]) {
      elementMap[id] = {
        id,
        tag,
        className: '',
        value: '',
        checked: false,
        disabled: false,
        style: { display: '', opacity: '', pointerEvents: '' },
        classList: {
          _classes: new Set(),
          add(c) { this._classes.add(c); },
          remove(c) { this._classes.delete(c); },
          contains(c) { return this._classes.has(c); }
        },
        children: [],
        appendChild(child) { this.children.push(child); },
        innerHTML: '',
        textContent: '',
        title: '',
        listeners: {},
        addEventListener(event, handler) {
          this.listeners[event] = handler;
        },
        querySelector: () => createMockElement(),
        querySelectorAll: () => [],
      };
    }
    return elementMap[id];
  };

  const mockDocument = {
    getElementById: (id) => createMockElement(id),
    createElement: (tag) => {
      const el = createMockElement(`created-${tag}-${Math.random()}`, tag);
      el.tag = tag;
      return el;
    }
  };

  class MockPDFDocument {
    constructor(pageCount) {
      this._pageCount = pageCount;
      this.pages = Array.from({ length: pageCount }, (_, i) => ({ id: i + 1 }));
    }
    getPageCount() { return this._pageCount; }
    async copyPages(srcPdf, pageIndexes) { return pageIndexes.map((idx) => srcPdf.pages[idx]); }
    addPage(page) {}
    async save() { return new Uint8Array([1, 2, 3]); }
  }

  const mockWindow = {
    PDFLib: {
      PDFDocument: {
        load: async (buffer) => new MockPDFDocument(buffer.mockPageCount || 4),
        create: async () => new MockPDFDocument(0)
      }
    },
    'pdfjs-dist/build/pdf': {
      getDocument: () => ({
        promise: Promise.resolve({
          getPage: async (num) => ({
            getViewport: () => ({ width: 100, height: 100 }),
            render: () => ({ promise: Promise.resolve() })
          })
        })
      })
    }
  };

  const wrapper = new Function('document', 'window', 'initDropZone', 'showToast', 'Blob', 'URL', 'console', src);

  const { loadPdfMetadataAndPreviews, addFiles } = wrapper(
    mockDocument,
    mockWindow,
    () => {},
    () => {},
    class Blob { constructor(content, opts) { this.content = content; this.opts = opts; } },
    { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} },
    { error: () => {}, warn: () => {} }
  );

  const splitBtn = mockDocument.getElementById('split-btn');
  const downloadsContainer = mockDocument.getElementById('split-downloads');

  const buffer = new ArrayBuffer(8);
  buffer.mockPageCount = 4;
  const fakeFile = {
    name: 'test_document.pdf',
    type: 'application/pdf',
    arrayBuffer: async () => buffer
  };

  addFiles([fakeFile]);
  await loadPdfMetadataAndPreviews(fakeFile);

  await splitBtn.listeners['click']();

  const cards = downloadsContainer.children.filter((child) => child.className.includes('split-master-card'));
  assert.strictEqual(cards.length, 2, 'Should create 2 result cards for a 2-part split');

  const card1 = cards[0];
  const badge = card1.children.find((c) => c.className.includes('split-master-badge'));
  const preview = card1.children.find((c) => c.className.includes('split-master-preview'));
  const title = card1.children.find((c) => c.className.includes('split-master-title'));
  const btn = card1.children.find((c) => c.className.includes('split-card-btn'));

  assert.ok(badge, 'Card should contain badge element');
  assert.strictEqual(badge.textContent, 'PDF 1 READY!');
  assert.ok(preview, 'Card should contain preview element');
  assert.ok(title, 'Card should contain title element');
  assert.strictEqual(title.textContent, 'test_document 1.pdf');
  assert.ok(btn, 'Card should contain download button element');
  assert.strictEqual(btn.textContent, 'Download ⬇');
});

test('tools/split-pdf/index.html includes aria-labels for split range inputs', async (t) => {
  const htmlPath = path.join(__dirname, '../tools/split-pdf/index.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  assert.match(
    htmlContent,
    /id="split-range-start"[^>]*aria-label="From page"/,
    '#split-range-start input should have aria-label="From page"'
  );

  assert.match(
    htmlContent,
    /id="split-range-end"[^>]*aria-label="To page"/,
    '#split-range-end input should have aria-label="To page"'
  );

  assert.match(
    htmlContent,
    /id="split-n-checkbox"[^>]*aria-label="Split PDF by page interval"/,
    '#split-n-checkbox input should have aria-label="Split PDF by page interval"'
  );

  assert.match(
    htmlContent,
    /id="split-n-checkbox"[^>]*aria-controls="split-n-stepper"/,
    '#split-n-checkbox input should have aria-controls="split-n-stepper"'
  );
});

test('pdf-split toggleNModeUI updates aria-expanded attribute on checkbox', async (t) => {
  const attributes = {};
  const mockCheckbox = {
    checked: false,
    setAttribute: (attr, val) => {
      attributes[attr] = String(val);
    },
    getAttribute: (attr) => attributes[attr],
    addEventListener: () => {},
  };

  const elementMap = {
    'split-n-checkbox': mockCheckbox,
    'split-n-stepper': { style: {}, addEventListener: () => {} },
    'split-n-dec': { disabled: false, addEventListener: () => {} },
    'split-n-inc': { disabled: false, addEventListener: () => {} },
    'split-n-input': { disabled: false, addEventListener: () => {} },
    'split-range-group': { style: {}, addEventListener: () => {} },
  };

  const mockDocument = {
    getElementById: (id) => elementMap[id] || { style: {}, addEventListener: () => {} },
    createElement: () => ({ style: {}, addEventListener: () => {} }),
  };

  const wrapper = new Function('document', 'window', 'initDropZone', 'showToast', 'Blob', 'URL', 'console', src);
  const { toggleNModeUI } = wrapper(mockDocument, {}, () => {}, () => {}, class Blob {}, {}, { error: () => {}, warn: () => {} });

  mockCheckbox.checked = true;
  toggleNModeUI();
  assert.strictEqual(mockCheckbox.getAttribute('aria-expanded'), 'true');

  mockCheckbox.checked = false;
  toggleNModeUI();
  assert.strictEqual(mockCheckbox.getAttribute('aria-expanded'), 'false');
});
