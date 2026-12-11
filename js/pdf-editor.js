import { initDropZone, showToast, setProgress, fileToDataUrl, triggerDownload, activatePill } from "./drag-drop.js";
import { hydrateIcons } from "./edit-pdf-icons.js";
import {
  extractDocumentText,
  generatePdfFromText,
} from "./native-text-extractor.js";

const _extractDocumentText = typeof extractDocumentText !== "undefined"
  ? extractDocumentText
  : (typeof window !== "undefined" && window.extractDocumentText ? window.extractDocumentText : null);

const _generatePdfFromText = typeof generatePdfFromText !== "undefined"
  ? generatePdfFromText
  : (typeof window !== "undefined" && window.generatePdfFromText ? window.generatePdfFromText : null);

// Module State
let pdfjsDocument = null;
let pdfBytesOriginal = null;
let numPages = 0;
let currentPageIndex = 1;
let fileName = "document.pdf";

let zoomLevel = 1.0;
let activeTool = "select"; // 'select', 'text', 'highlight', 'draw', 'shape', 'image', 'watermark', 'signature'
let selectedObjId = null;
let selectedObjIds = new Set();

export function getSelectedObjIds() {
  return Array.from(selectedObjIds);
}

export function setSelectedObjId(id) {
  selectedObjIds.clear();
  if (id) {
    selectedObjIds.add(id);
    selectedObjId = id;
  } else {
    selectedObjId = null;
  }
}

export function selectObject(id, multi = false) {
  if (!multi) {
    selectedObjIds.clear();
  }
  if (id) {
    if (multi && selectedObjIds.has(id)) {
      selectedObjIds.delete(id);
    } else {
      selectedObjIds.add(id);
    }
  }
  selectedObjId = selectedObjIds.size > 0 ? Array.from(selectedObjIds)[selectedObjIds.size - 1] : null;
  updateSelectedObjectUI();
  updatePropsBarVisibility();
}

export function deselectAllObjects() {
  selectedObjIds.clear();
  selectedObjId = null;
  updateSelectedObjectUI();
  updatePropsBarVisibility();
}

// Editor Objects Array
let editorObjects = [];

// History Stack for Undo/Redo
let historyStack = [];
let redoStack = [];

let currentDownloadUrl = null;

// Signature Modal State
let signaturePad = null;
let currentSigMode = "draw";
let currentSigColor = "#000000";
let uploadedSigSrc = null;

// Page Rotations: pageNum -> relative rotation angle in degrees (0, 90, 180, 270)
export const pageRotations = new Map();

// Deleted Pages: Set of pageNums that have been deleted
export const deletedPages = new Set();

// Page Order: array of page numbers in current order
export let pageOrder = [];

// Dragged Card Index for Sidebar Drag & Drop Reordering
let draggedCardIndex = null;

// Pinch-to-Zoom Gesture State
let initialPinchDistance = null;
let initialPinchZoom = 1.0;

// Page metrics cache: pageNum -> { pageViewport, pdfWidth, pdfHeight, userRotation }
const pageMetricsCache = new Map();

// Overlay map cache: pageNum -> overlay DOM element
const pageOverlayMap = new Map();

// RGB color cache: hexString -> pdf-lib RGB object
const pdfRgbCache = new Map();

// DOM References
const editorHeader = document.getElementById("editor-header");
const dropZone = document.getElementById("editor-drop-zone");
const fileInput = document.getElementById("editor-file-input");

const workspaceContainer = document.getElementById("editor-workspace");
const filenameInput = document.getElementById("editor-filename-input");
const shareBtn = document.getElementById("editor-share-btn");
const pageIndicator = document.getElementById("editor-page-indicator");
const prevPageBtn = document.getElementById("editor-prev-page");
const nextPageBtn = document.getElementById("editor-next-page");
const sidebarEl = document.getElementById("editor-sidebar");
const sidebarCloseBtn = document.getElementById("editor-sidebar-close");
const sidebarThumbsContainer = document.getElementById("editor-sidebar-thumbs");
const toggleSidebarBtn = document.getElementById("editor-toggle-sidebar-btn");
const zoomValLabel = document.getElementById("editor-zoom-val");
const zoomInBtn = document.getElementById("editor-zoom-in");
const zoomOutBtn = document.getElementById("editor-zoom-out");
const pageZoomDivider = document.getElementById("editor-pz-zoom-divider");
const undoBtn = document.getElementById("editor-undo-btn");
const redoBtn = document.getElementById("editor-redo-btn");

const toolbar = document.getElementById("editor-toolbar");
const textToolbar = document.getElementById("editor-text-toolbar");
const propsBar = document.getElementById("editor-props-bar");
const propSelectionActions = document.getElementById("prop-selection-actions");
const pagesScrollArea = document.getElementById("editor-pages-scroll");

const exportBtn = document.getElementById("editor-export-btn");
const exportLabel = document.getElementById("editor-export-label");
const progressArea = document.getElementById("editor-progress");
const progressBar = document.getElementById("editor-progress-bar");
const progressLabel = document.getElementById("editor-progress-label");
const resultsArea = document.getElementById("editor-results");
const downloadFinalBtn = document.getElementById("editor-download-final-btn");
const resetBtn = document.getElementById("editor-reset-btn");
const deleteObjBtn = document.getElementById("editor-delete-obj");

// Native Text Editor Controls & State
const modeTabText = document.getElementById("mode-tab-text");
const modeTabAnnotate = document.getElementById("mode-tab-annotate");
const textWorkspace = document.getElementById("editor-text-workspace");
const annotateWorkspace = document.getElementById("editor-annotate-workspace");
const editorTextContent = document.getElementById("editor-text-content");
const exportTextPdfBtn = document.getElementById("editor-export-text-pdf-btn");
const textResetFileBtn = document.getElementById("editor-text-reset-file-btn");
const textCopyBtn = document.getElementById("text-copy-btn");
const textResetContentBtn = document.getElementById("text-reset-content-btn");
const textEditorNotice = document.getElementById("text-editor-notice");
const textPageCount = document.getElementById("text-page-count");
const textWordCount = document.getElementById("text-word-count");
const textCharCount = document.getElementById("text-char-count");
const textPagesContainer = document.getElementById("editor-text-pages-container");
const textPagesScrollArea = document.getElementById("editor-text-pages-scroll");
const textPageJumpSelect = document.getElementById("text-page-jump-select");
const textEditorPageJumper = document.getElementById("text-editor-page-jumper");

let currentEditorMode = "text";
let extractedDocumentData = null;
let originalExtractedText = "";
let textHistoryBurstTimer = null;
let textHistoryBurstActive = false;

function captureCurrentTextPagesSnapshot() {
  if (typeof document === "undefined") return [];
  const sheets = document.querySelectorAll(".pdf-text-page-sheet");
  if (!sheets || sheets.length === 0) return [];
  const pages = [];
  sheets.forEach((sheet) => {
    const pageNum = parseInt(sheet.dataset.pageNum, 10) || 1;
    const body = sheet.querySelector(".pdf-text-page-body");
    const text = body ? (body.innerText !== undefined ? body.innerText : (body.textContent || "")) : "";
    pages.push({ pageNum, text });
  });
  return pages;
}

function getCurrentTextMapByPage() {
  const map = new Map();
  if (typeof document !== "undefined") {
    const sheets = document.querySelectorAll(".pdf-text-page-sheet");
    if (sheets && sheets.length > 0) {
      sheets.forEach((sheet) => {
        const pageNum = parseInt(sheet.dataset.pageNum, 10);
        if (!isNaN(pageNum) && !map.has(pageNum)) {
          const body = sheet.querySelector(".pdf-text-page-body");
          const raw = body ? (body.innerText !== undefined ? body.innerText : (body.textContent || "")) : "";
          map.set(pageNum, raw);
        }
      });
      return map;
    }
  }
  if (extractedDocumentData?.pages) {
    extractedDocumentData.pages.forEach((p) => {
      if (!map.has(p.pageNum)) map.set(p.pageNum, p.text || "");
    });
  }
  return map;
}

export function syncTextPagesWithActiveOrder() {
  if (!textPagesContainer) return;
  const activePages = getActivePages();
  if (activePages.length === 0) return;

  const textMap = getCurrentTextMapByPage();
  if (textMap.size === 0 && !extractedDocumentData) return;

  const orderedPages = activePages.map((pageNum) => ({
    pageNum,
    text: textMap.has(pageNum) ? textMap.get(pageNum) : "",
  }));

  renderTextDocumentPages(orderedPages);
  if (editorTextContent) {
    editorTextContent.value = getDocumentTextFromPages();
  }
  updateTextEditorStats();
  updatePageNavigationUI();
}

export function updatePageNavigationUI() {
  const activePages = getActivePages();
  const total = activePages.length || 1;
  if (!activePages.includes(currentPageIndex) && activePages.length > 0) {
    currentPageIndex = activePages[0];
  }
  const activeIdx = activePages.indexOf(currentPageIndex);
  const displayIdx = activeIdx !== -1 ? activeIdx + 1 : 1;

  if (pageIndicator) {
    pageIndicator.textContent = `${displayIdx} / ${total}`;
  }
  if (prevPageBtn) {
    prevPageBtn.disabled = activeIdx <= 0;
  }
  if (nextPageBtn) {
    nextPageBtn.disabled = activeIdx === -1 || activeIdx >= activePages.length - 1;
  }
}

export function getCurrentEditorMode() {
  return currentEditorMode;
}

export function getExtractedDocumentData() {
  return extractedDocumentData;
}

export function getOriginalExtractedText() {
  return originalExtractedText;
}

export function parsePagesFromText(text) {
  if (!text || typeof text !== "string") return [];
  const regex = /(?:^|\n)---+\s*Page\s*(\d+)\s*---+(?:\n|$)/gi;
  const matches = [];
  let match;

  while ((match = regex.exec(text)) !== null) {
    matches.push({
      index: match.index,
      length: match[0].length,
      pageNum: parseInt(match[1], 10),
    });
  }

  if (matches.length === 0) {
    return [{ pageNum: 1, text: text.trim() }];
  }

  const parts = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const startIndex = cur.index + cur.length;
    const endIndex = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const pageText = text.substring(startIndex, endIndex).trim();
    parts.push({
      pageNum: cur.pageNum,
      text: pageText === "[Empty Page]" ? "" : pageText,
    });
  }

  return parts;
}

export function getDocumentTextFromPages() {
  if (typeof document === "undefined") return "";
  const pageSheets = document.querySelectorAll(".pdf-text-page-sheet");
  if (!pageSheets || pageSheets.length === 0) {
    return editorTextContent ? editorTextContent.value : "";
  }
  const chunks = [];
  pageSheets.forEach((sheet) => {
    const pageNum = sheet.dataset.pageNum || "1";
    const body = sheet.querySelector(".pdf-text-page-body");
    const rawText = body ? (body.innerText !== undefined ? body.innerText : (body.textContent || "")) : "";
    const cleanText = rawText.replace(/\r\n/g, "\n").trim();
    const pageBody = cleanText ? cleanText : "[Empty Page]";
    chunks.push(`--- Page ${pageNum} ---\n\n${pageBody}`);
  });
  return chunks.join("\n\n\n");
}

