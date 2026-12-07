// Main entry point for site JavaScript
// Uses ES modules for tree-shaking with esbuild

import Pjax from 'pjax';
import { boot as vizBoot } from './viz/core.js';

function init() {
  // Initialize PJAX for smooth page transitions
  // CSS is purged per-page, so the inline style must be swapped along with the body.
  var pjaxSelectors = ["style#inline-css", "body"];
  var pjax = new Pjax({
    selectors: pjaxSelectors,
    cacheBust: false,
  });
  var nativeDoRequest = pjax.doRequest.bind(pjax);
  // Browser-level <link rel="prefetch"> still forces a PJAX XHR on click.
  // Store PJAX-compatible responses so clicks can reuse the prefetched HTML directly.
  var prefetchedPages = new Map();

  // Fallback to full navigation on PJAX errors (e.g., 404 responses).
  document.addEventListener("pjax:error", function (event) {
    var href = event && event.triggerElement && event.triggerElement.href;
    if (href) {
      window.location = href;
    }
  });

  function normalizePrefetchUrl(uri) {
    var url = new URL(uri, window.location.href);
    url.hash = '';
    return url.href;
  }

  function pjaxHeaders() {
    return {
      'X-Requested-With': 'XMLHttpRequest',
      'X-PJAX': 'true',
      'X-PJAX-Selectors': JSON.stringify(pjaxSelectors),
    };
  }

  function prefetchPage(uri) {
    var url = normalizePrefetchUrl(uri);
    if (prefetchedPages.has(url)) {
      return prefetchedPages.get(url);
    }

    var promise = fetch(url, {
      credentials: 'same-origin',
      headers: pjaxHeaders(),
      priority: 'low',
    }).then(function (response) {
      if (!response.ok) {
        throw new Error('Prefetch failed for ' + url);
      }

      return response.text().then(function (html) {
        return {
          html: html,
          responseURL: response.url,
          headers: response.headers,
        };
      });
    }).catch(function (error) {
      prefetchedPages.delete(url);
      throw error;
    });

    prefetchedPages.set(url, promise);
    return promise;
  }

  function shouldPrefetchLink(link) {
    if (!link.href || link.protocol !== window.location.protocol || link.host !== window.location.host) {
      return false;
    }

    if (link.download || (link.target && link.target !== '_self')) {
      return false;
    }

    var url = new URL(link.href);
    return url.pathname !== window.location.pathname || url.search !== window.location.search;
  }

  function requestIdle(callback) {
    if (window.requestIdleCallback) {
      return window.requestIdleCallback(callback, { timeout: 2000 });
    }

    return window.setTimeout(callback, 1);
  }

  function cancelIdle(id) {
    if (window.cancelIdleCallback) {
      window.cancelIdleCallback(id);
    } else {
      window.clearTimeout(id);
    }
  }

  function afterNextPaint(callback) {
    var cancelled = false;
    var firstFrame = null;
    var secondFrame = null;
    var timeout = null;

    if (window.requestAnimationFrame) {
      firstFrame = requestAnimationFrame(function () {
        firstFrame = null;
        secondFrame = requestAnimationFrame(function () {
          secondFrame = null;
          if (!cancelled) {
            callback();
          }
        });
      });
    } else {
      timeout = setTimeout(function () {
        timeout = null;
        if (!cancelled) {
          callback();
        }
      }, 0);
    }

    return function () {
      cancelled = true;
      if (firstFrame !== null) {
        cancelAnimationFrame(firstFrame);
      }
      if (secondFrame !== null) {
        cancelAnimationFrame(secondFrame);
      }
      if (timeout !== null) {
        clearTimeout(timeout);
      }
    };
  }

  var resetQuicklink = null;

  function initQuicklink() {
    if (resetQuicklink) {
      resetQuicklink();
    }

    if (
      !window.fetch ||
      !window.IntersectionObserver ||
      !("isIntersecting" in IntersectionObserverEntry.prototype)
    ) {
      resetQuicklink = function () {};
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) {
          return;
        }

        observer.unobserve(entry.target);
        prefetchPage(entry.target.href).catch(function () {});
      });
    });

    var idleId = requestIdle(function () {
      Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (link) {
        if (shouldPrefetchLink(link)) {
          observer.observe(link);
        }
      });
    });

    resetQuicklink = function () {
      cancelIdle(idleId);
      observer.disconnect();
    };
  }

  pjax.doRequest = function (location, options, callback) {
    var prefetchedPage = prefetchedPages.get(normalizePrefetchUrl(location));
    if (!prefetchedPage) {
      return nativeDoRequest(location, options, callback);
    }

    var aborted = false;
    var request = {
      readyState: 1,
      responseURL: null,
      status: 0,
      getResponseHeader: function () {
        return null;
      },
      abort: function () {
        aborted = true;
        request.readyState = 4;
        if (request.innerRequest) {
          request.innerRequest.abort();
        }
      },
    };

    function fallbackToNetwork() {
      if (!aborted) {
        request.innerRequest = nativeDoRequest(location, options, callback);
      }
    }

    prefetchedPage.then(function (page) {
      if (aborted) {
        return;
      }

      request.readyState = 4;
      request.responseURL = page.responseURL;
      request.status = 200;
      request.getResponseHeader = function (name) {
        return page.headers.get(name);
      };
      callback(page.html, request, location, options);
    }).catch(fallbackToNetwork);

    return request;
  };

  // Initialize quicklink-style prefetching
  initQuicklink();

  // Re-initialize prefetching after PJAX navigation
  document.addEventListener('pjax:complete', initQuicklink);

  // Signup popup functionality
  function signup() {
    var cookieRegex = /(?:(?:^|.*;\s*)nateberkopecShowSignup\s*=\s*([^;]*).*$)|^.*$/;

    setTimeout(function(){
      if (document.cookie.match(cookieRegex, "$1")[1] !== "true") {
        showSignup();
      }
    }, 60000);

    function showSignup(){
      var el = document.getElementById("innocuous");
      if (el) {
        el.style.display = "block";
      }
    }
  }

  signup();

  document.addEventListener('pjax:complete', function () {
    signup();
  });

  function viz() {
    var mobileLayout = matchMedia('(max-width: 768px), (max-width: 940px) and (orientation: landscape)');
    var reduced = matchMedia('(prefers-reduced-motion: reduce)');
    var canvas = null;
    var inst = null;
    var bootCancel = null;
    var bootToken = 0;
    var inView = true;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.target === canvas) {
          inView = entry.isIntersecting;
          update();
        }
      });
    });

    function placeHomeCta() {
      var content = document.querySelector('.home-content');
      var cta = document.querySelector('.home-page .contact-cta');
      if (!content || !cta) return;

      // Keep keyboard and screen-reader order aligned with the responsive layout.
      if (mobileLayout.matches && cta.nextElementSibling !== content) {
        content.before(cta);
      } else if (!mobileLayout.matches && content.nextElementSibling !== cta) {
        content.after(cta);
      }
    }

    function listenMedia(q, f) {
      if (q.addEventListener) {
        q.addEventListener('change', f);
      } else {
        q.addListener(f);
      }
    }

    function stopBoot() {
      bootToken += 1;
      if (bootCancel) {
        bootCancel();
        bootCancel = null;
      }
    }

    function unmount() {
      stopBoot();
      observer.disconnect();
      inView = true;
      if (inst) {
        inst.stop();
        inst = null;
      }
      if (canvas) {
        delete canvas.dataset.viz;
        canvas = null;
      }
    }

    function isCurrent(nextCanvas, token) {
      return token === bootToken && canvas === nextCanvas && document.contains(nextCanvas);
    }

    function update() {
      if (!inst) {
        return;
      }

      if (!canvas || !document.contains(canvas)) {
        unmount();
        return;
      }

      inst.resize();
      if (inView && document.visibilityState !== 'hidden') {
        inst.start(reduced.matches);
      } else {
        inst.stop();
      }
    }

    function mount() {
      var nextCanvas = document.getElementById('sslogocanvas');
      if (!nextCanvas || !window.vizLoad) {
        unmount();
        return;
      }

      if (inst && canvas === nextCanvas) {
        update();
        return;
      }

      if (canvas && canvas !== nextCanvas) {
        unmount();
      }

      if (nextCanvas.dataset.viz || bootCancel) {
        return;
      }

      canvas = nextCanvas;
      observer.observe(canvas);
      canvas.dataset.viz = '1';
      var token = bootToken;
      var moduleP = window.vizP || window.vizLoad(nextCanvas.dataset.vizName);
      window.vizP = null;

      bootCancel = afterNextPaint(function () {
        bootCancel = null;
        if (!isCurrent(nextCanvas, token)) {
          return;
        }

        vizBoot(nextCanvas, moduleP, function () {
          nextCanvas.style.opacity = 1;
        }, function () {
          return isCurrent(nextCanvas, token);
        }).then(function (engine) {
          if (!isCurrent(nextCanvas, token)) {
            if (engine) {
              engine.stop();
            }
            return;
          }

          if (!engine) {
            return;
          }

          inst = engine;
          update();
        }).catch(function () {});
      });
    }

    function sync() {
      placeHomeCta();
      if (inst) {
        update();
      } else {
        mount();
      }
    }

    listenMedia(reduced, sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('pagehide', unmount);
    document.addEventListener('pjax:send', unmount);
    document.addEventListener('pjax:complete', sync);
    sync();
  }

  viz();

  function initSidenotes() {
    var sidenotes = document.querySelectorAll('.post .sidenote');
    sidenotes.forEach(function (sn, idx) {
      if (sn.dataset.sidenoteBound || sn.querySelector('img')) {
        return;
      }
      sn.dataset.sidenoteBound = '1';

      var numEl = sn.querySelector('.sidenote-number');
      var num = numEl ? numEl.textContent.trim() : '';
      var noteId = sn.id || ('sidenote-' + idx);
      sn.id = noteId;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidenote-toggle';
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', noteId);
      btn.setAttribute('aria-label', num ? ('Toggle sidenote ' + num) : 'Toggle sidenote');
      btn.dataset.sidenoteNum = num;
      btn.textContent = num || 'Note +';

      sn.insertAdjacentElement('beforebegin', btn);
    });
  }

  initSidenotes();
  document.addEventListener('pjax:complete', initSidenotes);

  document.documentElement.addEventListener('click', function (event) {
    if (event.target.id === "innocuous-close") {
      document.getElementById("innocuous").style.display = "none";
      document.cookie = "nateberkopecShowSignup=true; expires=Fri, 31 Dec 9999 23:59:59 GMT;SameSite=Strict";
      return;
    }

    var toggle = event.target.closest && event.target.closest('.sidenote-toggle');
    if (toggle) {
      var targetId = toggle.getAttribute('aria-controls');
      var note = targetId && document.getElementById(targetId);
      if (note) {
        var open = note.classList.toggle('is-open');
        toggle.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!toggle.dataset.sidenoteNum) {
          toggle.textContent = open ? 'Note \u2212' : 'Note +';
        }
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
