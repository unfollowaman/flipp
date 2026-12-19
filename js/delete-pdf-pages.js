import {
  initDropZone,
  showToast,
  setProgress,
  setupDragReorder,
} from "./drag-drop.js";
import { PageDeleteUndoManager } from "./page-delete-undo.js";

let originalPdfFile = null;
let originalPdfBytes = null;
let pagesOrder = [];
let cleanedBlob = null;
let pdfDocument = null;
let undoManager = null;
let initialPageCount = 0;

const dropZoneEl = document.getElementById("delete-drop-zone");
const fileInputEl = document.getElementById("delete-file-input");
const progressArea = document.getElementById("delete-progress");
const progressBar = document.getElementById("delete-progress-bar");
const progressLabel = document.getElementById("delete-progress-label");
const previewArea = document.getElementById("delete-preview-area");
const previewGrid = document.getElementById("delete-preview-grid");
const countEl = document.getElementById("delete-file-count");
const deltaEl = document.getElementById("delete-delta-status");
const rangeInputEl = document.getElementById("delete-range-input");
const rangeBtnEl = document.getElementById("delete-range-btn");
const undoBtn = document.getElementById("delete-undo-btn");
const deleteBtn = document.getElementById("delete-btn");
const resultsArea = document.getElementById("delete-results");
const downloadBtn = document.getElementById("delete-download-btn");
const resetBtn = document.getElementById("delete-reset-btn");
const masterTitleEl = document.getElementById("delete-master-title");

if (previewGrid) {
  undoManager = new PageDeleteUndoManager({
    container: previewGrid,
    undoBtn: undoBtn,
    onUpdate: updatePagesOrder,
  });
}

function handleFiles(files) {
  if (!files || !files.length) return;
  const valid = files.filter(
    (f) =>
      f && (f.type === "application/pdf" || (f.name && f.name.toLowerCase().endsWith(".pdf"))),
  );
  if (!valid.length) return showToast("Please select a PDF file.", "error");

  if (originalPdfFile) {
    showToast("You can only process one PDF at a time. Resetting...", "error");
  }

  originalPdfFile = valid[0];
  loadPdfAndRenderThumbnails();
}

async function loadPdfDocument() {
  if (pdfDocument && typeof pdfDocument.destroy === "function") {
    try {
      await pdfDocument.destroy();
    } catch (_) {
      // Ignore destruction errors
    }
    pdfDocument = null;
  }

  originalPdfBytes = await originalPdfFile.arrayBuffer();

  const pdfjs = window["pdfjs-dist/build/pdf"];
  if (!pdfjs) throw new Error("PDF.js not loaded.");

  pdfDocument = await pdfjs.getDocument({ data: originalPdfBytes.slice(0) })
    .promise;
  const numPages = pdfDocument.numPages;
  pagesOrder = Array.from({ length: numPages }, (_, i) => i);

  return numPages;
}

function createThumbnailCard(canvas, i) {
  const card = document.createElement("div");
  card.className = "img-thumb-card";
  card.draggable = true;
  card.dataset.idx = i - 1; // 0-based original index

  const num = document.createElement("div");
  num.className = "img-thumb-num";
  num.textContent = i;
  card.appendChild(num);

  card.appendChild(canvas);

  const lbl = document.createElement("div");
  lbl.className = "img-thumb-label";
  lbl.textContent = `Page ${i}`;
  card.appendChild(lbl);

  const rmBtn = document.createElement("button");
  rmBtn.type = "button";
  rmBtn.className = "img-thumb-remove";
  rmBtn.textContent = "✕";
  rmBtn.title = "Delete page";
  rmBtn.setAttribute("aria-label", `Delete page ${i}`);
  rmBtn.onclick = (e) => {
    e.stopPropagation();
    if (undoManager) {
      const currentCards = Array.from(previewGrid.querySelectorAll(".img-thumb-card"))
        .filter((c) => !c.classList.contains("is-deleting"));
      const currentIdx = currentCards.indexOf(card);
      const label = currentIdx !== -1 ? `Page ${currentIdx + 1}` : `Page ${i}`;
      undoManager.deletePage(card, label);
    } else {
      card.remove();
      updatePagesOrder();
    }
  };
  card.appendChild(rmBtn);

  setupDragReorder(card, updatePagesOrder);
  return card;
}