export function renderTextDocumentPages(pages = []) {
  if (!textPagesContainer) return;

  textPagesContainer.innerHTML = "";

  if (!pages || pages.length === 0) {
    const totalP = extractedDocumentData?.numPages || numPages || 1;
    pages = [];
    for (let p = 1; p <= totalP; p++) {
      pages.push({ pageNum: p, text: "" });
    }
  }

  const totalPages = pages.length;

  if (textPageJumpSelect) {
    textPageJumpSelect.innerHTML = "";
    if (totalPages > 1) {
      if (textEditorPageJumper) textEditorPageJumper.style.display = "flex";
      pages.forEach((p) => {
        const opt = document.createElement("option");
        opt.value = p.pageNum;
        opt.textContent = `Page ${p.pageNum}`;
        textPageJumpSelect.appendChild(opt);
      });
    } else if (textEditorPageJumper) {
      textEditorPageJumper.style.display = "none";
    }
  }

  pages.forEach((p) => {
    const sheet = document.createElement("div");
    sheet.className = "pdf-text-page-sheet";
    sheet.dataset.pageNum = p.pageNum;
    sheet.id = `text-page-${p.pageNum}`;

    // Header
    const header = document.createElement("div");
    header.className = "pdf-text-page-header";

    const badge = document.createElement("div");
    badge.className = "pdf-text-page-badge";
    badge.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg> Page ${p.pageNum} of ${totalPages}`;

    const meta = document.createElement("div");
    meta.className = "pdf-text-page-meta";
    meta.textContent = "Click to edit text directly on page";

    header.appendChild(badge);
    header.appendChild(meta);
    sheet.appendChild(header);

    // Body (Editable Page Surface)
    const body = document.createElement("div");
    body.className = "pdf-text-page-body";
    body.setAttribute("contenteditable", "plaintext-only");
    if (body.contentEditable !== "plaintext-only") {
      body.setAttribute("contenteditable", "true");
    }
    body.setAttribute("role", "textbox");
    body.setAttribute("aria-multiline", "true");
    body.setAttribute("aria-label", `Document text for page ${p.pageNum}`);
    body.dataset.pageNum = p.pageNum;
    body.setAttribute("spellcheck", "true");
    body.setAttribute("placeholder", `Click to enter text on page ${p.pageNum}...`);

    body.textContent = (p.text && p.text !== "[Empty Page]") ? p.text : "";

    body.addEventListener("beforeinput", () => {
      if (!textHistoryBurstActive) {
        saveState();
        textHistoryBurstActive = true;
      }
    });

    body.addEventListener("input", () => {
      const full = getDocumentTextFromPages();
      if (editorTextContent) {
        editorTextContent.value = full;
      }
      updateTextEditorStats();
      if (textHistoryBurstTimer) clearTimeout(textHistoryBurstTimer);
      textHistoryBurstTimer = setTimeout(() => {
        textHistoryBurstActive = false;
      }, 700);
    });

    body.addEventListener("blur", () => {
      if (textHistoryBurstTimer) {
        clearTimeout(textHistoryBurstTimer);
        textHistoryBurstTimer = null;
      }
      textHistoryBurstActive = false;
    });

    body.addEventListener("paste", (e) => {
      e.preventDefault();
      if (!textHistoryBurstActive) {
        saveState();
        textHistoryBurstActive = true;
      }
      const pasteText = (e.clipboardData || window.clipboardData).getData("text/plain");
      if (document.queryCommandSupported && document.queryCommandSupported("insertText")) {
        document.execCommand("insertText", false, pasteText);
      } else {
        const selection = window.getSelection();
        if (selection && selection.rangeCount) {
          selection.deleteFromDocument();
          selection.getRangeAt(0).insertNode(document.createTextNode(pasteText));
          selection.collapseToEnd();
        }
      }
      const full = getDocumentTextFromPages();
      if (editorTextContent) {
        editorTextContent.value = full;
      }
      updateTextEditorStats();
      if (textHistoryBurstTimer) clearTimeout(textHistoryBurstTimer);
      textHistoryBurstTimer = setTimeout(() => {
        textHistoryBurstActive = false;
      }, 700);
    });

    sheet.appendChild(body);

    // Footer
    const footer = document.createElement("div");
    footer.className = "pdf-text-page-footer";
    const footerText = document.createElement("span");
    footerText.textContent = `— Page ${p.pageNum} —`;
    footer.appendChild(footerText);
    sheet.appendChild(footer);

    textPagesContainer.appendChild(sheet);
  });
}

export function switchEditorMode(mode) {
  currentEditorMode = mode;
  if (mode === "text") {
    if (modeTabText) {
      modeTabText.classList.add("is-active");
      if (modeTabText.setAttribute) modeTabText.setAttribute("aria-selected", "true");
    }
    if (modeTabAnnotate) {
      modeTabAnnotate.classList.remove("is-active");
      if (modeTabAnnotate.setAttribute) modeTabAnnotate.setAttribute("aria-selected", "false");
    }
    if (textWorkspace) textWorkspace.style.display = "flex";
    if (annotateWorkspace) annotateWorkspace.style.display = "none";
    if (textToolbar) textToolbar.style.display = "flex";
    if (toolbar) toolbar.style.display = "none";
    if (propsBar) propsBar.style.display = "none";
    if (zoomOutBtn) zoomOutBtn.style.display = "none";
    if (zoomValLabel) zoomValLabel.style.display = "none";
    if (zoomInBtn) zoomInBtn.style.display = "none";
    if (pageZoomDivider) pageZoomDivider.style.display = "none";
    if (exportLabel) exportLabel.textContent = "Download Text PDF";
    if (exportBtn) {
      exportBtn.title = "Download modified text PDF";
      if (exportBtn.setAttribute) exportBtn.setAttribute("aria-label", "Download modified text PDF");
    }
    updatePageNavigationUI();
  } else {
    if (modeTabAnnotate) {
      modeTabAnnotate.classList.add("is-active");
      if (modeTabAnnotate.setAttribute) modeTabAnnotate.setAttribute("aria-selected", "true");
    }
    if (modeTabText) {
      modeTabText.classList.remove("is-active");
      if (modeTabText.setAttribute) modeTabText.setAttribute("aria-selected", "false");
    }
    if (textWorkspace) textWorkspace.style.display = "none";
    if (annotateWorkspace) annotateWorkspace.style.display = "flex";
    if (textToolbar) textToolbar.style.display = "none";
    if (toolbar) toolbar.style.display = "";
    if (zoomOutBtn) zoomOutBtn.style.display = "";
    if (zoomValLabel) zoomValLabel.style.display = "";
    if (zoomInBtn) zoomInBtn.style.display = "";
    if (pageZoomDivider) pageZoomDivider.style.display = "";
    if (exportLabel) exportLabel.textContent = "Download PDF";
    if (exportBtn) {
      exportBtn.title = "Download edited PDF";
      if (exportBtn.setAttribute) exportBtn.setAttribute("aria-label", "Download edited PDF");
    }
    updatePropsBarVisibility();
    updatePageNavigationUI();
  }
}

export function updateTextEditorStats() {
  let val = "";
  if (typeof document !== "undefined") {
    const pageBodies = document.querySelectorAll(".pdf-text-page-body");
    if (pageBodies && pageBodies.length > 0) {
      const parts = [];
      pageBodies.forEach((b) => {
        const t = (b.innerText !== undefined ? b.innerText : (b.textContent || "")).trim();
        if (t && t !== "[Empty Page]") parts.push(t);
      });
      val = parts.join("\n\n");
    }
  }
  if (!val && editorTextContent) {
    val = editorTextContent.value || "";
  }
  const chars = val.length;
  const words = val.trim() ? val.trim().split(/\s+/).length : 0;
  const activeCount = getActivePages().length;
  const pagesCount = activeCount || extractedDocumentData?.numPages || numPages || 1;

  if (textPageCount) textPageCount.textContent = `${pagesCount} Page${pagesCount !== 1 ? "s" : ""}`;
  if (textWordCount) textWordCount.textContent = `${words.toLocaleString()} Word${words !== 1 ? "s" : ""}`;
  if (textCharCount) textCharCount.textContent = `${chars.toLocaleString()} Character${chars !== 1 ? "s" : ""}`;
}

// Property Controls
const propFontSize = document.getElementById("prop-font-size");
const propFontFamily = document.getElementById("prop-font-family");
const propTextAlign = document.getElementById("prop-text-align");
const propBold = document.getElementById("prop-bold");
const propItalic = document.getElementById("prop-italic");
const propTextBgColor = document.getElementById("prop-text-bg-color");
const propTextBgTransparent = document.getElementById("prop-text-bg-transparent");
const propTextPadding = document.getElementById("prop-text-padding");
const propColor = document.getElementById("prop-color");
const propShapeType = document.getElementById("prop-shape-type");
const propFillColor = document.getElementById("prop-fill-color");
const propTransparentFill = document.getElementById("prop-transparent-fill");
const propStrokeWidth = document.getElementById("prop-stroke-width");
const propStrokeStyle = document.getElementById("prop-stroke-style");
const propOpacity = document.getElementById("prop-opacity");

const propTextGroup = document.querySelectorAll(".prop-group-text");
const propColorGroup = document.querySelectorAll(".prop-group-color");
const propShapeGroup = document.querySelectorAll(".prop-group-shape");
const propStrokeGroup = document.querySelectorAll(".prop-group-stroke");
const propOpacityGroup = document.querySelectorAll(".prop-group-opacity");
const propLayerGroup = document.querySelectorAll(".prop-group-layer");
const propMultiSelectGroup = document.querySelectorAll(".prop-group-multiselect");
const propMultiCount = document.getElementById("prop-multi-count");

const propLayerFront = document.getElementById("prop-layer-front");
const propLayerForward = document.getElementById("prop-layer-forward");
const propLayerBackward = document.getElementById("prop-layer-backward");
const propLayerBack = document.getElementById("prop-layer-back");

// Signature Modal
const sigModal = document.getElementById("editor-sig-modal");
const sigPadCanvas = document.getElementById("sig-pad-canvas");
const sigClearBtn = document.getElementById("sig-clear-btn");
const sigTypeInput = document.getElementById("sig-type-input");
const sigTypePreview = document.getElementById("sig-type-preview");
const sigTypeCanvas = document.getElementById("sig-type-canvas");
const sigFileInput = document.getElementById("sig-file-input");
const sigUploadPreview = document.getElementById("sig-upload-preview");
const sigCancelBtn = document.getElementById("sig-cancel-btn");
const sigPlaceBtn = document.getElementById("sig-place-btn");
const sigModePills = document.querySelectorAll("#sig-mode-pills .opt-pill");
const sigColorPills = document.querySelectorAll("#sig-color-pills .opt-pill");

const pdfjsLib = window["pdfjs-dist/build/pdf"];

// Initialize Drop Zone
if (dropZone && fileInput) {
  initDropZone(dropZone, fileInput, handlePdfSelect);
}

// ── Centralized Coordinate Conversion Helpers ──────────────────────

export function domToPdfCoords(domRect, pageViewport, pdfSize, userRotation = 0) {
  const rot = ((userRotation % 360) + 360) % 360;
  const vw = pageViewport.width;
  const vh = pageViewport.height;
  const pw = pdfSize.width;
  const ph = pdfSize.height;

  const { x, y, width: w, height: h } = domRect;

  if (rot === 90) {
    const pdfX = (y / vh) * pw;
    const pdfY = ph - ((x + w) / vw) * ph;
    const pdfW = (h / vh) * pw;
    const pdfH = (w / vw) * ph;
    return { x: pdfX, y: pdfY, width: pdfW, height: pdfH };
  } else if (rot === 180) {
    const pdfX = pw - ((x + w) / vw) * pw;
    const pdfY = (y / vh) * ph;
    const pdfW = (w / vw) * pw;
    const pdfH = (h / vh) * ph;
    return { x: pdfX, y: pdfY, width: pdfW, height: pdfH };
  } else if (rot === 270) {
    const pdfX = pw - ((y + h) / vh) * pw;
    const pdfY = (x / vw) * ph;
    const pdfW = (h / vh) * pw;
    const pdfH = (w / vw) * ph;
    return { x: pdfX, y: pdfY, width: pdfW, height: pdfH };
  } else {
    const pdfX = (x / vw) * pw;
    const pdfY = ph - ((y + h) / vh) * ph;
    const pdfW = (w / vw) * pw;
    const pdfH = (h / vh) * ph;
    return { x: pdfX, y: pdfY, width: pdfW, height: pdfH };
  }
}

// Helper to parse hex color string to pdf-lib RGB color object
function hexToPdfRgb(hex) {
  if (!hex || hex === "none") return null;
  if (pdfRgbCache.has(hex)) return pdfRgbCache.get(hex);

  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const num = parseInt(h, 16);
  if (isNaN(num)) return null;
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  const rgbObj = window.PDFLib ? window.PDFLib.rgb(r, g, b) : { r, g, b };
  pdfRgbCache.set(hex, rgbObj);
  return rgbObj;
}

// ── PDF File Selection & Rendering ──────────────────────────────────

export async function handlePdfSelect(files) {
  if (!files || files.length === 0) return;
  const file = files[0];

  if (
    file.type !== "application/pdf" &&
    !file.name.toLowerCase().endsWith(".pdf")
  ) {
    showToast("Couldn't open this PDF. The file may be damaged or unsupported.", "error");
    return;
  }

  fileName = file.name;
  if (filenameInput) filenameInput.value = fileName;

  try {
    const arrayBuffer = await file.arrayBuffer();
    pdfBytesOriginal = arrayBuffer;

    if (editorHeader) editorHeader.style.display = "none";
    if (dropZone) dropZone.style.display = "none";
    if (workspaceContainer) workspaceContainer.style.display = "flex";

    await loadPdfFromBytes(arrayBuffer);
  } catch (err) {
    if (err && err.name === "PasswordException") {
      showToast("This PDF is password protected. Unlock it first, then open it in the editor.", "error");
    } else {
      showToast("Couldn't open this PDF. The file may be damaged or unsupported.", "error");
    }
    resetEditor();
  }
}

export async function loadPdfFromBytes(arrayBuffer) {
  if (!pdfjsLib) {
    showToast("PDF library not ready. Please try again.", "error");
    return;
  }

  if (pdfjsDocument && typeof pdfjsDocument.destroy === "function") {
    try {
      await pdfjsDocument.destroy();
    } catch (err) {
      console.warn("Error destroying PDF document:", err);
    }
    pdfjsDocument = null;
  }

  const pdfjsBuffer = arrayBuffer.slice(0);
  const loadingTask = pdfjsLib.getDocument({
    data: pdfjsBuffer,
    cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.3.136/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.3.136/standard_fonts/",
  });
  pdfjsDocument = await loadingTask.promise;

  numPages = pdfjsDocument.numPages;
  currentPageIndex = 1;
  pageRotations.clear();
  deletedPages.clear();
  pageOrder = Array.from({ length: numPages }, (_, i) => i + 1);

  editorObjects = [];
  historyStack = [];
  redoStack = [];
  setHistoryState(false, false);
  hydrateIcons();

  // Automatically extract native text from PDF
  try {
    if (_extractDocumentText) {
      extractedDocumentData = await _extractDocumentText(pdfjsDocument, ({ current, total, percent }) => {
        setProgress(
          progressBar,
          progressLabel,
          20 + Math.floor(percent * 0.4),
          `Extracting native text... (${current} of ${total} pages)`
        );
      });
      originalExtractedText = extractedDocumentData?.fullText || "";

      if (editorTextContent) {
        editorTextContent.value = originalExtractedText;
      }
      renderTextDocumentPages(extractedDocumentData?.pages || parsePagesFromText(originalExtractedText));
      updateTextEditorStats();

      if (textEditorNotice) {
        if (extractedDocumentData?.isEmpty) {
          textEditorNotice.textContent = "No native text could be extracted from this PDF. It may be scanned or image-based. You can type your own text here or switch to Annotate & Markup.";
          textEditorNotice.style.display = "block";
        } else if (extractedDocumentData?.warnings?.hasMalformedGlyphs) {
          textEditorNotice.textContent = "Some text characters in this PDF could not be decoded cleanly and were preserved with fallback representations. Review before exporting.";
          textEditorNotice.style.display = "block";
        } else {
          textEditorNotice.style.display = "none";
        }
      }
    }
  } catch (extractErr) {
    console.warn("Native text extraction warning:", extractErr);
  }

  switchEditorMode("text");

  if (sidebarEl && window.innerWidth > 600) {
    sidebarEl.style.display = "flex";
    if (toggleSidebarBtn && toggleSidebarBtn.setAttribute) {
      toggleSidebarBtn.setAttribute("aria-expanded", "true");
    }
  } else if (toggleSidebarBtn && toggleSidebarBtn.setAttribute) {
    toggleSidebarBtn.setAttribute("aria-expanded", "false");
  }

  await renderAllPages();
}

// ── Page Management Actions ───────────────────────────────────────

// ── Object Z-Order & Layer Management ─────────────────────────────

export function getEditorObjects() {
  return editorObjects;
}

export function moveObjectZOrder(objId, action) {
  const targetObj = editorObjects.find((o) => o.id === objId);
  if (!targetObj) return false;

  const samePageObjects = editorObjects.filter((o) => o.pageNum === targetObj.pageNum);
  if (samePageObjects.length <= 1) return false;

  const currentIdxOnPage = samePageObjects.indexOf(targetObj);
  let newIdxOnPage = currentIdxOnPage;

  if (action === "front") {
    newIdxOnPage = samePageObjects.length - 1;
  } else if (action === "back") {
    newIdxOnPage = 0;
  } else if (action === "forward") {
    newIdxOnPage = Math.min(samePageObjects.length - 1, currentIdxOnPage + 1);
  } else if (action === "backward") {
    newIdxOnPage = Math.max(0, currentIdxOnPage - 1);
  }

  if (newIdxOnPage === currentIdxOnPage) return false;

  saveState();

  const reorderedSamePage = [...samePageObjects];
  reorderedSamePage.splice(currentIdxOnPage, 1);
  reorderedSamePage.splice(newIdxOnPage, 0, targetObj);

  const updatedObjects = [];
  let samePagePointer = 0;

  for (let i = 0; i < editorObjects.length; i++) {
    if (editorObjects[i].pageNum === targetObj.pageNum) {
      updatedObjects.push(reorderedSamePage[samePagePointer++]);
    } else {
      updatedObjects.push(editorObjects[i]);
    }
  }

  editorObjects = updatedObjects;
  renderAllObjects();
  return true;
}

export function getActivePages() {
  const active = [];
  if (pageOrder.length > 0) {
    for (const pageNum of pageOrder) {
      if (!deletedPages.has(pageNum)) {
        active.push(pageNum);
      }
    }
  } else {
    for (let i = 1; i <= numPages; i++) {
      if (!deletedPages.has(i)) {
        active.push(i);
      }
    }
  }
  return active;
}

export function reorderPage(fromActiveIndex, toActiveIndex) {
  const activePages = getActivePages();
  if (
    fromActiveIndex < 0 ||
    fromActiveIndex >= activePages.length ||
    toActiveIndex < 0 ||
    toActiveIndex >= activePages.length ||
    fromActiveIndex === toActiveIndex
  ) {
    return false;
  }

  saveState();

  const movedPageNum = activePages[fromActiveIndex];
  const targetPageNum = activePages[toActiveIndex];

  const fullFromIdx = pageOrder.indexOf(movedPageNum);
  const fullToIdx = pageOrder.indexOf(targetPageNum);

  if (fullFromIdx !== -1 && fullToIdx !== -1) {
    pageOrder.splice(fullFromIdx, 1);
    pageOrder.splice(fullToIdx, 0, movedPageNum);
  }

  syncTextPagesWithActiveOrder();
  renderAllPages();
  return true;
}

export function duplicatePage(pageNum) {
  saveState();
  const activePages = getActivePages();
  const index = activePages.indexOf(pageNum);
  if (index === -1) return false;

  const fullIdx = pageOrder.indexOf(pageNum);
  if (fullIdx !== -1) {
    pageOrder.splice(fullIdx + 1, 0, pageNum);
  } else {
    pageOrder.push(pageNum);
  }

  // Copy rotation if present
  const existingRot = pageRotations.get(pageNum);
  if (existingRot !== undefined) {
    // If needed in future per-entry rotation mapping
  }

  currentPageIndex = pageNum;
  syncTextPagesWithActiveOrder();
  renderAllPages();
  return true;
}

export function rotatePage(pageNum, deltaDegrees = 90) {
  saveState();
  const currentRot = pageRotations.get(pageNum) || 0;
  const newRot = (currentRot + deltaDegrees) % 360;
  pageRotations.set(pageNum, newRot);
  renderAllPages();
}

export function deletePage(pageNum) {
  const activeCount = numPages - deletedPages.size;
  if (activeCount <= 1) {
    showToast("Cannot delete page. A document must contain at least one page.", "error");
    return false;
  }
  saveState();
  deletedPages.add(pageNum);

  editorObjects = editorObjects.filter((obj) => obj.pageNum !== pageNum);
  selectedObjIds.forEach((id) => {
    if (!editorObjects.some((o) => o.id === id)) {
      selectedObjIds.delete(id);
    }
  });
  if (selectedObjId && !editorObjects.some((o) => o.id === selectedObjId)) {
    selectedObjId = selectedObjIds.size > 0 ? Array.from(selectedObjIds)[selectedObjIds.size - 1] : null;
  }
  updatePropsBarVisibility();

  const active = getActivePages();
  if (!active.includes(currentPageIndex)) {
    currentPageIndex = active[0] || 1;
  }

  syncTextPagesWithActiveOrder();
  renderAllPages();
  return true;
}

export async function renderAllPages() {
  if (!pdfjsDocument) return;

  pagesScrollArea.innerHTML = "";
  pageMetricsCache.clear();
  pageOverlayMap.clear();

  const activePages = getActivePages();
  if (activePages.length === 0) return;

  if (!activePages.includes(currentPageIndex)) {
    currentPageIndex = activePages[0];
  }

  updatePageNavigationUI();

  const pageNum = currentPageIndex;
  const page = await pdfjsDocument.getPage(pageNum);

  const scrollAreaW = pagesScrollArea.clientWidth;
  const availableW = scrollAreaW > 48 ? scrollAreaW - 48 : 800;
  const maxContainerW = Math.min(availableW, 900);
  const dpr = window.devicePixelRatio || 1;

  const userRot = pageRotations.get(pageNum) || 0;
  const totalRotation = (page.rotate + userRot) % 360;

  const unscaledViewport = page.getViewport({ scale: 1, rotation: totalRotation });

  const baseScale = maxContainerW / unscaledViewport.width;
  const finalScale = baseScale * zoomLevel;

  const viewport = page.getViewport({ scale: finalScale, rotation: totalRotation });

  pageMetricsCache.set(pageNum, {
    pageViewport: viewport,
    pdfWidth: unscaledViewport.width,
    pdfHeight: unscaledViewport.height,
    userRotation: userRot,
  });

  const pageWrapper = document.createElement("div");
  pageWrapper.className = "pdf-page-wrapper";
  pageWrapper.dataset.pageNum = pageNum;
  pageWrapper.style.width = `${viewport.width}px`;
  pageWrapper.style.height = `${viewport.height}px`;

  const canvas = document.createElement("canvas");
  canvas.width = viewport.width * dpr;
  canvas.height = viewport.height * dpr;
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  const overlay = document.createElement("div");
  overlay.className = "pdf-page-overlay";
  overlay.dataset.pageNum = pageNum;
  pageOverlayMap.set(pageNum, overlay);

  const header = document.createElement("div");
  header.className = "pdf-page-header";

  const badge = document.createElement("span");
  badge.className = "pdf-page-badge";
  badge.textContent = `Page ${pageNum}`;

  const rotateBtn = document.createElement("button");
  rotateBtn.className = "pdf-page-action-btn rotate-btn";
  rotateBtn.title = "Rotate 90° clockwise";
  rotateBtn.setAttribute("aria-label", `Rotate page ${pageNum} clockwise`);
  rotateBtn.innerHTML = '<span data-icon="rotate" data-icon-size="13" aria-hidden="true"></span>';
  rotateBtn.onclick = (e) => {
    e.stopPropagation();
    rotatePage(pageNum, 90);
  };

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "pdf-page-action-btn delete-btn";
  deleteBtn.title = "Delete page";
  deleteBtn.setAttribute("aria-label", `Delete page ${pageNum}`);
  deleteBtn.innerHTML = '<span data-icon="trash" data-icon-size="13" aria-hidden="true"></span>';
  deleteBtn.onclick = (e) => {
    e.stopPropagation();
    deletePage(pageNum);
  };

  header.appendChild(badge);
  header.appendChild(rotateBtn);
  header.appendChild(deleteBtn);
  hydrateIcons(header);

  pageWrapper.appendChild(canvas);
  pageWrapper.appendChild(overlay);
  pageWrapper.appendChild(header);

  pagesScrollArea.appendChild(pageWrapper);

  setupOverlayEvents(overlay, pageNum);

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
  } finally {
    if (page && typeof page.cleanup === "function") {
      page.cleanup();
    }
  }

  renderAllObjects();
  renderSidebarThumbnails();
}

export async function renderSidebarThumbnails() {
  if (!sidebarThumbsContainer || !sidebarEl || sidebarEl.style.display === "none") return;

  const existingCanvases = sidebarThumbsContainer.querySelectorAll("canvas");
  existingCanvases.forEach((c) => {
    c.width = 0;
    c.height = 0;
  });
  sidebarThumbsContainer.innerHTML = "";

  const activePages = getActivePages();
  const pagePromises = activePages.map((pageNum) => pdfjsDocument.getPage(pageNum));
  const pages = await Promise.all(pagePromises);

  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    const pageNum = activePages[index];
    const userRot = pageRotations.get(pageNum) || 0;
    const totalRotation = (page.rotate + userRot) % 360;

    const thumbViewport = page.getViewport({ scale: 0.2, rotation: totalRotation });

    const card = document.createElement("div");
    card.className = `thumb-card ${pageNum === currentPageIndex ? "active" : ""}`;
    card.dataset.pageNum = pageNum;
    card.dataset.index = index;
    card.draggable = true;

    // Drag and drop event listeners for sidebar reordering
    card.addEventListener("dragstart", (e) => {
      draggedCardIndex = index;
      card.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(index));
      }
    });

    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      if (sidebarThumbsContainer) {
        sidebarThumbsContainer.querySelectorAll(".thumb-card").forEach((c) => {
          c.classList.remove("drag-over");
        });
      }
      draggedCardIndex = null;
    });

    card.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "move";
      }
      if (draggedCardIndex !== null && draggedCardIndex !== index) {
        card.classList.add("drag-over");
      }
    });

    card.addEventListener("dragleave", () => {
      card.classList.remove("drag-over");
    });

    card.addEventListener("drop", (e) => {
      e.preventDefault();
      card.classList.remove("drag-over");
      const fromIdx = draggedCardIndex !== null ? draggedCardIndex : parseInt(e.dataTransfer.getData("text/plain"), 10);
      if (!isNaN(fromIdx) && fromIdx !== index) {
        reorderPage(fromIdx, index);
      }
    });

    const wrap = document.createElement("div");
    wrap.className = "thumb-card-canvas-wrap";

    const canvas = document.createElement("canvas");
    canvas.width = thumbViewport.width;
    canvas.height = thumbViewport.height;

    const ctx = canvas.getContext("2d");
    wrap.appendChild(canvas);

    // Floating action bar overlay matching target screenshot
    const floatingToolbar = document.createElement("div");
    floatingToolbar.className = "thumb-floating-toolbar";

    const duplicateBtn = document.createElement("button");
    duplicateBtn.className = "thumb-action-btn dup-btn";
    duplicateBtn.title = "Duplicate page";
    duplicateBtn.setAttribute("aria-label", `Duplicate page ${pageNum}`);
    duplicateBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
    duplicateBtn.onclick = (e) => {
      e.stopPropagation();
      duplicatePage(pageNum);
    };

    const rotateBtn = document.createElement("button");
    rotateBtn.className = "thumb-action-btn rot-btn";
    rotateBtn.title = "Rotate page";
    rotateBtn.setAttribute("aria-label", `Rotate page ${pageNum} clockwise`);
    rotateBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`;
    rotateBtn.onclick = (e) => {
      e.stopPropagation();
      rotatePage(pageNum, 90);
    };

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "thumb-action-btn del-btn";
    deleteBtn.title = "Delete page";
    deleteBtn.setAttribute("aria-label", `Delete page ${pageNum}`);
    deleteBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      deletePage(pageNum);
    };

    floatingToolbar.appendChild(duplicateBtn);
    floatingToolbar.appendChild(rotateBtn);
    floatingToolbar.appendChild(deleteBtn);
    wrap.appendChild(floatingToolbar);

    const numBadge = document.createElement("div");
    numBadge.className = "thumb-num-badge";
    numBadge.textContent = `${index + 1}`;

    card.appendChild(wrap);
    card.appendChild(numBadge);

    card.onclick = () => {
      currentPageIndex = pageNum;
      scrollToPage(pageNum);
      renderSidebarThumbnails();
    };

    sidebarThumbsContainer.appendChild(card);

    // Inline Add / Duplicate Page Plus Button between/under thumbnails
    const addPageBtn = document.createElement("button");
    addPageBtn.className = "thumb-add-page-btn";
    addPageBtn.title = "Duplicate current page";
    addPageBtn.setAttribute("aria-label", `Duplicate page ${pageNum}`);
    addPageBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;
    addPageBtn.onclick = (e) => {
      e.stopPropagation();
      duplicatePage(pageNum);
    };
    sidebarThumbsContainer.appendChild(addPageBtn);

    page.render({ canvasContext: ctx, viewport: thumbViewport }).promise.then(() => {
      if (page && typeof page.cleanup === "function") page.cleanup();
    });
  }
}

