/* ==========================================================================
   영수증 입력 화면
   - 사진 → 브라우저에서 글자 인식(tesseract.js) → 칸 채우기 → 노션 카드 DB에 저장
   - 비밀값(노션 토큰)은 여기 두지 않습니다. 저장은 Apps Script 웹앱이 합니다.
   - 사진은 서버로 보내지 않습니다. 인식은 이 기기 안에서만 하고, 보내는 것은
     가맹점·금액·날짜 같은 글자 몇 개뿐입니다.
   ========================================================================== */
(function () {
  "use strict";

  var cfg = window.ARETE_CONFIG || {};
  var A = window.ARETE;

  var $ = A.$;
  var fileInputs = [$("#photoCam"), $("#photoFile")];
  var shotBox = $("#shotBox");
  var ocrNote = $("#ocrNote");
  var form = $("#receiptForm");
  var resultBox = $("#result");
  var saveBtn = $("#saveBtn");
  var manualMode = false;
  var dateTouched = false;

  var TESS_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  var tessLoading = null;

  function setNote(text, cls) {
    ocrNote.textContent = text;
    ocrNote.className = "ocr-note" + (cls ? " " + cls : "");
  }

  function digitsOnly(s) { return String(s || "").replace(/[^\d]/g, ""); }

  function fmtAmount(n) {
    if (!n && n !== 0) return "";
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function todayISO() {
    var d = new Date();
    var p = function (x) { return String(x).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  /* ---------- 사진 고르기 ---------- */
  function onPick(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var url = URL.createObjectURL(file);
    shotBox.classList.add("has-img");
    shotBox.innerHTML = '<img alt="영수증 사진"><div class="shot-hint">다른 사진으로 바꾸려면 위 버튼을 다시 누르세요</div>';
    shotBox.querySelector("img").src = url;
    runOcr(file);
    e.target.value = "";
  }
  fileInputs.forEach(function (inp) {
    if (inp) inp.addEventListener("change", onPick);
  });

  /* ---------- 글자 인식 ---------- */
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tessLoading) return tessLoading;
    tessLoading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = TESS_CDN;
      s.onload = function () { resolve(window.Tesseract); };
      s.onerror = function () { reject(new Error("인식 도구를 받지 못했어요. 인터넷 연결을 확인해 주세요.")); };
      document.head.appendChild(s);
    });
    return tessLoading;
  }

  function runOcr(file) {
    setNote("글자를 읽는 중이에요… (처음 한 번은 20초쯤 걸려요)", "on");
    loadTesseract()
      .then(function (T) {
        return T.recognize(file, "kor", {
          logger: function (m) {
            if (m && m.status === "recognizing text") {
              setNote("글자를 읽는 중이에요… " + Math.round((m.progress || 0) * 100) + "%", "on");
            }
          }
        });
      })
      .then(function (r) {
        var text = (r && r.data && r.data.text) || "";
        var parsed = parseReceipt(text);
        applyParsed(parsed);
        if (parsed.some) {
          setNote("읽었어요. 틀린 칸은 고쳐 주세요.", "on");
        } else {
          setNote("글자를 잘 못 읽었어요. 금액과 가맹점만 직접 적어 주세요.", "err");
        }
      })
      .catch(function (err) {
        setNote(err.message || "인식에 실패했어요. 직접 입력해 주세요.", "err");
      });
  }

  /* ---------- 인식 결과 해석 ---------- */
  function parseReceipt(text) {
    var out = { merchant: "", amount: "", date: "", some: false };
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);

    /* 날짜: 2026-11-03 / 2026.11.03 / 2026/11/03 / 26.11.03 / 2026년 11월 3일
       글자 사이에 띄어쓰기가 섞여 읽히는 경우가 많아 공백을 뺀 문자열도 함께 봅니다. */
    var compact = String(text || "").replace(/\s+/g, "");
    function findDate(src) {
      var a = src.match(/(20\d{2})[.\-\/년]?(\d{1,2})[.\-\/월]?(\d{1,2})/);
      if (a) {
        var mm = parseInt(a[2], 10), dd = parseInt(a[3], 10);
        if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
          return a[1] + "-" + String(mm).padStart(2, "0") + "-" + String(dd).padStart(2, "0");
        }
      }
      var b = src.match(/(\d{2})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/);
      if (b) {
        var m2 = parseInt(b[2], 10), d2 = parseInt(b[3], 10);
        if (m2 >= 1 && m2 <= 12 && d2 >= 1 && d2 <= 31) {
          return "20" + b[1] + "-" + String(m2).padStart(2, "0") + "-" + String(d2).padStart(2, "0");
        }
      }
      return "";
    }
    out.date = findDate(text) || findDate(compact);

    /* 금액: '합계/총액/결제' 줄의 숫자를 우선, 없으면 가장 큰 숫자 */
    var candidates = [];
    var amountLine = null;
    lines.forEach(function (line) {
      if (/합\s*계|총\s*액|결제\s*금액|받을\s*금액|청구\s*금액|승인\s*금액/.test(line)) {
        if (!amountLine) amountLine = line;
      }
    });
    var scan = amountLine ? [amountLine] : lines;
    scan.forEach(function (line) {
      var nums = line.match(/\d{1,3}(?:[,\.]\d{3})+|\d{4,}/g);
      if (!nums) return;
      nums.forEach(function (n) {
        var v = parseInt(digitsOnly(n), 10);
        if (v >= 100 && v <= 50000000) candidates.push(v);
      });
    });
    if (!candidates.length) {
      var all = digitsOnly(text).match(/\d{3,8}/g) || [];
      all.forEach(function (n) { var v = parseInt(n, 10); if (v >= 100) candidates.push(v); });
    }
    if (candidates.length) out.amount = String(Math.max.apply(null, candidates));

    /* 가맹점: 첫 줄 중 숫자·날짜·사업자번호가 아닌 것 */
    var skip = /^(영수증|매출전표|카드전표|승인|거래|일시|금액|합계|부가세|과세|면세|사업자|대표|전화|주소|TEL|NO\.?)/i;
    for (var i = 0; i < Math.min(lines.length, 8); i++) {
      var l = lines[i].replace(/[|\[\]{}<>]/g, "").trim();
      if (l.length < 2 || l.length > 30) continue;
      if (skip.test(l)) continue;
      if (/^[\d\s\-.,:/()]+$/.test(l)) continue;
      if (/^\d{3}-\d{2}-\d{5}/.test(l)) continue;
      out.merchant = l;
      break;
    }

    out.some = !!(out.amount || out.merchant || out.date);
    return out;
  }

  function applyParsed(p) {
    if (p.merchant && !$("#merchant").value) $("#merchant").value = p.merchant;
    if (p.amount && !$("#amount").value) $("#amount").value = fmtAmount(p.amount);
    if (p.date && !dateTouched) $("#usedAt").value = p.date;
  }

  /* ---------- 직접 입력 전환 ---------- */
  $("#tabShot").addEventListener("click", function () {
    manualMode = false;
    $("#tabShot").setAttribute("aria-pressed", "true");
    $("#tabManual").setAttribute("aria-pressed", "false");
    $("#paneShot").classList.remove("hide");
  });
  $("#tabManual").addEventListener("click", function () {
    manualMode = true;
    $("#tabManual").setAttribute("aria-pressed", "true");
    $("#tabShot").setAttribute("aria-pressed", "false");
    $("#paneShot").classList.add("hide");
  });

  /* 이용일은 기본값이 오늘로 채워져 있으므로, 사진에서 읽은 날짜가 있으면 덮어씁니다.
     대표님이 직접 고친 뒤에는 건드리지 않습니다. */
  $("#usedAt").addEventListener("change", function () { dateTouched = true; });
  $("#usedAt").addEventListener("input", function () { dateTouched = true; });

  /* ---------- 금액 칸: 숫자만 + 콤마 ---------- */
  $("#amount").addEventListener("input", function (e) {
    var v = digitsOnly(e.target.value);
    e.target.value = v ? fmtAmount(v) : "";
  });

  /* ---------- 비우기 ---------- */
  $("#resetBtn").addEventListener("click", function () {
    form.reset();
    dateTouched = false;
    $("#usedAt").value = todayISO();
    shotBox.classList.remove("has-img");
    shotBox.innerHTML = '<div class="ico">📷</div><strong>영수증 사진</strong><span>아래 버튼으로 찍거나 앨범에서 고르세요</span>';
    setNote("사진을 올리면 자동으로 읽습니다.", "");
    resultBox.className = "result";
    resultBox.textContent = "";
  });

  /* ---------- 저장 ---------- */
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    resultBox.className = "result";
    resultBox.textContent = "";

    var merchant = $("#merchant").value.trim();
    var amount = parseInt(digitsOnly($("#amount").value), 10);
    var usedAt = $("#usedAt").value || todayISO();

    var bad = false;
    [["merchant", !!merchant], ["amount", !!amount && amount > 0]].forEach(function (pair) {
      var el = $("#" + pair[0]);
      var errEl = $("#" + pair[0] + "Err");
      if (!pair[1]) {
        bad = true;
        el.setAttribute("aria-invalid", "true");
        errEl.textContent = pair[0] === "merchant" ? "가맹점을 적어 주세요." : "금액을 적어 주세요.";
        errEl.classList.add("on");
      } else {
        el.removeAttribute("aria-invalid");
        errEl.textContent = "";
        errEl.classList.remove("on");
      }
    });
    if (bad) return;

    if (A.isDemo()) {
      resultBox.className = "result on";
      resultBox.textContent = "미리보기 모드예요. 실제로 저장되지는 않습니다.";
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "저장 중…";

    A.post({
      type: "receipt",
      key: cfg.RECEIPT_KEY || "",
      merchant: merchant,
      amount: amount,
      usedAt: usedAt,
      card: $("#card").value,
      category: $("#category").value,
      classify: $("#classify").value,
      memo: $("#memo").value.trim()
    })
      .then(function (data) {
        resultBox.className = "result on";
        resultBox.innerHTML = "노션에 저장했어요. " +
          (data.url ? '<a href="' + data.url + '" target="_blank" rel="noopener">카드 내역 열기</a>' : "");
        form.reset();
        dateTouched = false;
        $("#usedAt").value = todayISO();
        shotBox.classList.remove("has-img");
        shotBox.innerHTML = '<div class="ico">📷</div><strong>영수증 사진</strong><span>아래 버튼으로 찍거나 앨범에서 고르세요</span>';
        setNote("저장했어요. 다음 영수증을 찍어 주세요.", "on");
      })
      .catch(function (err) {
        resultBox.className = "result on";
        resultBox.textContent = (err && err.message) || "저장하지 못했어요.";
      })
      .then(function () {
        saveBtn.disabled = false;
        saveBtn.textContent = "노션에 저장";
      });
  });

  /* ---------- 시작 ---------- */
  $("#usedAt").value = todayISO();
})();
