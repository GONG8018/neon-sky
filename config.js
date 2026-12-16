/* ─────────────────────────────────────────────
   NEON SKY 설정 파일 — 여기만 고치면 됩니다
   ───────────────────────────────────────────── */
window.NEON_CONFIG = {
  // 처음 방문한 사람에게 보여줄 기본 지역 (지역을 아직 안 정했을 때)
  defaultPlace: { name: '서울', lat: 37.5665, lon: 126.9780 },

  // (선택) Google Maps JavaScript API 키.
  // 비워두면 무료 OpenStreetMap 지도를 씁니다.
  // 넣을 경우 반드시 Google Cloud 콘솔에서 "웹사이트 제한(HTTP referrer)"을
  // 내 사이트 주소(예: https://아이디.github.io/*)로 걸어두세요. 공개 사이트에 키가 노출되기 때문입니다.
  googleMapsKey: '',

  // 지도 스타일 (OpenFreeMap: 키·가입 필요 없음). liberty / bright / positron / dark 중 선택
  mapStyle: 'https://tiles.openfreemap.org/styles/liberty',

  // 자동 새로고침 간격(분)
  refreshMinutes: 30
};