if (sidebarCloseBtn && sidebarEl) {
  sidebarCloseBtn.addEventListener("click", () => {
    sidebarEl.style.display = "none";
    if (toggleSidebarBtn && toggleSidebarBtn.setAttribute) {
      toggleSidebarBtn.setAttribute("aria-expanded", "false");
    }
  });
}

if (toggleSidebarBtn && sidebarEl) {
  toggleSidebarBtn.addEventListener("click", () => {
    const isHidden = sidebarEl.style.display === "none" || (typeof getComputedStyle !== "undefined" && getComputedStyle(sidebarEl).display === "none");
    sidebarEl.style.display = isHidden ? "flex" : "none";
    if (toggleSidebarBtn.setAttribute) {
      toggleSidebarBtn.setAttribute("aria-expanded", isHidden ? "true" : "false");
    }
    if (isHidden) {
      renderSidebarThumbnails();
    }
  });
}

// ── Page Navigation Controls ─────────────────────────────────────

function scrollToPage(pageNum) {
  const active = getActivePages();
  if (active.includes(pageNum)) {
    currentPageIndex = pageNum;
    if (currentEditorMode === "text") {
      const pageEl = document.getElementById(`text-page-${pageNum}`);
      if (pageEl) {
        pageEl.scrollIntoView({ behavior: "smooth", block: "start" });
        const bodyEl = pageEl.querySelector(".pdf-text-page-body");
        if (bodyEl) bodyEl.focus();
      }
      if (textPageJumpSelect) textPageJumpSelect.value = pageNum;
    } else {
      renderAllPages();
    }
  }
}

if (prevPageBtn) {
  prevPageBtn.addEventListener("click", () => {
    const active = getActivePages();
    const activeIdx = active.indexOf(currentPageIndex);
    if (activeIdx > 0) {
      currentPageIndex = active[activeIdx - 1];
      if (currentEditorMode === "text") {
        scrollToPage(currentPageIndex);
        updatePageNavigationUI();
      } else {
        renderAllPages();
      }
    }
  });
}

if (nextPageBtn) {
  nextPageBtn.addEventListener("click", () => {
    const active = getActivePages();
    const activeIdx = active.indexOf(currentPageIndex);
    if (activeIdx !== -1 && activeIdx < active.length - 1) {
      currentPageIndex = active[activeIdx + 1];
      if (currentEditorMode === "text") {
        scrollToPage(currentPageIndex);
        updatePageNavigationUI();
      } else {
        renderAllPages();
      }
    }
  });
}

// ── Zoom Controls & Pinch Gesture ──────────────────────────────────

export function updateZoom(newZoom) {
  zoomLevel = Math.max(0.25, Math.min(3.0, newZoom));
  if (zoomValLabel) {
    zoomValLabel.textContent = `${Math.round(zoomLevel * 100)}%`;
  }
  renderAllPages();
}

export function getZoomLevel() {
  return zoomLevel;
}

