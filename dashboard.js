/* ==========================================================================
   Dev dashboard: load the session, list the projects, save status and notes.
   ========================================================================== */
(function () {
  "use strict";

  var STATUSES = ["Live", "In development", "Planned", "Paused"];

  var list = document.getElementById("projectList");
  var statusEl = document.getElementById("dashStatus");
  var whoami = document.getElementById("whoami");
  var signOut = document.getElementById("signOut");

  var setStatus = function (message, state) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle("is-ok", state === "ok");
    statusEl.classList.toggle("is-error", state === "error");
  };

  var goToLogin = function () {
    window.location.replace("/login.html");
  };

  var request = function (url, options) {
    var settings = options || {};
    settings.credentials = "same-origin";
    return fetch(url, settings).then(function (response) {
      if (response.status === 401) {
        goToLogin();
        throw new Error("unauthorized");
      }
      return response.json().then(function (body) {
        return { ok: response.ok, body: body };
      });
    });
  };

  var buildCard = function (project) {
    var card = document.createElement("article");
    card.className = "dash-card";

    var head = document.createElement("div");
    head.className = "dash-card-head";

    var title = document.createElement("h2");
    title.textContent = project.name;
    head.appendChild(title);

    var pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = project.status;
    head.appendChild(pill);

    card.appendChild(head);

    var form = document.createElement("form");
    form.className = "dash-form";

    var statusId = "status-" + project.id;
    var statusField = document.createElement("div");
    statusField.className = "field";
    statusField.innerHTML =
      '<label for="' + statusId + '">Status</label>' +
      '<select id="' + statusId + '" name="status"></select>';

    var select = statusField.querySelector("select");
    STATUSES.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      if (name === project.status) option.selected = true;
      select.appendChild(option);
    });

    // Keep a stored status the list does not know about.
    if (STATUSES.indexOf(project.status) === -1) {
      var extra = document.createElement("option");
      extra.value = project.status;
      extra.textContent = project.status;
      extra.selected = true;
      select.appendChild(extra);
    }

    form.appendChild(statusField);

    var noteId = "note-" + project.id;
    var noteField = document.createElement("div");
    noteField.className = "field";
    noteField.innerHTML =
      '<label for="' + noteId + '">Note ' +
      '<span class="optional">internal</span></label>' +
      '<textarea id="' + noteId + '" name="note" rows="3" maxlength="2000"></textarea>';

    var textarea = noteField.querySelector("textarea");
    textarea.value = project.note || "";
    form.appendChild(noteField);

    var actions = document.createElement("div");
    actions.className = "dash-actions";

    var save = document.createElement("button");
    save.type = "submit";
    save.className = "btn btn-primary btn-sm";
    save.textContent = "Save";
    actions.appendChild(save);

    if (project.page) {
      var open = document.createElement("a");
      open.className = "btn btn-ghost btn-sm";
      open.href = project.page;
      open.textContent = "Open page";
      actions.appendChild(open);
    }

    form.appendChild(actions);
    card.appendChild(form);

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      save.disabled = true;
      save.textContent = "Saving…";

      request("/api/projects/" + encodeURIComponent(project.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: select.value, note: textarea.value })
      })
        .then(function (result) {
          if (!result.ok) {
            setStatus((result.body && result.body.error) || "Save failed.", "error");
            return;
          }

          project.status = result.body.project.status;
          project.note = result.body.project.note;
          pill.textContent = project.status;
          setStatus("Saved " + project.name + ".", "ok");
        })
        .catch(function (error) {
          if (error && error.message === "unauthorized") return;
          setStatus("Cannot reach the server.", "error");
        })
        .then(function () {
          save.disabled = false;
          save.textContent = "Save";
        });
    });

    return card;
  };

  var load = function () {
    request("/api/projects")
      .then(function (result) {
        if (!result.ok) {
          setStatus((result.body && result.body.error) || "Cannot load projects.", "error");
          return;
        }

        list.innerHTML = "";

        (result.body.projects || []).forEach(function (project) {
          list.appendChild(buildCard(project));
        });

        if (!list.children.length) {
          list.innerHTML = '<p class="dash-loading">No projects yet.</p>';
        }
      })
      .catch(function (error) {
        if (error && error.message === "unauthorized") return;
        setStatus("Cannot reach the server.", "error");
      });
  };

  request("/api/session")
    .then(function (result) {
      if (!result.body || !result.body.signedIn) {
        goToLogin();
        return;
      }

      if (whoami) {
        whoami.textContent = result.body.user;
      }

      load();
    })
    .catch(function () {
      /* On a static host there is no server: sign in is not possible. */
      setStatus(
        "The server is not running, so this dashboard has no data. Start it with `npm start`.",
        "error"
      );
    });

  if (signOut) {
    signOut.addEventListener("click", function () {
      signOut.disabled = true;
      fetch("/api/logout", { method: "POST", credentials: "same-origin" })
        .catch(function () {
          /* Leave anyway: the cookie is gone on the server side too. */
        })
        .then(function () {
          goToLogin();
        });
    });
  }
})();
