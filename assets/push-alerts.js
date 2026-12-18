/* OSINT Briefings — push alerts (OneSignal Web SDK v16) */
(function () {
  "use strict";
  var APP_ID = "9f7b8030-8e31-4fef-be68-c48a400cd5e3";
  var OS = null;
  var ready = false;
  var busy = false;

  var MSG_IOS = "On iPhone: tap Share \u2192 Add to Home Screen, open OSINT Briefings from your Home Screen, then tap Enable Alerts.";
  var MSG_BLOCKED = "Notifications are blocked for OSINT Briefings. Allow notifications in your browser or device Settings, then tap Enable Alerts again.";
  var MSG_UNSUPPORTED = "This browser does not support push alerts. You can still subscribe to the RSS feed to get new reports.";
  var MSG_OFF = "Alerts are turned off on this device.";
  var MSG_ON = "Alerts are on. You will be notified when a new OSINT Situation Report is posted.";
  var MSG_FAIL = "Alerts could not be turned on right now. Please try again in a moment.";

  function buttons() { return Array.prototype.slice.call(document.querySelectorAll("[data-push-alerts]")); }
  function notes() { return Array.prototype.slice.call(document.querySelectorAll("[data-push-note]")); }

  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function pushSupported() {
    return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  }
  function permission() {
    try { return "Notification" in window ? Notification.permission : "unsupported"; } catch (e) { return "unsupported"; }
  }
  function optedIn() {
    try { return !!(OS && OS.User && OS.User.PushSubscription && OS.User.PushSubscription.optedIn); } catch (e) { return false; }
  }

  function track(path, title) {
    try {
      if (window.goatcounter && typeof window.goatcounter.count === "function") {
        window.goatcounter.count({ path: path, title: title, event: true });
      }
    } catch (e) {}
  }

  var noteTimer = null;
  function showNote(msg, kind) {
    notes().forEach(function (n) {
      n.textContent = msg;
      n.hidden = false;
      n.classList.toggle("is-ok", kind === "ok");
    });
    clearTimeout(noteTimer);
    if (kind === "ok") noteTimer = setTimeout(function () { notes().forEach(function (n) { n.hidden = true; }); }, 6000);
  }

  function render() {
    var on = optedIn();
    buttons().forEach(function (b) {
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      var label = b.querySelector("[data-push-label]");
      var text = on ? "Alerts On" : "Enable Alerts";
      if (label) label.textContent = text; else if (!b.querySelector("svg")) b.textContent = text;
      b.setAttribute("aria-label", on ? "Alerts On. Tap to turn alerts off." : "Enable Alerts");
      b.setAttribute("title", on ? "Alerts On — tap to turn off" : "Enable Alerts");
    });
  }

  function initOneSignal(OneSignal) {
    OS = OneSignal;
    return OneSignal.init({
      appId: APP_ID,
      serviceWorkerPath: "security-briefings/OneSignalSDKWorker.js",
      serviceWorkerParam: { scope: "/security-briefings/" },
      notifyButton: { enable: false },
      serviceWorkerOverrideForTypical: true,
      autoResubscribe: true
    }).then(function () {
      ready = true;
      render();
      try {
        OneSignal.User.PushSubscription.addEventListener("change", render);
        OneSignal.Notifications.addEventListener("permissionChange", render);
      } catch (e) {}
    }).catch(function (e) {
      ready = false;
      try { console.warn("Push alerts unavailable:", e && e.message ? e.message : e); } catch (x) {}
    });
  }

  function waitForReady(ms) {
    return new Promise(function (resolve) {
      var start = Date.now();
      (function poll() {
        if (ready) return resolve(true);
        if (Date.now() - start > ms) return resolve(false);
        setTimeout(poll, 150);
      })();
    });
  }

  function enable() {
    return waitForReady(8000).then(function (ok) {
      if (!ok) { showNote(MSG_FAIL); return; }
      return Promise.resolve(OS.Notifications.requestPermission()).then(function () {
        if (permission() === "denied") { showNote(MSG_BLOCKED); return; }
        return Promise.resolve(OS.User.PushSubscription.optIn()).then(function () {
          render();
          if (optedIn()) showNote(MSG_ON, "ok");
          else if (permission() === "denied") showNote(MSG_BLOCKED);
          else showNote(MSG_FAIL);
        });
      });
    }).catch(function () { showNote(MSG_FAIL); });
  }

  function disable() {
    return waitForReady(8000).then(function (ok) {
      if (!ok) { showNote(MSG_FAIL); return; }
      return Promise.resolve(OS.User.PushSubscription.optOut()).then(function () {
        render();
        showNote(MSG_OFF, "ok");
      });
    }).catch(function () { showNote(MSG_FAIL); });
  }

  function onClick(ev) {
    var b = ev.currentTarget;
    track("alerts/enable-push", "Enable Push Alerts");
    if (busy) return;
    if (optedIn()) {
      busy = true;
      disable().then(function () { busy = false; }, function () { busy = false; });
      return;
    }
    if (isIOS() && !isStandalone()) { showNote(MSG_IOS); return; }
    if (!pushSupported()) {
      showNote(isIOS() ? MSG_IOS : MSG_UNSUPPORTED);
      return;
    }
    if (permission() === "denied") { showNote(MSG_BLOCKED); return; }
    busy = true;
    b.classList.add("is-busy");
    enable().then(function () { busy = false; b.classList.remove("is-busy"); render(); },
                  function () { busy = false; b.classList.remove("is-busy"); });
  }

  function bind() {
    buttons().forEach(function (b) { b.addEventListener("click", onClick); });
    render();
  }

  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(initOneSignal);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
