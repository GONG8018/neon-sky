/* NEON SKY 서비스 워커
   - 앱 화면 파일은 미리 저장해 두고(오프라인에서도 열림)
   - 날씨 데이터는 서비스워커가 저장하지 않고, 앱이 지역별 마지막 값을 시각과 함께 보여줍니다.
   - 지도(OpenFreeMap)는 따로 저장해 두어 두 번째부터는 바로 그려집니다 (앱을 업데이트해도 지우지 않음). */
const VERSION = 'neon-sky-v30';
const MAPC = 'neon-sky-map';   // 지도 저장소 (버전과 상관없이 유지)
const MAP_MAX = 800;           // 지도 조각 최대 개수 (약 20~40MB)
const PHOTO_MAX = 80;   // 사진 캐시가 끝없이 커지지 않게 (약 30~40MB 이내)
// 처음 설치할 때는 앱 뼈대만 (지도 프로그램·다른 언어 사전은 처음 쓸 때 저장)
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'cities.js', 'i18n.js', 'lang/en.js', 'lang/ko.js', 'manifest.webmanifest', 'icons/icon-192-v2.png'];

self.addEventListener('install', e => {
  // 브라우저 캐시(GitHub Pages 10분)를 거치지 않고 서버에서 새로 받아 저장 → 예전 파일이 섞이지 않음
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION) && k !== MAPC).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if(e.request.method !== 'GET') return;

  // 날씨·대기질 API는 건드리지 않음 → 끊겼을 때 앱이 '저장된 값 (시각)'으로 정확히 표시
  // 글꼴·배경 사진: 캐시 우선 (한 번 받은 사진은 다시 받지 않음)
  if(/fonts\.(googleapis|gstatic)\.com$|^cdn\.jsdelivr\.net$|^(upload|thumb)\.wikimedia\.org$/.test(url.hostname)){
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => {
      if(r.ok || r.type === 'opaque'){
        const copy = r.clone();
        caches.open(VERSION + '-fonts').then(c => c.put(e.request, copy).then(() => c.keys()).then(ks => {
          if(ks.length > PHOTO_MAX) return Promise.all(ks.slice(0, ks.length - PHOTO_MAX).map(k => c.delete(k)));
        }));
      }
      return r;
    })));
    return;
  }
  // 지도: 지도 조각·글꼴은 주소에 날짜·범위가 들어 있어 내용이 바뀌지 않음 → 저장본이 있으면 바로 사용
  //       스타일·조각 목록은 바뀔 수 있음 → 인터넷 먼저(2.5초 넘으면 저장본)
  if(url.hostname === 'tiles.openfreemap.org'){
    const fixed = /\.(pbf|png)$/.test(url.pathname);
    e.respondWith(caches.open(MAPC).then(async c => {
      const m = await c.match(e.request);
      if(m && fixed) return m;
      const net = fetch(e.request).then(r => { if(r.ok){ c.put(e.request, r.clone()).then(() => trimMap(c)); } return r; });
      if(!m) return net;
      return Promise.race([net.catch(() => m), new Promise(res => setTimeout(() => res(m), 2500))]);
    }));
    return;
  }
  // 내 사이트 파일: 인터넷이 되면 서버에서 최신 파일(바뀌지 않았으면 304로 가볍게 확인),
  // 안 되거나 3초 넘게 늦으면 저장해 둔 파일 → 업로드하면 따로 지우지 않아도 바로 새 버전
  if(url.origin === location.origin){
    // 위젯 모드(?widget=1)·공유 링크(?lat=..)도 오프라인에서 열리도록 화면 요청은 주소 뒤 ?를 무시
    const nav = e.request.mode === 'navigate';
    const key = nav ? url.origin + url.pathname : e.request;
    e.respondWith(caches.match(e.request, {ignoreSearch: nav}).then(m => {
      const net = fetch(e.request, {cache: 'no-cache'}).then(r => { if(r.ok){ const copy = r.clone(); caches.open(VERSION).then(c => c.put(key, copy)); } return r; });
      if(!m) return net.catch(() => Response.error());
      const slow = new Promise(res => setTimeout(() => res(m), 3000));
      return Promise.race([net.catch(() => m), slow]);
    }));
  }
});

// 지도 저장소가 너무 커지지 않게: 50개 저장할 때마다 오래된 것부터 정리
let mapPuts = 0;
function trimMap(c){
  if(++mapPuts % 50) return;
  c.keys().then(ks => { if(ks.length > MAP_MAX) return Promise.all(ks.slice(0, ks.length - MAP_MAX).map(k => c.delete(k))); });
}
