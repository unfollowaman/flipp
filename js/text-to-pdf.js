import { showToast, registerPasteHandler } from "./drag-drop.js";

const rawTextEl = document.getElementById("text-pdf-raw-input");
const fileInputEl = document.getElementById("text-pdf-file-input");
const useFileBtnEl = document.getElementById("text-pdf-use-file-btn");
const fileInfoEl = document.getElementById("text-pdf-file-info");
const buildBtnEl = document.getElementById("text-pdf-build-btn");
const downloadBtnEl = document.getElementById("text-pdf-download-btn");
const resetBtnEl = document.getElementById("text-pdf-reset-btn");
const previewEl = document.getElementById("text-pdf-preview-area");
const resultsEl = document.getElementById("text-pdf-results");

let selectedTextFile = null;
let outputBlob = null;

const HAS_NON_WHITESPACE_REGEX = /\S/;

function normalizeText(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

function getSourceText() {
  return normalizeText(rawTextEl.value || "");
}

async function readTextFile(file) {
  const txt = await file.text();
  return normalizeText(txt);
}

function handleTextFile(file) {
  if (!file) return;

  const looksLikeText = /\.(txt|md|csv|log|json)$/i.test(file.name);
  if (!looksLikeText) {
    showToast(
      "Please choose a text file (.txt, .md, .csv, .log, .json).",
      "error",
    );
    if (fileInputEl) fileInputEl.value = "";
    return;
  }

  selectedTextFile = file;
  if (fileInfoEl) fileInfoEl.textContent = `Selected file: ${file.name}`;
  if (rawTextEl) rawTextEl.value = "";
  if (previewEl && previewEl.classList) previewEl.classList.add("is-visible");
  if (resultsEl && resultsEl.classList) resultsEl.classList.remove("is-visible");
}

useFileBtnEl.addEventListener("click", () => fileInputEl.click());

fileInputEl.addEventListener("change", () => {
  const file = fileInputEl.files?.[0];
  handleTextFile(file);
});

if (
  typeof registerPasteHandler === "function" &&
  typeof document !== "undefined" &&
  typeof document.addEventListener === "function"
) {
  registerPasteHandler(fileInputEl, (files) => {
    if (files && files.length) {
      handleTextFile(files[0]);
    }
  });
}

async function generatePdfFromText(content) {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) throw new Error("jsPDF is unavailable.");

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 56;
  const marginTop = 64;
  const marginBottom = 72;

  await document.fonts.load("12px Poppins");
  await document.fonts.ready;

  const canvas = document.createElement("canvas");
  const scale = 2; // high-res
  canvas.width = pageWidth * scale;
  canvas.height = pageHeight * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  const fontSize = 12;
  const lineHeight = fontSize * 1.5;
  const maxWidth = pageWidth - marginX * 2;

  const paragraphs = content.split("\n");
  let pageIndex = 0;

  function drawNewPage() {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    ctx.fillStyle = "#000000";
    ctx.font = `${fontSize}px Poppins`;
    ctx.textBaseline = "top";
  }

  let y = marginTop;

  function checkPageBreak() {
    if (y > pageHeight - marginBottom) {
      if (pageIndex > 0) doc.addPage();
      doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, pageWidth, pageHeight);
      pageIndex++;
      drawNewPage();
      y = marginTop;
    }
  }

  drawNewPage();

  for (const p of paragraphs) {
    if (!HAS_NON_WHITESPACE_REGEX.test(p)) {
      y += lineHeight;
      checkPageBreak();
      continue;
    }

    const words = p.split(" ");
    let line = "";

    for (let i = 0; i < words.length; i++) {
      const testLine = line + words[i] + " ";
      const metrics = ctx.measureText(testLine);

      if (metrics.width > maxWidth && i > 0) {
        ctx.fillText(line, marginX, y);
        line = words[i] + " ";
        y += lineHeight;
        checkPageBreak();
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, marginX, y);
    y += lineHeight;
    checkPageBreak();
  }

  // Add the last page
  if (pageIndex > 0) doc.addPage();
  doc.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, pageWidth, pageHeight);

  // Release canvas memory allocation
  canvas.width = 0;
  canvas.height = 0;

  const pageCount = doc.getNumberOfPages();
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.text(String(p), pageWidth / 2, pageHeight - 32, { align: "center" });
  }
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(12);

  return doc.output("blob");
}

buildBtnEl.addEventListener("click", async () => {
  try {
    let content = "";
    if (selectedTextFile) {
      content = await readTextFile(selectedTextFile);
    } else {
      content = getSourceText();
    }

    if (!content) {
      showToast("Add raw text or upload a text file first.", "error");
      return;
    }

    outputBlob = await generatePdfFromText(content);

    previewEl.classList.remove("is-visible");
    resultsEl.classList.add("is-visible");
    showToast("✓ Text formatted and converted to PDF!");
  } catch (err) {
    showToast("Could not build PDF from text.", "error");
  }
});

downloadBtnEl.addEventListener("click", () => {
  if (!outputBlob) return;
  const url = URL.createObjectURL(outputBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "text-document.pdf";
  a.click();
  URL.revokeObjectURL(url);
});

resetBtnEl.addEventListener("click", () => {
  rawTextEl.value = "";
  fileInputEl.value = "";
  selectedTextFile = null;
  outputBlob = null;
  fileInfoEl.textContent = "";
  previewEl.classList.remove("is-visible");
  resultsEl.classList.remove("is-visible");
});

rawTextEl.addEventListener("input", () => {
  if (selectedTextFile) {
    selectedTextFile = null;
    fileInputEl.value = "";
    fileInfoEl.textContent = "";
  }
  if (HAS_NON_WHITESPACE_REGEX.test(rawTextEl.value)) {
    previewEl.classList.add("is-visible");
    resultsEl.classList.remove("is-visible");
  }
});
