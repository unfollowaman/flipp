(function () {
  'use strict';

  function initBlogReader() {
    var progressBar = document.getElementById('blog-reading-progress-fill');
    var article = document.querySelector('.blog-post-body');
    var outlineLinks = Array.prototype.slice.call(
      document.querySelectorAll('.blog-outline-link')
    );
    var mobileDetails = document.querySelector('.blog-outline-mobile');

    if (!article) return;

    var reducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Reading progress hairline (compositor-only transform: scaleX)
    if (progressBar) {
      var ticking = false;
      var updateProgress = function () {
        ticking = false;
        var rect = article.getBoundingClientRect();
        var viewportH = window.innerHeight || document.documentElement.clientHeight;
        var total = rect.height - viewportH * 0.55;
        var progress = total <= 0 ? 1 : (-rect.top + viewportH * 0.25) / total;
        if (progress < 0) progress = 0;
        if (progress > 1) progress = 1;
        progressBar.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
        if (progressBar.parentElement) {
          progressBar.parentElement.setAttribute(
            'aria-valuenow',
            String(Math.round(progress * 100))
          );
        }
      };

      var onScroll = function () {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(updateProgress);
        }
      };

      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
      updateProgress();
    }

    // 2. Active-heading scroll-spy for desktop & mobile "On this page" outlines
    var headings = Array.prototype.slice.call(
      article.querySelectorAll('h2[id]')
    );
    if (!headings.length || !outlineLinks.length) return;

    var setActiveId = function (id) {
      for (var i = 0; i < outlineLinks.length; i++) {
        var link = outlineLinks[i];
        var isMatch = link.getAttribute('href') === '#' + id;
        if (isMatch) {
          link.classList.add('is-active');
          link.setAttribute('aria-current', 'true');
        } else {
          link.classList.remove('is-active');
          link.removeAttribute('aria-current');
        }
      }
    };

    // Set initial active state
    setActiveId(headings[0].id);

    for (var j = 0; j < outlineLinks.length; j++) {
      outlineLinks[j].addEventListener('click', function (evt) {
        var href = this.getAttribute('href');
        if (!href || href.charAt(0) !== '#') return;
        var target = document.getElementById(href.slice(1));
        if (!target) return;
        evt.preventDefault();
        setActiveId(target.id);
        if (mobileDetails && mobileDetails.open) {
          mobileDetails.open = false;
        }
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start'
        });
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', href);
        }
      });
    }

    if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(
        function (entries) {
          for (var k = 0; k < entries.length; k++) {
            if (entries[k].isIntersecting) {
              setActiveId(entries[k].target.id);
              break;
            }
          }
        },
        {
          rootMargin: '-96px 0px -62% 0px',
          threshold: 0
        }
      );

      for (var h = 0; h < headings.length; h++) {
        observer.observe(headings[h]);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBlogReader);
  } else {
    initBlogReader();
  }
})();
