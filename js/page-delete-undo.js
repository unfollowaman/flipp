/**
 * Premium Page Deletion Animation and Undo History Manager
 * Flipp Privacy-First PDF Toolkit
 */

function isReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Creates an ARIA live region for screen reader announcements if one doesn't exist.
 */
function getOrCreateLiveRegion() {
  if (typeof document === "undefined") return null;
  let liveRegion = document.getElementById("flipp-live-region");
  if (!liveRegion) {
    liveRegion = document.createElement("div");
    liveRegion.id = "flipp-live-region";
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    liveRegion.style.cssText =
      "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0,0,0,0); border: 0;";
    document.body.appendChild(liveRegion);
  }
  return liveRegion;
}

function announce(message) {
  const liveRegion = getOrCreateLiveRegion();
  if (liveRegion) {
    liveRegion.textContent = "";
    // Brief timeout to ensure screen reader registers the change
    setTimeout(() => {
      liveRegion.textContent = message;
    }, 50);
  }
}

const DISINTEGRATION_COLORS = [
  "#ff70a6", // pink
  "#70d6ff", // sky-blue
  "#ff9770", // orange
  "#ffd670", // yellow
  "#e9ff70", // lime
  "#3a86ff", // blue
  "#000000", // dark detail
  "#ffffff", // paper white
];

/**
 * Creates an overlay canvas positioned above card for particle animation.
 * @param {HTMLElement} card - Host card element.
 * @param {DOMRect} rect - Card bounding rect.
 * @returns {HTMLCanvasElement} Overlay canvas element.
 */
function createOverlayCanvas(card, rect) {
  const canvas = document.createElement("canvas");
  canvas.width = rect.width;
  canvas.height = rect.height;
  canvas.style.position = "absolute";
  canvas.style.left = `${card.offsetLeft}px`;
  canvas.style.top = `${card.offsetTop}px`;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "100";

  const parent = card.parentElement;
  if (parent) {
    parent.style.position = parent.style.position || "relative";
    parent.appendChild(canvas);
  }

  return canvas;
}

/**
 * Generates an array of initial particle properties for disintegration.
 * @param {number} width - Canvas width.
 * @param {number} height - Canvas height.
 * @param {number} [numParticles=45] - Total particles to generate.
 * @returns {Array<Object>} Particle objects.
 */
function generateParticles(width, height, numParticles = 45) {
  const particles = [];
  for (let i = 0; i < numParticles; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 4.5;
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.5, // slight upward float bias
      size: 2.5 + Math.random() * 4.5,
      color: DISINTEGRATION_COLORS[Math.floor(Math.random() * DISINTEGRATION_COLORS.length)],
      alpha: 1.0,
      decay: 0.02 + Math.random() * 0.03,
    });
  }
  return particles;
}

/**
 * Animates particles on context until completed or duration expires.
 * @param {HTMLCanvasElement} canvas - Particle canvas.
 * @param {CanvasRenderingContext2D} ctx - Canvas 2D context.
 * @param {Array<Object>} particles - Array of particle state objects.
 * @param {number} [duration=400] - Animation duration in ms.
 * @returns {Promise<void>} Resolves when particle animation finishes.
 */
