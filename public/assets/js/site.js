(function () {
  "use strict";

  // Slide-in menu
  var toggle = document.querySelector(".menu-toggle");
  var menu = document.getElementById("site-menu");
  if (toggle && menu) {
    var closeBtn = menu.querySelector(".menu-close");
    var open = function () {
      menu.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      document.body.classList.add("menu-open");
      (menu.querySelector("a") || closeBtn).focus();
    };
    var close = function () {
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("menu-open");
      toggle.focus();
    };
    toggle.addEventListener("click", open);
    closeBtn.addEventListener("click", close);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) close(); });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== toggle) close();
    });
  }

  // Each enquiry goes to two places: Web3Forms (email) and HubSpot (contact record).
  // The sends are independent, so one failing never blocks the other.
  function postJson(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      keepalive: true // finish sending even if the visitor leaves the page
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || j.success === false) throw new Error(url + " returned " + r.status);
      });
    });
  }

  // HubSpot Forms API v3. The portal and form IDs are public by design and sit on the <form> tag.
  // Until a form ID is set, only Web3Forms is used.
  function postToHubSpot(form, contact, company) {
    var portal = form.getAttribute("data-hubspot-portal");
    var formId = form.getAttribute("data-hubspot-form");
    if (!portal || !formId) return Promise.reject(new Error("HubSpot form ID not set"));

    // HubSpot object types: 0-1 is a contact, 0-2 is a company. Blank values are left out.
    function toFields(objectTypeId, values) {
      return Object.keys(values)
        .filter(function (name) { return values[name].trim(); })
        .map(function (name) { return { objectTypeId: objectTypeId, name: name, value: values[name].trim() }; });
    }

    return postJson("https://api.hsforms.com/submissions/v3/integration/submit/" + portal + "/" + formId, {
      fields: toFields("0-1", contact).concat(toFields("0-2", company)),
      context: { pageUri: location.origin + location.pathname, pageName: document.title }
    });
  }

  // Resolves as soon as one send succeeds; rejects only if every send fails.
  function anySucceeds(sends) {
    return new Promise(function (resolve, reject) {
      var left = sends.length;
      sends.forEach(function (send) {
        send.then(resolve, function (err) {
          console.warn("Form send failed:", err.message);
          if (--left === 0) reject(err);
        });
      });
    });
  }

  // Contact form: submit without leaving the page.
  // Without JavaScript the form still posts normally and Web3Forms shows its own confirmation page.
  var form = document.getElementById("contact-form");
  if (!form) return;

  var status = document.getElementById("form-status");
  var button = form.querySelector('button[type="submit"]');

  function show(msg, kind) {
    status.textContent = msg;
    status.className = "form-status" + (kind ? " " + kind : "");
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    if (!form.checkValidity()) {
      var bad = form.querySelector(":invalid");
      show("Please add your first name and a valid email address.", "err");
      if (bad) bad.focus();
      return;
    }
    if (form.botcheck && form.botcheck.checked) return; // honeypot tripped: silently drop

    var data = {};
    new FormData(form).forEach(function (v, k) { data[k] = v; });
    data.name = [data.first_name, data.last_name].filter(Boolean).join(" ");
    data.replyto = data.email;

    button.disabled = true;
    show("Sending…");

    anySucceeds([
      postJson(form.action, data),
      postToHubSpot(form, {
        firstname: data.first_name,
        lastname: data.last_name,
        company: data.company,
        email: data.email,
        message: data.message,
        source_site: "codesign.technology"
      }, {
        name: data.company // also names the company record, which HubSpot otherwise leaves blank
      })
    ])
      .then(function () {
        form.reset();
        show("Thanks, your message has been sent. We'll be in touch soon.", "ok");
      }, function () {
        show("Sorry, your message couldn't be sent. Please email hello@codesign.technology instead.", "err");
      })
      .then(function () { button.disabled = false; });
  });
})();
