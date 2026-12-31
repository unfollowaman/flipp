(function () {
  'use strict';
  window.__cardRevealLoaded = true;

  var root = document.documentElement;
  var cards = Array.prototype.slice.call(document.querySelectorAll('.tool-card, .blog-card'));
  if (!cards.length) return;

  var ANIMATED = '.tool-card-icon-wrapper, .tool-card-badge, .tool-card-title, .tool-card-desc, .tool-card-arrow, .blog-card-icon, .blog-card-badge, .blog-card-title, .blog-card-desc, .blog-card-arrow';

  function showInstantly(card) {
    card.classList.add('is-visible', 'is-settled');
  }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || !('IntersectionObserver' in window) || !root.classList.contains('card-reveal-ready')) {
    cards.forEach(showInstantly);
    return;
  }

  function watchSettle(card) {
    var animatedElements = Array.prototype.slice.call(card.querySelectorAll(ANIMATED)).filter(function (el) {
      return getComputedStyle(el).display !== 'none';
    });
    var expected = 1 + animatedElements.length;
    var finished = 0;
    var done = false;
    function settle() {
      if (done) return;
      done = true;
      card.removeEventListener('animationend', onEnd);
      card.classList.add('is-settled');
    }
    function onEnd(e) {
      if (e.animationName !== 'card-unfold' && e.animationName !== 'card-el-unfold') return;
      finished++;
      if (finished >= expected) {
        settle();
      }
    }
    card.addEventListener('animationend', onEnd);
    setTimeout(settle, 750);
  }

  var viewportCutoff = (window.innerHeight || document.documentElement.clientHeight || 900) * 0.98;
  var belowFoldCards = [];

  cards.forEach(function (card) {
    var rect = card.getBoundingClientRect();
    if (rect.top < viewportCutoff) {
      showInstantly(card);
    } else {
      belowFoldCards.push(card);
    }
  });

  if (!belowFoldCards.length) return;

  var observer = new IntersectionObserver(function (entries) {
    var visible = entries
      .filter(function (en) { return en.isIntersecting; })
      .sort(function (a, b) {
        return (a.boundingClientRect.top - b.boundingClientRect.top) ||
               (a.boundingClientRect.left - b.boundingClientRect.left);
      });
    visible.forEach(function (en, i) {
      var card = en.target;
      card.style.setProperty('--card-delay', (Math.min(i, 3) * 45) + 'ms');
      watchSettle(card);
      card.classList.add('is-visible');
      observer.unobserve(card);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });

  belowFoldCards.forEach(function (card) { observer.observe(card); });
})();