function renderParticleDisintegration(canvas, ctx, particles, duration = 400) {
  const startTime = Date.now();

  return new Promise((resolve) => {
    function step() {
      const elapsed = Date.now() - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let activeParticles = 0;
      for (const p of particles) {
        if (p.alpha <= 0) continue;
        activeParticles++;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha = Math.max(0, p.alpha - p.decay);

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (elapsed < duration && activeParticles > 0) {
        requestAnimationFrame(step);
      } else {
        if (canvas.parentElement) {
          canvas.parentElement.removeChild(canvas);
        }
        resolve();
      }
    }
    requestAnimationFrame(step);
  });
}

/**
 * Run particle disintegration animation on a page card.
 * @param {HTMLElement} card - The thumbnail card DOM element.
 * @returns {Promise<void>} Resolves when animation completes and card can be removed.
 */
export async function animatePageDisintegration(card) {
  if (!card || !card.getBoundingClientRect) return;

  if (isReducedMotion()) {
    card.style.transition = "opacity 150ms ease, transform 150ms ease";
    card.style.opacity = "0";
    card.style.transform = "scale(0.9)";
    await new Promise((r) => setTimeout(r, 150));
    return;
  }

  const rect = card.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const canvas = createOverlayCanvas(card, rect);
  const ctx = canvas.getContext("2d");
  const particles = generateParticles(rect.width, rect.height);

  // Fade and scale down host card simultaneously
  card.style.transition = "transform 350ms ease, opacity 350ms ease, filter 350ms ease";
  card.style.transform = "scale(0.85) rotate(" + (Math.random() * 6 - 3) + "deg)";
  card.style.opacity = "0.2";
  card.style.filter = "blur(2px)";

  await renderParticleDisintegration(canvas, ctx, particles);
}

/**
 * Run restoration pop-in animation when a page card is undone.
 * @param {HTMLElement} card - The restored thumbnail card DOM element.
 */
export async function animatePageRestoration(card) {
  if (!card) return;

  if (isReducedMotion()) {
    card.style.transition = "none";
    card.style.opacity = "1";
    card.style.transform = "none";
    card.style.filter = "none";
    return;
  }

  card.style.transition = "none";
  card.style.transform = "scale(0.8)";
  card.style.opacity = "0";
  card.style.filter = "none";
  card.style.boxShadow = "0 0 0 4px var(--mint, #70d6ff)";

  // Force reflow
  void card.offsetWidth;

  card.style.transition = "transform 300ms cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 300ms ease, box-shadow 400ms ease";
  card.style.transform = "scale(1)";
  card.style.opacity = "1";

  setTimeout(() => {
    card.style.boxShadow = "";
  }, 450);
}

/**
 * Undo History Manager for Page Deletions
 */
export class PageDeleteUndoManager {
  /**
   * @param {Object} options
   * @param {HTMLElement} options.container - Grid element containing page cards.
   * @param {HTMLElement} options.undoBtn - Undo button element.
   * @param {Function} options.onUpdate - Callback executed after delete or undo to refresh state & page numbers.
   */
  constructor(options = {}) {
    this.container = options.container;
    this.undoBtn = options.undoBtn;
    this.onUpdate = options.onUpdate;
    this.history = [];
    this.hasEverDeleted = false;
    this.isProcessing = false;
    this.activeDeletions = new Set();
    this.pendingDeletionPromises = new Set();

    if (this.undoBtn) {
      this.undoBtn.addEventListener("click", () => this.undo());
      this.updateUndoBtnUI();
    }
  }

  /**
   * Waits for all in-flight page deletions to finish animation and DOM removal.
   * @returns {Promise<void>}
   */
  async waitForPendingDeletions() {
    if (!this.pendingDeletionPromises || this.pendingDeletionPromises.size === 0) {
      return;
    }
    await Promise.all(Array.from(this.pendingDeletionPromises));
  }

  /**
   * Delete a page card with particle disintegration animation and record in undo history.
   * @param {HTMLElement} card - Target card element.
   * @param {string} [pageLabel] - Optional label (e.g. "Page 3") for screen reader announcements.
   */
  async deletePage(card, pageLabel = "") {
    if (!card || card.classList.contains("is-deleting")) return;

    card.classList.add("is-deleting");
    if (!this.activeDeletions) this.activeDeletions = new Set();
    if (!this.pendingDeletionPromises) this.pendingDeletionPromises = new Set();
    this.activeDeletions.add(card);

    const rmBtn = card.querySelector(".img-thumb-remove");
    if (rmBtn) rmBtn.disabled = true;

    // Snapshot position before removing
    const allCards = Array.from(this.container.querySelectorAll(".img-thumb-card"));
    const index = allCards.indexOf(card);
    const nextSibling = card.nextElementSibling;

    // Immediately trigger onUpdate so remaining page order and count update without waiting for animation
    this.updateUndoBtnUI();
    if (typeof this.onUpdate === "function") {
      this.onUpdate();
    }

    const deletionPromise = (async () => {
      try {
        // Run disintegration animation
        await animatePageDisintegration(card);
      } catch (_) {
        // Fallback in case animation fails
      } finally {
        // Remove from DOM
        card.remove();
        card.classList.remove("is-deleting");
        card.style.opacity = "";
        card.style.transform = "";
        card.style.filter = "";
        if (rmBtn) rmBtn.disabled = false;

        this.activeDeletions.delete(card);
        this.pendingDeletionPromises.delete(deletionPromise);

        // Record history item once fully removed from DOM
        this.history.push({
          card,
          nextSibling,
          index,
          pageLabel: pageLabel || `Page ${index + 1}`,
        });
        this.hasEverDeleted = true;

        // Update UI state and notify live region
        this.updateUndoBtnUI();
        if (typeof this.onUpdate === "function") {
          this.onUpdate();
        }
        announce(`${pageLabel || `Page ${index + 1}`} deleted.`);
      }
    })();

    this.pendingDeletionPromises.add(deletionPromise);
    await deletionPromise;
  }

  /**
   * Delete multiple page cards in one batch without spawning overlapping animations.
   * Each card is recorded in undo history in order so Undo restores them cleanly.
   * @param {HTMLElement[]} cards - Target card elements to remove.
   */
  deletePagesBatch(cards) {
    if (!Array.isArray(cards) || cards.length === 0) return;

    const validCards = cards.filter((c) => c && !c.classList.contains("is-deleting") && this.container.contains(c));
    if (validCards.length === 0) return;

    const allCards = Array.from(this.container.querySelectorAll(".img-thumb-card"));
    // Sort ascending by current DOM order so snapshots stay accurate
    const snapshots = validCards
      .map((card) => ({
        card,
        index: allCards.indexOf(card),
        nextSibling: card.nextElementSibling,
      }))
      .sort((a, b) => a.index - b.index);

    // Push in ascending order and remove from DOM in reverse so undo pops from last to first
    for (let i = 0; i < snapshots.length; i++) {
      const snap = snapshots[i];
      snap.card.remove();
      this.history.push({
        card: snap.card,
        nextSibling: snap.nextSibling,
        index: snap.index,
        pageLabel: `Page ${snap.index + 1}`,
      });
    }

    this.hasEverDeleted = true;
    this.updateUndoBtnUI();
    if (typeof this.onUpdate === "function") {
      this.onUpdate();
    }
    announce(`${snapshots.length} page${snapshots.length !== 1 ? "s" : ""} deleted.`);
  }

  /**
   * Undo the most recent page deletion.
   */
  async undo() {
    if (
      this.history.length === 0 ||
      this.isProcessing ||
      (this.activeDeletions && this.activeDeletions.size > 0)
    ) {
      return;
    }
    this.isProcessing = true;
    this.updateUndoBtnUI();

    const entry = this.history.pop();
    const { card, nextSibling, index, pageLabel } = entry;

    // Determine insertion position in container
    if (nextSibling && this.container.contains(nextSibling)) {
      this.container.insertBefore(card, nextSibling);
    } else {
      const currentCards = Array.from(this.container.querySelectorAll(".img-thumb-card"));
      if (index < currentCards.length) {
        this.container.insertBefore(card, currentCards[index]);
      } else {
        this.container.appendChild(card);
      }
    }

    try {
      // Run restoration animation
      await animatePageRestoration(card);
    } catch (_) {
      // Fallback in case animation fails
    } finally {
      this.isProcessing = false;
      this.updateUndoBtnUI();

      if (typeof this.onUpdate === "function") {
        this.onUpdate();
      }
      announce(`${pageLabel} restored.`);
    }
  }

  /**
   * Update the Undo button state (Hidden, Active, or Faded/Disabled).
   */
  updateUndoBtnUI() {
    if (!this.undoBtn) return;

    const count = this.history.length;
    const isBusy = (this.activeDeletions && this.activeDeletions.size > 0) || this.isProcessing;

    if (!this.hasEverDeleted && count === 0) {
      // STATE A: Hidden
      this.undoBtn.style.display = "none";
      this.undoBtn.disabled = true;
      this.undoBtn.removeAttribute("aria-label");
    } else if (count > 0) {
      // STATE B: Active (or temporarily disabled while busy)
      this.undoBtn.style.display = "inline-flex";
      this.undoBtn.disabled = isBusy;
      this.undoBtn.style.opacity = isBusy ? "0.6" : "1";
      this.undoBtn.style.pointerEvents = isBusy ? "none" : "auto";
      if (isBusy) {
        this.undoBtn.setAttribute("aria-disabled", "true");
      } else {
        this.undoBtn.removeAttribute("aria-disabled");
      }
      this.undoBtn.setAttribute("aria-label", `Undo page deletion (${count} available)`);
      this.undoBtn.textContent = "↩ Undo Delete ";
      const badge = document.createElement("span");
      badge.className = "undo-count-badge";
      badge.style.marginLeft = "4px";
      badge.style.opacity = "0.85";
      badge.textContent = `(${count})`;
      this.undoBtn.appendChild(badge);
    } else {
      // STATE C: All deletions undone - visible but disabled/faded
      this.undoBtn.style.display = "inline-flex";
      this.undoBtn.disabled = true;
      this.undoBtn.style.opacity = "0.5";
      this.undoBtn.style.pointerEvents = "none";
      this.undoBtn.setAttribute("aria-disabled", "true");
      this.undoBtn.setAttribute("aria-label", "Undo delete (No deleted pages to restore)");
      this.undoBtn.textContent = "↩ Undo Delete";
    }
  }

  /**
   * Clear history (e.g., when resetting or uploading a new document).
   */
  reset() {
    for (const entry of this.history) {
      if (entry && entry.card) {
        const canvas = entry.card.querySelector("canvas");
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    }
    this.history = [];
    this.hasEverDeleted = false;
    this.isProcessing = false;
    if (this.activeDeletions) this.activeDeletions.clear();
    if (this.pendingDeletionPromises) this.pendingDeletionPromises.clear();
    this.updateUndoBtnUI();
  }
}
