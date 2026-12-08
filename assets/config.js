/* ==========================================================================
   아레테 플랫폼 설정 (공개 페이지에서도 읽히는 값만 둡니다)
   --------------------------------------------------------------------------
   ★ 배포 전에 이 파일 하나만 고치면 됩니다.
   - SCRIPT_URL      : Google Apps Script 웹앱 주소 (…/exec 로 끝남)
   - CONFIRM_BASE_URL: 배포된 confirm.html 주소 (예: https://arete.netlify.app/confirm.html)
   - DOCS_URL        : 문서 세트 생성기 주소 (비우면 로컬 상대경로 사용)
   값이 비어 있으면 '미리보기 모드'로 동작하며, 실제 전송·메일 발송은 하지 않습니다.

   ※ 노션 DB ID·알림 메일 주소 같은 내부 값은 여기 두지 않습니다.
     - 서버 쪽: Apps Script 스크립트 속성 (SETUP.md)
     - 화면 표시용: portal.html 안의 ARETE_PRIVATE (강사 전용 화면에만 존재)
   ========================================================================== */
window.ARETE_CONFIG = {
  SCRIPT_URL: "https://script.google.com/macros/s/AKfycbymxArXROcPFG16OTLf3cjNG5sdYg1Hs7gJo2EHmK4rtMIL7F8H6K_s1Ci5ryhAukw9/exec",
  CONFIRM_BASE_URL: "https://happynam0830-wq.github.io/Arete-lab--platform/confirm.html",
  DOCS_URL: "",

  CONTACT_EMAIL: "contact@aretelab.co.kr",

  // 영수증 입력 페이지(receipt.html)가 함께 보내는 열쇠값.
  // Apps Script 스크립트 속성의 RECEIPT_KEY와 같아야 저장됩니다.
  RECEIPT_KEY: "arete-rcpt-tg9p3b3ae4icbepmaa9j",

  // "auto" = SCRIPT_URL이 비어 있으면 미리보기 모드 / "on" = 강제 미리보기 / "off" = 실제 전송
  DEMO_MODE: "auto"
};

/* 이전 안내문에서 쓴 이름(CONFIG.SCRIPT_URL)도 그대로 동작하도록 별칭을 둡니다. */
window.CONFIG = window.ARETE_CONFIG;
