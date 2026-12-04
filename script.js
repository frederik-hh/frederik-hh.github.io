/* ==========================================================================
   OpalOS — landing page behaviour
   Nav toggle, sticky header, scroll reveal, section spy, copy buttons, year.
   ========================================================================== */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  /* ---------- Sticky header ---------- */
  var header = document.querySelector(".site-header");

  if (header) {
    var updateHeader = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    };

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }

  /* ---------- Mobile nav toggle ---------- */
  var navToggle = document.getElementById("navToggle");
  var nav = document.getElementById("siteNav");

  if (navToggle && nav) {
    var closeNav = function () {
      navToggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("is-open");
    };

    navToggle.addEventListener("click", function () {
      var open = navToggle.getAttribute("aria-expanded") === "true";
      navToggle.setAttribute("aria-expanded", open ? "false" : "true");
      nav.classList.toggle("is-open", !open);
    });

    // Close after following an in-page link.
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        closeNav();
      }
    });

    // Escape closes the menu and returns focus to the toggle.
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        closeNav();
        navToggle.focus();
      }
    });

    // Clicking outside the open menu closes it.
    document.addEventListener("click", function (event) {
      if (!nav.classList.contains("is-open")) return;
      if (nav.contains(event.target) || navToggle.contains(event.target)) return;
      closeNav();
    });

    // Leaving the mobile breakpoint resets the menu.
    var desktop = window.matchMedia("(min-width: 860px)");
    var onBreakpointChange = function (event) {
      if (event.matches) closeNav();
    };

    if (desktop.addEventListener) {
      desktop.addEventListener("change", onBreakpointChange);
    } else if (desktop.addListener) {
      desktop.addListener(onBreakpointChange);
    }
  }

  /* ---------- Scroll reveal ---------- */
  var revealItems = Array.prototype.slice.call(document.querySelectorAll(".reveal"));

  if (revealItems.length) {
    if (!reduceMotion.matches && "IntersectionObserver" in window) {
      var revealObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;

            // Stagger siblings slightly for a softer entrance.
            var parent = entry.target.parentElement;
            var index = 0;
            if (parent) {
              var siblings = Array.prototype.filter.call(parent.children, function (child) {
                return child.classList.contains("reveal");
              });
              index = siblings.indexOf(entry.target);
            }

            entry.target.style.transitionDelay = Math.min(Math.max(index, 0), 5) * 70 + "ms";
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -10% 0px", threshold: 0.08 }
      );

      revealItems.forEach(function (item) {
        revealObserver.observe(item);
      });

      // Anything already in view on load shows immediately.
      revealItems.forEach(function (item) {
        var rect = item.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.92) {
          item.classList.add("is-visible");
          revealObserver.unobserve(item);
        }
      });
    } else {
      revealItems.forEach(function (item) {
        item.classList.add("is-visible");
      });
    }
  }

  /* ---------- Section spy ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.site-nav a[href^="#"]'));

  if (navLinks.length && "IntersectionObserver" in window) {
    var linkFor = {};
    var targets = [];

    navLinks.forEach(function (link) {
      var id = link.getAttribute("href").slice(1);
      var section = document.getElementById(id);
      if (!section) return;
      linkFor[id] = link;
      targets.push(section);
    });

    var setActive = function (id) {
      navLinks.forEach(function (link) {
        link.classList.toggle("is-active", link === linkFor[id]);
      });
    };

    if (targets.length) {
      var spyObserver = new IntersectionObserver(
        function (entries) {
          var best = null;

          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            if (!best || entry.intersectionRatio > best.intersectionRatio) {
              best = entry;
            }
          });

          if (best) {
            setActive(best.target.id);
          }
        },
        {
          rootMargin: "-42% 0px -50% 0px",
          threshold: [0, 0.15, 0.4, 0.75, 1]
        }
      );

      targets.forEach(function (section) {
        spyObserver.observe(section);
      });
    }
  }

  /* ---------- Copy buttons ---------- */
  var copyButtons = Array.prototype.slice.call(document.querySelectorAll(".copy-btn"));

  var fallbackCopy = function (text) {
    var field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "-1000px";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();

    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }

    document.body.removeChild(field);
    return ok;
  };

  copyButtons.forEach(function (button) {
    var original = button.textContent;

    button.addEventListener("click", function () {
      var value = button.getAttribute("data-copy");
      if (!value) return;

      var done = function () {
        button.textContent = "Copied";
        button.classList.add("is-copied");
        window.setTimeout(function () {
          button.textContent = original;
          button.classList.remove("is-copied");
        }, 1800);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(done, function () {
          if (fallbackCopy(value)) done();
        });
      } else if (fallbackCopy(value)) {
        done();
      }
    });
  });
})();
