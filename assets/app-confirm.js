/* 교육담당자 사전 확인요청서 동작
   ★ 보안 원칙
     - 화면에 쓰는 값은 ① 링크 파라미터 ② 이 pageId 하나에 대해 서버가 골라 준
       공개 필드(org, course, date, time, place, manager, plan) 뿐입니다.
     - 서버(Apps Script action=confirmInfo)가 노션 '강의 운영 DB' 소속 여부를 확인하고
       공개 필드만 돌려줍니다. 강사료·연락처·메모·다른 강의는 내려오지 않습니다.
     - 서버가 아직 새 버전이 아니거나 실패하면 링크 파라미터 값 그대로 보여 줍니다(fallback).
     - 제출은 기존처럼 단방향(쓰기) POST 로 그 페이지 본문에만 기록됩니다. */
(function () {
  "use strict";
  var A = window.ARETE;
  var $ = A.$;

  var params = new URLSearchParams(window.location.search);

  function safeParam(key, max) {
    var v = params.get(key) || "";
    v = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
    return v.slice(0, max || 120);
  }

  /* 이미 발송된 링크의 오타 별칭 보정 (팜함농 → 팜한농) */
  function fixOrg(v) {
    var s = String(v == null ? "" : v).trim();
    if (s === "팜함농") s = "팜한농";
    return s;
  }

  /* 화면에 보여 줄 값 — 링크 파라미터로 먼저 채우고, 서버 응답이 오면 최신 값으로 바꿉니다. */
  var state = {
    course: safeParam("course", 120),
    org: fixOrg(safeParam("org", 80)),
    dateRaw: safeParam("date", 80),
    place: safeParam("place", 120),
    time: safeParam("time", 40),
    manager: safeParam("manager", 40),
    plan: safeParam("plan", 800)
  };
  var pageId = A.parsePageId(safeParam("pageId", 80));

  var root = $("#confirmRoot");
  var invalid = $("#invalidPanel");
  var loading = $("#loadingPanel");
  var demoStrip = $("#demoStrip");

  function showInvalid() {
    root.hidden = true;
    if (loading) loading.hidden = true;
    invalid.hidden = false;
    document.title = "링크 확인 필요 | 아레테 성장연구소";
  }

  function showLoading() {
    invalid.hidden = true;
    root.hidden = true;
    if (loading) loading.hidden = false;
  }

  if (!pageId) {
    showInvalid();
    return;
  }

  /* ---------- 상단 강의 정보 표시 ---------- */
  function text(id, value, fallback) {
    var el = document.getElementById(id);
    if (el) el.textContent = value || fallback || "-";
  }

  function formatWhen(dateRaw, time) {
    var d = String(dateRaw || "").trim();
    var t = String(time || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return A.fmtDateKR(d) + (t ? " " + t : "");
    }
    var range = /^(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})$/.exec(d);
    if (range) {
      return A.fmtDateKR(range[1]) + " ~ " + A.fmtDateKR(range[2]) + (t ? " " + t : "");
    }
    if (d) return d + (t ? " " + t : "");
    return t;
  }

  function dateText() {
    return formatWhen(state.dateRaw, state.time);
  }

  function render() {
    var course = state.course;
    document.title = (course ? course + " · " : "") + "강의 준비 사전 확인 | 아레테 성장연구소";
    text("lectureTitle", course, "강의 준비 사전 확인");
    text("metaManager", state.manager, "-");
    text("metaDate", dateText(), "강사가 별도 안내드립니다");
    text("metaPlace", state.place, "강사가 별도 안내드립니다");
    text("introCourse", course, "해당 과정");

    var orgEl = $("#lectureOrg");
    if (orgEl) {
      if (state.org) { orgEl.textContent = state.org; orgEl.hidden = false; }
      else { orgEl.textContent = ""; orgEl.hidden = true; }
    }
    text("introOrg", state.org, "귀 기관");

    /* 기본 교육 내용 및 진행 안내 (읽기 전용) — 값이 없으면 상자만 숨김 */
    var planBox = $("#planBox");
    var planBody = $("#planBody");
    if (planBox && planBody) {
      var plan = String(state.plan || "").trim();
      planBody.textContent = plan;
      planBox.hidden = !plan;
    }

    invalid.hidden = true;
    if (loading) loading.hidden = true;
    root.hidden = false;
  }

  /* ---------- 노션 실시간 조회 (공개 필드만) ---------- */
  function strOr(v, max) {
    return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  }
  /* 노션 칸이 비어 있으면 링크에 있던 값을 그대로 둡니다. */
  function prefer(fresh, current, max) {
    var f = strOr(fresh, max);
    return f ? f : current;
  }

  function applyInfo(info) {
    state.course = prefer(info.course, state.course, 120);
    state.org = fixOrg(prefer(info.org, state.org, 80));
    state.dateRaw = prefer(info.date, state.dateRaw, 80);
    state.time = prefer(info.time, state.time, 40);
    state.place = prefer(info.place, state.place, 120);
    state.manager = prefer(info.manager, state.manager, 40);
    state.plan = prefer(info.plan, state.plan, 800);
  }

  var refreshSeq = 0;
  function refreshFromNotion(required) {
    var base = (A.config && A.config.SCRIPT_URL) || "";
    if (!base) { if (required) showInvalid(); return; }
    if (required) showLoading();
    var url = base + (base.indexOf("?") >= 0 ? "&" : "?") +
      "action=confirmInfo&pageId=" + encodeURIComponent(pageId) +
      "&_=" + Date.now();
    var seq = ++refreshSeq;
    A.getJson(url, 8000).then(function (data) {
      if (seq !== refreshSeq) return;
      if (!data || data.ok !== true || !data.info) {
        /* 아직 새 버전이 아니거나(not_found) 페이지를 찾지 못한 경우 */
        if (required) showInvalid();
        return;
      }
      applyInfo(data.info);
      render();
    }).catch(function () {
      if (seq !== refreshSeq) return;
      if (required) showInvalid();
    });
  }

  if (A.isDemo()) {
    if (!state.course) { showInvalid(); return; }
    demoStrip.classList.add("on");
    render();
  } else if (state.course) {
    render();                  /* 링크 파라미터 값으로 즉시 표시 (기다리지 않음) */
    refreshFromNotion(false);  /* 노션 최신 값이 오면 조용히 갱신, 실패하면 그대로 둠 */
  } else {
    refreshFromNotion(true);   /* 짧은 링크(?pageId=…) — 서버 응답을 기다림 */
  }

  /* ---------- 글자 수 ---------- */
  var memo = $("#memo");
  memo.addEventListener("input", function () { $("#memoCount").textContent = memo.value.length; });
  var extraRequest = $("#extraRequest");
  if (extraRequest && $("#extraRequestCount")) {
    extraRequest.addEventListener("input", function () { $("#extraRequestCount").textContent = extraRequest.value.length; });
  }

  /* ---------- 오류 지우기 ---------- */
  ["address", "onsiteName", "onsitePhone", "consent"].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", function () { A.clearError(el); });
    el.addEventListener("change", function () { A.clearError(el); });
  });

  function checkedValues(name) {
    return A.$$('input[name="' + name + '"]:checked').map(function (el) { return el.value; });
  }
  function radioValue(name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }

  /* ---------- 검증 ---------- */
  function validate() {
    var ok = true;
    var address = $("#address"), name = $("#onsiteName"), phone = $("#onsitePhone"), consent = $("#consent");

    if (address.value.trim().length < 5) {
      A.setError(address, "강의장 주소를 입력해 주세요. (건물명만 적어 주셔도 됩니다)"); ok = false;
    }
    if (name.value.trim().length < 2) {
      A.setError(name, "현장 담당자 성함을 입력해 주세요."); ok = false;
    }
    if (!A.isPhone(phone.value)) {
      A.setError(phone, "당일 연락 가능한 번호를 정확히 입력해 주세요."); ok = false;
    }
    if (!consent.checked) {
      A.setError(consent, "내용 확인 및 전달 동의에 체크해 주세요."); ok = false;
    }

    if (!ok) {
      A.toast("확인이 필요한 항목이 있습니다.", true);
      A.focusFirstInvalid($("#confirmForm"));
      return null;
    }

    return {
      type: "confirm",
      source: "confirm.html",
      submittedAt: new Date().toISOString(),
      pageId: pageId,
      course: state.course,
      org: state.org,
      date: dateText(),
      place: state.place,
      address: address.value.trim(),
      room: $("#room").value.trim(),
      parking: radioValue("parking"),
      parkingNote: $("#parkingNote").value.trim(),
      accessNote: $("#accessNote").value.trim(),
      equip: checkedValues("equip"),
      equipEtc: $("#equipEtc").value.trim(),
      supply: checkedValues("supply"),
      layout: radioValue("layout"),
      layoutNote: $("#layoutNote").value.trim(),
      onsiteName: name.value.trim(),
      onsitePhone: phone.value.trim(),
      extraRequest: extraRequest ? extraRequest.value.trim() : "",
      memo: memo.value.trim(),
      consent: true
    };
  }

  /* ---------- 오류 안내 ---------- */
  function showSendError(message) {
    var box = $("#sendError");
    if (!box) {
      box = document.createElement("div");
      box.id = "sendError";
      box.className = "notice warn";
      box.setAttribute("role", "alert");
      box.style.marginTop = "16px";
      $("#confirmForm").querySelector(".submit-row").before(box);
    }
    box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5v5m0 3.5h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      '<span><b>제출하지 못했습니다.</b> ' + message + '<br>계속 문제가 있으면 <a href="mailto:contact@aretelab.co.kr">contact@aretelab.co.kr</a>로 알려 주세요.</span>';
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ---------- 완료 ---------- */
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function renderSummary(p) {
    var equip = (p.equip || []).concat(p.equipEtc ? [p.equipEtc] : []);
    var supply = p.supply || [];
    var rows = [
      ["강의장", p.address + (p.room ? " · " + p.room : "")],
      ["주차", p.parking + (p.parkingNote ? " · " + p.parkingNote : "")],
      ["현장 장비", equip.length ? equip.join(", ") : "선택 없음"],
      ["운영 물품", supply.length ? supply.join(", ") : "선택 없음"],
      ["좌석 배치", p.layout + (p.layoutNote ? " · " + p.layoutNote : "")],
      ["현장 담당자", p.onsiteName + " · " + p.onsitePhone],
      ["추가 요청사항", p.extraRequest || "-"],
      ["특이사항", p.memo || "-"]
    ];
    $("#doneSummary").innerHTML = rows.map(function (r) {
      return '<div class="row"><dt>' + r[0] + "</dt><dd>" + escapeHtml(r[1] || "-") + "</dd></div>";
    }).join("");
  }

  function showDone(p, isDemo) {
    renderSummary(p);
    $("#doneDemo").classList.toggle("on", !!isDemo);
    $("#doneTitle").textContent = isDemo ? "제출 화면 (미리보기)" : "확인 내용이 전달되었습니다";
    $("#doneSub").innerHTML = isDemo
      ? "실제 제출은 되지 않았습니다.<br>서버 연결 후 같은 화면으로 접수 완료가 표시됩니다."
      : "강사가 내용을 확인한 뒤, 필요한 부분만 따로 연락드리겠습니다.<br>수고해 주셔서 감사합니다.";
    $("#payloadDetails").hidden = !isDemo;
    $("#payloadPre").textContent = JSON.stringify(p, null, 2);
    root.hidden = true;
    $("#doneSection").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("#editBtn").addEventListener("click", function () {
    $("#doneSection").hidden = true;
    root.hidden = false;
    $("#confirmForm").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /* ---------- 제출 ---------- */
  var form = $("#confirmForm");
  var submitBtn = $("#submitBtn");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var old = $("#sendError");
    if (old) old.remove();

    var payload = validate();
    if (!payload) return;

    submitBtn.disabled = true;
    var label = submitBtn.innerHTML;
    submitBtn.textContent = "보내는 중…";

    function finish(isDemo, data) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = label;
      showDone(payload, isDemo); // 서버 응답에는 폼 값이 없으므로 입력값으로 요약을 그립니다
    }

    if (A.isDemo()) {
      setTimeout(function () { finish(true, payload); }, 650);
      return;
    }

    A.post(payload).then(function (data) {
      finish(false, data);
    }).catch(function (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = label;
      showSendError(err.message || "잠시 후 다시 시도해 주세요.");
    });
  });
})();