async function renderThumbnails(numPages) {
  if (undoManager) undoManager.reset();
  for (const canvas of previewGrid.querySelectorAll("canvas")) {
    canvas.width = 0;
    canvas.height = 0;
  }
  previewGrid.innerHTML = "";
  initialPageCount = numPages;
  countEl.textContent = `${numPages} page${numPages !== 1 ? "s" : ""}`;
  updateStatusAndActionLabel(numPages);

  const fragment = document.createDocumentFragment();
  const BATCH_SIZE = 5;

  for (let startIdx = 1; startIdx <= numPages; startIdx += BATCH_SIZE) {
    if (numPages > 20) {
      setProgress(
        progressBar,
        progressLabel,
        Math.round((startIdx / numPages) * 100),
        `Rendering pages ${startIdx}-${Math.min(startIdx + BATCH_SIZE - 1, numPages)} of ${numPages}...`,
      );
      await new Promise((r) => setTimeout(r, 0));
    }

    const batchPromises = [];
    for (let i = startIdx; i < startIdx + BATCH_SIZE && i <= numPages; i++) {
      batchPromises.push(
        (async () => {
          let page = null;
          try {
            page = await pdfDocument.getPage(i);
            const scale = 0.3;
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext("2d");
            await page.render({ canvasContext: ctx, viewport }).promise;

            return { canvas, i };
          } finally {
            if (page && typeof page.cleanup === "function") {
              page.cleanup();
            }
          }
        })(),
      );
    }

    const results = await Promise.all(batchPromises);

    for (const res of results) {
      const card = createThumbnailCard(res.canvas, res.i);
      fragment.appendChild(card);
    }
  }

  previewGrid.appendChild(fragment);
}

async function loadPdfAndRenderThumbnails() {
  dropZoneEl.style.display = "none";
  progressArea.style.display = "block";
  previewArea.classList.remove("is-visible");
  resultsArea.classList.remove("is-visible");

  setProgress(progressBar, progressLabel, 0, "Loading PDF...");

  try {
    const numPages = await loadPdfDocument();
    await renderThumbnails(numPages);

    progressArea.style.display = "none";
    previewArea.classList.add("is-visible");
  } catch (error) {
    showToast("Error loading PDF.", "error");
    resetDelete();
  }
}

function updateStatusAndActionLabel(remainingCount) {
  if (deltaEl) {
    if (initialPageCount > 0 && remainingCount < initialPageCount) {
      const removed = initialPageCount - remainingCount;
      deltaEl.textContent = `${removed} removed · ${remainingCount} of ${initialPageCount} kept`;
      deltaEl.classList.add("has-changes");
    } else {
      deltaEl.textContent = "";
      deltaEl.classList.remove("has-changes");
    }
  }
  if (deleteBtn) {
    deleteBtn.textContent = remainingCount > 0
      ? `Generate Cleaned PDF (${remainingCount})`
      : "Generate Cleaned PDF";
    deleteBtn.disabled = remainingCount === 0;
  }
}

function parsePageRanges(raw, totalPages) {
  const input = String(raw || "").trim();
  if (!input) return { error: "Enter page numbers or ranges (e.g. 2, 5-8)." };
  if (totalPages <= 0) return { error: "Load a PDF first." };

  const indices = new Set();
  const parts = input.split(",");

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes("-")) {
      const bounds = part.split("-").map((s) => s.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        return { error: `Invalid range "${part}". Use format like 5-8.` };
      }
      const start = parseInt(bounds[0], 10);
      const end = parseInt(bounds[1], 10);
      if (start < 1 || end < 1 || start > end || end > totalPages) {
        return { error: `Range "${part}" is out of bounds (1-${totalPages}).` };
      }
      for (let p = start; p <= end; p++) {
        indices.add(p - 1);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        return { error: `Invalid page number "${part}".` };
      }
      const pageNum = parseInt(part, 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return { error: `Page ${pageNum} is out of bounds (1-${totalPages}).` };
      }
      indices.add(pageNum - 1);
    }
  }

  if (indices.size === 0) {
    return { error: "Enter at least one valid page number." };
  }

  return { indices: Array.from(indices).sort((a, b) => a - b) };
}

function handleBulkRangeDelete() {
  if (!previewGrid || !rangeInputEl) return;
  const activeCards = Array.from(previewGrid.querySelectorAll(".img-thumb-card"))
    .filter((card) => !card.classList.contains("is-deleting"));

  const parsed = parsePageRanges(rangeInputEl.value, activeCards.length);
  if (parsed.error) {
    showToast(parsed.error, "error");
    return;
  }

  if (parsed.indices.length >= activeCards.length) {
    showToast("At least one page must remain in the PDF.", "error");
    return;
  }

  const cardsToRemove = parsed.indices.map((idx) => activeCards[idx]).filter(Boolean);
  if (undoManager && typeof undoManager.deletePagesBatch === "function") {
    undoManager.deletePagesBatch(cardsToRemove);
  } else {
    cardsToRemove.forEach((card) => {
      if (undoManager && typeof undoManager.deletePage === "function") {
        undoManager.deletePage(card);
      } else {
        card.remove();
      }
    });
    updatePagesOrder();
  }

  rangeInputEl.value = "";
  showToast(`Removed ${cardsToRemove.length} page${cardsToRemove.length !== 1 ? "s" : ""}.`);
}

