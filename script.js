/* ==========================================================================
   Site behaviour: mobile nav, header state, clock, scroll reveal, mail form.
   ========================================================================== */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (!reduceMotion.matches) {
    document.documentElement.classList.add("js-reveal");
  }

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  /* ---------- Local time ---------- */
  var clock = document.getElementById("clock");

  if (clock) {
    var tick = function () {
      var now = new Date();
      var hh = String(now.getHours()).padStart(2, "0");
      var mm = String(now.getMinutes()).padStart(2, "0");
      clock.textContent = hh + ":" + mm;
    };

    tick();
    setInterval(tick, 30000);
  }

  /* ---------- Header on scroll ---------- */
  var header = document.querySelector(".site-header");

  if (header) {
    var updateHeader = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    };

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }

  /* ---------- Mobile nav ---------- */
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

    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) closeNav();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        closeNav();
        navToggle.focus();
      }
    });
  }

  /* ---------- Scroll reveal ---------- */
  var revealItems = Array.prototype.slice.call(document.querySelectorAll(".reveal"));

  if (revealItems.length) {
    if (!reduceMotion.matches && "IntersectionObserver" in window) {
      var revealObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.06 }
      );

      revealItems.forEach(function (item) {
        revealObserver.observe(item);
      });

      revealItems.forEach(function (item) {
        if (item.getBoundingClientRect().top < window.innerHeight * 0.95) {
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

  /* ---------- Contact form: open the mail app ---------- */
  var form = document.getElementById("contactForm");

  if (form) {
    var status = document.getElementById("contactStatus");

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var name = document.getElementById("cf-name").value.trim();
      var email = document.getElementById("cf-email").value.trim();
      var message = document.getElementById("cf-message").value.trim();

      if (!name || !email || !message) {
        if (status) {
          status.textContent = "Add your name, your email and a message first.";
          status.classList.add("is-error");
          status.classList.remove("is-ok");
        }
        return;
      }

      var subject = "Message from " + name;
      var body = message + "\n\n" + name + "\n" + email;
      window.location.href =
        "mailto:frederik.opal@protonmail.com?subject=" +
        encodeURIComponent(subject) +
        "&body=" +
        encodeURIComponent(body);

      if (status) {
        status.textContent = "Opening your mail app with the message ready.";
        status.classList.add("is-ok");
        status.classList.remove("is-error");
      }
    });
  }
})();
