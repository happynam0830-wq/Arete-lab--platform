/* ==========================================================================
   아레테 플랫폼 공통 스크립트
   - 설정 읽기, 미리보기 모드 판별, 토스트, 복사, 검증 유틸
   - 외부 라이브러리 없음. 이 파일 밖으로 나가는 요청은 제출(fetch) 때뿐입니다.
   ========================================================================== */
(function () {
  "use strict";

  var cfg = window.ARETE_CONFIG || {};
  var demo = cfg.DEMO_MODE === "on" || (cfg.DEMO_MODE !== "off" && !cfg.SCRIPT_URL);

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function toast(message, isError) {
    var el = document.getElementById("areteToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "areteToast";
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.toggle("toast-error", !!isError);
    el.classList.add("on");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("on"); }, 2600);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function flashButton(btn, label) {
    if (!btn) return;
    var original = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", original);
    btn.setAttribute("data-copied", "true");
    btn.textContent = label;
    setTimeout(function () {
      btn.removeAttribute("data-copied");
      btn.textContent = original;
    }, 1800);
  }

  function digits(v) { return String(v || "").replace(/[^0-9]/g, ""); }

  function isPhone(v) {
    var s = String(v || "").trim();
    if (!s) return false;
    if (!/^\+?[0-9][0-9\s\-().]{6,19}$/.test(s)) return false;
    var d = digits(s);
    return d.length >= 9 && d.length <= 12;
  }

  function isEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(String(v || "").trim());
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function nowKST() {
    try {
      return new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false
      }).format(new Date());
    } catch (e) {
      return new Date().toLocaleString("ko-KR");
    }
  }

  function fmtDateKR(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
    var parts = iso.split("-").map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    var days = ["일", "월", "화", "수", "목", "금", "토"];
    return parts[0] + ". " + parts[1] + ". " + parts[2] + ".(" + days[d.getUTCDay()] + ")";
  }

  function hoursBetween(start, end) {
    if (!start || !end) return null;
    var s = start.split(":").map(Number), e = end.split(":").map(Number);
    var mins = (e[0] * 60 + e[1]) - (s[0] * 60 + s[1]);
    if (isNaN(mins) || mins <= 0) return null;
    return Math.round((mins / 60) * 10) / 10;
  }

  function parsePageId(input) {
    var s = String(input || "").trim();
    if (!s) return "";
    var m = s.match(/([0-9a-fA-F]{32})/);
    if (m) {
      var h = m[1].toLowerCase();
      return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
    }
    if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(s)) {
      return s.toLowerCase();
    }
    return "";
  }

  function post(payload) {
    var url = cfg.SCRIPT_URL;
    if (!url) return Promise.reject(new Error("SCRIPT_URL이 설정되지 않았습니다."));
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 25000);
    return fetch(url, {
      method: "POST",
      // text/plain 으로 보내야 CORS 사전 요청(preflight) 없이 Apps Script가 받습니다.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
      signal: controller.signal
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); }
        catch (e) { throw new Error("서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요."); }
        if (!data || data.ok !== true) {
          throw new Error((data && data.message) || "전송에 실패했습니다.");
        }
        return data;
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === "AbortError") throw new Error("응답이 늦어 전송을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      if (err && (err.name === "TypeError" || /failed to fetch|networkerror|load failed/i.test(err.message || ""))) {
        throw new Error("네트워크 연결을 확인해 주세요. 인터넷 상태나 배포 설정을 확인한 뒤 다시 시도해 주세요.");
      }
      if (err && err.message) throw err;
      throw new Error("네트워크 연결을 확인해 주세요.");
    });
  }

  /* 읽기 전용 GET 요청 (Apps Script doGet 의 confirmInfo·confirmList 전용).
     실패하면 reject — 부르는 쪽에서 fallback 처리합니다. */
  function getJson(url, timeoutMs) {
    if (!url) return Promise.reject(new Error("주소가 비어 있습니다."));
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs || 8000);
    return fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: controller.signal
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (text) {
        try { return JSON.parse(text); }
        catch (e) { throw new Error("서버 응답을 읽지 못했습니다."); }
      });
    }).catch(function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function setError(input, message) {
    if (!input) return;
    var target = document.getElementById(input.id + "Err");
    input.setAttribute("aria-invalid", "true");
    if (target) {
      target.textContent = message;
      target.classList.add("on");
      input.setAttribute("aria-describedby", target.id);
    }
  }

  function clearError(input) {
    if (!input) return;
    var target = document.getElementById(input.id + "Err");
    input.removeAttribute("aria-invalid");
    if (target) {
      target.textContent = "";
      target.classList.remove("on");
      input.removeAttribute("aria-describedby");
    }
  }

  function focusFirstInvalid(form) {
    var bad = form.querySelector('[aria-invalid="true"]');
    if (bad) {
      bad.scrollIntoView({ behavior: "smooth", block: "center" });
      try { bad.focus({ preventScroll: true }); } catch (e) { bad.focus(); }
    }
  }

  window.ARETE = {
    config: cfg,
    isDemo: function () { return demo; },
    $: $, $$: $$, toast: toast, copyText: copyText, flashButton: flashButton,
    digits: digits, isPhone: isPhone, isEmail: isEmail, todayISO: todayISO, nowKST: nowKST,
    fmtDateKR: fmtDateKR, hoursBetween: hoursBetween, parsePageId: parsePageId, post: post, getJson: getJson,
    setError: setError, clearError: clearError, focusFirstInvalid: focusFirstInvalid
  };
})();