export function getPinchDistance(touches) {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

export function handlePinchStart(e) {
  if (e.touches && e.touches.length === 2) {
    initialPinchDistance = getPinchDistance(e.touches);
    initialPinchZoom = zoomLevel;
  }
}

export function handlePinchMove(e) {
  if (e.touches && e.touches.length === 2 && initialPinchDistance && initialPinchDistance > 0) {
    if (e.cancelable) e.preventDefault();
    const currentDistance = getPinchDistance(e.touches);
    const scale = currentDistance / initialPinchDistance;
    const targetZoom = initialPinchZoom * scale;
    updateZoom(targetZoom);
  }
}

export function handlePinchEnd(e) {
  if (!e.touches || e.touches.length < 2) {
    initialPinchDistance = null;
  }
}

if (pagesScrollArea) {
  pagesScrollArea.addEventListener("touchstart", handlePinchStart, { passive: true });
  pagesScrollArea.addEventListener("touchmove", handlePinchMove, { passive: false });
  pagesScrollArea.addEventListener("touchend", handlePinchEnd);
  pagesScrollArea.addEventListener("touchcancel", handlePinchEnd);
}

if (zoomInBtn) {
  zoomInBtn.addEventListener("click", () => {
    updateZoom(zoomLevel + 0.15);
  });
}

if (zoomOutBtn) {
  zoomOutBtn.addEventListener("click", () => {
    updateZoom(zoomLevel - 0.15);
  });
}

// ── Toolbar & Tool Selection ───────────────────────────────────────

export function syncToolTrayUI() {
  if (!toolbar) return;
  toolbar.querySelectorAll("[data-tool]").forEach((b) => {
    const isActive = b.dataset.tool === activeTool;
    b.classList.toggle("is-active", isActive);
    b.classList.toggle("active", isActive);
    if (b.setAttribute) b.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

if (toolbar) {
  toolbar.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTool = btn.dataset.tool;
      syncToolTrayUI();

      if (activeTool !== "select" && selectedObjId) {
        selectedObjId = null;
        updateSelectedObjectUI();
      }

      if (activeTool === "signature") {
        openSignatureModal();
      } else {
        updatePropsBarVisibility();
      }
    });
  });
}

function updatePropsBarVisibility() {
  propTextGroup.forEach((el) => (el.style.display = "none"));
  propColorGroup.forEach((el) => (el.style.display = "none"));
  propShapeGroup.forEach((el) => (el.style.display = "none"));
  propStrokeGroup.forEach((el) => (el.style.display = "none"));
  propOpacityGroup.forEach((el) => (el.style.display = "none"));
  propLayerGroup.forEach((el) => (el.style.display = "none"));
  propMultiSelectGroup.forEach((el) => (el.style.display = "none"));

  let hasVisibleProps = false;

  if (selectedObjIds.size > 1) {
    propMultiSelectGroup.forEach((el) => (el.style.display = "flex"));
    if (propMultiCount) propMultiCount.textContent = `${selectedObjIds.size} items selected`;
    if (deleteObjBtn) {
      deleteObjBtn.title = `Delete Selected (${selectedObjIds.size})`;
      deleteObjBtn.setAttribute("aria-label", `Delete ${selectedObjIds.size} selected objects`);
      const btnText = deleteObjBtn.querySelector(".btn-text");
      if (btnText) btnText.textContent = `Delete (${selectedObjIds.size})`;
    }
    hasVisibleProps = true;
  } else if (deleteObjBtn) {
    deleteObjBtn.title = "Delete Selected";
    deleteObjBtn.setAttribute("aria-label", "Delete selected object");
    const btnText = deleteObjBtn.querySelector(".btn-text");
    if (btnText) btnText.textContent = "Delete";
  }

  if (propSelectionActions) {
    propSelectionActions.style.display = selectedObjIds.size > 0 ? "flex" : "none";
    if (selectedObjIds.size > 0) hasVisibleProps = true;
  }

  if (activeTool === "text") {
    propTextGroup.forEach((el) => (el.style.display = "flex"));
    propColorGroup.forEach((el) => (el.style.display = "flex"));
    if (propFontSize) propFontSize.value = "18";
    if (propFontFamily) propFontFamily.value = "sans-serif";
    if (propTextAlign) propTextAlign.value = "left";
    if (propColor) propColor.value = "#000000";
    if (propBold) {
      propBold.classList.remove("active");
      if (propBold.setAttribute) propBold.setAttribute("aria-pressed", "false");
    }
    if (propItalic) {
      propItalic.classList.remove("active");
      if (propItalic.setAttribute) propItalic.setAttribute("aria-pressed", "false");
    }
    if (propTextBgColor) propTextBgColor.value = "#ffffff";
    if (propTextBgTransparent) {
      propTextBgTransparent.classList.add("active");
      if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "true");
    }
    if (propTextPadding) propTextPadding.value = "4";
    hasVisibleProps = true;
  } else if (activeTool === "watermark") {
    propTextGroup.forEach((el) => (el.style.display = "flex"));
    propColorGroup.forEach((el) => (el.style.display = "flex"));
    propOpacityGroup.forEach((el) => (el.style.display = "flex"));
    if (propFontSize) propFontSize.value = "36";
    if (propFontFamily) propFontFamily.value = "sans-serif";
    if (propTextAlign) propTextAlign.value = "center";
    if (propColor) propColor.value = "#000000";
    if (propOpacity) propOpacity.value = "0.3";
    if (propBold) {
      propBold.classList.add("active");
      if (propBold.setAttribute) propBold.setAttribute("aria-pressed", "true");
    }
    if (propItalic) {
      propItalic.classList.remove("active");
      if (propItalic.setAttribute) propItalic.setAttribute("aria-pressed", "false");
    }
    if (propTextBgTransparent) {
      propTextBgTransparent.classList.add("active");
      if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "true");
    }
    hasVisibleProps = true;
  } else if (activeTool === "highlight") {
    propColorGroup.forEach((el) => (el.style.display = "flex"));
    propOpacityGroup.forEach((el) => (el.style.display = "flex"));
    hasVisibleProps = true;
  } else if (activeTool === "draw") {
    propColorGroup.forEach((el) => (el.style.display = "flex"));
    propStrokeGroup.forEach((el) => (el.style.display = "flex"));
    if (propStrokeWidth) propStrokeWidth.value = "2";
    if (propStrokeStyle) propStrokeStyle.value = "solid";
    hasVisibleProps = true;
  } else if (activeTool === "shape") {
    propColorGroup.forEach((el) => (el.style.display = "flex"));
    propShapeGroup.forEach((el) => (el.style.display = "flex"));
    propStrokeGroup.forEach((el) => (el.style.display = "flex"));
    if (propStrokeWidth) propStrokeWidth.value = "2";
    if (propStrokeStyle) propStrokeStyle.value = "solid";
    hasVisibleProps = true;
  } else if (activeTool === "select" && selectedObjId) {
    const obj = editorObjects.find((o) => o.id === selectedObjId);
    if (obj) {
      const props = obj.properties || {};
      if (obj.type === "text" || obj.type === "watermark") {
        propTextGroup.forEach((el) => (el.style.display = "flex"));
        propColorGroup.forEach((el) => (el.style.display = "flex"));
        if (obj.type === "watermark") {
          propOpacityGroup.forEach((el) => (el.style.display = "flex"));
          if (propOpacity) propOpacity.value = String(props.opacity ?? 0.3);
        }
        if (propFontSize) propFontSize.value = String(props.fontSize || (obj.type === "watermark" ? 36 : 18));
        if (propFontFamily) propFontFamily.value = props.fontFamily || "sans-serif";
        if (propTextAlign) propTextAlign.value = props.textAlign || (obj.type === "watermark" ? "center" : "left");
        if (propColor) propColor.value = props.color || "#000000";
        if (propBold && propBold.classList) {
          const isBold = !!props.bold;
          propBold.classList.toggle("active", isBold);
          if (propBold.setAttribute) propBold.setAttribute("aria-pressed", isBold ? "true" : "false");
        }
        if (propItalic && propItalic.classList) {
          const isItalic = !!props.italic;
          propItalic.classList.toggle("active", isItalic);
          if (propItalic.setAttribute) propItalic.setAttribute("aria-pressed", isItalic ? "true" : "false");
        }
        const bgColor = props.bgColor || "transparent";
        const isTransparentBg = bgColor === "transparent";
        if (propTextBgColor) propTextBgColor.value = isTransparentBg ? "#ffffff" : bgColor;
        if (propTextBgTransparent && propTextBgTransparent.classList) {
          propTextBgTransparent.classList.toggle("active", isTransparentBg);
          if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", isTransparentBg ? "true" : "false");
        }
        if (propTextPadding) propTextPadding.value = String(props.padding ?? 4);
        hasVisibleProps = true;
      } else if (obj.type === "highlight") {
        propColorGroup.forEach((el) => (el.style.display = "flex"));
        propOpacityGroup.forEach((el) => (el.style.display = "flex"));
        hasVisibleProps = true;
      } else if (obj.type === "draw" || obj.type === "shape") {
        propColorGroup.forEach((el) => (el.style.display = "flex"));
        propStrokeGroup.forEach((el) => (el.style.display = "flex"));
        if (propStrokeWidth) propStrokeWidth.value = String(props.strokeWidth || 2);
        if (propStrokeStyle) propStrokeStyle.value = props.strokeStyle || "solid";
        if (obj.type === "shape") {
          propShapeGroup.forEach((el) => (el.style.display = "flex"));
          if (propShapeType) propShapeType.value = props.shapeType || "rect";
        }
        hasVisibleProps = true;
      }
    }
  }

  if (selectedObjId) {
    propLayerGroup.forEach((el) => (el.style.display = "flex"));
    hasVisibleProps = true;
  }

  if (propsBar) {
    propsBar.style.display = (hasVisibleProps && currentEditorMode !== "text") ? "flex" : "none";
  }

  syncColorSwatches();
}

export function syncColorSwatches() {
  document.querySelectorAll(".color-swatches-wrap").forEach((wrap) => {
    const targetId = wrap.dataset.target;
    if (!targetId) return;
    const targetInput = document.getElementById(targetId);
    if (!targetInput) return;

    let isTransparent = false;
    if (targetId === "prop-text-bg-color" && propTextBgTransparent) {
      isTransparent = propTextBgTransparent.classList.contains("active");
    } else if (targetId === "prop-fill-color" && propTransparentFill) {
      isTransparent = propTransparentFill.dataset.none === "true" || propTransparentFill.getAttribute("aria-pressed") === "true";
    }

    const currentVal = targetInput.value ? targetInput.value.toLowerCase() : "";

    wrap.querySelectorAll(".color-swatch").forEach((swatch) => {
      const swatchColor = swatch.dataset.color ? swatch.dataset.color.toLowerCase() : "";
      const isActive = !isTransparent && swatchColor === currentVal;
      swatch.classList.toggle("active", isActive);
      if (swatch.setAttribute) {
        swatch.setAttribute("aria-pressed", isActive ? "true" : "false");
      }
    });
  });
}

document.querySelectorAll(".color-swatch").forEach((swatch) => {
  swatch.addEventListener("click", () => {
    const wrap = swatch.closest(".color-swatches-wrap");
    const targetId = wrap ? wrap.dataset.target : null;
    const targetInput = targetId ? document.getElementById(targetId) : null;
    const chosenColor = swatch.dataset.color;

    if (targetInput && chosenColor) {
      targetInput.value = chosenColor;

      if (targetId === "prop-text-bg-color" && propTextBgTransparent) {
        propTextBgTransparent.classList.remove("active");
        if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "false");
      }
      if (targetId === "prop-fill-color" && propTransparentFill) {
        propTransparentFill.dataset.none = "false";
        if (propTransparentFill.setAttribute) propTransparentFill.setAttribute("aria-pressed", "false");
      }

      applyPropChangesToSelected();
      syncColorSwatches();
    }
  });
});

if (propLayerFront) {
  propLayerFront.addEventListener("click", () => {
    if (selectedObjId) moveObjectZOrder(selectedObjId, "front");
  });
}
if (propLayerForward) {
  propLayerForward.addEventListener("click", () => {
    if (selectedObjId) moveObjectZOrder(selectedObjId, "forward");
  });
}
if (propLayerBackward) {
  propLayerBackward.addEventListener("click", () => {
    if (selectedObjId) moveObjectZOrder(selectedObjId, "backward");
  });
}
if (propLayerBack) {
  propLayerBack.addEventListener("click", () => {
    if (selectedObjId) moveObjectZOrder(selectedObjId, "back");
  });
}

// Property change listeners
[propFontSize, propFontFamily, propTextAlign, propColor, propShapeType, propFillColor, propStrokeWidth, propStrokeStyle, propOpacity, propTextPadding].forEach((input) => {
  if (input) {
    input.addEventListener("input", applyPropChangesToSelected);
    input.addEventListener("change", applyPropChangesToSelected);
  }
});

if (propTextBgColor) {
  propTextBgColor.addEventListener("input", () => {
    if (propTextBgTransparent) {
      propTextBgTransparent.classList.remove("active");
      if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "false");
    }
    applyPropChangesToSelected();
    syncColorSwatches();
  });
  propTextBgColor.addEventListener("change", () => {
    if (propTextBgTransparent) {
      propTextBgTransparent.classList.remove("active");
      if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "false");
    }
    applyPropChangesToSelected();
    syncColorSwatches();
  });
}

if (propTextBgTransparent) {
  propTextBgTransparent.addEventListener("click", () => {
    const isActive = propTextBgTransparent.classList.toggle("active");
    if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", isActive ? "true" : "false");
    applyPropChangesToSelected();
    syncColorSwatches();
  });
}

if (propBold) {
  propBold.addEventListener("click", () => {
    const isActive = propBold.classList.toggle("active");
    if (propBold.setAttribute) propBold.setAttribute("aria-pressed", isActive ? "true" : "false");
    applyPropChangesToSelected();
  });
}

if (propItalic) {
  propItalic.addEventListener("click", () => {
    const isActive = propItalic.classList.toggle("active");
    if (propItalic.setAttribute) propItalic.setAttribute("aria-pressed", isActive ? "true" : "false");
    applyPropChangesToSelected();
  });
}

if (propFillColor) {
  propFillColor.addEventListener("input", () => {
    if (propTransparentFill) {
      propTransparentFill.dataset.none = "false";
      if (propTransparentFill.setAttribute) propTransparentFill.setAttribute("aria-pressed", "false");
    }
    syncColorSwatches();
  });
}

if (propTransparentFill) {
  propTransparentFill.addEventListener("click", () => {
    const isNone = propTransparentFill.dataset.none === "true";
    const newNone = !isNone;
    if (newNone) propFillColor.value = "#ffffff";
    propTransparentFill.dataset.none = newNone ? "true" : "false";
    if (propTransparentFill.setAttribute) propTransparentFill.setAttribute("aria-pressed", newNone ? "true" : "false");
    applyPropChangesToSelected();
    syncColorSwatches();
  });
}

