/* ==========================================================================
   Sign-in page for the dev dashboard.
   ========================================================================== */
(function () {
  "use strict";

  var form = document.getElementById("loginForm");
  if (!form) return;

  var status = document.getElementById("loginStatus");
  var button = document.getElementById("loginBtn");
  var label = button ? button.textContent : "Sign in";

  var setStatus = function (message, state) {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("is-ok", state === "ok");
    status.classList.toggle("is-error", state === "error");
  };

  // If a session is already open, go straight to the dashboard.
  fetch("/api/session", { credentials: "same-origin" })
    .then(function (response) {
      return response.ok ? response.json() : null;
    })
    .then(function (data) {
      if (data && data.signedIn) {
        window.location.replace("/dashboard");
      }
    })
    .catch(function () {
      /* No server reachable: the form will explain it on submit. */
    });

  form.addEventListener("submit", function (event) {
    event.preventDefault();

    var user = document.getElementById("username").value.trim();
    var password = document.getElementById("password").value;

    if (!user || !password) {
      setStatus("Fill in both fields.", "error");
      return;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "Checking…";
    }

    setStatus("Checking your details…", "");

    fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username: user, password: password })
    })
      .then(function (response) {
        return response.json().then(function (body) {
          return { ok: response.ok, body: body };
        });
      })
      .then(function (result) {
        if (result.ok && result.body && result.body.signedIn) {
          setStatus("Signed in. Opening the dashboard…", "ok");
          window.location.replace("/dashboard");
          return;
        }

        var message = (result.body && result.body.error) || "Sign in failed.";
        setStatus(message, "error");
        document.getElementById("password").value = "";
        document.getElementById("password").focus();
      })
      .catch(function () {
        setStatus(
          "Cannot reach the server. Start it with `npm start` and open this page from it.",
          "error"
        );
      })
      .then(function () {
        if (button) {
          button.disabled = false;
          button.textContent = label;
        }
      });
  });
})();
