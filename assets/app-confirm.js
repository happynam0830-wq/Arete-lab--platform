/* 교담자 사전 확인요청서 동작
   ★ 보안 원칙: 이 페이지는 노션을 읽지 않습니다.
     - 서버에서 받아오는 것은 아무것도 없고, 아래 URL 파라미터만 화면에 표시합니다.
     - 제출할 때만 단방향(쓰기)으로 Apps Script에 보냅니다. */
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

  var course = safeParam("course", 120);
  var org = safeParam("org", 80);
  if (org === "팜함농") org = "팜한농"; /* 이미 발송된 링크의 오타 별칭 보정 */
  var dateRaw = safeParam("date", 80);
  var place = safeParam("place", 120);
  var time = safeParam("time", 40);
  var manager = safeParam("manager", 40);
  var pageId = A.parsePageId(safeParam("pageId", 80));

  var root = $("#confirmRoot");
  var invalid = $("#invalidPanel");
  var demoStrip = $("#demoStrip");

  /* ---------- 링크 유효성 ---------- */
  if (!course || !pageId) {
    invalid.hidden = false;
    document.title = "링크 확인 필요 | 아레테 성장연구소";
    return;
  }
  root.hidden = false;

  if (A.isDemo()) demoStrip.classList.add("on");

  /* ---------- 상단 강의 정보 표시 ---------- */
  function text(id, value, fallback) {
    var el = document.getElementById(id);
    if (el) el.textContent = value || fallback || "-";
  }

  var dateText = dateRaw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
    dateText = A.fmtDateKR(dateRaw) + (time ? " " + time : "");
  } else if (dateRaw) {
    dateText = dateRaw + (time ? " " + time : "");
  } else if (time) {
    dateText = time;
  }

  document.title = (course ? course + " · " : "") + "강의 준비 사전 확인 | 아레테 성장연구소";
  text("lectureTitle", course);
  text("metaManager", manager, "-");
  text("metaDate", dateText, "강사가 별도 안내드립니다");
  text("metaPlace", place, "강사가 별도 안내드립니다");
  text("introCourse", course);

  var orgEl = $("#lectureOrg");
  if (org) {
    orgEl.textContent = org;
  } else {
    orgEl.hidden = true;
  }
  text("introOrg", org, "귀 기관");

  /* ---------- 글자 수 ---------- */
  var memo = $("#memo");
  memo.addEventListener("input", function () { $("#memoCount").textContent = memo.value.length; });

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
      course: course,
      org: org,
      date: dateText,
      place: place,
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