function applyPropChangesToSelected() {
  if (selectedObjIds.size === 0) return;

  saveState();

  selectedObjIds.forEach((id) => {
    const obj = editorObjects.find((o) => o.id === id);
    if (!obj) return;

    const props = obj.properties || {};
    if (obj.type === "text" || obj.type === "watermark") {
      props.fontSize = parseInt(propFontSize.value, 10) || (obj.type === "watermark" ? 36 : 18);
      props.fontFamily = propFontFamily.value;
      if (propTextAlign) props.textAlign = propTextAlign.value;
      props.color = propColor.value;
      props.bold = propBold.classList.contains("active");
      props.italic = propItalic.classList.contains("active");
      if (obj.type === "watermark") {
        props.opacity = parseFloat(propOpacity.value) || 0.3;
      }
      if (propTextBgTransparent && propTextBgTransparent.classList.contains("active")) {
        props.bgColor = "transparent";
      } else if (propTextBgColor) {
        props.bgColor = propTextBgColor.value;
      }
      if (propTextPadding) {
        props.padding = Math.max(0, parseInt(propTextPadding.value, 10) || 0);
      }
    } else if (obj.type === "highlight") {
      props.color = propColor.value;
      props.opacity = parseFloat(propOpacity.value) || 0.5;
    } else if (obj.type === "draw") {
      props.color = propColor.value;
      props.strokeWidth = parseInt(propStrokeWidth.value, 10) || 2;
      if (propStrokeStyle) props.strokeStyle = propStrokeStyle.value || "solid";
    } else if (obj.type === "shape") {
      props.shapeType = propShapeType.value;
      props.strokeColor = propColor.value;
      props.fillColor = propTransparentFill.dataset.none === "true" ? "none" : propFillColor.value;
      props.strokeWidth = parseInt(propStrokeWidth.value, 10) || 2;
      if (propStrokeStyle) props.strokeStyle = propStrokeStyle.value || "solid";
    }
  });

  renderAllObjects();
}

// ── Overlay Events & Object Creation ────────────────────────────────

export function updateSelectedObjectUI() {
  document.querySelectorAll(".editor-obj.selected").forEach((node) => {
    if (!selectedObjIds.has(node.dataset.objId)) {
      node.classList.remove("selected");
    }
  });

  selectedObjIds.forEach((id) => {
    const safeId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id;
    const target = document.querySelector(`.editor-obj[data-obj-id="${safeId}"]`);
    if (target) {
      target.classList.add("selected");
    }
  });
}

function createObjectForTool(tool, pageNum, x, y) {
  const id = "obj_" + Date.now();
  if (tool === "text") {
    return {
      id,
      type: "text",
      pageNum,
      x,
      y,
      width: 180,
      height: 50,
      rotation: 0,
      properties: {
        text: "Type text here...",
        fontSize: parseInt(propFontSize.value, 10) || 18,
        fontFamily: propFontFamily.value || "sans-serif",
        textAlign: propTextAlign ? propTextAlign.value || "left" : "left",
        color: propColor.value || "#000000",
        bold: propBold ? propBold.classList.contains("active") : false,
        italic: propItalic ? propItalic.classList.contains("active") : false,
        bgColor: (propTextBgTransparent && propTextBgTransparent.classList.contains("active")) ? "transparent" : (propTextBgColor ? propTextBgColor.value : "transparent"),
        padding: propTextPadding ? Math.max(0, parseInt(propTextPadding.value, 10) || 0) : 4,
      },
    };
  }
  if (tool === "watermark") {
    return {
      id,
      type: "watermark",
      pageNum,
      x,
      y,
      width: 240,
      height: 80,
      rotation: 0,
      properties: {
        text: "WATERMARK",
        fontSize: parseInt(propFontSize.value, 10) || 36,
        fontFamily: propFontFamily.value || "sans-serif",
        textAlign: propTextAlign ? propTextAlign.value || "center" : "center",
        color: propColor.value || "#000000",
        opacity: parseFloat(propOpacity.value) || 0.3,
        bold: propBold ? propBold.classList.contains("active") : true,
        italic: propItalic ? propItalic.classList.contains("active") : false,
      },
    };
  }
  if (tool === "highlight") {
    return {
      id,
      type: "highlight",
      pageNum,
      x,
      y,
      width: 160,
      height: 24,
      rotation: 0,
      properties: {
        color: propColor.value || "#ffff00",
        opacity: parseFloat(propOpacity.value) || 0.5,
      },
    };
  }
  if (tool === "shape") {
    return {
      id,
      type: "shape",
      pageNum,
      x,
      y,
      width: 120,
      height: 80,
      rotation: 0,
      properties: {
        shapeType: propShapeType.value || "rect",
        strokeColor: propColor.value || "#000000",
        fillColor: propTransparentFill && propTransparentFill.dataset.none === "true" ? "none" : propFillColor.value || "#ffffff",
        strokeWidth: parseInt(propStrokeWidth.value, 10) || 2,
        strokeStyle: propStrokeStyle ? propStrokeStyle.value || "solid" : "solid",
      },
    };
  }
  if (tool === "note") {
    return {
      id,
      type: "note",
      pageNum,
      x,
      y,
      width: 160,
      height: 120,
      rotation: 0,
      properties: {
        text: "Add note here...",
      },
    };
  }
  return null;
}

function createTempDrawingCanvas(overlay) {
  const tempCanvas = document.createElement("canvas");
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  tempCanvas.width = overlay.offsetWidth * dpr;
  tempCanvas.height = overlay.offsetHeight * dpr;
  tempCanvas.style.width = `${overlay.offsetWidth}px`;
  tempCanvas.style.height = `${overlay.offsetHeight}px`;
  tempCanvas.style.position = "absolute";
  tempCanvas.style.top = "0";
  tempCanvas.style.left = "0";
  tempCanvas.style.pointerEvents = "none";
  overlay.appendChild(tempCanvas);
  return tempCanvas;
}

function updateDrawingPath(tempCanvas, currentPath, x, y) {
  currentPath.push({ x, y });

  const ctx = tempCanvas.getContext("2d");
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  ctx.clearRect(0, 0, tempCanvas.width, tempCanvas.height);

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.strokeStyle = propColor.value || "#000000";
  ctx.lineWidth = parseInt(propStrokeWidth.value, 10) || 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  currentPath.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
  ctx.restore();
}

function finishDrawingPath(currentPath, pageNum) {
  if (currentPath.length <= 1) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  currentPath.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  });

  const w = Math.max(20, maxX - minX);
  const h = Math.max(20, maxY - minY);

  const normalizedPath = currentPath.map((p) => ({
    x: p.x - minX,
    y: p.y - minY,
  }));

  return {
    id: "obj_" + Date.now(),
    type: "draw",
    pageNum: pageNum,
    x: minX,
    y: minY,
    width: w,
    height: h,
    rotation: 0,
    properties: {
      path: normalizedPath,
      color: propColor.value || "#000000",
      strokeWidth: parseInt(propStrokeWidth.value, 10) || 2,
      strokeStyle: propStrokeStyle ? propStrokeStyle.value || "solid" : "solid",
      initialWidth: w,
      initialHeight: h,
    },
  };
}

function setupOverlayEvents(overlay, pageNum) {
  let isDrawing = false;
  let currentPath = [];
  let tempCanvas = null;

  let isMarquee = false;
  let marqueeStartX = 0;
  let marqueeStartY = 0;
  let marqueeEl = null;

  const handlePointerDown = (e) => {
    if (e.target !== overlay) return;

    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;

    const rect = overlay.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const clickY = clientY - rect.top;

    if (activeTool === "select") {
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        deselectAllObjects();
      }
      isMarquee = true;
      marqueeStartX = clickX;
      marqueeStartY = clickY;

      marqueeEl = document.createElement("div");
      marqueeEl.className = "editor-selection-marquee";
      marqueeEl.style.left = `${clickX}px`;
      marqueeEl.style.top = `${clickY}px`;
      marqueeEl.style.width = "0px";
      marqueeEl.style.height = "0px";
      overlay.appendChild(marqueeEl);
      return;
    }

    if (e.type && e.type.includes("touch") && e.cancelable) {
      e.preventDefault();
    }

    saveState();

    const newObj = createObjectForTool(activeTool, pageNum, clickX, clickY);
    if (newObj) {
      editorObjects.push(newObj);
      selectedObjId = newObj.id;
      renderAllObjects();
    } else if (activeTool === "image") {
      triggerImageUploadForPage(pageNum, clickX, clickY);
    } else if (activeTool === "draw") {
      isDrawing = true;
      currentPath = [{ x: clickX, y: clickY }];
      tempCanvas = createTempDrawingCanvas(overlay);
    }
  };

  const handlePointerMove = (e) => {
    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;

    const rect = overlay.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    if (isMarquee && marqueeEl) {
      const left = Math.min(marqueeStartX, x);
      const top = Math.min(marqueeStartY, y);
      const width = Math.abs(x - marqueeStartX);
      const height = Math.abs(y - marqueeStartY);

      marqueeEl.style.left = `${left}px`;
      marqueeEl.style.top = `${top}px`;
      marqueeEl.style.width = `${width}px`;
      marqueeEl.style.height = `${height}px`;

      if (e.type && e.type.includes("touch") && e.cancelable) {
        e.preventDefault();
      }
      return;
    }

    if (!isDrawing || !tempCanvas) return;

    updateDrawingPath(tempCanvas, currentPath, x, y);

    if (e.type && e.type.includes("touch") && e.cancelable) {
      e.preventDefault();
    }
  };

  const finishDrawing = () => {
    if (isMarquee) {
      isMarquee = false;
      if (marqueeEl) {
        const marqueeRect = {
          x: parseFloat(marqueeEl.style.left) || 0,
          y: parseFloat(marqueeEl.style.top) || 0,
          width: parseFloat(marqueeEl.style.width) || 0,
          height: parseFloat(marqueeEl.style.height) || 0,
        };
        marqueeEl.remove();
        marqueeEl = null;

        if (marqueeRect.width > 2 || marqueeRect.height > 2) {
          const pageObjs = editorObjects.filter((o) => o.pageNum === pageNum);
          let matchedAny = false;
          pageObjs.forEach((o) => {
            const intersects =
              o.x < marqueeRect.x + marqueeRect.width &&
              o.x + o.width > marqueeRect.x &&
              o.y < marqueeRect.y + marqueeRect.height &&
              o.y + o.height > marqueeRect.y;

            if (intersects) {
              selectedObjIds.add(o.id);
              matchedAny = true;
            }
          });
          if (matchedAny) {
            selectedObjId = Array.from(selectedObjIds)[selectedObjIds.size - 1];
            updateSelectedObjectUI();
            updatePropsBarVisibility();
          }
        }
      }
      return;
    }

    if (!isDrawing) return;
    isDrawing = false;

    if (tempCanvas) {
      tempCanvas.remove();
      tempCanvas = null;
    }

    const drawObj = finishDrawingPath(currentPath, pageNum);
    if (drawObj) {
      editorObjects.push(drawObj);
      setSelectedObjId(drawObj.id);
      renderAllObjects();
    }
  };

  overlay.addEventListener("mousedown", handlePointerDown);
  overlay.addEventListener("touchstart", handlePointerDown, { passive: false });

  overlay.addEventListener("mousemove", handlePointerMove);
  overlay.addEventListener("touchmove", handlePointerMove, { passive: false });

  overlay.addEventListener("mouseup", finishDrawing);
  overlay.addEventListener("touchend", finishDrawing);
  overlay.addEventListener("touchcancel", finishDrawing);
  overlay.addEventListener("mouseleave", finishDrawing);
}

function triggerImageUploadForPage(pageNum, clickX, clickY) {
  const fileInputTemp = document.createElement("input");
  fileInputTemp.type = "file";
  fileInputTemp.accept = "image/png, image/jpeg, image/webp";

  fileInputTemp.onchange = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];

    try {
      const src = await fileToDataUrl(file);
      const img = new Image();
      img.onload = () => {
        saveState();
        let w = img.naturalWidth || 150;
        let h = img.naturalHeight || 150;
        const maxW = 200;
        if (w > maxW) {
          const ratio = maxW / w;
          w = maxW;
          h = h * ratio;
        }

        const newObj = {
          id: "obj_" + Date.now(),
          type: "image",
          pageNum: pageNum,
          x: clickX,
          y: clickY,
          width: w,
          height: h,
          rotation: 0,
          properties: { src },
        };
        editorObjects.push(newObj);
        selectedObjId = newObj.id;
        renderAllObjects();
      };
      img.src = src;
    } catch (err) {
      showToast("Error loading image.", "error");
    }
  };

  fileInputTemp.click();
}

// ── Canvas Helper Drawing Functions ───────────────────────────────