if (rangeBtnEl && typeof rangeBtnEl.addEventListener === "function") {
  rangeBtnEl.addEventListener("click", handleBulkRangeDelete);
}
if (rangeInputEl && typeof rangeInputEl.addEventListener === "function") {
  rangeInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleBulkRangeDelete();
    }
  });
}

// ── Update Remaining Pages State ───────────────────────
function updatePagesOrder() {
  const allCards = Array.from(previewGrid.querySelectorAll(".img-thumb-card"))
    .filter((card) => !card.classList.contains("is-deleting"));
  pagesOrder = allCards.map((card) => parseInt(card.dataset.idx, 10));

  if (allCards.length === 0) {
    countEl.textContent = "0 pages (At least 1 page required)";
  } else {
    countEl.textContent = `${allCards.length} page${allCards.length !== 1 ? "s" : ""}`;
  }

  updateStatusAndActionLabel(allCards.length);

  // Update displayed page numbers and accessible labels
  allCards.forEach((card, index) => {
    const num = card.querySelector(".img-thumb-num");
    const lbl = card.querySelector(".img-thumb-label");
    const rmBtn = card.querySelector(".img-thumb-remove");
    if (num) num.textContent = index + 1;
    if (lbl) lbl.textContent = `Page ${index + 1}`;
    if (rmBtn) {
      rmBtn.setAttribute("aria-label", `Delete page ${index + 1}`);
    }
  });
}

// ── Export Cleaned PDF ────────────────────────────────
deleteBtn.addEventListener("click", async () => {
  if (undoManager && typeof undoManager.waitForPendingDeletions === "function") {
    await undoManager.waitForPendingDeletions();
  }

  if (!originalPdfBytes) return;

  if (!pagesOrder.length) {
    return showToast("At least one page must remain in the PDF.", "error");
  }

  const PDFLib = window.PDFLib;
  if (!PDFLib) return showToast("PDF library not ready yet.", "error");

  previewArea.classList.remove("is-visible");
  progressArea.style.display = "block";
  setProgress(progressBar, progressLabel, 0, "Generating cleaned PDF...");

  try {
    const outPdf = await PDFLib.PDFDocument.create();
    const srcPdf = await PDFLib.PDFDocument.load(originalPdfBytes, { ignoreEncryption: true });

    const copiedPages = await outPdf.copyPages(srcPdf, pagesOrder);
    copiedPages.forEach((page) => outPdf.addPage(page));

    const bytes = await outPdf.save();
    cleanedBlob = new Blob([bytes], { type: "application/pdf" });

    const originalName = originalPdfFile ? originalPdfFile.name : "document.pdf";
    const outputName =
      originalName.replace(/\.pdf$/i, "").replace(/[\/\\]/g, "_") +
      "-cleaned.pdf";

    if (masterTitleEl) masterTitleEl.textContent = outputName;
    if (downloadBtn) downloadBtn.textContent = `Download ${outputName}`;

    progressArea.style.display = "none";
    resultsArea.classList.add("is-visible");
    showToast("PDF pages deleted successfully!");
  } catch (err) {
    showToast("Failed to compile cleaned PDF.", "error");
    resetDelete();
  }
});

// ── Download ───────────────────────────────────────────
downloadBtn.addEventListener("click", () => {
  if (!cleanedBlob) return;

  const originalName = originalPdfFile ? originalPdfFile.name : "document.pdf";
  const newName =
    originalName.replace(/\.pdf$/i, "").replace(/[\/\\]/g, "_") +
    "-cleaned.pdf";

  const a = document.createElement("a");
  a.href = URL.createObjectURL(cleanedBlob);
  a.download = newName;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ── Reset ──────────────────────────────────────────────
resetBtn.addEventListener("click", resetDelete);

function resetDelete() {
  if (pdfDocument && typeof pdfDocument.destroy === "function") {
    try {
      pdfDocument.destroy();
    } catch (_) {
      // Ignore destruction errors
    }
  }

  originalPdfFile = null;
  originalPdfBytes = null;
  pagesOrder = [];
  cleanedBlob = null;
  pdfDocument = null;
  initialPageCount = 0;
  if (undoManager) undoManager.reset();

  dropZoneEl.style.display = "block";
  previewArea.classList.remove("is-visible");
  resultsArea.classList.remove("is-visible");
  progressArea.style.display = "none";
  for (const canvas of previewGrid.querySelectorAll("canvas")) {
    canvas.width = 0;
    canvas.height = 0;
  }
  previewGrid.innerHTML = "";
  countEl.textContent = "";
  if (deltaEl) {
    deltaEl.textContent = "";
    deltaEl.classList.remove("has-changes");
  }
  if (rangeInputEl) rangeInputEl.value = "";
  if (deleteBtn) {
    deleteBtn.textContent = "Generate Cleaned PDF";
    deleteBtn.disabled = false;
  }
  setProgress(progressBar, progressLabel, 0, "");
}

initDropZone(dropZoneEl, fileInputEl, handleFiles);
