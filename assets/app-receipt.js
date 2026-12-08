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

  /* 영수증 사진은 글자가 작고 그림자가 져서, 키우고 흑백으로 바꾼 뒤 읽습니다. */
  function preprocess(file) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var maxW = 2000;
          var scale = Math.max(1, Math.min(2.4, maxW / img.width));
          var c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          var ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, c.width, c.height);

          var d = ctx.getImageData(0, 0, c.width, c.height);
          var p = d.data, i, g, sum = 0, n = 0;
          for (i = 0; i < p.length; i += 4) {
            g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
            p[i] = p[i + 1] = p[i + 2] = g;
            sum += g; n++;
          }
          var mean = sum / Math.max(1, n);
          var thr = Math.max(110, Math.min(190, mean * 0.92));
          for (i = 0; i < p.length; i += 4) {
            var v = p[i] < thr ? 0 : 255;
            p[i] = p[i + 1] = p[i + 2] = v;
          }
          ctx.putImageData(d, 0, 0);
          resolve(c);
        } catch (e) {
          resolve(file);
        }
      };
      img.onerror = function () { resolve(file); };
      img.src = URL.createObjectURL(file);
    });
  }

  function runOcr(file) {
    setNote("글자를 읽는 중이에요… (처음 한 번은 20초쯤 걸려요)", "on");
    preprocess(file)
      .then(function (input) {
        return loadTesseract().then(function (T) {
          return T.recognize(input, "kor", {
            logger: function (m) {
              if (m && m.status === "recognizing text") {
                setNote("글자를 읽는 중이에요… " + Math.round((m.progress || 0) * 100) + "%", "on");
              }
            }
          });
        });
      })
      .then(function (r) {
        var text = (r && r.data && r.data.text) || "";
        try { window.__lastOcrText = text; } catch (ignore) {}
        var parsed = parseReceipt(text);
        applyParsed(parsed, text);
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


  /* 가맹점 이름을 보고 세부항목을 알아서 골라 둡니다. 필요하면 직접 바꾸면 됩니다. */
  var CATEGORY_RULES = [
    [/교보문고|영풍문고|알라딘|예스24|반디|북스|서점|도서/, "도서·교재"],
    [/스타벅스|투썸|이디야|메가커피|커피|카페|베이커리|빽다방|파리바게|뚜레쥬르/, "식비·카페"],
    [/김밥|식당|분식|국밥|치킨|피자|버거|맥도날드|롯데리아|서브웨이|배달|요기요|배민/, "식비·카페"],
    [/이마트|홈플러스|코스트코|컬리|마켓컬리|노브랜드|하나로|농협|수퍼|슈퍼|마트/, "마트·장보기"],
    [/쿠팡|네이버쇼핑|11번가|지마켓|G마켓|옥션|무신사|오늘의집|ssg|SSG/, "온라인 쇼핑"],
    [/코레일|KTX|SRT|에스알|무궁화|새마을/, "출장 교통 — 철도"],
    [/카카오T|카카오택시|우버|UT|택시/, "출장 교통 — 택시"],
    [/하이패스|통행료|도로공사|주차|파킹/, "출장 교통 — 하이패스·통행료"],
    [/티머니|지하철|버스|교통카드/, "대중교통"],
    [/노션|Notion|어도비|Adobe|구글|Google|AWS|깃허브|GitHub|줌|Zoom|슬랙|Slack|챗지피티|ChatGPT|클로드/, "업무 툴·SW"],
    [/호텔|숙소|리조트|에어비앤비|펜션/, "숙박·여가·기타"]
  ];
  var categoryTouched = false;

  function guessCategory(text, merchant) {
    var hay = (merchant || "") + " " + (text || "");
    for (var i = 0; i < CATEGORY_RULES.length; i++) {
      if (CATEGORY_RULES[i][0].test(hay)) return CATEGORY_RULES[i][1];
    }
    return "";
  }

  /* ---------- 인식 결과 해석 ---------- */
  var NOISE_LINE = /주문\s*번호|사업자\s*(등록)?\s*번호|승인\s*번호|카드\s*번호|전화|TEL|휴대|계좌|주문자|배송지|우편\s*번호/i;
  var TITLE_NOISE = /^(주문\s*)?영수증$|^(거래\s*)?명세서$|^매출\s*전표$|^세금\s*계산서$|^청구서$|^견적서$|^카드\s*전표$|^주문\s*내역$|^결제\s*정보$/;
  var SKIP_MERCH = /대표|주소|업태|종목|가맹점\s*번호|POS|일시|결제일|거래\s*상세|상품\s*정보|판매가|수량|합계|총\s*상품|금액|부가세|과세|면세|승인|카드|현금|삼성페이|네이버페이|카카오페이|포인트|할인|배송/;


  /* 글자 인식이 깨진 줄(숫자·기호가 뒤섞인 줄)은 상호로 쓰지 않습니다. */
  function isGarbled(l) {
    var korean = (l.match(/[가-힣]/g) || []).length;
    var digits = (l.match(/\d/g) || []).length;
    var weird = (l.match(/[^가-힣a-zA-Z0-9\s()\[\]\-.,&·'+]/g) || []).length;
    if (korean < 2) return true;
    if (digits > korean) return true;
    if (weird > 2) return true;
    if (/\d{4,}/.test(l)) return true;
    return false;
  }

  function parseReceipt(text) {
    var out = { merchant: "", amount: "", date: "", some: false };
    var raw = String(text || "");
    var lines = raw.split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean);

    /* --- 날짜 --- */
    var compact = raw.replace(/\s+/g, "");
    function findDate(src) {
      var re1 = /(20\d{2})[.\-\/년]?(\d{1,2})[.\-\/월]?(\d{1,2})/g;
      var m;
      while ((m = re1.exec(src)) !== null) {
        var mm = parseInt(m[2], 10), dd = parseInt(m[3], 10);
        if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
          return m[1] + "-" + String(mm).padStart(2, "0") + "-" + String(dd).padStart(2, "0");
        }
        re1.lastIndex = m.index + 1;   // 겹친 자리에서 다시 찾기
      }
      var re2 = /(\d{2})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/g;
      while ((m = re2.exec(src)) !== null) {
        var m2 = parseInt(m[2], 10), d2 = parseInt(m[3], 10);
        if (m2 >= 1 && m2 <= 12 && d2 >= 1 && d2 <= 31) {
          return "20" + m[1] + "-" + String(m2).padStart(2, "0") + "-" + String(d2).padStart(2, "0");
        }
        re2.lastIndex = m.index + 1;
      }
      return "";
    }
    var dateHint = "";
    (raw.split(/\r?\n/).forEach(function (line) {
      if (!dateHint && /결제\s*일|거래\s*일|구매\s*일|승인\s*일|사용\s*일|이용\s*일/.test(line)) {
        var found = findDate(line);
        if (found) dateHint = found;
      }
    }));
    out.date = dateHint || findDate(raw) || findDate(compact);

    /* --- 금액 ---
       '합계·총액·결제'가 적힌 줄을 가장 믿고, 그다음이 '원'이 붙은 숫자입니다.
       주문번호·사업자등록번호처럼 긴 숫자가 섞인 줄은 아예 봅니다. */
    /* 영수증은 같은 금액이 여러 줄에 반복됩니다(상품금액·총액·합계·결제수단).
       그래서 '가장 무거운 한 줄'이 아니라 '가장 많이 나온 값'을 고릅니다. */
    var votes = {};
    function consider(line, value, weight) {
      if (!value || value < 100 || value > 10000000) return;
      if (!votes[value]) votes[value] = 0;
      votes[value] += (weight + 1);
    }
    lines.forEach(function (line) {
      if (NOISE_LINE.test(line)) return;
      var strong = /합\s*계|총\s*액|총\s*상품금액|결제\s*금액|받을\s*금액|청구\s*금액|승인\s*금액|결제\s*정보|판매\s*금액|청구\s*액/.test(line);
      var re = /(\d{1,3}(?:,\d{3})+|\d{3,7})\s*(원|₩)?/g;
      var m;
      while ((m = re.exec(line)) !== null) {
        var digit = m[1].replace(/,/g, "");
        if (digit.length > 8) continue;
        var v = parseInt(digit, 10);
        var w = 0;
        if (strong) w += 3;
        if (m[2]) w += 2;
        if (v >= 100 && v <= 1000000) w += 1;
        consider(line, v, w);
      }
    });
    if (!Object.keys(votes).length) {
      var all = raw.match(/\d{1,3}(?:,\d{3})+|\d{3,7}/g) || [];
      all.forEach(function (n) {
        var v = parseInt(n.replace(/,/g, ""), 10);
        if (v >= 100 && v <= 3000000) consider("", v, 0);
      });
    }
    /* 금액은 최소 500원부터 인정합니다. (100 같은 조각이 자주 섞여 들어옵니다) */
    var keys = Object.keys(votes).map(function (k) { return parseInt(k, 10); });
    var hasBig = keys.some(function (v) { return v >= 500; });
    var bestValue = "";
    var bestScore = -1;
    keys.forEach(function (v) {
      if (hasBig && v < 500) return;
      var score = votes[v];
      if (score > bestScore || (score === bestScore && v > parseInt(bestValue || "0", 10))) {
        bestScore = score;
        bestValue = String(v);
      }
    });
    if (bestValue) out.amount = bestValue;

    /* --- 가맹점 ---
       '(주)'·'㈜'가 붙은 상호를 가장 먼저 찾고, 없으면 머리말이 아닌 첫 줄을 씁니다. */
    function cleanName(l) {
      var t = l.replace(/^(가맹점|상호|업체명|사업자명|판매자)\s*[:：]?\s*/, "");
      return t.replace(/^[|\[\]{}<>\-·•]+|[|\[\]{}<>\-·•]+$/g, "").trim();
    }
    var corp = "";
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (NOISE_LINE.test(line)) continue;
      if (/\(주\)|㈜|\bCo\.,?\s*Ltd/i.test(line) && !/대표|주소|업태|종목/.test(line)) {
        corp = cleanName(line);
        break;
      }
    }
    if (corp) {
      out.merchant = corp;
    } else {
      for (var j = 0; j < Math.min(lines.length, 12); j++) {
        var l = cleanName(lines[j]);
        if (l.length < 2 || l.length > 30) continue;
        if (TITLE_NOISE.test(l)) continue;
        if (SKIP_MERCH.test(l)) continue;
        if (/^[\d\s\-.,:/()]+$/.test(l)) continue;
        if (/^\d{3}-\d{2}-\d{5}/.test(l)) continue;
        if (NOISE_LINE.test(l)) continue;
        if (isGarbled(l)) continue;
        out.merchant = l;
        break;
      }
    }

    out.some = !!(out.amount || out.merchant || out.date);
    return out;
  }

  function applyParsed(p, text) {
    if (!categoryTouched) {
      var guess = guessCategory(text, p.merchant);
      if (guess) $("#category").value = guess;
    }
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
  $("#category").addEventListener("change", function () { categoryTouched = true; });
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
    categoryTouched = false;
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
      classify: "업무비",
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