function applyStrokeDashStyle(ctx, strokeStyle, strokeWidth) {
  const w = strokeWidth || 2;
  if (typeof ctx.setLineDash !== "function") return;
  if (strokeStyle === "dashed") {
    ctx.setLineDash([w * 3, w * 2]);
  } else if (strokeStyle === "dotted") {
    ctx.setLineDash([w, w * 1.5]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawCanvasPath(canvas, properties) {
  const ctx = canvas.getContext("2d");
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = properties.color || "#000000";
  ctx.lineWidth = properties.strokeWidth || 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  applyStrokeDashStyle(ctx, properties.strokeStyle, properties.strokeWidth);

  const cssWidth = canvas.width / dpr;
  const cssHeight = canvas.height / dpr;
  const initW = properties.initialWidth || cssWidth;
  const initH = properties.initialHeight || cssHeight;
  const scaleX = initW > 0 ? cssWidth / initW : 1;
  const scaleY = initH > 0 ? cssHeight / initH : 1;

  ctx.save();
  ctx.scale(dpr * scaleX, dpr * scaleY);

  ctx.beginPath();
  (properties.path || []).forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawCanvasShape(canvas, width, height, properties) {
  const ctx = canvas.getContext("2d");
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(dpr, dpr);

  ctx.strokeStyle = properties.strokeColor || "#000000";
  ctx.lineWidth = properties.strokeWidth || 2;
  applyStrokeDashStyle(ctx, properties.strokeStyle, properties.strokeWidth);

  if (properties.fillColor && properties.fillColor !== "none") {
    ctx.fillStyle = properties.fillColor;
  }

  const st = properties.shapeType;
  if (st === "rect") {
    if (properties.fillColor && properties.fillColor !== "none") {
      ctx.fillRect(0, 0, width, height);
    }
    ctx.strokeRect(0, 0, width, height);
  } else if (st === "circle") {
    ctx.beginPath();
    ctx.ellipse(width / 2, height / 2, Math.max(1, width / 2 - 2), Math.max(1, height / 2 - 2), 0, 0, 2 * Math.PI);
    if (properties.fillColor && properties.fillColor !== "none") ctx.fill();
    ctx.stroke();
  } else if (st === "line" || st === "arrow") {
    ctx.beginPath();
    ctx.moveTo(4, height / 2);
    ctx.lineTo(width - 4, height / 2);
    ctx.stroke();

    if (st === "arrow") {
      ctx.beginPath();
      ctx.moveTo(width - 12, height / 2 - 6);
      ctx.lineTo(width - 2, height / 2);
      ctx.lineTo(width - 12, height / 2 + 6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function updateObjectInternalDimensions(el, obj) {
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  if (obj.type === "draw") {
    const canvas = el.querySelector("canvas");
    if (canvas) {
      canvas.width = obj.width * dpr;
      canvas.height = obj.height * dpr;
      drawCanvasPath(canvas, obj.properties);
    }
  } else if (obj.type === "shape") {
    const canvas = el.querySelector("canvas");
    if (canvas) {
      canvas.width = obj.width * dpr;
      canvas.height = obj.height * dpr;
      drawCanvasShape(canvas, obj.width, obj.height, obj.properties);
    }
  }
}

// ── Render Objects on DOM Overlay ───────────────────────────────────

function renderObjectContent(obj, el) {
  if (obj.type === "text" || obj.type === "watermark") {
    const textarea = document.createElement("textarea");
    textarea.className = "editor-text-input";
    textarea.value = obj.properties.text;
    textarea.style.fontSize = `${obj.properties.fontSize}px`;
    textarea.style.fontFamily = obj.properties.fontFamily;
    textarea.style.textAlign = obj.properties.textAlign || (obj.type === "watermark" ? "center" : "left");
    textarea.style.color = obj.properties.color;
    textarea.style.fontWeight = obj.properties.bold ? "bold" : "normal";
    textarea.style.fontStyle = obj.properties.italic ? "italic" : "normal";
    textarea.style.backgroundColor = obj.properties.bgColor || "transparent";
    textarea.style.padding = `${obj.properties.padding ?? (obj.type === "watermark" ? 0 : 4)}px`;

    if (obj.type === "watermark") {
      textarea.style.opacity = obj.properties.opacity ?? 0.3;
      textarea.style.letterSpacing = "2px";
      textarea.style.textTransform = "uppercase";
    }

    textarea.addEventListener("input", (e) => {
      obj.properties.text = e.target.value;
    });

    el.appendChild(textarea);
  } else if (obj.type === "highlight") {
    el.style.background = obj.properties.color;
    el.style.opacity = obj.properties.opacity;
    el.style.borderRadius = "3px";
  } else if (obj.type === "draw") {
    const canvas = document.createElement("canvas");
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = obj.width * dpr;
    canvas.height = obj.height * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "100%";

    if (!obj.properties.initialWidth) obj.properties.initialWidth = obj.width;
    if (!obj.properties.initialHeight) obj.properties.initialHeight = obj.height;

    drawCanvasPath(canvas, obj.properties);
    el.appendChild(canvas);
  } else if (obj.type === "shape") {
    const canvas = document.createElement("canvas");
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = obj.width * dpr;
    canvas.height = obj.height * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "100%";

    drawCanvasShape(canvas, obj.width, obj.height, obj.properties);
    el.appendChild(canvas);
  } else if (obj.type === "image" || obj.type === "signature") {
    const img = document.createElement("img");
    img.src = obj.properties.src;
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "contain";
    img.style.pointerEvents = "none";
    el.appendChild(img);
  } else if (obj.type === "note") {
    const noteBox = document.createElement("div");
    noteBox.className = "editor-sticky-note";

    const noteText = document.createElement("textarea");
    noteText.value = obj.properties.text;
    noteText.addEventListener("input", (e) => {
      obj.properties.text = e.target.value;
    });

    noteBox.appendChild(noteText);
    el.appendChild(noteBox);
  }
}

function createObjectHandles(objId) {
  const moveHandle = document.createElement("div");
  moveHandle.className = "editor-obj-handle move";
  moveHandle.textContent = "✥";
  moveHandle.title = "Drag to move";
  moveHandle.setAttribute("role", "button");
  moveHandle.setAttribute("aria-label", "Move object");
  moveHandle.setAttribute("tabindex", "0");

  const resizeHandle = document.createElement("div");
  resizeHandle.className = "editor-obj-handle se";
  resizeHandle.setAttribute("role", "button");
  resizeHandle.setAttribute("aria-label", "Resize object");
  resizeHandle.setAttribute("tabindex", "0");

  const deleteHandle = document.createElement("div");
  deleteHandle.className = "editor-obj-handle delete";
  deleteHandle.textContent = "✕";
  deleteHandle.setAttribute("role", "button");
  deleteHandle.setAttribute("aria-label", "Delete object");
  deleteHandle.setAttribute("tabindex", "0");
  deleteHandle.addEventListener("click", (e) => {
    e.stopPropagation();
    deleteObject(objId);
  });

  return { moveHandle, resizeHandle, deleteHandle };
}

function renderSingleObject(obj, overlay) {
  const el = document.createElement("div");
  el.className = `editor-obj ${obj.id === selectedObjId ? "selected" : ""}`;
  el.dataset.objId = obj.id;
  el.style.left = `${obj.x}px`;
  el.style.top = `${obj.y}px`;
  el.style.width = `${obj.width}px`;
  el.style.height = `${obj.height}px`;

  renderObjectContent(obj, el);

  const { moveHandle, resizeHandle, deleteHandle } = createObjectHandles(obj.id);

  el.appendChild(moveHandle);
  el.appendChild(resizeHandle);
  el.appendChild(deleteHandle);

  overlay.appendChild(el);

  el.addEventListener("mousedown", (e) => {
    if (e.target === deleteHandle || e.target === resizeHandle) return;
    const isMulti = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!selectedObjIds.has(obj.id) || isMulti) {
      selectObject(obj.id, isMulti);
    }
  });

  makeObjectDraggableAndResizable(el, obj, resizeHandle, deleteHandle, moveHandle);
}

export function renderAllObjects() {
  if (pageOverlayMap.size === 0) {
    const overlays = document.querySelectorAll(".pdf-page-overlay");
    overlays.forEach((overlay) => {
      const pageNum = parseInt(overlay.dataset.pageNum, 10);
      if (!isNaN(pageNum)) {
        pageOverlayMap.set(pageNum, overlay);
      }
    });
  }

  pageOverlayMap.forEach((overlay) => {
    overlay.innerHTML = "";
  });

  editorObjects.forEach((obj) => {
    const overlay = pageOverlayMap.get(obj.pageNum);
    if (!overlay) return;
    renderSingleObject(obj, overlay);
  });
}

function makeObjectDraggableAndResizable(el, obj, resizeHandle, deleteHandle, moveHandle) {
  makeObjectDraggable(el, obj, resizeHandle, deleteHandle, moveHandle);
  makeObjectResizable(el, obj, resizeHandle);
}

function makeObjectDraggable(el, obj, resizeHandle, deleteHandle, moveHandle) {
  let isDragging = false;
  let startX, startY;
  let startLeft, startTop;
  let initialPositions = new Map();

  const startDrag = (e) => {
    if (e.target === deleteHandle || e.target === resizeHandle) return;
    if (e.target.tagName === "TEXTAREA" && e.target !== moveHandle) {
      return;
    }

    isDragging = true;
    if (el.classList) el.classList.add("is-dragging");
    if (moveHandle && moveHandle.classList) moveHandle.classList.add("is-active");

    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;

    startX = clientX;
    startY = clientY;
    startLeft = obj.x;
    startTop = obj.y;

    initialPositions.clear();
    selectedObjIds.forEach((id) => {
      const o = editorObjects.find((item) => item.id === id);
      if (o) {
        initialPositions.set(id, { x: o.x, y: o.y });
      }
    });

    document.addEventListener("mousemove", onDragMove);
    document.addEventListener("touchmove", onDragMove, { passive: false });
    document.addEventListener("mouseup", onDragEnd);
    document.addEventListener("touchend", onDragEnd);

    if (e.type && e.type.includes("touch")) e.preventDefault();
  };

  if (moveHandle) {
    moveHandle.addEventListener("mousedown", startDrag);
    moveHandle.addEventListener("touchstart", startDrag, { passive: false });
  }

  el.addEventListener("mousedown", startDrag);
  el.addEventListener("touchstart", startDrag, { passive: false });

  const onDragMove = (e) => {
    if (!isDragging) return;
    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;
    const dx = clientX - startX;
    const dy = clientY - startY;

    if (selectedObjIds.has(obj.id) && selectedObjIds.size > 1) {
      selectedObjIds.forEach((id) => {
        const o = editorObjects.find((item) => item.id === id);
        const initPos = initialPositions.get(id);
        if (o && initPos) {
          const overlay = pageOverlayMap.get(o.pageNum);
          const maxLeft = overlay ? Math.max(0, overlay.clientWidth - o.width) : 2000;
          const maxTop = overlay ? Math.max(0, overlay.clientHeight - o.height) : 2000;

          o.x = Math.max(0, Math.min(maxLeft, initPos.x + dx));
          o.y = Math.max(0, Math.min(maxTop, initPos.y + dy));

          const safeId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(o.id) : o.id;
          const targetEl = document.querySelector(`.editor-obj[data-obj-id="${safeId}"]`);
          if (targetEl) {
            targetEl.style.left = `${o.x}px`;
            targetEl.style.top = `${o.y}px`;
          }
        }
      });
    } else {
      const overlay = el.parentElement;
      const maxLeft = overlay ? Math.max(0, overlay.clientWidth - obj.width) : 2000;
      const maxTop = overlay ? Math.max(0, overlay.clientHeight - obj.height) : 2000;

      obj.x = Math.max(0, Math.min(maxLeft, startLeft + dx));
      obj.y = Math.max(0, Math.min(maxTop, startTop + dy));

      el.style.left = `${obj.x}px`;
      el.style.top = `${obj.y}px`;
    }

    if (e.type && e.type.includes("touch")) e.preventDefault();
  };

  const onDragEnd = () => {
    if (isDragging) {
      saveState();
    }
    isDragging = false;
    if (el.classList) el.classList.remove("is-dragging");
    if (moveHandle && moveHandle.classList) moveHandle.classList.remove("is-active");

    document.removeEventListener("mousemove", onDragMove);
    document.removeEventListener("touchmove", onDragMove);
    document.removeEventListener("mouseup", onDragEnd);
    document.removeEventListener("touchend", onDragEnd);
  };
}

function makeObjectResizable(el, obj, resizeHandle) {
  let isResizing = false;
  let startX, startY;
  let startWidth, startHeight;

  const startResize = (e) => {
    e.stopPropagation();
    isResizing = true;
    if (el.classList) el.classList.add("is-resizing");
    if (resizeHandle && resizeHandle.classList) resizeHandle.classList.add("is-active");

    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;

    startX = clientX;
    startY = clientY;
    startWidth = obj.width;
    startHeight = obj.height;

    document.addEventListener("mousemove", onResizeMove);
    document.addEventListener("touchmove", onResizeMove, { passive: false });
    document.addEventListener("mouseup", onResizeEnd);
    document.addEventListener("touchend", onResizeEnd);

    if (e.type && e.type.includes("touch")) e.preventDefault();
  };

  if (resizeHandle) {
    resizeHandle.addEventListener("mousedown", startResize);
    resizeHandle.addEventListener("touchstart", startResize, { passive: false });
  }

  const onResizeMove = (e) => {
    if (!isResizing) return;
    const clientX = e.type && e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
    const clientY = e.type && e.type.includes("touch") ? e.touches[0].clientY : e.clientY;
    const dx = clientX - startX;
    const dy = clientY - startY;

    // Preserve aspect ratio for image and signature objects, or when Shift key is held
    const keepRatio = obj.type === "image" || obj.type === "signature" || (e.shiftKey === true);

    if (keepRatio && startWidth > 0 && startHeight > 0) {
      const aspectRatio = startWidth / startHeight;
      const targetW = Math.max(20, startWidth + dx);
      obj.width = targetW;
      obj.height = targetW / aspectRatio;
    } else {
      obj.width = Math.max(20, startWidth + dx);
      obj.height = Math.max(20, startHeight + dy);
    }

    el.style.width = `${obj.width}px`;
    el.style.height = `${obj.height}px`;

    updateObjectInternalDimensions(el, obj);

    if (e.type && e.type.includes("touch")) e.preventDefault();
  };

  const onResizeEnd = () => {
    if (isResizing) {
      saveState();
    }
    isResizing = false;
    if (el.classList) el.classList.remove("is-resizing");
    if (resizeHandle && resizeHandle.classList) resizeHandle.classList.remove("is-active");

    document.removeEventListener("mousemove", onResizeMove);
    document.removeEventListener("touchmove", onResizeMove);
    document.removeEventListener("mouseup", onResizeEnd);
    document.removeEventListener("touchend", onResizeEnd);
  };
}

// ── Signature Modal Integration ─────────────────────────────────────

function initSignaturePadInModal() {
  if (signaturePad) return;
  const ratio = Math.max(window.devicePixelRatio || 1, 1);
  sigPadCanvas.width = sigPadCanvas.offsetWidth * ratio;
  sigPadCanvas.height = sigPadCanvas.offsetHeight * ratio;
  sigPadCanvas.getContext("2d").scale(ratio, ratio);

  signaturePad = new window.SignaturePad(sigPadCanvas, {
    minWidth: 1,
    maxWidth: 3,
    penColor: currentSigColor,
  });
}

function openSignatureModal() {
  if (sigModal) {
    sigModal.style.display = "flex";
    initSignaturePadInModal();
  }
}

function closeSignatureModal() {
  if (sigModal) sigModal.style.display = "none";
}

if (sigCancelBtn) sigCancelBtn.addEventListener("click", closeSignatureModal);

sigModePills.forEach((pill) => {
  pill.addEventListener("click", () => {
    activatePill(document.getElementById("sig-mode-pills"), pill.dataset.value);
    currentSigMode = pill.dataset.value;

    document.getElementById("sig-draw-box").style.display = currentSigMode === "draw" ? "flex" : "none";
    document.getElementById("sig-type-box").style.display = currentSigMode === "type" ? "flex" : "none";
    document.getElementById("sig-upload-box").style.display = currentSigMode === "upload" ? "flex" : "none";
  });
});

sigColorPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    activatePill(document.getElementById("sig-color-pills"), pill.dataset.value);
    currentSigColor = pill.dataset.value;

    if (signaturePad) signaturePad.penColor = currentSigColor;
    if (sigTypePreview) sigTypePreview.style.color = currentSigColor;
  });
});

if (sigClearBtn) {
  sigClearBtn.addEventListener("click", () => {
    if (signaturePad) signaturePad.clear();
  });
}

if (sigFileInput) {
  sigFileInput.addEventListener("change", async (e) => {
    if (e.target.files.length) {
      uploadedSigSrc = await fileToDataUrl(e.target.files[0]);
      sigUploadPreview.src = uploadedSigSrc;
      sigUploadPreview.style.display = "block";
    }
  });
}

if (sigTypeInput) {
  sigTypeInput.addEventListener("input", () => {
    sigTypePreview.textContent = sigTypeInput.value || "Your Signature";
  });
}

function getTypedSignatureAsBase64() {
  const text = sigTypeInput.value || "Your Signature";
  const ctx = sigTypeCanvas.getContext("2d");
  ctx.font = '48px "Dancing Script"';
  const metrics = ctx.measureText(text);

  const width = Math.ceil(metrics.width) + 20;
  const height = 80;

  sigTypeCanvas.width = width;
  sigTypeCanvas.height = height;

  ctx.clearRect(0, 0, width, height);
  ctx.font = '48px "Dancing Script"';
  ctx.fillStyle = currentSigColor;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(text, width / 2, height / 2);

  return sigTypeCanvas.toDataURL("image/png");
}

if (sigPlaceBtn) {
  sigPlaceBtn.addEventListener("click", () => {
    let imgSrc = null;

    if (currentSigMode === "draw") {
      if (signaturePad && !signaturePad.isEmpty()) {
        imgSrc = signaturePad.toDataURL("image/png");
      } else {
        showToast("Please draw a signature first.", "error");
        return;
      }
    } else if (currentSigMode === "type") {
      imgSrc = getTypedSignatureAsBase64();
    } else if (currentSigMode === "upload") {
      if (uploadedSigSrc) {
        imgSrc = uploadedSigSrc;
      } else {
        showToast("Please select a signature image first.", "error");
        return;
      }
    }

    if (imgSrc) {
      saveState();
      const newObj = {
        id: "obj_" + Date.now(),
        type: "signature",
        pageNum: 1,
        x: 100,
        y: 100,
        width: 180,
        height: 80,
        rotation: 0,
        properties: { src: imgSrc },
      };
      editorObjects.push(newObj);
      selectedObjId = newObj.id;
      renderAllObjects();
      closeSignatureModal();
    }
  });
}

// ── PDF Export Process Helpers ─────────────────────────────────────

function renderDrawObject(ctx, obj) {
  ctx.strokeStyle = obj.properties.color || "#000000";
  ctx.lineWidth = obj.properties.strokeWidth || 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  applyStrokeDashStyle(ctx, obj.properties.strokeStyle, obj.properties.strokeWidth);

  ctx.beginPath();
  (obj.properties.path || []).forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();
}

function renderShapeObject(ctx, obj) {
  ctx.strokeStyle = obj.properties.strokeColor || "#000000";
  ctx.lineWidth = obj.properties.strokeWidth || 2;
  applyStrokeDashStyle(ctx, obj.properties.strokeStyle, obj.properties.strokeWidth);

  if (obj.properties.fillColor && obj.properties.fillColor !== "none") {
    ctx.fillStyle = obj.properties.fillColor;
  }

  const st = obj.properties.shapeType;
  if (st === "rect") {
    if (obj.properties.fillColor && obj.properties.fillColor !== "none") ctx.fillRect(0, 0, obj.width, obj.height);
    ctx.strokeRect(0, 0, obj.width, obj.height);
  } else if (st === "circle") {
    ctx.beginPath();
    ctx.ellipse(obj.width / 2, obj.height / 2, obj.width / 2 - 2, obj.height / 2 - 2, 0, 0, 2 * Math.PI);
    if (obj.properties.fillColor && obj.properties.fillColor !== "none") ctx.fill();
    ctx.stroke();
  } else if (st === "line" || st === "arrow") {
    ctx.beginPath();
    ctx.moveTo(4, obj.height / 2);
    ctx.lineTo(obj.width - 4, obj.height / 2);
    ctx.stroke();

    if (st === "arrow") {
      ctx.beginPath();
      ctx.moveTo(obj.width - 12, obj.height / 2 - 6);
      ctx.lineTo(obj.width - 2, obj.height / 2);
      ctx.lineTo(obj.width - 12, obj.height / 2 + 6);
      ctx.stroke();
    }
  }
}

function renderNoteObject(ctx, obj) {
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(0, 0, obj.width, obj.height);
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0, 0, obj.width, obj.height);

  ctx.fillStyle = "#000000";
  ctx.font = "12px sans-serif";
  const lines = (obj.properties.text || "").split("\n");
  lines.forEach((line, lIdx) => {
    ctx.fillText(line, 6, 16 + lIdx * 16);
  });
}

export function renderObjectToCanvasDataUrl(obj) {
  const tempCanvas = document.createElement("canvas");
  const scale = 2; // high-DPI crisp export
  tempCanvas.width = obj.width * scale;
  tempCanvas.height = obj.height * scale;

  const ctx = tempCanvas.getContext("2d");
  ctx.scale(scale, scale);

  if (obj.type === "draw") {
    renderDrawObject(ctx, obj);
  } else if (obj.type === "shape") {
    renderShapeObject(ctx, obj);
  } else if (obj.type === "note") {
    renderNoteObject(ctx, obj);
  }

  const dataUrl = tempCanvas.toDataURL("image/png");
  tempCanvas.width = 0;
  tempCanvas.height = 0;
  return dataUrl;
}

export function applyTextObject(page, obj, pdfCoords, pageMetrics, fonts) {
  const text = obj.properties.text || "";
  const scale = pageMetrics.pdfWidth / pageMetrics.pageViewport.width;
  const size = (obj.properties.fontSize || (obj.type === "watermark" ? 36 : 18)) * scale;
  const color = hexToPdfRgb(obj.properties.color || "#000000");
  const align = obj.properties.textAlign || (obj.type === "watermark" ? "center" : "left");
  const bgColor = obj.properties.bgColor || "transparent";
  const padding = (obj.properties.padding ?? (obj.type === "watermark" ? 0 : 0)) * scale;
  const opacity = obj.type === "watermark" ? (obj.properties.opacity ?? 0.3) : 1.0;

  if (bgColor && bgColor !== "transparent" && page.drawRectangle) {
    page.drawRectangle({
      x: pdfCoords.x,
      y: pdfCoords.y,
      width: pdfCoords.width,
      height: pdfCoords.height,
      color: hexToPdfRgb(bgColor),
    });
  }

  let font = fonts.fontHelvetica;
  if (obj.properties.bold) font = fonts.fontHelveticaBold;
  else if (obj.properties.italic) font = fonts.fontHelveticaOblique;

  const printableWidth = Math.max(10, pdfCoords.width - padding * 2);
  const rawLines = text.split("\n");
  const wrappedLines = [];

  rawLines.forEach((rawLine) => {
    if (!rawLine) {
      wrappedLines.push("");
      return;
    }

    const words = rawLine.split(" ");
    let currentLine = "";

    words.forEach((word) => {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      const candidateWidth = font.widthOfTextAtSize ? font.widthOfTextAtSize(candidate, size) : candidate.length * size * 0.5;

      if (candidateWidth <= printableWidth || !currentLine) {
        currentLine = candidate;
      } else {
        wrappedLines.push(currentLine);
        currentLine = word;
      }
    });

    if (currentLine) {
      wrappedLines.push(currentLine);
    }
  });

  wrappedLines.forEach((line, lIdx) => {
    const lineWidth = font.widthOfTextAtSize ? font.widthOfTextAtSize(line, size) : line.length * size * 0.5;
    let lineX = pdfCoords.x + padding;

    if (align === "center") {
      lineX = pdfCoords.x + padding + (printableWidth - lineWidth) / 2;
    } else if (align === "right") {
      lineX = pdfCoords.x + pdfCoords.width - padding - lineWidth;
    }

    page.drawText(line, {
      x: lineX,
      y: pdfCoords.y + pdfCoords.height - padding - size * 1.1 * (lIdx + 1),
      size: size,
      font: font,
      color: color,
      opacity: opacity,
    });
  });
}

export function applyHighlightObject(page, obj, pdfCoords) {
  const color = hexToPdfRgb(obj.properties.color || "#ffff00");
  page.drawRectangle({
    x: pdfCoords.x,
    y: pdfCoords.y,
    width: pdfCoords.width,
    height: pdfCoords.height,
    color: color,
    opacity: obj.properties.opacity || 0.5,
  });
}

export async function applyImageObject(page, obj, pdfCoords, pdfDoc, embeddedImages) {
  const src = obj.properties.src;
  if (!src) return;

  let pdfImage;
  if (embeddedImages.has(src)) {
    pdfImage = embeddedImages.get(src);
  } else {
    if (src.startsWith("data:image/jpeg") || src.startsWith("data:image/jpg")) {
      pdfImage = await pdfDoc.embedJpg(src);
    } else {
      pdfImage = await pdfDoc.embedPng(src);
    }
    embeddedImages.set(src, pdfImage);
  }

  page.drawImage(pdfImage, {
    x: pdfCoords.x,
    y: pdfCoords.y,
    width: pdfCoords.width,
    height: pdfCoords.height,
  });
}

export async function applyCanvasObject(page, obj, pdfCoords, pdfDoc) {
  const dataUrl = renderObjectToCanvasDataUrl(obj);
  const pdfImage = await pdfDoc.embedPng(dataUrl);
  page.drawImage(pdfImage, {
    x: pdfCoords.x,
    y: pdfCoords.y,
    width: pdfCoords.width,
    height: pdfCoords.height,
  });
}

export async function applyEditorObjectToPage(page, obj, pageMetrics, fonts, pdfDoc, embeddedImages) {
  const userRot = pageMetrics.userRotation || 0;
  const pdfCoords = domToPdfCoords(
    { x: obj.x, y: obj.y, width: obj.width, height: obj.height },
    pageMetrics.pageViewport,
    { width: pageMetrics.pdfWidth, height: pageMetrics.pdfHeight },
    userRot
  );

  if (obj.type === "text" || obj.type === "watermark") {
    applyTextObject(page, obj, pdfCoords, pageMetrics, fonts);
  } else if (obj.type === "highlight") {
    applyHighlightObject(page, obj, pdfCoords);
  } else if (obj.type === "image" || obj.type === "signature") {
    await applyImageObject(page, obj, pdfCoords, pdfDoc, embeddedImages);
  } else if (obj.type === "draw" || obj.type === "shape" || obj.type === "note") {
    await applyCanvasObject(page, obj, pdfCoords, pdfDoc);
  }
}

export function sanitizeFilename(filename) {
  let name = (filename || "document.pdf").trim().replace(/[\/\\]/g, "_");
  if (!name) name = "document.pdf";
  if (!name.toLowerCase().endsWith(".pdf")) {
    name += ".pdf";
  }
  return name;
}

export async function generateEditedPdfBlob() {
  if (!window.PDFLib) {
    showToast("PDF library not ready yet. Please wait a moment.", "error");
    return null;
  }

  workspaceContainer.style.display = "none";
  if (progressArea) progressArea.style.display = "block";
  setProgress(progressBar, progressLabel, 10, "Loading PDF document...");

  await new Promise((r) => setTimeout(r, 50));

  try {
    const { PDFDocument, StandardFonts, degrees } = window.PDFLib;
    const srcPdfDoc = await PDFDocument.load(pdfBytesOriginal, { ignoreEncryption: true });

    const activePages = getActivePages();
    const keepIndices = activePages.map((p) => p - 1);

    const pdfDoc = await PDFDocument.create();
    const copiedPages = await pdfDoc.copyPages(srcPdfDoc, keepIndices);

    const pageNumToDestPage = new Map();
    copiedPages.forEach((page, idx) => {
      const pageNum = activePages[idx];
      const relRot = pageRotations.get(pageNum) || 0;
      if (relRot !== 0) {
        const existingRot = page.getRotation ? page.getRotation().angle : 0;
        page.setRotation(degrees((existingRot + relRot) % 360));
      }
      pdfDoc.addPage(page);
      pageNumToDestPage.set(pageNum, page);
    });

    setProgress(progressBar, progressLabel, 30, "Embedding fonts & images...");
    const [fontHelvetica, fontHelveticaBold, fontHelveticaOblique] = await Promise.all([
      pdfDoc.embedFont(StandardFonts.Helvetica),
      pdfDoc.embedFont(StandardFonts.HelveticaBold),
      pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    ]);

    const fonts = { fontHelvetica, fontHelveticaBold, fontHelveticaOblique };
    const embeddedImages = new Map();

    setProgress(progressBar, progressLabel, 50, "Applying annotations & edits...");

    for (const pageNum of activePages) {
      if (!pageMetricsCache.has(pageNum)) {
        const page = await pdfjsDocument.getPage(pageNum);
        const userRot = pageRotations.get(pageNum) || 0;
        const totalRotation = (page.rotate + userRot) % 360;
        const unscaledViewport = page.getViewport({ scale: 1, rotation: totalRotation });
        const maxContainerW = 800;
        const baseScale = maxContainerW / unscaledViewport.width;
        const finalScale = baseScale * zoomLevel;
        const viewport = page.getViewport({ scale: finalScale, rotation: totalRotation });
        pageMetricsCache.set(pageNum, {
          pageViewport: viewport,
          pdfWidth: unscaledViewport.width,
          pdfHeight: unscaledViewport.height,
          userRotation: userRot,
        });
      }
    }

    for (let i = 0; i < editorObjects.length; i++) {
      const obj = editorObjects[i];
      if (deletedPages.has(obj.pageNum)) continue;

      const page = pageNumToDestPage.get(obj.pageNum);
      const pageMetrics = pageMetricsCache.get(obj.pageNum);

      if (!page || !pageMetrics) continue;

      await applyEditorObjectToPage(page, obj, pageMetrics, fonts, pdfDoc, embeddedImages);

      setProgress(
        progressBar,
        progressLabel,
        50 + Math.floor(((i + 1) / editorObjects.length) * 35),
        `Applying edit ${i + 1}/${editorObjects.length}...`
      );
    }

    setProgress(progressBar, progressLabel, 90, "Saving edited PDF...");
    const modifiedPdfBytes = await pdfDoc.save();

    setProgress(progressBar, progressLabel, 100, "Done!");
    return new Blob([modifiedPdfBytes], { type: "application/pdf" });
  } catch (err) {
    showToast("We couldn't create the edited PDF. Your original file has not been changed.", "error");
    if (progressArea) progressArea.style.display = "none";
    if (workspaceContainer) workspaceContainer.style.display = "flex";
    return null;
  }
}

export async function exportEditedPdf() {
  const blob = await generateEditedPdfBlob();
  if (!blob) return;

  const userFileName = filenameInput ? filenameInput.value : fileName;
  const safeName = sanitizeFilename(userFileName);

  setTimeout(() => {
    if (progressArea) progressArea.style.display = "none";
    if (resultsArea) resultsArea.classList.add("is-visible");

    if (currentDownloadUrl) {
      URL.revokeObjectURL(currentDownloadUrl);
    }
    currentDownloadUrl = URL.createObjectURL(blob);

    if (downloadFinalBtn) {
      downloadFinalBtn.onclick = () => {
        triggerDownload(currentDownloadUrl, safeName, true);
        currentDownloadUrl = null;
      };
    }
  }, 400);
}

if (exportBtn) {
  exportBtn.addEventListener("click", () => {
    if (currentEditorMode === "text") {
      exportEditedTextPdf();
    } else {
      exportEditedPdf();
    }
  });
}

let cachedFontBytesPromise = null;
export function getEditorFontBytes() {
  if (!cachedFontBytesPromise) {
    if (typeof window === "undefined" || !window.location || !window.location.href || typeof fetch !== "function") {
      return Promise.resolve(null);
    }
    try {
      const fontUrl = new URL("../../assets/fonts/Poppins-Regular.ttf", window.location.href).href;
      cachedFontBytesPromise = fetch(fontUrl)
        .then((res) => {
          if (!res.ok) throw new Error("Could not load font");
          return res.arrayBuffer();
        })
        .catch((err) => {
          cachedFontBytesPromise = null;
          console.warn("Failed to load Poppins font for export:", err);
          return null;
        });
    } catch (_) {
      return Promise.resolve(null);
    }
  }
  return cachedFontBytesPromise;
}

export async function exportEditedTextPdf() {
  const content = getDocumentTextFromPages() || (editorTextContent ? editorTextContent.value : originalExtractedText);
  if (!content || !content.trim()) {
    showToast("The document contains no text to export.", "error");
    return;
  }

  if (workspaceContainer) workspaceContainer.style.display = "none";
  if (progressArea) progressArea.style.display = "block";
  setProgress(progressBar, progressLabel, 20, "Generating new PDF document...");

  try {
    const generateFn = _generatePdfFromText;
    if (!generateFn) {
      throw new Error("generatePdfFromText function is not available.");
    }

    setProgress(progressBar, progressLabel, 60, "Formatting pages and line wraps...");
    let fontBytes = null;
    try {
      fontBytes = await getEditorFontBytes();
    } catch (_) {}

    const blob = await generateFn(content, {
      fontkit: typeof window !== "undefined" ? window.fontkit : null,
      fontBytes,
    });

    const userFileName = filenameInput ? filenameInput.value : fileName;
    const safeName = sanitizeFilename(userFileName);

    setProgress(progressBar, progressLabel, 100, "Done!");

    setTimeout(() => {
      if (progressArea) progressArea.style.display = "none";
      if (resultsArea) resultsArea.classList.add("is-visible");

      if (currentDownloadUrl) {
        URL.revokeObjectURL(currentDownloadUrl);
      }
      currentDownloadUrl = URL.createObjectURL(blob);

      if (downloadFinalBtn) {
        downloadFinalBtn.onclick = () => {
          triggerDownload(currentDownloadUrl, safeName, true);
          currentDownloadUrl = null;
        };
      }
    }, 400);
  } catch (err) {
    console.error("Export text PDF error:", err);
    showToast("We couldn't generate the PDF from edited text.", "error");
    if (progressArea) progressArea.style.display = "none";
    if (workspaceContainer) workspaceContainer.style.display = "flex";
  }
}

if (exportTextPdfBtn) exportTextPdfBtn.addEventListener("click", exportEditedTextPdf);

if (modeTabText) modeTabText.addEventListener("click", () => switchEditorMode("text"));
if (modeTabAnnotate) modeTabAnnotate.addEventListener("click", () => switchEditorMode("annotate"));

if (editorTextContent) {
  editorTextContent.addEventListener("input", updateTextEditorStats);
}

if (textResetFileBtn) {
  textResetFileBtn.addEventListener("click", resetEditor);
}

if (textResetContentBtn) {
  textResetContentBtn.addEventListener("click", () => {
    if (editorTextContent) {
      editorTextContent.value = originalExtractedText;
    }
    if (extractedDocumentData?.pages && extractedDocumentData.pages.length > 0) {
      renderTextDocumentPages(extractedDocumentData.pages);
    } else {
      renderTextDocumentPages(parsePagesFromText(originalExtractedText));
    }
    updateTextEditorStats();
    showToast("Document text restored to original extracted content.");
  });
}

if (textCopyBtn) {
  textCopyBtn.addEventListener("click", () => {
    const textToCopy = getDocumentTextFromPages() || (editorTextContent ? editorTextContent.value : originalExtractedText);
    if (textToCopy && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(textToCopy).then(() => {
        showToast("Full document text copied to clipboard!");
      }).catch(() => {
        showToast("Failed to copy text", "error");
      });
    }
  });
}

if (textPageJumpSelect) {
  textPageJumpSelect.addEventListener("change", (e) => {
    const targetPageNum = e.target.value;
    const targetSheet = document.getElementById(`text-page-${targetPageNum}`);
    if (targetSheet) {
      targetSheet.scrollIntoView({ behavior: "smooth", block: "start" });
      const targetBody = targetSheet.querySelector(".pdf-text-page-body");
      if (targetBody) targetBody.focus();
    }
  });
}

if (textPagesScrollArea && textPageJumpSelect) {
  let isScrollDebounce = null;
  textPagesScrollArea.addEventListener(
    "scroll",
    () => {
      if (isScrollDebounce) clearTimeout(isScrollDebounce);
      isScrollDebounce = setTimeout(() => {
        if (!textPagesScrollArea) return;
        const sheets = textPagesScrollArea.querySelectorAll(".pdf-text-page-sheet");
        if (!sheets || sheets.length === 0) return;
        const containerTop = textPagesScrollArea.getBoundingClientRect().top;
        let activeNum = "1";
        for (const sheet of sheets) {
          const rect = sheet.getBoundingClientRect();
          if (rect.top - containerTop <= 160) {
            activeNum = sheet.dataset.pageNum || "1";
          }
        }
        if (textPageJumpSelect.value !== activeNum) {
          textPageJumpSelect.value = activeNum;
        }
      }, 60);
    },
    { passive: true }
  );
}

export function checkShareSupport() {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      const testFile = new File(["test"], "test.pdf", { type: "application/pdf" });
      if (navigator.canShare({ files: [testFile] })) {
        return true;
      }
    } catch (_) {}
  }
  return false;
}

