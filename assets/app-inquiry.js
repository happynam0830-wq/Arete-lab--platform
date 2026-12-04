/* 교육 문의 페이지 동작 */
(function () {
  "use strict";
  var A = window.ARETE;
  var $ = A.$;

  var form = $("#inquiryForm");
  var formLayout = $("#formLayout");
  var hero = $(".inquiry-hero");
  var doneSection = $("#doneSection");
  var submitBtn = $("#submitBtn");
  var demoStrip = $("#demoStrip");
  var hoursHint = $("#hoursHint");
  var note = $("#note");
  var timeUnknown = $("#timeUnknown");
  var headcountUnknown = $("#headcountUnknown");
  var headcountEl = $("#headcount");
  var dateEl = $("#date");
  var startEl = $("#startTime");
  var endEl = $("#endTime");

  var lastPayload = null;

  /* ---------- 미리보기 모드 표시 ---------- */
  if (A.isDemo()) demoStrip.classList.add("on");

  /* ---------- 날짜·시간 ---------- */
  dateEl.min = A.todayISO();

  function refreshHours() {
    if (timeUnknown.checked) {
      hoursHint.textContent = "일정이 정해지면 확정 후 다시 안내드립니다.";
      return;
    }
    var h = A.hoursBetween(startEl.value, endEl.value);
    hoursHint.textContent = h ? "총 " + h + "시간으로 계산됩니다." : "";
  }

  timeUnknown.addEventListener("change", function () {
    [dateEl, startEl, endEl].forEach(function (el) {
      el.disabled = timeUnknown.checked;
      if (timeUnknown.checked) A.clearError(el);
    });
    if (timeUnknown.checked) { dateEl.value = ""; startEl.value = ""; endEl.value = ""; }
    refreshHours();
  });
  [startEl, endEl].forEach(function (el) {
    el.addEventListener("input", function () {
      A.clearError(startEl); A.clearError(endEl);
      refreshHours();
    });
  });
  dateEl.addEventListener("input", function () { A.clearError(dateEl); });

  /* ---------- 인원 미정 ---------- */
  if (headcountUnknown) {
    headcountUnknown.addEventListener("change", function () {
      headcountEl.disabled = headcountUnknown.checked;
      if (headcountUnknown.checked) {
        headcountEl.value = "";
        A.clearError(headcountEl);
      }
    });
  }

  /* ---------- 글자 수 ---------- */
  note.addEventListener("input", function () {
    $("#noteCount").textContent = note.value.length;
  });

  /* ---------- 개인정보 모달 ---------- */
  var modal = $("#privacyModal");
  function openModal() { modal.classList.add("on"); $("#privacyClose").focus(); }
  function closeModal() { modal.classList.remove("on"); $("#privacyOpen").focus(); }
  $("#privacyOpen").addEventListener("click", function (e) { e.preventDefault(); openModal(); });
  $("#privacyClose").addEventListener("click", closeModal);
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modal.classList.contains("on")) closeModal();
  });

  /* ---------- 입력 시 오류 지우기 ---------- */
  ["org", "manager", "phone", "email", "topic", "audience", "headcount", "budget", "channel", "place", "consent"].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", function () { A.clearError(el); });
    el.addEventListener("change", function () { A.clearError(el); });
  });

  /* ---------- 검증 ---------- */
  function validate() {
    var ok = true;
    var org = $("#org"), manager = $("#manager"), phone = $("#phone"),
        email = $("#email"), topic = $("#topic"), headcount = $("#headcount"),
        audience = $("#audience"), budget = $("#budget"), channel = $("#channel"),
        place = $("#place"), consent = $("#consent");

    if (org.value.trim().length < 2) { A.setError(org, "기관·회사명을 입력해 주세요."); ok = false; }
    if (manager.value.trim().length < 2) { A.setError(manager, "담당자 성함을 입력해 주세요."); ok = false; }

    if (!A.isPhone(phone.value)) {
      A.setError(phone, "연락처를 정확히 입력해 주세요. (예: 010-1234-5678)"); ok = false;
    }
    if (!A.isEmail(email.value)) {
      A.setError(email, "이메일 주소를 확인해 주세요."); ok = false;
    }
    if (topic.value.trim().length < 2) {
      A.setError(topic, "교육 주제나 과정명을 입력해 주세요."); ok = false;
    }
    if (headcount.value && (Number(headcount.value) < 1 || Number(headcount.value) > 5000)) {
      A.setError(headcount, "인원은 1~5000명 사이로 입력해 주세요."); ok = false;
    } else if (!headcount.value && !(headcountUnknown && headcountUnknown.checked)) {
      A.setError(headcount, "교육 인원을 입력하거나 ‘인원 미정’을 체크해 주세요."); ok = false;
    }
    if (!audience.value) {
      A.setError(audience, "교육 대상을 선택해 주세요. 정해지지 않았다면 ‘미정’을 선택하시면 됩니다."); ok = false;
    }
    if (!budget.value) {
      A.setError(budget, "예산 범위를 선택해 주세요."); ok = false;
    }
    if (!channel.value) {
      A.setError(channel, "알게 된 경로를 선택해 주세요."); ok = false;
    }
    if (!timeUnknown.checked) {
      if (dateEl.value && dateEl.value < A.todayISO()) {
        A.setError(dateEl, "지난 날짜입니다. 희망 날짜를 다시 선택해 주세요."); ok = false;
      }
      if ((startEl.value && !endEl.value) || (!startEl.value && endEl.value)) {
        A.setError(startEl, "시작과 종료 시간을 함께 입력해 주세요."); ok = false;
      } else if (startEl.value && endEl.value && !A.hoursBetween(startEl.value, endEl.value)) {
        A.setError(startEl, "종료 시간이 시작 시간보다 늦어야 합니다."); ok = false;
      }
    }
    if (place.value.trim().length < 1) {
      A.setError(place, "교육 장소(지역명 등)를 입력해 주세요."); ok = false;
    }
    if (!consent.checked) {
      A.setError(consent, "개인정보 수집·이용에 동의해 주세요."); ok = false;
    }

    if (!ok) {
      A.toast("입력하지 않았거나 확인이 필요한 항목이 있습니다.", true);
      A.focusFirstInvalid(form);
      return null;
    }

    var hours = timeUnknown.checked ? null : A.hoursBetween(startEl.value, endEl.value);
    return {
      type: "inquiry",
      source: "inquiry.html",
      submittedAt: new Date().toISOString(),
      website: $("#website") ? $("#website").value : "",
      org: org.value.trim(),
      manager: manager.value.trim(),
      phone: phone.value.trim(),
      email: email.value.trim(),
      date: timeUnknown.checked ? "" : dateEl.value,
      startTime: timeUnknown.checked ? "" : startEl.value,
      endTime: timeUnknown.checked ? "" : endEl.value,
      scheduleUnknown: timeUnknown.checked,
      hours: hours,
      topic: topic.value.trim(),
      audience: audience.value,
      headcount: (headcountUnknown && headcountUnknown.checked) ? null : (headcount.value ? Number(headcount.value) : null),
      headcountUnknown: !!(headcountUnknown && headcountUnknown.checked),
      place: $("#place").value.trim(),
      budget: budget.value,
      channel: channel.value,
      note: note.value.trim(),
      consent: true
    };
  }

  /* ---------- 전송 오류 안내 ---------- */
  function showSendError(message) {
    var box = $("#sendError");
    if (!box) {
      box = document.createElement("div");
      box.id = "sendError";
      box.className = "notice warn";
      box.setAttribute("role", "alert");
      box.style.marginTop = "16px";
      form.querySelector(".submit-row").before(box);
    }
    box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5v5m0 3.5h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      '<span><b>보내지 못했습니다.</b> ' + message + '<br>계속 문제가 있으면 <a href="mailto:contact@aretelab.co.kr">contact@aretelab.co.kr</a>로 문의해 주세요.</span>';
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ---------- 완료 화면 ---------- */
  function renderSummary(p) {
    var rows = [
      ["기관", p.org],
      ["담당자", p.manager],
      ["연락처", p.phone],
      ["이메일", p.email],
      ["교육 주제", p.topic],
      ["희망 일정", p.scheduleUnknown ? "미정" :
        ((p.date ? A.fmtDateKR(p.date) : "") + (p.startTime ? " " + p.startTime + (p.endTime ? "~" + p.endTime : "") : "") || "-")],
      ["교육 대상", (p.audience || "미정") + " · " + (p.headcount ? p.headcount + "명" : "인원 미정")],
      ["교육 장소", p.place],
      ["예산", p.budget || "-"]
    ];
    $("#doneSummary").innerHTML = rows.map(function (r) {
      return '<div class="row"><dt>' + r[0] + "</dt><dd>" + escapeHtml(r[1] || "-") + "</dd></div>";
    }).join("");
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function showDone(p, isDemo) {
    renderSummary(p);
    $("#doneDemo").classList.toggle("on", !!isDemo);
    $("#doneTitle").textContent = isDemo ? "문의 접수 화면 (미리보기)" : "문의가 접수되었습니다";
    $("#doneSub").innerHTML = isDemo
      ? "실제 전송은 되지 않았습니다.<br>서버 연결 후 같은 화면으로 접수 완료가 표시됩니다."
      : "남겨주신 내용을 확인한 뒤 담당자님께 회신드리겠습니다.<br>확인까지 잠시 시간이 걸릴 수 있습니다.";
    $("#payloadDetails").hidden = !isDemo;
    $("#payloadPre").textContent = JSON.stringify(p, null, 2);
    formLayout.hidden = true;
    if (hero) hero.hidden = true;
    doneSection.hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("#editBtn").addEventListener("click", function () {
    doneSection.hidden = true;
    if (hero) hero.hidden = false;
    formLayout.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /* ---------- 제출 ---------- */
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var old = $("#sendError");
    if (old) old.remove();

    var payload = validate();
    if (!payload) return;
    lastPayload = payload;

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

  /* 시작 상태 */
  refreshHours();
})();