export async function shareEditedPdf() {
  const blob = await generateEditedPdfBlob();
  if (!blob) return;

  const userFileName = filenameInput ? filenameInput.value : fileName;
  const safeName = sanitizeFilename(userFileName);

  if (progressArea) progressArea.style.display = "none";
  if (workspaceContainer) workspaceContainer.style.display = "flex";

  try {
    const file = new File([blob], safeName, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: safeName,
      });
    } else {
      showToast("Sharing is not supported on this browser.", "error");
    }
  } catch (err) {
    if (err && err.name !== "AbortError") {
      showToast("Could not share file.", "error");
    }
  }
}

if (shareBtn) {
  if (!checkShareSupport()) {
    shareBtn.style.display = "none";
  } else {
    shareBtn.addEventListener("click", shareEditedPdf);
  }
}

// ── State Management & UI Wiring ────────────────────────────────────

export function setHistoryState(canUndo, canRedo) {
  if (undoBtn && undoBtn.setAttribute) {
    undoBtn.setAttribute("aria-disabled", canUndo ? "false" : "true");
  }
  if (redoBtn && redoBtn.setAttribute) {
    redoBtn.setAttribute("aria-disabled", canRedo ? "false" : "true");
  }
}

function updateUndoRedoUI() {
  setHistoryState(historyStack.length > 0, redoStack.length > 0);
}

export function saveState() {
  const textSnapshot = extractedDocumentData ? captureCurrentTextPagesSnapshot() : null;
  const state = {
    objects: editorObjects,
    rotations: Array.from(pageRotations.entries()),
    deleted: Array.from(deletedPages),
    pageOrder: [...pageOrder],
    textPages: textSnapshot,
  };
  historyStack.push(JSON.stringify(state));
  redoStack = [];
  updateUndoRedoUI();
}

function applyStateObject(state) {
  if (Array.isArray(state)) {
    editorObjects = state;
  } else if (state && typeof state === "object") {
    editorObjects = state.objects || [];
    pageRotations.clear();
    if (Array.isArray(state.rotations)) {
      state.rotations.forEach(([p, r]) => pageRotations.set(p, r));
    }
    deletedPages.clear();
    if (Array.isArray(state.deleted)) {
      state.deleted.forEach((p) => deletedPages.add(p));
    }
    if (Array.isArray(state.pageOrder)) {
      pageOrder = [...state.pageOrder];
    } else if (numPages > 0) {
      pageOrder = Array.from({ length: numPages }, (_, i) => i + 1);
    }
    if (state.textPages && extractedDocumentData) {
      extractedDocumentData.pages = state.textPages;
      renderTextDocumentPages(state.textPages);
      if (editorTextContent) {
        editorTextContent.value = getDocumentTextFromPages();
      }
      updateTextEditorStats();
    } else if (extractedDocumentData) {
      syncTextPagesWithActiveOrder();
    }
  }
  updateUndoRedoUI();
  if (pdfjsDocument) {
    renderAllPages();
  } else {
    renderAllObjects();
  }
}

if (undoBtn) {
  undoBtn.addEventListener("click", () => {
    if (undoBtn.getAttribute("aria-disabled") === "true") return;
    undoAction();
  });
}
if (redoBtn) {
  redoBtn.addEventListener("click", () => {
    if (redoBtn.getAttribute("aria-disabled") === "true") return;
    redoAction();
  });
}

export function undoAction() {
  if (historyStack.length === 0) return;
  const textSnapshot = extractedDocumentData ? captureCurrentTextPagesSnapshot() : null;
  const currentState = {
    objects: editorObjects,
    rotations: Array.from(pageRotations.entries()),
    deleted: Array.from(deletedPages),
    pageOrder: [...pageOrder],
    textPages: textSnapshot,
  };
  redoStack.push(JSON.stringify(currentState));
  const previousState = JSON.parse(historyStack.pop());
  applyStateObject(previousState);
}

export function redoAction() {
  if (redoStack.length === 0) return;
  const textSnapshot = extractedDocumentData ? captureCurrentTextPagesSnapshot() : null;
  const currentState = {
    objects: editorObjects,
    rotations: Array.from(pageRotations.entries()),
    deleted: Array.from(deletedPages),
    pageOrder: [...pageOrder],
    textPages: textSnapshot,
  };
  historyStack.push(JSON.stringify(currentState));
  const nextState = JSON.parse(redoStack.pop());
  applyStateObject(nextState);
}

window.addEventListener("keydown", (e) => {
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "TEXTAREA" ||
    e.target.isContentEditable
  ) {
    return;
  }

  if (e.key === "Escape") {
    if (selectedObjIds.size > 0) {
      deselectAllObjects();
      e.preventDefault();
    }
    return;
  }

  if (selectedObjIds.size > 0 && (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    const step = e.shiftKey ? 10 : 1;
    saveState();

    selectedObjIds.forEach((id) => {
      const obj = editorObjects.find((o) => o.id === id);
      if (obj) {
        const overlay = pageOverlayMap.get(obj.pageNum);
        const maxLeft = overlay ? Math.max(0, overlay.clientWidth - obj.width) : 2000;
        const maxTop = overlay ? Math.max(0, overlay.clientHeight - obj.height) : 2000;

        if (e.key === "ArrowUp") obj.y = Math.max(0, obj.y - step);
        if (e.key === "ArrowDown") obj.y = Math.min(maxTop, obj.y + step);
        if (e.key === "ArrowLeft") obj.x = Math.max(0, obj.x - step);
        if (e.key === "ArrowRight") obj.x = Math.min(maxLeft, obj.x + step);
      }
    });

    renderAllObjects();
    e.preventDefault();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    if (e.shiftKey) redoAction();
    else undoAction();
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    redoAction();
    e.preventDefault();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    if (selectedObjIds.size > 0) {
      deleteSelectedObjects();
      e.preventDefault();
    }
  }
});

export function deleteSelectedObjects() {
  if (selectedObjIds.size === 0) return;
  saveState();
  editorObjects = editorObjects.filter((o) => !selectedObjIds.has(o.id));
  deselectAllObjects();
  renderAllObjects();
}

function deleteObject(objId) {
  saveState();
  editorObjects = editorObjects.filter((o) => o.id !== objId);
  selectedObjIds.delete(objId);
  if (selectedObjId === objId) {
    selectedObjId = selectedObjIds.size > 0 ? Array.from(selectedObjIds)[selectedObjIds.size - 1] : null;
  }
  renderAllObjects();
  updatePropsBarVisibility();
}

if (deleteObjBtn) {
  deleteObjBtn.addEventListener("click", () => {
    if (selectedObjIds.size > 0) deleteSelectedObjects();
  });
}

export function resetEditor() {
  if (currentDownloadUrl) {
    URL.revokeObjectURL(currentDownloadUrl);
    currentDownloadUrl = null;
  }

  if (pdfjsDocument && typeof pdfjsDocument.destroy === "function") {
    try {
      pdfjsDocument.destroy();
    } catch (err) {
      console.warn("Error destroying PDF document:", err);
    }
  }
  pdfjsDocument = null;
  pdfBytesOriginal = null;
  numPages = 0;
  currentPageIndex = 1;
  pageRotations.clear();
  deletedPages.clear();
  pageOrder = [];
  pageOverlayMap.clear();
  pdfRgbCache.clear();
  editorObjects = [];
  historyStack = [];
  redoStack = [];
  if (sidebarEl) sidebarEl.style.display = "none";
  selectedObjId = null;
  activeTool = "select";
  syncToolTrayUI();
  if (filenameInput) {
    filenameInput.value = "document.pdf";
  }
  if (propBold) {
    propBold.classList.remove("active");
    if (propBold.setAttribute) propBold.setAttribute("aria-pressed", "false");
  }
  if (propItalic) {
    propItalic.classList.remove("active");
    if (propItalic.setAttribute) propItalic.setAttribute("aria-pressed", "false");
  }
  if (propTextBgTransparent) {
    propTextBgTransparent.classList.add("active");
    if (propTextBgTransparent.setAttribute) propTextBgTransparent.setAttribute("aria-pressed", "true");
  }
  zoomLevel = 1.0;
  if (zoomValLabel) zoomValLabel.textContent = "100%";

  extractedDocumentData = null;
  originalExtractedText = "";
  if (editorTextContent) editorTextContent.value = "";
  if (textPagesContainer) textPagesContainer.innerHTML = "";
  if (textEditorPageJumper) textEditorPageJumper.style.display = "none";
  if (textEditorNotice) textEditorNotice.style.display = "none";
  updateTextEditorStats();
  switchEditorMode("text");

  if (editorHeader) editorHeader.style.display = "block";
  if (dropZone) dropZone.style.display = "flex";
  if (workspaceContainer) workspaceContainer.style.display = "none";
  if (progressArea) progressArea.style.display = "none";
  if (resultsArea) resultsArea.classList.remove("is-visible");
  if (fileInput) fileInput.value = "";
}

if (resetBtn) resetBtn.addEventListener("click", resetEditor);

// Hydrate icons initially
hydrateIcons();
