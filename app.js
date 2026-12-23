/* ═══════════════════════════════════════════════
   NEON SKY — 앱 로직
   1. 설정·저장소           2. 공통 도구·API
   3. 도시 매칭·배경 사진     4. 주변 명소(위키데이터)·여행 추천(위키보이지)
   5. 날씨 화면              6. 지도(OpenFreeMap)
   7. 지역 설정 시트         8. 연결 점검
   9. 공유·설치·시작
   ═══════════════════════════════════════════════ */
{
const CFG = Object.assign({ defaultPlace:{name:'서울',lat:37.5665,lon:126.978}, googleMapsKey:'', refreshMinutes:30,
  mapStyle:'https://tiles.openfreemap.org/styles/liberty' }, window.NEON_CONFIG || {});
const CITIES = window.NEON_CITIES || [];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 위젯 모드: 주소에 ?widget=1 이 붙으면 작은 카드만 보여줌 (바탕화면에 작게 띄우기용)
const WIDGET = new URLSearchParams(location.search).has('widget');
if(WIDGET) document.documentElement.classList.add('widget');
/* ── 다국어 ── */
const LG = window.NEON_LANG;
const t = (k, v) => LG.t(k, v);
const langStore = (() => { try{ return JSON.parse(localStorage.getItem('neon_lang') || 'null'); }catch(e){ return null; } })();
const urlLang = new URLSearchParams(location.search).get('lang');
let langChoice = langStore || 'auto';
let LANG = LG.setLang(LG.pickLang([urlLang]) || (langStore && langStore !== 'auto' ? langStore : null) || LG.pickLang(navigator.languages || [navigator.language]) || 'en');
const isKo = () => LANG === 'ko';
const titleCase = s => String(s || '').toLowerCase().replace(/(^|[\s\-(.'])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
// 브라우저가 그 언어의 시간 표기를 모르면(몽골어·크메르어 등 일부) 24시간 숫자 표기로
const intlLang = () => { try{ return Intl.DateTimeFormat.supportedLocalesOf([LANG]).length ? LANG : 'en-GB'; }catch(e){ return 'en-GB'; } };
const fmtHour = hr => { try{ return new Intl.DateTimeFormat(intlLang(), Object.assign({hour: 'numeric', timeZone: 'UTC'}, LANG === 'ko' ? {hourCycle: 'h23'} : {})).format(Date.UTC(2020, 0, 1, hr)); }catch(e){ return hr + ':00'; } };
const fmtTime = d => { try{ return d.toLocaleTimeString(intlLang(), {hour: '2-digit', minute: '2-digit'}); }catch(e){ return d.toTimeString().slice(0, 5); } };
const fmtStamp = d => { try{ return d.toLocaleString(intlLang(), {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'}); }catch(e){ return d.toISOString().slice(5, 16).replace('T', ' '); } };

// Wikidata 이름표(지금 언어) — 도시·랜드마크·추천 장소 이름을 그 나라 말로
// 원칙: 화면의 이름·설명은 "보고 있는 나라 말"이 아니라 "설정한 언어"로 보여 줌
const LANG_CHAIN = {'zh-CN': ['zh-hans', 'zh-cn', 'zh'], 'zh-TW': ['zh-hant', 'zh-tw', 'zh-hk', 'zh'], fil: ['tl', 'fil'], nb: ['nb', 'no'], sr: ['sr', 'sr-ec'], pt: ['pt', 'pt-br']};
const wdChain = () => LANG_CHAIN[LANG] || [LANG];
const wdLangs = () => [...new Set([...wdChain(), 'mul', 'en'])].join(',');
// 로마자를 쓰지 않는 언어의 글자 범위 [처음, 끝 다음) — 번역 결과와 지도 글자가 정말 그 언어인지 확인할 때 사용
const SCRIPTS = {ko: [0xAC00, 0xD7A4], ja: [0x3040, 0xA000], zh: [0x4E00, 0xA000], th: [0x0E00, 0x0E80], km: [0x1780, 0x1800], lo: [0x0E80, 0x0F00], my: [0x1000, 0x10A0],
  ar: [0x0600, 0x0700], fa: [0x0600, 0x0700], he: [0x0590, 0x0600], ru: [0x0400, 0x0500], uk: [0x0400, 0x0500], bg: [0x0400, 0x0500], mk: [0x0400, 0x0500], sr: [0x0400, 0x0500],
  mn: [0x0400, 0x0500], el: [0x0370, 0x0400], ka: [0x10A0, 0x1100], hy: [0x0530, 0x0590]};
const scriptOf = () => SCRIPTS[LANG.split('-')[0]] || null;   // null = 로마자 언어
const inMyScript = s => { const r = scriptOf(); return !r || [...String(s)].some(c => { const n = c.codePointAt(0); return n >= r[0] && n < r[1]; }); };
const isMyLang = tag => !tag || LANG === 'en' || wdChain().includes(tag) || (tag === 'mul' && !scriptOf());
let wdMem = {}, wdMemKey = '';
async function wdLabels(ids){
  ids = [...new Set(ids.filter(Boolean))];
  const lg = LANG, bucket = 'wdl3_' + lg, out = {};
  if(wdMemKey !== bucket){ wdMem = store.get(bucket, {}); wdMemKey = bucket; }
  const have = wdMem, chain = wdChain(), order = [...chain, 'mul', 'en'];
  const need = ids.filter(q => { if(have[q]) out[q] = have[q]; return !have[q]; });
  for(let i = 0; i < need.length; i += 50){
    try{
      const d = await getJSON('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=labels|sitelinks' +
        '&languages=' + [...new Set(order)].join('|') + '&sitefilter=' + LG.wiki() + 'wiki&ids=' + need.slice(i, i + 50).join('|'), 12000);
      Object.entries(d.entities || {}).forEach(([q, e]) => {
        const k = order.find(x => e.labels && e.labels[x]), l = k && e.labels[k];
        const sl = e.sitelinks && e.sitelinks[LG.wiki() + 'wiki'];
        // 이름표는 없어도 그 언어 위키백과 문서가 있으면 문서 제목이 곧 그 언어 이름
        const own = !!l && (chain.includes(k) || lg === 'en' || (k === 'mul' && !SCRIPTS[lg.split('-')[0]]));
        const viaWiki = !own && sl ? sl.title.replace(/\s*\([^)]*\)$/, '') : '';
        out[q] = have[q] = {l: viaWiki || (l ? l.value : ''), own: own || !!viaWiki, w: sl ? sl.title : ''};
      });
    }catch(e){}
  }
  if(need.length){ const ks = Object.keys(have); while(ks.length > 1200) delete have[ks.shift()]; store.set(bucket, have); }
  return out;
}
/* 자동 번역: 캐시 → 크롬/엣지 내장 번역(PC, 무제한) → MyMemory(무료, 하루 한도 있음) → 실패하면 원문
   mtGet(원문) 이 있으면 번역 성공, 없으면 아직이거나 실패 */
let translatorP = {}, translatorBad = false, mtOff = 0;
const mtMem = {}, mtNo = new Set();
const decodeEnt = s => { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const mtBucket = src => 'mt_' + src + '_' + LG.mt();
const mtCache = b => mtMem[b] ||= store.get(b, {});
const mtGet = (s, src = 'en') => mtCache(mtBucket(src))[s] || '';
const mtOpt = src => ({sourceLanguage: src, targetLanguage: LANG === 'zh-TW' ? 'zh-Hant' : LANG === 'zh-CN' ? 'zh' : LG.mt().split('-')[0]});
async function deviceTranslator(src){
  if(!('Translator' in self) || translatorBad) return null;
  const k = mtBucket(src), opt = mtOpt(src);
  try{
    if(await withTimeout(Translator.availability(opt), 1500) !== 'available') return null;
    return await withTimeout(translatorP[k] ||= Translator.create(opt), 4000);
  }catch(e){ delete translatorP[k]; return null; }
}
async function translateAll(texts, from){
  const to = LG.mt(), src = from === 'ko' ? 'ko' : 'en';
  if(!texts.length || to === src || (src === 'en' && LANG === 'en')) return texts.slice();
  const bucket = mtBucket(src), cache = mtCache(bucket), scr = scriptOf();
  const okScript = s => !scr || [...s].some(c => { const n = c.codePointAt(0); return n >= scr[0] && n < scr[1]; });
  const todo = [...new Set(texts.filter(s => s && !cache[s] && !mtNo.has(bucket + s)))];
  if(todo.length){
    const tr = await deviceTranslator(src);
    let failed = 0;
    const one = async s => {
      let r = null, answered = false;
      if(tr){ try{ r = await withTimeout(tr.translate(s), 5000); answered = true; }catch(e){ translatorBad = true; } }
      if(r && !okScript(r)) r = null;
      if(!r){
        if(failed > 1 || Date.now() < mtOff) return;
        try{
          const d = await getJSON('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(s.slice(0, 480)) + '&langpair=' + src + '|' + to, 9000);
          r = d && d.responseStatus == 200 && d.responseData && d.responseData.translatedText;
          if(!r || /MYMEMORY WARNING|QUERY LENGTH|INVALID/i.test(r)){ r = null; failed++; } else answered = true;
        }catch(e){ r = null; failed++; }
        if(failed > 1) mtOff = Date.now() + 600000;   // 하루 한도를 다 썼거나 연결이 안 되면 10분 쉼
        if(r && !okScript(r)) r = null;               // 영어가 그대로 돌아온 '가짜 번역'은 버림
      }
      if(r) cache[s] = decodeEnt(stripTags(r)); else if(answered) mtNo.add(bucket + s);
    };
    for(let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(one));   // 4개씩 동시에
    const ks = Object.keys(cache); while(ks.length > 1500) delete cache[ks.shift()];
    store.set(bucket, cache);
  }
  return texts.map(s => cache[s] || s);
}
// PC 크롬·엣지: 번역 언어팩이 아직 없으면 사용자가 화면을 한 번 누를 때 받아 둠 (무료, 그 뒤로는 기기 안에서 무제한 번역)
let packAsked = '';
async function armTranslator(){
  if(LANG === 'en' || !('Translator' in self) || packAsked === LANG || (navigator.connection && navigator.connection.saveData)) return;
  packAsked = LANG;
  const lg = LANG, opt = mtOpt('en'), k = mtBucket('en');
  let av = ''; try{ av = await withTimeout(Translator.availability(opt), 3000); }catch(e){}
  if(av !== 'downloadable' && av !== 'downloading') return;
  document.addEventListener('click', () => {
    if(LANG !== lg) return;
    let c; try{ c = Translator.create(opt); }catch(e){ return; }
    c.then(tr => { translatorP[k] = Promise.resolve(tr); mtNo.clear(); mtOff = 0; if(LANG === lg){ scheduleNear(); if(tipsData) drawTips(); harvestMap(); } }, () => {});
  }, {once: true, capture: true});
}
// 사진 이름: 한국어면 그대로, 다른 언어면 번역된 이름(dn)이 올 때까지 비워 둠
// 주변 명소 사진(p.x)은 명소 목록과 같은 이름. 설정한 언어 이름이 없으면 빈 값 → 화면에는 도시 이름을 대신 표시
setTimeout(() => { try{ Object.keys(localStorage).filter(k => /^neon_(wdl_|stile$|sights2$|sights$)/.test(k)).forEach(k => localStorage.removeItem(k)); }catch(e){} }, 0);
const photoName = p => p.x ? (nearName(p.x).ok ? nearName(p.x).main : '') : p.dn || (isKo() && !p.hq ? p.name : (p.file ? '' : p.name));
const lmText = p => photoName(p) || $('cityKo').textContent;
// 화면에 보여줄 도시 이름 (지금 언어)
const cityLabel = c => isKo() ? c.ko : (((wdMemKey === 'wdl3_' + LANG ? wdMem : store.get('wdl3_' + LANG, {}))[c.q] || {}).l || titleCase(c.en));

const stripTags = h => { const d = document.createElement('div'); d.innerHTML = String(h || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

/* ───────── 1. 설정·저장소 ───────── */
const store = {
  get(k, d){ try{ const v = localStorage.getItem('neon_' + k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('neon_' + k, JSON.stringify(v)); }catch(e){} }
};
// 오래된 캐시가 저장 공간을 다 쓰지 않게 키 개수 제한
function cacheSet(bucket, key, val, max = 60){
  const c = store.get(bucket, {}); c[key] = val;
  const ks = Object.keys(c); while(ks.length > max) delete c[ks.shift()];
  store.set(bucket, c);
}
const cacheGet = (bucket, key) => store.get(bucket, {})[key];
const round4 = n => Math.round(n * 1e4) / 1e4;
const samePlace = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-3 && Math.abs(a.lon - b.lon) < 1e-3;
function placeFromURL(){
  const p = new URLSearchParams(location.search);
  const lat = parseFloat(p.get('lat')), lon = parseFloat(p.get('lon'));
  if(!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name: (p.get('name') || t('sharedPlace')).slice(0, 24), lat: round4(lat), lon: round4(lon) };
}
let places = store.get('places', []);
let current = placeFromURL() || store.get('current', null) || CFG.defaultPlace;
let lastLoad = 0;

/* ───────── 2. 공통 도구·API ───────── */
async function getJSON(url, ms = 12000, opt = {}){
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try{
    const r = await fetch(url, Object.assign({signal: ctl.signal}, opt));
    if(!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  }catch(e){ if(e.name === 'AbortError') throw new Error(t('timeout')); throw e; }
  finally { clearTimeout(tm); }
}
const API = {
  weather: (lat, lon) => 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
    '&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2&wind_speed_unit=ms',
  air: (lat, lon, domain = 'auto') => 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lat + '&longitude=' + lon +
    '&current=pm10,pm2_5&hourly=pm10,pm2_5&timezone=auto&forecast_days=2&domains=' + domain,
  geo: q => 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) + '&count=8&language=' + LANG.split('-')[0] + '&format=json',
  // OSM Nominatim: 사용자가 직접 누른 검색·지도 선택에만 사용 (자동완성 금지 정책), 결과는 저장해 재사용
  nomSearch: q => 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=' + LANG + '&q=' + encodeURIComponent(q),
  nomReverse: (lat, lon) => 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=' + LANG + '&lat=' + lat + '&lon=' + lon,
  sparql: q => 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q),
  voy: p => 'https://en.wikivoyage.org/w/api.php?format=json&origin=*&' + p
};
function shortName(r){
  const a = r.address || {};
  const big = a.city || a.county || a.town || a.province || a.state || '';
  const small = a.suburb || a.quarter || a.neighbourhood || a.city_district || a.village || a.borough || '';
  const n = [big, small].filter(Boolean).join(' ');
  return (n || r.name || (r.display_name || '').split(',')[0] || t('selectedPlace')).slice(0, 24);
}
async function reverseInfo(lat, lon){
  const ck = LANG + lat.toFixed(3) + ',' + lon.toFixed(3);
  const hit = cacheGet('rev', ck); if(hit) return hit;
  const r = await getJSON(API.nomReverse(lat, lon), 8000);
  const info = { name: shortName(r), country: (r.address && r.address.country) || '' };
  cacheSet('rev', ck, info, 100);
  return info;
}
function showErr(msg){ const e = $('err'); e.textContent = msg || ''; e.classList.toggle('show', !!msg); }
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3000); }
const josa = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '은' : '는'; };

/* ───────── 3. 도시 매칭·배경 사진 ───────── */
function km(a, b){
  const R = 6371, t = x => x * Math.PI / 180;
  const dLat = t(b.lat - a.lat), dLon = t(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// 이름이 도시 별칭을 포함하면 그 도시, 아니면 반경 안에서 (거리/반경)이 가장 작은 도시
function matchCity(p){
  const name = (p.name || '').toLowerCase();
  let best = null, score = Infinity;
  for(const c of CITIES){
    const d = km(p, c);
    if(d > c.r * 1.6) continue;
    const named = c.alias.some(a => name.includes(a.toLowerCase()));
    const s = named ? -1 : d / c.r;
    if(s < score && (named || d <= c.r)){ score = s; best = c; }
  }
  return best;
}
const cityPhotos = c => c.photos || [{file: c.photo, name: c.landmark}];

// 배경 사진 크기: 화면(세로 화면이면 높이 기준)을 꽉 채우는 데 필요한 픽셀을 계산해서
// 위키미디어 표준 크기(1280·1920·3840) 중 하나로 받아요. 데이터 절약 모드·느린 망이면 1920까지만.
const PHOTO_W = (() => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const need = Math.max(innerWidth, WIDGET ? 0 : (screen.width || 0), innerHeight * 1.5) * dpr * 1.08;   // 창을 키울 때를 대비해 화면 너비도 고려 (위젯 창 제외)
  const c = navigator.connection || {};
  const slow = c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '');
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width || innerWidth, screen.height || innerHeight) < 600;
  const wifi = c.type === 'wifi' || c.type === 'ethernet';
  // 세로로 긴 휴대폰 화면은 사진 '높이'가 모자라 1920이면 흐려 보여요 → 3840.
  // 단, 데이터 절약 모드·느린 망·모바일 데이터로 확인되면(Android) 1920
  if(phone) return (slow || c.type === 'cellular') ? 1920 : need <= 2050 ? 1920 : 3840;
  return need <= 1300 ? 1280 : (need <= 2700 || slow) ? 1920 : 3840;   // 3840은 4K급 화면만 (서버에서 즉석 생성돼 느릴 때가 많음)
})();
// 배경으로 쓰기에 충분히 큰 원본인지 (작은 원본을 늘리면 흐릿해져요)
const bigEnough = m => !m || !m.w ? true : (m.w >= 1600 && m.h >= 1000) || (m.h > m.w && m.w >= 1200);
const metaKey = f => f + '@' + PHOTO_W;
function toMeta(ii){
  const m = ii.extmetadata || {};
  return { src: ii.thumburl || ii.url, page: ii.descriptionurl, w: ii.width || 0, h: ii.height || 0,
    artist: stripTags(m.Artist && m.Artist.value).slice(0, 60) || '?',
    license: stripTags(m.LicenseShortName && m.LicenseShortName.value) || '' };
}
// 여러 사진 정보를 한 번에(최대 50장) 받아 저장
async function photoMetaBatch(files){
  const out = {}, need = [];
  [...new Set(files.filter(Boolean))].forEach(f => { const hit = cacheGet('photos', metaKey(f)); if(hit && hit.w) out[f] = hit; else need.push(f); });
  for(let i = 0; i < need.length; i += 40){
    const part = need.slice(i, i + 40);
    const d = await getJSON('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo' +
      '&iiprop=url|size|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&iiurlwidth=' + PHOTO_W +
      '&titles=' + encodeURIComponent(part.map(f => 'File:' + f).join('|')), 12000);
    const q = d.query || {}, back = {};
    part.forEach(f => back['File:' + f] = f);
    (q.normalized || []).forEach(n => { if(back[n.from]) back[n.to] = back[n.from]; });
    Object.values(q.pages || {}).forEach(pg => {
      const f = back[pg.title] || (part.length === 1 ? part[0] : null);
      if(f && pg.imageinfo){ out[f] = toMeta(pg.imageinfo[0]); cacheSet('photos', metaKey(f), out[f], 120); }
    });
  }
  return out;
}
async function photoMeta(file){
  const r = await photoMetaBatch([file]);
  if(!r[file]) throw new Error('no photo');
  return r[file];
}
const thumbOf = (file, w = 160) => 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file) + '?width=' + w;

let bgToken = 0, bgFile = null, bgStatus = 'stWait';
// 지금 사진을 뒤 레이어에 그대로 남기고, 새 사진을 위에서 천천히 겹쳐 보여줌
let fadeTimer = null;
function crossfadeTo(src, token){
  const img = $('bgImg'), prev = $('bgPrev');
  clearTimeout(fadeTimer);
  if(img.classList.contains('on') && img.currentSrc){
    prev.style.transform = getComputedStyle(img).transform;   // 움직이던 위치 그대로 멈춘 채
    prev.src = img.currentSrc; prev.classList.add('on');
  }
  img.classList.remove('on');
  img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
  img.src = src;
  const show = () => { if(token !== bgToken) return; requestAnimationFrame(() => requestAnimationFrame(() => {
    img.classList.add('on');
    fadeTimer = setTimeout(() => prev.classList.remove('on', 'lq'), 1700);
    updateBgUI();
  })); };
  (img.decode ? img.decode() : Promise.resolve()).then(show, show);
}
async function setBackground(file){
  if(file && file === bgFile && $('bgImg').classList.contains('on')) return;
  bgFile = file;
  const token = ++bgToken, img = $('bgImg');
  if(!file){ img.classList.remove('on'); $('photoCredit').textContent = ''; bgStatus = 'stNone'; return; }
  let m;
  try{ m = await photoMeta(file); }
  catch(e){
    if(token !== bgToken) return;
    bgStatus = 'stFail'; bgFile = null;
    $('photoCredit').innerHTML = '<span data-i18n="photoFail">' + esc(t('photoFail')) + '</span> <button class="linkbtn" id="bgRetry" data-i18n="retry">' + esc(t('retry')) + '</button>';
    $('bgRetry').onclick = () => setBackground(file);
    return;
  }
  if(token !== bgToken) return;
  // 아직 배경이 없으면: 작은 사진(약 50KB)을 먼저 흐릿하게 보여주고 고화질로 자연스럽게 교체
  if(!img.classList.contains('on') && !$('bgPrev').classList.contains('on') && /\/(3840|1920|1280)px-/.test(m.src)){
    const lq = m.src.replace(/\/(3840|1920|1280)px-/, '/500px-'), pre = new Image();
    pre.onload = () => { if(token !== bgToken || img.classList.contains('on')) return; const p = $('bgPrev'); p.src = lq; p.classList.add('on', 'lq'); };
    pre.src = lq;
  }
  const tryLoad = (src, fallback) => {
    const pre = new Image();
    pre.onload = () => {
      if(token !== bgToken) return;
      crossfadeTo(src, token); bgStatus = 'stOk';
      $('photoCredit').innerHTML = '<span data-i18n="photoBy">' + esc(t('photoBy')) + '</span> <a href="' + esc(m.page) + '" target="_blank" rel="noopener">' + esc(m.artist) + '</a>' +
        (m.license ? ' · ' + esc(m.license) : '') + ' · Wikimedia Commons';
    };
    pre.onerror = () => {
      if(token !== bgToken) return;
      if(fallback){ tryLoad(fallback, null); return; }
      bgStatus = 'stFail'; bgFile = null;
      $('photoCredit').innerHTML = '<span data-i18n="photoBlocked">' + esc(t('photoBlocked')) + '</span> <button class="linkbtn" id="bgRetry" data-i18n="retry">' + esc(t('retry')) + '</button>';
      $('bgRetry').onclick = () => setBackground(file);
    };
    pre.src = src;
  };
  tryLoad(m.src, /\/(3840|1920)px-/.test(m.src) ? m.src.replace(/\/(3840|1920)px-/, '/1280px-') : null);  // 큰 사진이 실패하면 작은 사진으로
}

// 낮·밤 판단: 그 지역의 해 높이를 계산 (날씨 서버 응답을 기다리지 않음). 해가 지평선 아래 6° 보다 높으면 낮으로 봄
function sunElevation(lat, lon, date = new Date()){
  const rad = Math.PI / 180, d = date.getTime() / 86400000 - 10957.5;           // 2000-01-01 12:00 UTC 기준 일수
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = ((gmst * 15 + lon) * rad - ra);
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}
const isDaylight = (lat, lon) => sunElevation(lat, lon) > -6;
/* 시간대별 배경: 그 지역의 해 높이 + 태양시로 새벽·아침·낮·오후·저녁·밤을 정하고 그 시간대 사진을 먼저 보여 줌
   사진 시간대(t): n=밤(야경) · e=노을·블루아워 · d=낮  — 추천 도시는 cities.js 에 사진을 직접 보고 표시해 둠 */
const NIGHT_RE = /(night|nacht|nachts|noche|nocturn|nuit|notte|notturn|ночь|ночн|야경|밤|夜景|夜|neon|illuminat|firework|vivid sydney|yoru)/i;
const DUSK_RE = /(sunset|sunrise|dusk|dawn|twilight|blue hour|golden hour|evening|abends|tramonto|coucher|crepuscul|atardecer|закат|노을|일몰|일출|夕)/i;
function photoTod(p){
  if(p.t) return p.t;
  if(p.n) return 'n';
  const s = p.file + ' ' + (p.name || '');
  return NIGHT_RE.test(s) ? 'n' : DUSK_RE.test(s) ? 'e' : 'd';
}
// 그 지역의 지금 시간대 (date 를 주면 그 시각 기준)
function dayPart(lat, lon, date = new Date()){
  const el = sunElevation(lat, lon, date);
  const solar = ((date.getUTCHours() + date.getUTCMinutes() / 60 + lon / 15) % 24 + 24) % 24;   // 태양시 (정오 = 해가 가장 높을 때)
  if(el < -6) return {part: 'night', slot: 'n', el};
  if(el < 6) return {part: solar < 12 ? 'dawn' : 'evening', slot: 'e', el};
  return {part: solar < 10 ? 'morning' : solar < 14.5 ? 'noon' : 'afternoon', slot: 'd', el};
}
// 시간대가 같은 사진 → 가까운 시간대 → 나머지 순서 (밤엔 야경 → 노을 → 낮, 저녁엔 노을 → 야경 → 낮, 낮엔 낮 → 노을 → 야경)
const TOD_ORDER = {n: ['n', 'e', 'd'], e: ['e', 'n', 'd'], d: ['d', 'e', 'n']};
let todNow = null, todManualAt = 0;
// 배경 랜드마크 넘기기 (도시 사진 + 부족하면 주변 명소 사진으로 10장까지)
const PHOTO_TARGET = 12;   // 도시 사진(최대 12장: 낮·노을·밤)이 모두 들어가게
// 고화질 기준: 긴 변 2400px 이상 + 짧은 변 1300px 이상 (큰 화면에서도 또렷)
const hiRes = m => !!(m && m.w && Math.max(m.w, m.h) >= 2400 && Math.min(m.w, m.h) >= 1300);
const goodRes = m => !!(m && m.w && Math.max(m.w, m.h) >= 2000);
let curPhotos = [], photoIdx = 0, photoTimer = null, photoGen = 0, refineSeq = 0, shownGen = -1;
let basePhotos = [], sightPool = [], hqPool = [], pinnedPhotos = [];
function updateNav(){
  $('lmNav').hidden = curPhotos.length < 2;
  $('lmCount').textContent = curPhotos.length ? (photoIdx + 1) + '/' + curPhotos.length : '';
}
function setPhotos(list){
  photoGen++; sightPool = []; hqPool = []; pinnedPhotos = [];
  basePhotos = list.filter(p => p && p.file);
  curPhotos = todSort(basePhotos);
  renderTod();
  photoIdx = 0; updateNav();
  clearInterval(photoTimer);
  if(curPhotos.length){ $('landmark').textContent = lmText(curPhotos[0]); refinePhotos(); }   // 크기 확인 후 첫 사진 표시
  else setBackground(null);
  if(current && isFinite(current.lat)) findHQ(current.lat, current.lon, photoGen);
}
// 주변 명소 사진 후보 (품질 확인 후 모자란 만큼 채움)
function offerSights(list){
  sightPool = list.slice(0, 24).map(x => ({file: x.file, name: x.name, x, sight: true}));
  if(!curPhotos.length){ curPhotos = sightPool.slice(0, PHOTO_TARGET); photoIdx = 0; updateNav(); }
  refinePhotos();
}
/* 위키미디어 공용의 '우수 사진(Quality images)·특집 사진(Featured pictures)' 가운데
   그 도시 8km 안에서 찍은 가로 2400px 이상 사진을 찾아 고화질 후보로 씀 */
const HQ_BAD = /(interior|inside|innen|ceiling|organ|altar|stained|window|detail|portrait|insect|bird|butterfl|flower|blossom|dog|\bcat\b|museum|exhibit|sculpt|statue|mosaic|fresco|painting|close-?up|macro|food|dish|\bcar\b|\bbus\b|tram|train|locomotive|aircraft|airplane|airbus|boeing|ship|boat|people|woman|\bman\b|girl|\bboy\b|parade|concert|crowd|beetle|\bbee\b|spider|fung|lichen|leaf|leaves|squirrel|duck|swan|gull|pigeon|horse|cemetery|grave|tomb|manhole|sign\b|plaque|coin|map\b)/i;
function cleanTitle(f){
  return f.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ')
    .replace(/\b(DSC|IMG|DSCF|P\d{3}|_MG)[ _-]?\d+\b/gi, '').replace(/\b\d{4}[-. ]\d{2}[-. ]\d{2}\b/g, '').replace(/\b\d{8}\b/g, '')
    .replace(/\((cropped|edit(ed)?|\d+)\)/gi, '').replace(/\s+-\s*$/,'').replace(/[\s,-]+\d{1,4}$/, '').replace(/\s{2,}/g, ' ').trim();
}
async function findHQ(lat, lon, gen){
  const ck = lat.toFixed(2) + ',' + lon.toFixed(2) + '@' + PHOTO_W;
  let list = cacheGet('hq', ck);
  if(!list){
    try{
      const q = 'nearcoord:8km,' + lat.toFixed(4) + ',' + lon.toFixed(4) + ' filetype:bitmap filew:>2399 incategory:Featured_pictures_on_Wikimedia_Commons|Quality_images';
      const d = await getJSON('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=50' +
        '&prop=imageinfo&iiprop=url|size|extmetadata&iiextmetadatafilter=Artist|LicenseShortName|ObjectName&iiurlwidth=' + PHOTO_W +
        '&gsrsearch=' + encodeURIComponent(q), 12000);
      const pages = Object.values((d.query || {}).pages || {}).sort((x, y) => (x.index || 0) - (y.index || 0));
      list = [];
      for(const pg of pages){
        const ii = pg.imageinfo && pg.imageinfo[0]; if(!ii || !pg.title) continue;
        const f = pg.title.replace(/^File:/, ''), m = toMeta(ii);
        if(!hiRes(m) || m.w < m.h * 1.15 || HQ_BAD.test(f)) continue;   // 가로 사진만 (배경용)
        cacheSet('photos', metaKey(f), m, 160);
        const on = ii.extmetadata && ii.extmetadata.ObjectName && stripTags(ii.extmetadata.ObjectName.value);
        const name = cleanTitle(on && on.length < 80 ? on : f);
        if(name) list.push({file: f, name});
        if(list.length >= 16) break;
      }
      cacheSet('hq', ck, list, 40);
    }catch(e){ return; }
  }
  if(gen !== photoGen) return;
  hqPool = list.map(x => ({file: x.file, name: x.name, dn: LANG === 'en' ? x.name : mtGet(x.name), hq: true}));
  refinePhotos();
  // 사진 제목은 기기 안 번역(무제한)이 될 때만 번역하고, 아니면 도시 이름으로 표시 (무료 번역 한도는 명소 이름에 먼저 씀)
  if(LANG !== 'en' && hqPool.length) deviceTranslator('en').then(d => { if(!d) return; return translateAll(hqPool.map(x => x.name), 'en').then(tr => {
    if(gen !== photoGen) return;
    hqPool.forEach(x => { x.dn = mtGet(x.name); const c = curPhotos.find(p => p.file === x.file); if(c && c.hq) c.dn = x.dn; });
    if(curPhotos[photoIdx] && curPhotos[photoIdx].hq) $('landmark').textContent = lmText(curPhotos[photoIdx]);
  }); }).catch(() => {});
}
// 후보를 모아 10장 고르기: 고화질 도시 사진 → 꽤 큰 도시 사진 → 고화질 공용 사진 → 나머지 도시 사진 → 주변 명소
async function refinePhotos(){
  const gen = photoGen, seq = ++refineSeq;
  const start = () => { if(gen === photoGen && shownGen !== gen && curPhotos.length){ shownGen = gen; showPhoto(photoIdx); restartRotation(); } };
  let metas;
  try{ metas = await photoMetaBatch([...basePhotos, ...pinnedPhotos, ...sightPool, ...hqPool].map(p => p.file)); }catch(e){ start(); return; }
  if(gen !== photoGen) return;
  if(seq !== refineSeq){ start(); return; }
  const M = p => metas[p.file], known = p => !!M(p);
  const px = p => { const m = M(p); return m && m.w ? m.w * m.h : 0; };
  const base = basePhotos.filter(p => !p.sight && known(p));
  const sights = sightPool.filter(known);
  const pick = [], seenF = new Set(), seenN = new Set();
  const add = (arr, cap = PHOTO_TARGET) => { for(const p of arr){ if(pick.length >= cap) break; if(seenF.has(p.file) || seenN.has(p.name)) continue; seenF.add(p.file); seenN.add(p.name); pick.push(p); } };
  add(pinnedPhotos.filter(known));
  add(base.filter(p => hiRes(M(p))));
  add(base.filter(p => goodRes(M(p)) && bigEnough(M(p))));
  add(hqPool.filter(known));
  add(base.filter(p => bigEnough(M(p))));
  add(sights.filter(p => hiRes(M(p))));
  add(sights.filter(p => bigEnough(M(p))));
  // 그래도 적으면 (최소 5장) 그나마 큰 사진
  if(pick.length < Math.min(5, base.length + sights.length)) add([...base, ...sights].sort((x, y) => px(y) - px(x)), 5);
  if(!pick.length){ start(); return; }
  // 화면 순서: 도시 사진은 원래 순서대로 → 공용 고화질 → 주변 명소
  const rank = p => pinnedPhotos.includes(p) ? -1 : basePhotos.includes(p) ? basePhotos.indexOf(p) : p.hq ? 1000 + hqPool.indexOf(p) : 2000 + sightPool.indexOf(p);
  const sorted = pick.sort((x, y) => rank(x) - rank(y));
  const keep = todSort(sorted);
  const shown = shownGen === gen ? curPhotos[photoIdx] : null;
  const same = keep.length === curPhotos.length && keep.every((p, i) => p === curPhotos[i]);
  if(!same){
    curPhotos = keep;
    if(shown){
      const at = keep.findIndex(p => p.file === shown.file);
      // 지금 시간대에 더 맞는 사진이 새로 들어왔으면 그 사진으로 (손으로 고른 직후는 제외)
      const better = todNow && photoTod(shown) !== todNow.slot && keep[0] && photoTod(keep[0]) === todNow.slot && !pinnedPhotos.includes(shown) && Date.now() - todManualAt > 3 * 60000;
      if(at >= 0 && !better){ photoIdx = at; updateNav(); } else showPhoto(0);
      restartRotation();
    } else photoIdx = 0;
    if(!isKo()) localizeSightNames();
  }
  start();
}
function showPhoto(i){
  if(!curPhotos.length) return;
  photoIdx = (i + curPhotos.length) % curPhotos.length;
  $('landmark').textContent = lmText(curPhotos[photoIdx]);
  updateNav();
  setBackground(curPhotos[photoIdx].file);
  if(BGV.on) updateBgUI();
  // 앞뒤 사진을 미리 받아 두어 넘길 때 끊김 없이
  if(curPhotos.length > 1) setTimeout(() => {
    [photoIdx + 1, photoIdx - 1].forEach(k => {
      const p = curPhotos[(k + curPhotos.length) % curPhotos.length];
      if(p) photoMeta(p.file).then(m => { const im = new Image(); im.decoding = 'async'; im.src = m.src; }).catch(() => {});
    });
  }, 2500);
}
// 지금 시간대에 맞게 사진 순서 정하기 (고정한 사진은 맨 앞 유지)
function todSort(list){
  const tn = current && isFinite(current.lat) ? dayPart(current.lat, current.lon) : {slot: 'd', part: 'noon'};
  todNow = tn;
  const order = TOD_ORDER[tn.slot];
  const pin = list.filter(p => pinnedPhotos.includes(p)), rest = list.filter(p => !pinnedPhotos.includes(p));
  return [...pin, ...order.flatMap(sl => rest.filter(p => photoTod(p) === sl))];
}
// 자동으로 넘길 범위: 지금 시간대 사진 (2장 미만이면 가까운 시간대까지)
function rotationSet(){
  if(!todNow || curPhotos.length < 2) return curPhotos.length;
  const order = TOD_ORDER[todNow.slot];
  let n = curPhotos.filter(p => pinnedPhotos.includes(p) || photoTod(p) === order[0]).length;
  if(n < 2) n = curPhotos.filter(p => pinnedPhotos.includes(p) || photoTod(p) !== order[2]).length;
  return Math.max(2, Math.min(n, curPhotos.length));
}
function restartRotation(){
  clearInterval(photoTimer);
  if(curPhotos.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    photoTimer = setInterval(() => {
      if(document.visibilityState !== 'visible') return;
      const n = rotationSet();
      showPhoto(photoIdx + 1 < n ? photoIdx + 1 : 0);
    }, 20000);
}
const stepPhoto = d => { if(curPhotos.length < 2) return; todManualAt = Date.now(); showPhoto(photoIdx + d); restartRotation(); };
// 시간대 표시 (예: 🌇 저녁 · 현지 18:42) + 1분마다 확인해서 시간대가 바뀌면 그 시간대 사진으로 부드럽게 전환
const TOD_ICON = {dawn: '🌅', morning: '🌤️', noon: '☀️', afternoon: '🌤️', evening: '🌇', night: '🌙'};
const TOD_KEY = {dawn: 'todDawn', morning: 'todMorning', noon: 'todNoon', afternoon: 'todAfternoon', evening: 'todEvening', night: 'todNight'};
let tzOffset = null;   // 날씨 서버가 알려 준 그 지역 시차(초)
function localClock(){
  if(tzOffset == null) return '';
  const d = new Date(Date.now() + tzOffset * 1000);
  return fmtTime(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()));
}
function renderTod(){
  const el = $('tod'); if(!el) return;
  if(!current || !isFinite(current.lat)){ el.hidden = true; return; }
  const tn = dayPart(current.lat, current.lon), clk = localClock();
  el.hidden = false;
  el.dataset.part = tn.part;
  el.innerHTML = `<span aria-hidden="true">${TOD_ICON[tn.part]}</span> ${esc(t(TOD_KEY[tn.part]))}${clk ? ` <small>${esc(t('todLocal', {t: clk}))}</small>` : ''}`;
  el.title = t('todTip');
}
function checkTod(){
  renderTod();
  if(!current || !isFinite(current.lat) || curPhotos.length < 2) return;
  const tn = dayPart(current.lat, current.lon);
  if(todNow && tn.slot === todNow.slot) return;
  if(Date.now() - todManualAt < 3 * 60000) return;       // 방금 손으로 넘겼으면 조금 기다림
  const shown = curPhotos[photoIdx];
  curPhotos = todSort(curPhotos);
  const first = curPhotos[0];
  if(first && shown && first.file !== shown.file && photoTod(shown) !== tn.slot) showPhoto(0);
  else { photoIdx = Math.max(0, curPhotos.indexOf(shown)); updateNav(); }
  restartRotation();
}
setInterval(() => { if(document.visibilityState === 'visible') checkTod(); }, 60000);
// 시험·문제 확인용 (화면에는 영향 없음)
window.NEON_STATE = () => ({tods: curPhotos.map(photoTod).join(''), idx: photoIdx, shown: curPhotos[photoIdx] ? photoTod(curPhotos[photoIdx]) : '', first: curPhotos[0] ? photoTod(curPhotos[0]) : '', n: curPhotos.length, rot: rotationSet()});
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') checkTod(); });
$('lmNext').onclick = () => stepPhoto(1);
$('lmPrev').onclick = () => stepPhoto(-1);
// 키보드 ← → (입력 중이거나 창이 열려 있을 땐 무시)
document.addEventListener('keydown', e => {
  if(e.altKey || e.ctrlKey || e.metaKey || !$('sheetBg').hidden || !$('langBg').hidden || !$('weekBg').hidden || !$('geoAsk').hidden) return;
  if(/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
  if(e.key === 'ArrowRight') stepPhoto(LG.dir === 'rtl' ? -1 : 1);
  else if(e.key === 'ArrowLeft') stepPhoto(LG.dir === 'rtl' ? 1 : -1);
});
// 휴대폰: 도시 이름 부분을 좌우로 밀어서 넘기기
(() => {
  let sx = 0, sy = 0, on = false;
  const area = document.querySelector('.where');
  if(!area) return;
  area.addEventListener('touchstart', e => { if(e.touches.length !== 1) return; on = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, {passive: true});
  area.addEventListener('touchend', e => {
    if(!on) return; on = false;
    const t0 = e.changedTouches[0], dx = t0.clientX - sx, dy = t0.clientY - sy;
    if(Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepPhoto((dx < 0) !== (LG.dir === 'rtl') ? 1 : -1);
  }, {passive: true});
})();

/* ── 배경 전체 보기: 맨 위에서 더 당기거나(폰) 위로 더 굴리면(PC) 화면 요소가 내려가며 사진만 남음 ── */
const BGV = {on: false, p: 0, drag: false};
const uiEls = () => document.querySelectorAll('body > header.bar, body > nav.chips, body > section.hero, body > main, body > footer');
uiEls().forEach(el => el.classList.add('ui'));
function updateBgUI(){
  const ph = curPhotos[photoIdx];
  $('bgName').textContent = ph ? lmText(ph) : '';
  $('bgCity').textContent = $('cityKo').textContent;
  $('bgCount').textContent = curPhotos.length > 1 ? (photoIdx + 1) + ' / ' + curPhotos.length : '';
  $('bgPrevBtn').hidden = $('bgNextBtn').hidden = curPhotos.length < 2;
  $('bgCredit').innerHTML = $('photoCredit').innerHTML;
}
function setPull(p){   // 0~1: 당기는 정도 (손가락을 따라감)
  BGV.p = p;
  document.documentElement.style.setProperty('--pull', p.toFixed(4));
}
function enterBg(){
  if(BGV.on || WIDGET || !$('bgImg').classList.contains('on')) { springBack(); return; }
  BGV.on = true; updateBgUI();
  const h = document.documentElement;
  h.classList.remove('dragging'); h.classList.add('bgview', 'noscroll');
  setPull(1);
  $('bgUI').setAttribute('aria-hidden', 'false');
  uiEls().forEach(el => el.setAttribute('inert', ''));
  setTimeout(() => $('bgBack').focus({preventScroll: true}), 400);
  hideHint(true);
}
function exitBg(){
  if(!BGV.on) return;
  BGV.on = false;
  const h = document.documentElement;
  h.classList.remove('dragging', 'bgview', 'noscroll');
  setPull(0);
  $('bgUI').setAttribute('aria-hidden', 'true');
  uiEls().forEach(el => el.removeAttribute('inert'));
}
function springBack(){ document.documentElement.classList.remove('dragging'); setPull(0); }
$('bgOpen').onclick = enterBg;
$('bgBack').onclick = exitBg;
$('bgPrevBtn').onclick = () => { stepPhoto(-1); };
$('bgNextBtn').onclick = () => { stepPhoto(1); };
$('bgUI').addEventListener('click', e => { if(e.target === $('bgUI')) $('bgUI').classList.toggle('quiet'); });   // 빈 곳을 누르면 글자 숨김/표시
document.addEventListener('keydown', e => {
  if(BGV.on && (e.key === 'Escape' || e.key === 'ArrowDown' || e.key === 'PageDown')){ exitBg(); e.preventDefault(); return; }
  if(!BGV.on && (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') && atTop() && !blocked() && !e.repeat &&
     !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && performance.now() - topSince > 250){ enterBg(); e.preventDefault(); }
});
const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;
const blocked = () => WIDGET || !$('sheetBg').hidden || !$('langBg').hidden || !$('viewer').hidden || !$('weekBg').hidden || !$('geoAsk').hidden;
// PC: 맨 위에 '머문 상태'에서 위로 더 굴리면 (관성 스크롤로 맨 위에 닿은 경우는 제외)
let topSince = atTop() ? 0 : Infinity, wheelAcc = 0, wheelTimer = null;
addEventListener('scroll', () => { if(atTop()){ if(topSince === Infinity) topSince = performance.now(); } else topSince = Infinity; }, {passive: true});
// 휠 한 칸(트랙패드 한 번 쓸기)만으로 열고 닫힘.
// 스크롤하다 관성으로 맨 위에 닿은 경우는 제외: '맨 위에서 새로 시작한' 휠 동작만 인정
// (휠 신호가 0.18초 이상 끊겼다가 다시 시작되면 새 동작으로 봄)
let bgLock = 0, lastWheel = 0, gestureOk = false;
addEventListener('wheel', e => {
  if(blocked()) return;
  const now = performance.now(), gap = now - lastWheel;
  lastWheel = now;
  // 브라우저마다 휠 단위가 달라서(파이어폭스는 '줄' 단위) 픽셀로 맞춤
  const dyPx = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
  if(gap > 180){ wheelAcc = 0; gestureOk = BGV.on || (atTop() && now - topSince > 120); }
  if(now < bgLock || !gestureOk) return;
  if(BGV.on){
    if(dyPx > 0){ wheelAcc += dyPx; if(wheelAcc >= 20){ wheelAcc = 0; bgLock = now + 600; gestureOk = false; exitBg(); topSince = now; } }
    return;
  }
  if(!atTop() || dyPx >= 0){ wheelAcc = 0; return; }
  wheelAcc += -dyPx;
  if(wheelAcc >= 20){ wheelAcc = 0; bgLock = now + 600; gestureOk = false; enterBg(); }
}, {passive: true});
// 폰·태블릿: 맨 위에서 아래로 당기기 (고무줄처럼 따라오다 놓으면 열림)
(() => {
  let y0 = 0, x0 = 0, track = false, dy = 0, mode = '';
  const rubber = d => 1 - 1 / (d / 260 + 1);   // 당길수록 덜 따라오는 iOS식 저항
  addEventListener('touchstart', e => {
    if(blocked() || e.touches.length !== 1) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0;
    mode = BGV.on ? 'view' : (atTop() ? 'pull' : ''); track = !!mode;
  }, {passive: true});
  addEventListener('touchmove', e => {
    if(!track) return;
    dy = e.touches[0].clientY - y0;
    const dx = e.touches[0].clientX - x0;
    if(mode === 'pull'){
      if(dy <= 0 || Math.abs(dx) > Math.abs(dy)){ if(BGV.p) springBack(); return; }
      document.documentElement.classList.add('dragging');
      setPull(Math.min(1, rubber(dy) * 1.8));
    }
  }, {passive: true});
  addEventListener('touchend', e => {
    if(!track) return; track = false;
    const c = e.changedTouches[0], ddx = c.clientX - x0, ddy = c.clientY - y0;
    if(mode === 'pull'){ if(ddy > 50 && Math.abs(ddy) > Math.abs(ddx)) enterBg(); else springBack(); }   // 살짝 한 번만 당겨도 열림
    else if(mode === 'view'){
      if(ddy < -40 && Math.abs(ddy) > Math.abs(ddx) * 1.3) exitBg();
      else if(Math.abs(ddx) > 50 && Math.abs(ddx) > Math.abs(ddy) * 1.5) stepPhoto((ddx < 0) !== (LG.dir === 'rtl') ? 1 : -1);
    }
  }, {passive: true});
  addEventListener('touchcancel', () => { if(track && mode === 'pull') springBack(); track = false; }, {passive: true});
})();
// 처음 두 번만: "맨 위에서 더 당기면…" 안내
function hideHint(forever){ $('pullHint').classList.remove('show'); if(forever) store.set('pullHint', 9); }
(() => {
  const n = store.get('pullHint', 0);
  if(WIDGET || n >= 2) return;
  store.set('pullHint', n + 1);
  setTimeout(() => { if(atTop() && !BGV.on && $('sheetBg').hidden) $('pullHint').classList.add('show'); setTimeout(() => hideHint(false), 4500); }, 2600);
})();

/* ───────── 4. 주변 명소(위키데이터)·여행 추천(위키보이지) ───────── */
// "가볼 만한 곳"으로 인정하는 유형 (Wikidata, 하위 분류 포함) — 관광명소·기념물·유적·박물관·성당·사찰·궁궐·성·탑·다리·산·호수·강·해변·공원·정원·폭포·섬·광장·세계유산·국립공원·동굴·화산·협곡·모스크·신사·종교건축·마천루·요새·역사지구·미술관·등대·랜드마크
const SIGHT_ROOTS = 'Q570116 Q4989906 Q839954 Q33506 Q16970 Q44539 Q16560 Q23413 Q12518 Q12280 Q8502 Q23397 Q4022 Q40080 Q22698 Q1107656 Q34038 Q23442 Q174782 Q9259 Q46169 Q35509 Q8072 Q150784 Q32815 Q5393308 Q845945 Q24398318 Q11303 Q57821 Q15243209 Q17715832 Q207694 Q39715 Q2319498';
// 명소가 아닌 것: 행정구역·사건(전투·테러·대회)·동음이의 문서
const NOT_ROOTS = 'Q56061 Q1190554 Q4167410';
const NOT_SIGHT_TEXT = /(university|college|school|police|station$|airport|hospital|company|bank|대학|학교|경찰서|소방서|우체국|공항|병원|(^|\s)\S+역$|터미널|올림픽|테러|해전|전투|참사)/i;

async function sparql(q, ms){ return (await getJSON(API.sparql(q), ms)).results.bindings; }   // 헤더를 붙이면 사전 요청(CORS)이 생겨서 format=json만 사용
async function landmarksAt(lat, lon, radius, ms = 14000){
  const rows = (await sparql(`SELECT ?item ?itemLabel ?itemDescription ?img ?sl ?dist ?loc WHERE {
    SERVICE wikibase:around { ?item wdt:P625 ?loc. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral; wikibase:radius "${radius}"; wikibase:distance ?dist. }
    ?item wdt:P18 ?img; wikibase:sitelinks ?sl.
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${wdLangs()}". } } ORDER BY DESC(?sl) LIMIT 80`, ms))
    .map(b => {
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.loc.value) || [];
      return { id: b.item.value.split('/').pop(), name: b.itemLabel ? b.itemLabel.value : '', desc: b.itemDescription ? b.itemDescription.value : '',
        sl: +b.sl.value, km: +(+b.dist.value).toFixed(1), lon: +m[1], lat: +m[2], file: decodeURIComponent(b.img.value.split('/').pop()) };
    });
  if(!rows.length) return [];
  const ids = rows.map(r => 'wd:' + r.id).join(' '), wd = s => s.split(' ').map(x => 'wd:' + x).join(' ');
  const [good, bad] = await Promise.all([
    sparql(`SELECT DISTINCT ?item WHERE { VALUES ?item { ${ids} } { VALUES ?root { ${wd(SIGHT_ROOTS)} } ?item wdt:P31/wdt:P279* ?root. } UNION { ?item wdt:P1435 ?h. } }`, 15000),
    sparql(`SELECT DISTINCT ?item WHERE { VALUES ?item { ${ids} } VALUES ?root { ${wd(NOT_ROOTS)} } ?item wdt:P31/wdt:P279* ?root. }`, 15000)
  ]).then(rs => rs.map(r => new Set(r.map(b => b.item.value.split('/').pop()))));
  const seen = new Set();
  return rows.filter(r => {
    if(!good.has(r.id) || bad.has(r.id)) return false;
    if(!r.name || /^Q\d+$/.test(r.name) || r.name.includes(':') || seen.has(r.name)) return false;
    if(NOT_SIGHT_TEXT.test(r.name) || NOT_SIGHT_TEXT.test(r.desc)) return false;
    if(/\.(svg|png|gif|tiff?)$/i.test(r.file)) return false;   // 지도·로고·깃발 그림 제외
    seen.add(r.name); return true;
  });
}
// 도심(명소가 빽빽함)은 좁게, 시골(명소가 드묾)은 넓게 찾음
async function discoverLandmarks(lat, lon){
  const ck = LANG + ':' + lat.toFixed(2) + ',' + lon.toFixed(2);
  const hit = cacheGet('sights', ck); if(hit) return hit;
  let list = [];
  try{ list = await landmarksAt(lat, lon, 6, 9000); }
  catch(e){ list = await landmarksAt(lat, lon, 2.5, 12000); }   // 명소가 빽빽한 대도시라 느리면 2.5km로
  if(list.length < 4){
    try{ const wide = await landmarksAt(lat, lon, 30); const names = new Set(list.map(x => x.name)); list = list.concat(wide.filter(x => !names.has(x.name))); }catch(e){}
  }
  list = list.slice(0, 8);
  if(list.length) cacheSet('sights', ck, list, 60);   // 빈 결과는 저장하지 않음 (일시적 실패일 수 있어서 다음에 다시 찾기)
  return list;
}

/* ───────── 주변 명소 (넓게·많이) ─────────
   위키데이터에서 반경 안의 장소를 '인기순(위키백과 언어 수)'으로 받고, 장소 종류(P31)로 명소만 고름.
   종류 판정은 미리 분류해 둔 목록(cities.js 의 NEON_SIGHT_TYPES) + 이 기기에 저장한 분류 → 매번 느린 분류를 하지 않음 */
const ST = (() => {   // cities.js 의 압축 목록 풀기
  const c = {}, src = window.NEON_SIGHT_CAT || {};
  Object.entries(src).forEach(([cat, str]) => { let p = 0; str.split(',').forEach(d => { p += parseInt(d, 36); c['Q' + p] = cat; }); });
  // 명소가 아닌 대표 종류 (아파트·사무용 건물·호텔·학교·병원·역·공항·식당·사람·목록 문서 등)
  c.Q132510 = 'market';   // 시장 (광장시장 등)
  return {c, bad: 'Q13402009 Q1021645 Q11755880 Q27686 Q3918 Q3914 Q16917 Q55488 Q928830 Q494829 Q1248784 Q11707 Q5 Q4167410 Q13406463 Q56061 Q1190554'.split(' ')};
})();
const ST_BAD = new Set(ST.bad);
const stCache = (() => { const s = store.get('stypes', null); return s && s.c ? s : {c: {}, bad: []}; })();
const stBad = new Set(stCache.bad);
const typeCat = t => ST.c[t] || stCache.c[t] || '';
const typeBad = t => ST_BAD.has(t) || stBad.has(t);
const typeKnown = t => !!typeCat(t) || typeBad(t) || (stCache.none || []).includes(t);
const CAT_ICON = {fun: '🎡', aqua: '🐠', zoo: '🦁', museum: '🏛️', art: '🖼️', palace: '🏯', castle: '🏰', shrine: '⛩️', temple: '🛕', mosque: '🕌', church: '⛪',
  tower: '🗼', bridge: '🌉', market: '🛍️', shop: '🛍️', theatre: '🎭', stadium: '🏟️', fountain: '⛲', falls: '💧', cave: '🕳️', beach: '🏖️', island: '🏝️',
  mountain: '⛰️', lake: '🏞️', garden: '🌷', park: '🌳', oldtown: '🏘️', square: '🧭', monument: '🗿', ruins: '🏺', heritage: '🌐', pin: '📍'};
const CAT_ORDER = Object.keys(CAT_ICON);
const OK_ROOTS = {Q570116: 'pin', Q4989906: 'monument', Q839954: 'ruins', Q33506: 'museum', Q207694: 'art', Q16970: 'church', Q44539: 'temple', Q5393308: 'temple', Q845945: 'shrine',
  Q32815: 'mosque', Q24398318: 'church', Q16560: 'palace', Q23413: 'castle', Q17715832: 'castle', Q57821: 'castle', Q12518: 'tower', Q11303: 'tower', Q2319498: 'pin', Q12280: 'bridge',
  Q8502: 'mountain', Q23397: 'lake', Q4022: 'lake', Q40080: 'beach', Q22698: 'park', Q1107656: 'garden', Q34038: 'falls', Q23442: 'island', Q174782: 'square', Q9259: 'heritage',
  Q46169: 'park', Q35509: 'cave', Q8072: 'mountain', Q150784: 'mountain', Q15243209: 'oldtown', Q39715: 'tower', Q194195: 'fun', Q2281788: 'aqua', Q43501: 'zoo', Q330284: 'market',
  Q11315: 'shop', Q24354: 'theatre', Q153562: 'theatre', Q483453: 'fountain', Q483110: 'stadium', Q1060829: 'theatre'};
const BAD_ROOTS = 'Q56061 Q1190554 Q4167410 Q3918 Q55488 Q1248784 Q16917 Q3914 Q27686 Q13406463 Q5 Q13402009 Q928830 Q719456 Q11707 Q1021645 Q1497364';
const NEIGHBOURHOOD = new Set(['Q123705', 'Q188509', 'Q2983893']);   // 동네·교외·지구
const NOT_SIGHT_NAME = /(university|college|(high|middle|elementary) school|police|hospital|대학교|학교|경찰서|소방서|우체국|병원|(^|\s)\S+역$|터미널|테러|해전|전투|참사)/i;
async function sparqlPost(q, ms){
  return (await getJSON('https://query.wikidata.org/sparql', ms, {method: 'POST', body: new URLSearchParams({format: 'json', query: q})})).results.bindings;
}
// 처음 보는 장소 종류를 분류해서 이 기기에 저장 (뒤에서 조용히)
let classifying = null;
async function classifyTypes(types){
  const need = [...new Set(types)].filter(t => !typeKnown(t)).slice(0, 150);
  if(!need.length) return false;
  const tv = need.map(t => 'wd:' + t).join(' ');
  const okv = Object.keys(OK_ROOTS).map(x => 'wd:' + x).join(' '), badv = BAD_ROOTS.split(' ').map(x => 'wd:' + x).join(' ');
  const [g, b] = await Promise.all([
    sparqlPost(`SELECT DISTINCT ?t ?root WHERE { VALUES ?t { ${tv} } VALUES ?root { ${okv} } ?t wdt:P279* ?root. }`, 40000),
    sparqlPost(`SELECT DISTINCT ?t WHERE { VALUES ?t { ${tv} } VALUES ?root { ${badv} } ?t wdt:P279* ?root. }`, 40000)
  ]);
  const cats = {};
  g.forEach(x => { const t = x.t.value.split('/').pop(), c = OK_ROOTS[x.root.value.split('/').pop()]; (cats[t] = cats[t] || []).push(c); });
  Object.entries(cats).forEach(([t, cs]) => { stCache.c[t] = cs.sort((a, b) => CAT_ORDER.indexOf(a) - CAT_ORDER.indexOf(b))[0]; });
  b.forEach(x => { const t = x.t.value.split('/').pop(); if(!stCache.bad.includes(t)){ stCache.bad.push(t); stBad.add(t); } });
  stCache.none = [...new Set([...(stCache.none || []), ...need.filter(t => !cats[t] && !stBad.has(t))])].slice(-4000);
  const keys = Object.keys(stCache.c); if(keys.length > 4000) keys.slice(0, keys.length - 4000).forEach(k => delete stCache.c[k]);
  store.set('stypes', stCache);
  return true;
}
// SPARQL 결과 → 장소 목록 (한 장소에 종류가 여러 개면 한 줄로 합침)
function rowsToItems(rows){
  const items = {};
  rows.forEach(b => {
    const id = b.item.value.split('/').pop();
    let it = items[id];
    if(!it){
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.loc.value) || [];
      it = items[id] = {id, name: b.itemLabel ? b.itemLabel.value : '', own: !!b.itemLabel && isMyLang(b.itemLabel['xml:lang']),
        desc: b.itemDescription ? b.itemDescription.value : '', dOwn: !!b.itemDescription && isMyLang(b.itemDescription['xml:lang']), sl: +b.sl.value,
        km: b.dist ? +(+b.dist.value).toFixed(1) : 0, lon: +m[1], lat: +m[2], file: '', her: false, types: []};
    }
    if(b.type){ const t = b.type.value.split('/').pop(); if(!it.types.includes(t)) it.types.push(t); }
    if(b.img && !it.file){ const f = decodeURIComponent(b.img.value.split('/').pop()); if(!/\.(svg|png|gif|tiff?)$/i.test(f)) it.file = f; }
    if(b.her) it.her = true;
  });
  return Object.values(items);
}
// 구경할 만한 곳인지 판단 → 종류(cat) 또는 null
function judgeItem(it){
  if(!it.name || /^Q\d+$/.test(it.name) || it.name.includes(':') || NOT_SIGHT_NAME.test(it.name) || NOT_SIGHT_NAME.test(it.desc)) return null;
  const cats = it.types.map(typeCat).filter(Boolean), bad = it.types.some(typeBad);
  if(!cats.length && it.sl >= 8 && it.types.some(t => NEIGHBOURHOOD.has(t))) cats.push('oldtown');   // 북촌 한옥마을·몽마르트르처럼 이름난 동네
  if(bad && !it.her && it.sl < 15) return null;   // 아파트·사무용 건물 등 (63빌딩처럼 아주 유명하면 남김)
  if(!cats.length && !it.her) return null;
  return cats.sort((a, b) => CAT_ORDER.indexOf(a) - CAT_ORDER.indexOf(b))[0] || 'heritage';
}
// 설명에 쓸 대표 종류: 명소로 고른 이유가 된 종류 (교회·박물관…)
const mainType = (it, cat) => it.types.find(t => typeCat(t) === cat) || it.types.find(t => !typeBad(t)) || it.types[0] || '';
// 반경 안 명소 (인기순). 반환: [{id,name,desc,lat,lon,km,sl,file,cat}]
async function sightsAround(lat, lon, radiusKm, opt = {}){
  const r = Math.max(0.5, Math.min(25, radiusKm));
  const la = +lat.toFixed(3), lo = +lon.toFixed(3);   // 개인정보: 약 100m 단위로만 보냄
  const ck = LANG + ':' + la.toFixed(3) + ',' + lo.toFixed(3) + ':' + r.toFixed(1) + (opt.near ? 'n' : '');
  const hit = !opt.fresh && cacheGet('sights3', ck); if(hit) return hit;
  const rows = await sparqlPost(`SELECT ?item ?itemLabel ?itemDescription ?sl ?dist ?loc ?img ?type ?her WHERE {
    SERVICE wikibase:around { ?item wdt:P625 ?loc. bd:serviceParam wikibase:center "Point(${lo} ${la})"^^geo:wktLiteral; wikibase:radius "${r.toFixed(2)}"; wikibase:distance ?dist. }
    ?item wikibase:sitelinks ?sl. FILTER(?sl >= 1)
    ?item wdt:P31 ?type.
    OPTIONAL { ?item wdt:P18 ?img. } OPTIONAL { ?item wdt:P1435 ?her. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${wdLangs()}". } } ORDER BY DESC(?sl) LIMIT 3000`, opt.ms || 30000);
  const all = rowsToItems(rows);
  const pick = () => {
    const seenN = new Set();
    return all.filter(it => {
      const cat = judgeItem(it); if(!cat) return false;
      const key = it.name.toLowerCase(); if(seenN.has(key)) return false; seenN.add(key);
      it.cat = cat; it.t = mainType(it, cat); return true;
    }).map(it => ({...it, desc: it.dOwn ? it.desc : '', score: it.sl + (it.file ? 3 : 0) + (it.her ? 4 : 0) + (opt.near ? 30 * Math.max(0, 1 - it.km / r) : 0)}))   // 지도·내 위치 기준이면 가까울수록 위로
      .sort((a, b) => b.score - a.score || a.km - b.km).slice(0, 400);
  };
  let list = pick();
  // 처음 보는 종류가 있으면 분류 후 다시 고름 (분류는 이 기기에 저장되어 다음부터 빠름)
  const unknown = all.filter(it => it.sl >= 3).flatMap(it => it.types).filter(t => !typeKnown(t));
  if(unknown.length && opt.onMore){
    (classifying = classifyTypes(unknown)).then(ch => { if(ch){ const l2 = pick(); if(l2.length !== list.length){ cacheSet('sights3', ck, l2, 30); opt.onMore(l2); } } }).catch(() => {});
  }
  if(list.length) cacheSet('sights3', ck, list, 30);
  return list;
}

// 위키보이지 목록 틀의 |이름=값 을 나눔 ([[링크|글자]] 안의 | 는 건너뜀)
function listingParams(body){
  const out = {}, parts = []; let depth = 0, cur = '';
  for(let i = 0; i < body.length; i++){
    const two = body.substr(i, 2);
    if(two === '[[' || two === '{{'){ depth++; cur += two; i++; continue; }
    if((two === ']]' || two === '}}') && depth){ depth--; cur += two; i++; continue; }
    if(body[i] === '|' && !depth){ parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  parts.forEach(p => { const m = p.match(/^\s*([\w-]+)\s*=\s*([\s\S]*)$/); if(m) out[m[1].toLowerCase()] = m[2].trim(); });
  return out;
}
async function travelTips(lat, lon){
  const ck = lat.toFixed(2) + ',' + lon.toFixed(2);
  const hit = cacheGet('tips', ck); if(hit) return hit;
  let pages = [];
  for(const r of [10000, 30000]){
    const g = await getJSON(API.voy('action=query&list=geosearch&gslimit=6&gsradius=' + r + '&gscoord=' + lat + '|' + lon), 10000);
    pages = (g.query && g.query.geosearch) || [];
    if(pages.length) break;
  }
  const clean = x => x.replace(/\[\[(?:[^\]|]*\|)?([^\]|#]*)(?:#[^\]]*)?\]\]/g, '$1').replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1')
    .replace(/'{2,}/g, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
  for(const p of pages.slice(0, 3)){
    const s = await getJSON(API.voy('action=parse&prop=sections&redirects=1&page=' + encodeURIComponent(p.title)), 10000);
    const secs = ((s.parse && s.parse.sections) || []).filter(x => /^(See|Do|Eat)$/.test(x.line) && x.toclevel === 1);
    const out = { title: p.title, url: 'https://en.wikivoyage.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), cats: {} };
    let total = 0;
    for(const sec of secs){
      const w = await getJSON(API.voy('action=parse&prop=wikitext&redirects=1&page=' + encodeURIComponent(p.title) + '&section=' + sec.index), 10000);
      const t = w.parse.wikitext['*'], items = [], re = /\{\{\s*(see|do|eat|drink|listing)\s*\|/gi;
      let mm;
      while((mm = re.exec(t)) && items.length < 6){
        let depth = 1, i = re.lastIndex;
        while(i < t.length && depth){ if(t.startsWith('{{', i)){ depth++; i += 2; } else if(t.startsWith('}}', i)){ depth--; i += 2; } else i++; }
        const P = listingParams(t.slice(re.lastIndex, i - 2));
        const name = clean(P.name || ''), alt = clean(P.alt || ''), content = clean(P.content || '');
        if(name) items.push({ name, alt, q: (P.wikidata || '').trim(), content: content.length > 150 ? content.slice(0, 148) + '…' : content });
      }
      out.cats[sec.line] = items; total += items.length;
    }
    if(total){ cacheSet('tips', ck, out, 40); return out; }
  }
  return null;
}

/* 화면: 도시 이름·랜드마크·소개 */
let exploreToken = 0, sights = [];
function applyPlace(city){
  document.documentElement.style.setProperty('--accent', city ? city.accent : '#7aa7ff');
  $('cityEn').textContent = city ? city.en : (current.name || '').toUpperCase();
  const nLen = $('cityEn').textContent.length;
  $('cityEn').classList.toggle('long', nLen > 9 && nLen <= 14); $('cityEn').classList.toggle('xlong', nLen > 14);
  const cname = city ? cityLabel(city) : current.name;
  $('cityKo').textContent = cname;
  const same = n => city && [city.ko, city.en, titleCase(city.en), cname].some(x => x && (n === x || n.includes(x) || x.includes(n)));
  $('placeSub').textContent = city && !same(current.name) ? current.name : '';
  $('country').textContent = city ? LG.regionName(city.cc) : t('finding');
  document.title = cname + ' · NEON SKY';
  if(city){
    $('cityTitle').textContent = t('cityIs', {city: cname, josa: isKo() ? josa(cname) : ''});
    $('wikiLink').href = 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(city.wiki); $('wikiLink').hidden = false;
    renderCityInfo(city, city.industry, city.food, cityPhotos(city));
    setPhotos(cityPhotos(city));
  } else {
    $('cityTitle').textContent = t('thisArea');
    $('wikiLink').hidden = true;
    $('glance').innerHTML = '';
    $('cityInfo').innerHTML = '<p>' + esc(t('findingInfo')) + '</p>';
    $('landmark').textContent = t('findingLm');
    setPhotos([]);
  }
  explore(city);
  if(city && !isKo()) localizeCity(city).catch(e => console.warn('localize', e));
}
/* ── 도시 갤러리: 랜드마크 · 주요 산업 · 특산물을 사진 카드로 ── */
let gallery = {city: null, lm: [], ind: [], food: []};
const itemFiles = {};          // 도시별로 찾아 둔 산업·특산물 사진 {id: {ind: [...], food: [...]}}
const GAL_EMOJI = {ind: '🏭', food: '🍽️'};
function galCard(k, i, label, file, loading){
  const img = file ? `<img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(file, 330))}">`
    : `<span class="gph${loading ? ' load' : ''}" aria-hidden="true">${GAL_EMOJI[k] || '📍'}</span>`;
  return `<button type="button" class="gcard" data-k="${k}" data-i="${i}"${file ? '' : ' data-empty="1"'}><span class="gimg">${img}</span><span class="gname">${esc(label)}</span></button>`;
}
function renderCityInfo(city, ind, food, photos){
  $('glance').innerHTML = `<li><b>${esc(t('glIndustry'))}</b><span>${ind.slice(0, 2).map(esc).join(' · ')}</span></li>` +
    `<li><b>${esc(t('glFood'))}</b><span>${food.slice(0, 2).map(esc).join(' · ')}</span></li>`;
  const fixed = (window.NEON_ITEM_FILES || {})[city.id];
  if(fixed && !itemFiles[city.id]) itemFiles[city.id] = {ind: fixed.ind.slice(), food: fixed.food.slice()};
  const got = itemFiles[city.id] || {};
  const lm = photos.filter(p => photoName(p)).map(p => ({label: photoName(p), file: p.file}));
  gallery = {city, lm,
    ind: ind.map((x, i) => ({label: x, file: got.ind ? got.ind[i] : null})),
    food: food.map((x, i) => ({label: x, file: got.food ? got.food[i] : null}))};
  const row = (k, list) => `<div class="grow">${list.map((x, i) => galCard(k, i, x.label, x.file, !got[k])).join('')}</div>`;
  $('cityInfo').innerHTML =
    `<h3>${esc(t('inBg'))}</h3>` + (lm.length ? row('lm', lm) : '<div class="tags"><span class="tag">…</span></div>') +
    `<h3>${esc(t('industry'))}</h3>` + row('ind', gallery.ind) +
    `<h3>${esc(t('specialties'))}</h3>` + row('food', gallery.food) +
    (ind.mt ? `<p class="fine">${esc(t('mtNote'))}</p>` : '');
  if(!got.ind || got.ind.some(x => !x) || got.food.some(x => !x)) findItemImages(city);
}
// 위키백과(영어)에서 그 항목의 대표 사진(자유 라이선스)을 찾음
const ITEM_BAD = /(map|logo|flag|seal|emblem|locator|coat.of.arms|icon|diagram|chart|graph|montage|collage|svg)/i;
// 사진 찾기 1순위: 항목마다 미리 정해 둔 정확한 위키백과 문서 (cities.js 의 NEON_ITEM_TITLES)
async function titleImages(titles){
  const out = {}, need = [];
  titles.forEach(ti => { const hit = cacheGet('itemt', ti); if(hit) out[ti] = hit.f; else need.push(ti); });
  for(let i = 0; i < need.length; i += 45){
    const part = need.slice(i, i + 45);
    const d = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=name&pilicense=free' +
      '&titles=' + encodeURIComponent(part.join('|')), 12000);
    const q = d.query || {}, back = {};
    part.forEach(ti => back[ti] = ti);
    (q.normalized || []).forEach(n => { if(back[n.from]) back[n.to] = back[n.from]; });
    (q.redirects || []).forEach(n => { if(back[n.from]) back[n.to] = back[n.from]; });
    const got = {};
    Object.values(q.pages || {}).forEach(pg => {
      const src = back[pg.title]; if(!src) return;
      const f = pg.pageimage && /\.(jpe?g|webp)$/i.test(pg.pageimage) && !ITEM_BAD.test(pg.pageimage) ? pg.pageimage.replace(/_/g, ' ') : '';
      got[src] = f;
    });
    part.forEach(ti => { out[ti] = got[ti] || ''; cacheSet('itemt', ti, {f: out[ti]}, 600); });
  }
  return out;
}
// 2순위(문서 사진이 없을 때): 검색 — 음식은 설명이 음식인 문서만
const FOOD_RE = /(dish|food|cuisine|soup|noodle|stew|pancake|dumpling|bread|cake|pastry|dessert|snack|confection|sweet|drink|beverage|\btea\b|coffee|beer|wine|liquor|fruit|vegetable|meat|sausage|cheese|sauce|\brice\b|seafood|fish|crab|roe|\bpie\b|pizza|sandwich|burger|candy|cookie|biscuit|waffle|cultivar|species|festival|museum)/i;
async function searchImage(q, food){
  const ck = (food ? 'f:' : 'i:') + q, hit = cacheGet('itemimg2', ck); if(hit) return hit;
  const d = await getJSON('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&generator=search&gsrlimit=6' +
    '&prop=pageimages|description&piprop=name&pilicense=free&gsrsearch=' + encodeURIComponent(q), 9000);
  const list = Object.values((d.query || {}).pages || {}).sort((x, y) => x.index - y.index)
    .filter(pg => pg.pageimage && /\.(jpe?g|webp)$/i.test(pg.pageimage) && !ITEM_BAD.test(pg.pageimage) && (!food || FOOD_RE.test(pg.description || '')))
    .map(pg => pg.pageimage.replace(/_/g, ' '));
  cacheSet('itemimg2', ck, list, 400);
  return list;
}
const finding = {};
async function findItemImages(city){
  if(finding[city.id]) return; finding[city.id] = true;
  const used = new Set(cityPhotos(city).map(p => p.file)), out = {ind: [], food: []};
  // 항목별 후보 문서: NEON_ITEM_TITLES(여러 후보) + 도시 데이터의 ind_wp/food_wp(대표 1개)
  const base = (window.NEON_ITEM_TITLES || {})[city.id] || {}, map = {};
  ['ind', 'food'].forEach(k => {
    const one = (k === 'ind' ? city.ind_wp : city.food_wp) || [];
    map[k] = ((k === 'ind' ? city.industry_en : city.food_en) || []).map((_, i) => [...new Set([...((base[k] || [])[i] || []), one[i]].filter(Boolean))]);
  });
  try{
    const all = [...new Set(['ind', 'food'].flatMap(k => (map[k] || []).flat()))];
    const imgs = all.length ? await titleImages(all).catch(() => ({})) : {};
    for(const k of ['ind', 'food']){
      const terms = (k === 'ind' ? city.industry_en : city.food_en) || [];
      for(let i = 0; i < terms.length; i++){
        const pre = (itemFiles[city.id] || {})[k];
        if(pre && pre[i]){ out[k][i] = pre[i]; used.add(pre[i]); continue; }
        let f = ((map[k] || [])[i] || []).map(ti => imgs[ti]).find(x => x && !used.has(x)) || null;
        if(!f){   // 지정 문서에 사진이 없으면 검색 (음식은 도시 이름을 붙이지 않음 → 장소 사진 방지)
          const main = terms[i].replace(/\([^)]*\)/g, '').split('·')[0].trim();
          const paren = (terms[i].match(/\(([^)]+)\)/) || [])[1] || '';
          const qs = k === 'food' ? [main, paren].filter(Boolean) : [paren, main].filter(Boolean);
          for(const q of qs){ const l = await searchImage(q, k === 'food').catch(() => []); f = l.find(x => !used.has(x)); if(f) break; }
        }
        if(f) used.add(f);
        out[k][i] = f || null;
      }
    }
  } finally { finding[city.id] = false; }
  itemFiles[city.id] = out;
  if(gallery.city === city){
    ['ind', 'food'].forEach(k => gallery[k].forEach((x, i) => {
      x.file = out[k][i];
      const b = $('cityInfo').querySelector(`.gcard[data-k="${k}"][data-i="${i}"]`);
      if(b) b.outerHTML = galCard(k, i, x.label, x.file, false);
    }));
  }
}
// 사진이 깨지면(서버 오류 등) 빈 사진 대신 아이콘으로 바꾸고, 크게 보기 목록에서도 뺌
$('cityInfo').addEventListener('error', e => {
  const img = e.target; if(!img || img.tagName !== 'IMG') return;
  const card = img.closest('.gcard'); if(!card) return;
  const k = card.dataset.k, i = +card.dataset.i;
  if(gallery[k] && gallery[k][i]) gallery[k][i].file = null;
  card.dataset.empty = '1';
  img.outerHTML = `<span class="gph" aria-hidden="true">${GAL_EMOJI[k] || '📍'}</span>`;
}, true);
$('cityInfo').addEventListener('click', e => {
  const b = e.target.closest('.gcard'); if(!b || b.dataset.empty) return;
  openViewer(b.dataset.k, +b.dataset.i);
});

/* ── 크게 보기 (배경화면처럼 전체 화면) ── */
let vList = [], vIdx = 0, vFocus = null, vToken = 0;
const KIND_LABEL = {lm: 'inBg', ind: 'industry', food: 'specialties'};
function openViewer(k, i){
  vList = ['lm', 'ind', 'food'].flatMap(kk => gallery[kk].map((x, n) => ({...x, k: kk, n})).filter(x => x.file));
  vIdx = Math.max(0, vList.findIndex(x => x.k === k && x.n === i));
  vFocus = document.activeElement;
  $('viewer').hidden = false; document.documentElement.classList.add('noscroll');
  showViewer(); setTimeout(() => $('vClose').focus({preventScroll: true}), 30);
}
function closeViewer(){ $('viewer').hidden = true; document.documentElement.classList.remove('noscroll'); if(vFocus) vFocus.focus({preventScroll: true}); }
function showViewer(){
  const x = vList[vIdx]; if(!x) return;
  const token = ++vToken;
  $('vKind').textContent = t(KIND_LABEL[x.k]);
  $('vName').textContent = x.label;
  $('vCount').textContent = (vIdx + 1) + ' / ' + vList.length;
  $('vPrev').hidden = $('vNext').hidden = vList.length < 2;
  const small = thumbOf(x.file, 500);
  $('vImg').src = small; $('vBg').style.backgroundImage = `url("${small.replace(/"/g, '%22')}")`;
  $('vCredit').textContent = '';
  photoMeta(x.file).then(m => {
    if(token !== vToken) return;
    const im = new Image();
    im.onload = () => { if(token === vToken){ $('vImg').src = m.src; } };
    im.src = m.src;
    $('vCredit').innerHTML = '📷 <a href="' + esc(m.page) + '" target="_blank" rel="noopener">' + esc(m.artist) + '</a>' + (m.license ? ' · ' + esc(m.license) : '') + ' · Wikimedia Commons';
  }).catch(() => {});
  // 이웃 사진 미리 받기
  [vIdx + 1, vIdx - 1].forEach(n => { const y = vList[(n + vList.length) % vList.length]; if(y){ const im = new Image(); im.src = thumbOf(y.file, 500); } });
}
const vStep = d => { if(vList.length < 2) return; vIdx = (vIdx + d + vList.length) % vList.length; showViewer(); };
$('vPrev').onclick = () => vStep(-1);
$('vNext').onclick = () => vStep(1);
$('vClose').onclick = closeViewer;
$('viewer').addEventListener('click', e => { if(e.target === $('viewer') || e.target === $('vStage')) closeViewer(); });
$('vSetBg').onclick = () => {
  const x = vList[vIdx]; if(!x) return;
  let i = curPhotos.findIndex(p => p.file === x.file);
  if(i < 0){ const p = {file: x.file, name: x.label, dn: x.label, sight: true, pinned: true}; pinnedPhotos.push(p); curPhotos.push(p); i = curPhotos.length - 1; }
  showPhoto(i); restartRotation(); closeViewer(); toast(t('bgSet'));
};
document.addEventListener('keydown', e => {
  if($('viewer').hidden) return;
  if(e.key === 'Escape') closeViewer();
  else if(e.key === 'ArrowRight') vStep(LG.dir === 'rtl' ? -1 : 1);
  else if(e.key === 'ArrowLeft') vStep(LG.dir === 'rtl' ? 1 : -1);
  else return;
  e.stopImmediatePropagation(); e.preventDefault();
}, true);
(() => {
  let sx = 0, sy = 0;
  $('viewer').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, {passive: true});
  $('viewer').addEventListener('touchend', e => {
    const c = e.changedTouches[0], dx = c.clientX - sx, dy = c.clientY - sy;
    if(Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) vStep((dx < 0) !== (LG.dir === 'rtl') ? 1 : -1);
    else if(dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) closeViewer();   // 아래로 밀면 닫기
  }, {passive: true});
})();
// 한국어가 아닐 때: 도시·랜드마크 이름은 Wikidata, 산업·특산물은 영어 → 번역
function localizeSightNames(){ /* 주변 명소 이름은 위키데이터에서 이미 지금 언어로 받아요 */ }
async function localizeCity(city){
  const token = exploreToken, photos = cityPhotos(city);
  let ind = city.industry_en || city.industry, food = city.food_en || city.food;
  renderCityInfo(city, ind, food, photos);
  const labels = await wdLabels([city.q, ...photos.map(p => p.q)]);
  if(token !== exploreToken) return;
  const cn = labels[city.q] && labels[city.q].l;
  if(cn){ $('cityKo').textContent = cn; $('cityTitle').textContent = t('cityIs', {city: cn, josa: ''}); document.title = cn + ' · NEON SKY'; }
  const lw = labels[city.q] && labels[city.q].w;
  if(lw) $('wikiLink').href = 'https://' + LG.wiki() + '.wikipedia.org/wiki/' + encodeURIComponent(lw.replace(/ /g, '_')) + (LG.variant() ? '?variant=' + LG.variant() : '');
  // 이름표가 없는 랜드마크는 한국어 이름을 번역
  const noQ = photos.filter(p => !(p.q && labels[p.q] && labels[p.q].own));
  const trNames = await translateAll(noQ.map(p => p.name.replace(/\s*\(근교\)/, '')), 'ko');
  noQ.forEach((p, i) => { if(!isKo() && trNames[i] !== p.name.replace(/\s*\(근교\)/, '')) p.dn = trNames[i] + (/\(근교\)/.test(p.name) ? ' ✦' : ''); p.mtDone = true; });
  photos.forEach(p => { if(p.q && labels[p.q] && labels[p.q].own) p.dn = labels[p.q].l + (/\(근교\)/.test(p.name) ? ' ✦' : ''); });
  if(token !== exploreToken) return;
  if(LANG !== 'en'){
    const tr = await translateAll([...ind, ...food], 'en');
    if(token !== exploreToken) return;
    ind = tr.slice(0, ind.length); food = tr.slice(ind.length); ind.mt = true;
  }
  renderCityInfo(city, ind, food, photos);
  if(curPhotos.length) $('landmark').textContent = lmText(curPhotos[photoIdx]);
}

async function explore(city){
  const token = ++exploreToken, here = {lat: current.lat, lon: current.lon};
  $('nearList').innerHTML = '<li class="muted">' + esc(t('findingNear')) + '</li>';
  $('tipList').innerHTML = '<li class="muted">' + esc(t('findingTips')) + '</li>';
  $('tipsLink').hidden = true;
  nearGoCity(city, false);

  // ① 주변 명소 (도시 반경 · 인기순 · 최대 120곳)
  loadCityNear(city, here).then(list => {
    if(token !== exploreToken || !list) return;
    sights = list.filter(x => x.file);
    // 도시 사진이 모자라거나 흐린 사진이 빠지면 주변 명소 사진(품질 확인)으로 채움
    if(sights.length) offerSights(sights);
    else if(!city) $('landmark').textContent = t('nearNone');
  }).catch(e => {
    if(token !== exploreToken) return;
    if(!NEAR.list.length && !nearLoading()) $('nearList').innerHTML = '<li class="muted">' + esc(t('nearFail', {e: e.message})) + '</li>';
    if(!city) $('landmark').textContent = t('landmarksFail');
  });

  // ② 여행자·현지인 추천 (위젯 모드에선 생략)
  if(!WIDGET) travelTips(here.lat, here.lon).then(t => { if(token === exploreToken) renderTips(t); })
    .catch(e => { if(token === exploreToken) $('tipList').innerHTML = '<li class="muted">' + esc(t('tipsFail', {e: e.message})) + '</li>'; });

  // ③ 목록에 없는 지역: 나라 이름 + 한국어 위키백과 소개
  if(!city){
    let q = current.name;
    try{ const rv = await reverseInfo(here.lat, here.lon); if(token !== exploreToken) return; $('country').textContent = rv.country || t('myPlace'); if(rv.name) q = rv.name.split(' ')[0]; }
    catch(e){ $('country').textContent = t('myPlace'); }
    try{
      const ck = LANG + ':' + q, hit = cacheGet('wikifb', ck);
      const wikiSearch = async wl => {
        const d = await getJSON('https://' + wl + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1' +
          '&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=3' + (wl === 'zh' ? '&variant=' + LG.variant() : '') + '&gsrsearch=' + encodeURIComponent(q), 10000);
        const pg = d.query && Object.values(d.query.pages)[0];
        return pg ? { title: pg.title, url: pg.fullurl, extract: (pg.extract || '').slice(0, 320) } : null;
      };
      const w = hit || await (async () => {
        let r = null; try{ r = await wikiSearch(LG.wiki()); }catch(e){}
        if(!r && LG.wiki() !== 'en') r = await wikiSearch('en');
        if(r) cacheSet('wikifb', ck, r, 60);
        return r;
      })();
      if(token !== exploreToken) return;
      if(!w){ $('cityInfo').innerHTML = '<p>' + esc(t('noInfo')) + '</p>'; return; }
      const foreign = LANG !== 'en' && /^https:\/\/en\./.test(w.url);
      if(foreign && w.extract){ const [ex] = await translateAll([w.extract], 'en'); if(token !== exploreToken) return; w.extract = ex; }
      $('cityTitle').textContent = foreign ? $('cityKo').textContent : w.title;
      $('wikiLink').href = w.url; $('wikiLink').hidden = false;
      $('cityInfo').innerHTML = `<p>${esc(w.extract || t('noIntro'))}</p>`;
    }catch(e){ if(token === exploreToken) $('cityInfo').innerHTML = '<p>' + esc(t('infoFail')) + '</p>'; }
  }
}

/* 주변 명소: 지도에 보이는 범위가 곧 검색 범위
   - 축소하면 넓은 지역(근교 도시 포함)의 유명한 곳, 확대하면 작은 명소까지
   - 지도를 일정한 칸(타일)으로 나눠 위키데이터에서 받고, 받은 칸은 이 기기에 저장해 다시 받지 않음
   - 화면을 64px 칸으로 나눠 칸마다 가장 유명한 곳 1개만 보여서 한 동네(종로·강남)에 몰리지 않게 함
   - 보낼 때는 지도 칸의 모서리 좌표만 보내므로 내 정확한 위치는 보내지 않음 */
const NEAR = {mode: 'city', list: [], label: '', me: null, sel: null, autoOut: 0, token: 0};
const NEAR_ZOOM = 10;        // 도시를 처음 볼 때 (서울이면 서울 전체 + 가까운 근교)
// 한 화면 최대 명소 수: 축소할수록 많이(넓은 지역), 확대할수록 적게 (줌 8 → 80곳, 10 → 60, 12 → 40, 14 → 20)
const nearMax = z => Math.round(Math.max(15, Math.min(80, 80 - (z - 8) * 10)));
const NEAR_CELL = matchMedia('(max-width: 600px)').matches ? 50 : 64;   // 화면을 나누는 칸 크기(px): 칸마다 1곳 (폰은 지도가 작아 칸도 작게)
const kmBetween = (a, b) => km(a, b);
const SIGHTS = new Map();    // 지금까지 받은 명소 (id → 장소)
const tileState = {};        // 'ok' | 'load' | 실패한 시각
let tileQueue = [], tileBusy = 0;
// 줌에 따라 칸 크기(도)와 최소 유명도(위키백과 언어 수)
function tileSpec(z){
  return z >= 12 ? {d: 0.1, sl: 1} : z >= 10 ? {d: 0.3, sl: 2} : z >= 8 ? {d: 1, sl: 6} : z >= 6 ? {d: 3, sl: 20} : z >= 4.5 ? {d: 6, sl: 50} : null;
}
function addSights(list){
  list.forEach(x => { const o = SIGHTS.get(x.id); if(!o || (!o.file && x.file)) SIGHTS.set(x.id, Object.assign({}, o, x)); });
}
let tileClassify = null;
async function loadTile(spec, ix, iy){
  const key = LANG + ':' + spec.d + ':' + ix + ':' + iy;
  const hit = cacheGet('stile2', key); if(hit){ addSights(hit); return; }
  const f = n => (Math.round(n * 100) / 100).toFixed(2);
  const w = ix * spec.d, s = Math.max(-85, iy * spec.d), e = w + spec.d, n = Math.min(85, s + spec.d);
  const rows = await sparqlPost(`SELECT ?item ?itemLabel ?itemDescription ?sl ?loc ?img ?type ?her WHERE {
    SERVICE wikibase:box { ?item wdt:P625 ?loc. bd:serviceParam wikibase:cornerSouthWest "Point(${f(w)} ${f(s)})"^^geo:wktLiteral; wikibase:cornerNorthEast "Point(${f(e)} ${f(n)})"^^geo:wktLiteral. }
    ?item wikibase:sitelinks ?sl. FILTER(?sl >= ${spec.sl})
    ?item wdt:P31 ?type.
    OPTIONAL { ?item wdt:P18 ?img. } OPTIONAL { ?item wdt:P1435 ?her. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${wdLangs()}". } } ORDER BY DESC(?sl) LIMIT 3000`, 45000);
  if(!key.startsWith(LANG + ':')) return;   // 받는 사이 언어가 바뀜
  const all = rowsToItems(rows);
  const keep = [];
  all.forEach(it => { const cat = judgeItem(it); if(cat && isFinite(it.lat)) keep.push({id: it.id, name: it.name, own: it.own, t: mainType(it, cat), desc: it.dOwn ? it.desc.slice(0, 80) : '', sl: it.sl, lat: it.lat, lon: it.lon, file: it.file, her: it.her, cat}); });
  // 처음 보는 장소 종류는 뒤에서 분류해 두고 다음부터 반영
  const unknown = all.filter(it => it.sl >= 3).flatMap(it => it.types).filter(t => !typeKnown(t));
  if(unknown.length && !tileClassify) tileClassify = classifyTypes(unknown).catch(() => {}).finally(() => { tileClassify = null; });
  cacheSet('stile2', key, keep, 40);
  if(key.startsWith(LANG + ':')) addSights(keep);
}
// 위경도 → 지도 픽셀 (MapLibre와 같은 계산: 한 변 512px × 2^줌)
function merc(lon, lat, z){
  const S = 512 * 2 ** z, la = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [(lon + 180) / 360 * S, (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * S];
}
function viewNow(){
  if(mainMap){
    const b = mainMap.getBounds(), c = mainMap.getCenter();
    return {z: mainMap.getZoom(), w: b.getWest(), e: b.getEast(), s: b.getSouth(), n: b.getNorth(), cx: c.lng, cy: c.lat};
  }
  // 지도가 아직 없으면: 지금 도시를 처음 줌으로 본 것과 같은 범위
  const el = $('mainMap'), W = el.clientWidth || 400, H = el.clientHeight || 400, z = NEAR_ZOOM, S = 512 * 2 ** z;
  const [x, y] = merc(current.lon, current.lat, z);
  const lonOf = px => px / S * 360 - 180, latOf = py => 180 / Math.PI * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * py / S));
  return {z, w: lonOf(x - W / 2), e: lonOf(x + W / 2), n: latOf(y - H / 2), s: latOf(y + H / 2), cx: current.lon, cy: current.lat};
}
function startTiles(){
  const v = viewNow(), spec = tileSpec(v.z);
  tileQueue = [];
  if(spec){
    const d = spec.d, out = [];
    for(let ix = Math.floor(v.w / d); ix * d < v.e; ix++)
      for(let iy = Math.floor(Math.max(-85, v.s) / d); iy * d < Math.min(85, v.n); iy++)
        out.push({spec, ix, iy, dist: Math.hypot((ix + 0.5) * d - v.cx, (iy + 0.5) * d - v.cy)});
    tileQueue = out.sort((a, b) => a.dist - b.dist).slice(0, 36);   // 화면 가운데 칸부터
  }
  pumpTiles(); scheduleNear();
}
function tileKey(tl){ return LANG + ':' + tl.spec.d + ':' + tl.ix + ':' + tl.iy; }
function pumpTiles(){
  while(tileBusy < 4 && tileQueue.length){
    const tl = tileQueue.shift(), key = tileKey(tl), st = tileState[key];
    if(st === 'ok' || st === 'load' || (typeof st === 'number' && Date.now() - st < 60000)) continue;
    tileState[key] = 'load'; tileBusy++;
    loadTile(tl.spec, tl.ix, tl.iy).then(() => { tileState[key] = 'ok'; }, () => { tileState[key] = Date.now(); })
      .finally(() => { tileBusy--; scheduleNear(); pumpTiles(); });
  }
}
// 화면 칸마다 가장 유명한 곳 1개 → 유명한 순
function nearVisible(v){
  const cells = new Map(), names = new Set(), out = [];
  for(const x of SIGHTS.values()){
    if(x.lat < v.s || x.lat > v.n || x.lon < v.w || x.lon > v.e) continue;
    const sc = x.sl + (x.file ? 3 : 0) + (x.her ? 4 : 0) + (x.own || giftName(x.id) ? 20 : 0);   // 한 칸 안에서는 설정 언어 이름이 있는 곳 먼저
    const [px, py] = merc(x.lon, x.lat, v.z), k = Math.floor(px / NEAR_CELL) + ',' + Math.floor(py / NEAR_CELL);
    const o = cells.get(k); if(!o || o.sc < sc) cells.set(k, {x, sc});
  }
  [...cells.values()].sort((a, b) => b.sc - a.sc).forEach(o => { const n = o.x.name.toLowerCase(); if(!names.has(n)){ names.add(n); out.push(o.x); } });
  // 번역 한도를 다 써서 설정 언어 이름을 못 만든 곳은, 덜 유명하면 뺌 (남는 곳이 12곳 이상일 때만)
  if(Date.now() < mtOff){ const good = out.filter(x => x.sl >= 15 || nearName(x).ok); if(good.length >= 12) return good.slice(0, nearMax(v.z)); }
  return out.slice(0, nearMax(v.z));
}
// 종류별 대표 항목: 장소 종류 이름이 그 언어로 없을 때 대신 쓰는 큰 분류 (교회·박물관·공원…)
const CAT_Q = {}; Object.entries(OK_ROOTS).forEach(([q, c]) => { CAT_Q[c] ||= q; });
Object.assign(CAT_Q, {mosque: 'Q32815', church: 'Q16970', castle: 'Q23413', tower: 'Q12518', lake: 'Q23397', park: 'Q22698', mountain: 'Q8502', theatre: 'Q24354', shop: 'Q11315', heritage: 'Q210272', temple: 'Q44539', oldtown: 'Q123705'});
const typeWord = x => { const m = wdMemKey === 'wdl3_' + LANG ? wdMem : {}; for(const q of [x.t, CAT_Q[x.cat]]) if(q && m[q] && m[q].own) return cap1(m[q].l); return ''; };
const cap1 = s => s ? s[0].toLocaleUpperCase() + s.slice(1) : s;
/* 명소 이름: ① 설정 언어 이름 → ② 자동 번역 → ③ 장소 종류(예: '교회') + 원래 이름은 작게
   ok = 설정한 언어로 된 고유 이름이 있음 */
const giftName = q => { const g = window.NEON_NAMES; return (g && g[LANG] && g[LANG][q]) || ''; };
const nearName = x => {
  if(x.own) return {main: x.name, ok: true};
  const g = giftName(x.id); if(g) return {main: g, ok: true};   // 미리 만들어 둔 이름
  const m = mtGet(x.name); if(m) return {main: m, ok: true, mt: true};
  const w = typeWord(x);
  return w ? {main: w, sub: nearPend ? '' : x.name, ok: false} : {main: nearPend ? '…' : x.name, ok: false};
};
let nearPend = false, nearLocP = null, nearLocAgain = false;
// 화면에 보이는 명소만 이름·종류를 설정 언어로 채움
function localizeNear(){
  if(nearLocP){ nearLocAgain = true; return; }
  const lg = LANG, list = NEAR.list.slice();
  const m = wdMemKey === 'wdl3_' + LANG ? wdMem : {};
  const types = [...new Set(list.filter(x => !x.own || !x.desc).flatMap(x => [x.t, CAT_Q[x.cat]]))].filter(q => q && !m[q] && !typeAsked.has(lg + q));
  const names = [...new Set(list.filter(x => !x.own && !giftName(x.id) && !mtGet(x.name) && !mtNo.has(mtBucket('en') + x.name)).map(x => x.name))];
  const canMt = lg !== 'en' && names.length && Date.now() >= mtOff;
  if(!types.length && !canMt) return;
  nearPend = !!canMt;
  nearLocP = (async () => {
    if(types.length){ await wdLabels(types); types.forEach(q => typeAsked.add(lg + q)); if(LANG === lg) paintNear(); }
    if(canMt){
      armTranslator();
      for(let i = 0; i < names.length && LANG === lg && Date.now() >= mtOff; i += 8){ await translateAll(names.slice(i, i + 8), 'en'); if(LANG === lg) paintNear(); }
    }
  })().catch(() => {}).finally(() => { nearLocP = null; nearPend = false; if(Date.now() < mtOff) NEAR.list = tileSpec(viewNow().z) ? nearVisible(viewNow()) : []; paintNear(); if(nearLocAgain){ nearLocAgain = false; localizeNear(); } else harvestMap(); });
}
const typeAsked = new Set();
function paintNear(){
  renderNear(NEAR.list, nearLoading(), !tileSpec(viewNow().z)); drawNearPins();
  const p = curPhotos[photoIdx]; if(p && p.x){ $('landmark').textContent = lmText(p); if(BGV.on) updateBgUI(); }
}
let nearTimer = 0;
function scheduleNear(){ if(!nearTimer) nearTimer = setTimeout(() => { nearTimer = 0; refreshNear(); }, 120); }
function nearLoading(){ return tileBusy > 0 || tileQueue.some(tl => { const st = tileState[tileKey(tl)]; return st !== 'ok' && typeof st !== 'number'; }); }
function refreshNear(){
  if(WIDGET) return;
  const v = viewNow(), spec = tileSpec(v.z), loading = nearLoading();
  NEAR.list = spec ? nearVisible(v) : [];
  renderNear(NEAR.list, loading, !spec);
  drawNearPins();
  localizeNear();
  // 내 주변인데 명소가 거의 없으면 한 단계씩 넓혀 봄 (최대 3번)
  if(NEAR.mode === 'me' && mainMap && !loading && NEAR.list.length < 5 && v.z > 11 && NEAR.autoOut < 3){
    NEAR.autoOut++; mainMap.easeTo({zoom: v.z - 1, duration: 400});
  }
}
function nearModeText(loading, tooFar){
  if(tooFar) return t('nearZoomIn');
  const n = NEAR.list.length;
  const base = NEAR.mode === 'me' ? t('nearModeMe') : NEAR.mode === 'area' ? t('nearModeArea') : t('nearModeCity', {city: NEAR.label || ''});
  return base + (n ? ' · ' + t('nearCount', {n}) : '') + (loading ? ' · ' + t('nearSearching') : '');
}
function setNearStatus(txt){ $('nearMode').textContent = txt; $('nearReset').hidden = NEAR.mode === 'city'; }
function renderNear(list, loading, tooFar){
  setNearStatus(nearModeText(loading, tooFar));
  if(!list.length){
    $('nearList').innerHTML = '<li class="muted">' + esc(tooFar ? t('nearZoomIn') : loading ? t('findingNear') : t('nearNone')) + '</li>';
    return;
  }
  const from = NEAR.me || {lat: current.lat, lon: current.lon};
  $('nearList').innerHTML = list.map((x, i) => {
    const pic = x.file ? `<img loading="lazy" alt="" src="${esc(thumbOf(x.file, 160))}">` : `<span class="nico" aria-hidden="true">${CAT_ICON[x.cat] || '📍'}</span>`;
    const d = +kmBetween(from, x).toFixed(1);
    const nm = nearName(x), ds = x.desc || (nm.ok ? typeWord(x) : '');
    return `<li data-i="${i}" tabindex="0"${nm.mt ? ` title="${esc(x.name)}"` : ''}${x.id === NEAR.sel ? ' class="on"' : ''}><span class="n">${i + 1}</span>${pic}<div><b>${esc(nm.main)}</b><small>${nm.sub ? '<bdi>' + esc(nm.sub) + '</bdi> · ' : ''}${esc(ds)}${ds ? ' · ' : ''}${d}km</small></div></li>`;
  }).join('');
}
$('nearList').addEventListener('click', e => {
  const li = e.target.closest('li[data-i]'); if(!li) return;
  const x = NEAR.list[+li.dataset.i]; if(!x) return;
  NEAR.sel = x.id;
  [...$('nearList').children].forEach(c => c.classList.toggle('on', c === li));
  mainMarkers.forEach(m => m.getElement().classList.toggle('on', m._nearId === x.id));
  if(mainMap) mainMap.flyTo({center: [x.lon, x.lat], zoom: Math.max(mainMap.getZoom(), 14)});
  if(x.file){
    const i = curPhotos.findIndex(p => p.file === x.file);
    if(i >= 0) showPhoto(i); else { const p = {file: x.file, name: x.name, x, sight: true, pinned: true}; pinnedPhotos.push(p); curPhotos.push(p); showPhoto(curPhotos.length - 1); restartRotation(); }
  }
});
$('nearList').addEventListener('keydown', e => { if(e.key === 'Enter') e.target.click(); });
// 도시를 고르면: 그 도시를 처음 줌으로 보여 주고 칸별로 명소를 받음
function nearGoCity(city, fly){
  NEAR.token++; NEAR.mode = 'city'; NEAR.me = null; NEAR.sel = null; NEAR.autoOut = 0;
  NEAR.label = city ? $('cityKo').textContent : (current.name || '');
  if(meMarker){ meMarker.remove(); meMarker = null; }
  if(mainMap){
    mainMap.stop();
    if(fly) mainMap.flyTo({center: [current.lon, current.lat], zoom: NEAR_ZOOM}); else mainMap.jumpTo({center: [current.lon, current.lat], zoom: NEAR_ZOOM});
  }
  startTiles();
}
// 배경 사진용으로 도시 중심 반경의 명소도 받아 둠 (지도 목록에도 합쳐짐)
async function loadCityNear(city, here){
  const radius = city ? Math.min(city.r || 10, 20) : 8;
  let list;
  try{ list = await sightsAround(here.lat, here.lon, radius, {ms: 45000}); }
  catch(e){ list = await sightsAround(here.lat, here.lon, Math.max(3, radius / 2), {ms: 35000}); }
  addSights(list); scheduleNear();
  return list;
}
// 지도를 움직일 때마다(사람이 직접 움직였으면 '지도에 보이는 곳'으로) 그 범위를 다시 채움
let areaTimer = null;
function onMapMoved(byUser){
  if(!mainMap || WIDGET) return;
  if(byUser && NEAR.mode === 'city') NEAR.mode = 'area';
  clearTimeout(areaTimer);
  areaTimer = setTimeout(startTiles, 250);
}
$('nearReset').addEventListener('click', () => nearGoCity(matchCity(current), true));
window.NEON_NEAR = () => ({map: mainMap, NEAR, tileState, startTiles});   // 점검용
/* 위치 정보: 먼저 우리 화면에서 동의를 묻고(필수), 동의하면 브라우저에 위치를 요청 */
let geoResolve = null, meMarker = null;
function askGeoConsent(){
  if(store.get('geoOk', false)) return Promise.resolve(true);
  return new Promise(res => {
    geoResolve = res; WK.focus = document.activeElement;
    $('geoRemember').checked = false; $('geoAsk').hidden = false;
    setTimeout(() => $('geoYes').focus({preventScroll: true}), 30);
  });
}
function closeGeo(ok){
  $('geoAsk').hidden = true;
  if(ok && $('geoRemember').checked) store.set('geoOk', true);
  const r = geoResolve; geoResolve = null; if(r) r(ok);
  if(WK.focus && WK.focus.focus) WK.focus.focus({preventScroll: true});
}
$('geoYes').onclick = () => closeGeo(true);
$('geoNo').onclick = () => closeGeo(false);
$('geoAsk').addEventListener('click', e => { if(e.target === $('geoAsk')) closeGeo(false); });
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('geoAsk').hidden) closeGeo(false); });
async function getMyPosition(){
  if(!navigator.geolocation){ toast(t('geoUnsupported')); return null; }
  if(!window.isSecureContext){ toast(t('geoInsecure')); return null; }
  if(!(await askGeoConsent())){ toast(t('geoDeclined')); return null; }
  toast(t('geoFinding'));
  return new Promise(res => navigator.geolocation.getCurrentPosition(
    p => res({lat: p.coords.latitude, lon: p.coords.longitude}),
    err => { toast(err.code === 1 ? t('geoDenied') : t('geoFail')); res(null); },
    {enableHighAccuracy: false, timeout: 10000, maximumAge: 600000}));
}
$('nearMe').addEventListener('click', async () => {
  const me = await getMyPosition(); if(!me) return;
  NEAR.token++; NEAR.mode = 'me'; NEAR.me = me; NEAR.sel = null; NEAR.autoOut = 0;
  setNearStatus(t('nearSearching'));
  $('mainMap').scrollIntoView({behavior: 'smooth', block: 'center'});
  const go = () => {
    if(!mainMap) return;
    if(meMarker) meMarker.remove();
    meMarker = new maplibregl.Marker({element: pinEl('me mine', '', t('nearModeMe'))}).setLngLat([me.lon, me.lat]).addTo(mainMap);
    mainMap.flyTo({center: [me.lon, me.lat], zoom: 14});
  };
  if(mainMap) go(); else { mainMapSeen = true; renderMainMap(); let n = 0; const wait = () => { if(mainMap) go(); else if(++n < 30) setTimeout(wait, 300); }; wait(); }
  startTiles();
});

let tipsData = null, tipKey = 'See';
function renderTips(tp){
  tipsData = tp;
  if(!tp){ $('tipList').innerHTML = '<li class="muted">' + esc(t('tipsNone')) + '</li>'; return; }
  $('tipsLink').href = tp.url; $('tipsLink').hidden = false; $('tipsLink').textContent = (LANG === 'en' ? tp.title : $('cityKo').textContent) + ' ↗';
  $('tipsTr').href = 'https://translate.google.com/translate?sl=en&tl=' + encodeURIComponent(LG.mt()) + '&u=' + encodeURIComponent(tp.url);
  $('tipsTr').hidden = LANG === 'en';
  if(!(tp.cats[tipKey] || []).length) tipKey = ['See', 'Do', 'Eat'].find(k => (tp.cats[k] || []).length) || 'See';
  drawTips();
}
function drawTips(){
  [...$('tipTabs').children].forEach(b => { const on = b.dataset.k === tipKey; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const items = ((tipsData && tipsData.cats[tipKey]) || []).slice(0, 5);
  const en = LANG === 'en', key = tipKey, data = tipsData;
  let pend = !en;
  const nm = x => en ? x.name : x.dn || mtGet(x.name), body = x => en ? x.content : mtGet(x.content);
  const draw = () => { $('tipList').innerHTML = items.length ? items.map(x => {
      const n = nm(x), c = x.content ? body(x) : '';
      return `<li${!en && n ? ` title="${esc(x.name)}"` : ''}><b>${esc(n || (pend ? '…' : x.name))}</b>${c ? `<span>${esc(c)}</span>` : ''}</li>`; }).join('') +
    (!en && items.some(x => (x.content && mtGet(x.content)) || (!x.dn && mtGet(x.name))) ? `<li class="muted mt">${esc(t('mtNote'))}</li>` : '')
    : '<li class="muted">' + esc(t('tipsCatNone')) + '</li>'; };
  draw();
  if(en || !items.length) return;
  const lg = LANG, live = () => key === tipKey && data === tipsData && LANG === lg;
  (async () => {
    const lab = await wdLabels(items.map(x => /^Q\d+$/.test(x.q) ? x.q : null));
    if(LANG !== lg) return;
    items.forEach(x => { const l = lab[x.q]; x.dn = l && l.own ? l.l : ''; });
    if(live()) draw();
    armTranslator();
    await translateAll(items.filter(x => !x.dn).map(x => x.name), 'en');   // 이름 먼저
    if(live()) draw();
    await translateAll(items.filter(x => x.content).map(x => x.content), 'en');
    pend = false; if(live()) draw();
  })().catch(() => { pend = false; if(live()) draw(); });
}
$('tipTabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if(!b) return; tipKey = b.dataset.k; drawTips(); });

/* ───────── 5. 날씨 화면 ───────── */
const grade = i => t('g' + i);
const PM10_MAX = [30, 80, 150, Infinity];
const PM25_MAX = [15, 35, 75, Infinity];
const gradeIdx = (v, maxes) => v == null ? -1 : maxes.findIndex(m => v <= m);
const gColor = i => i < 0 ? 'var(--none)' : `var(--g${i + 1})`;
const WMO = {0:[0,'clear'],1:[1,'partly'],2:[2,'partly'],3:[3,'cloud'],45:[45,'fog'],48:[48,'fog'],51:[51,'drizzle'],53:[53,'drizzle'],55:[55,'rain'],56:[56,'rain'],57:[56,'rain'],
  61:[61,'drizzle'],63:[63,'rain'],65:[65,'rain'],66:[66,'rain'],67:[66,'rain'],71:[71,'snow'],73:[73,'snow'],75:[75,'snow'],77:[77,'snow'],
  80:[80,'rain'],81:[80,'rain'],82:[82,'storm'],85:[85,'snow'],86:[86,'snow'],95:[95,'storm'],96:[96,'storm'],99:[96,'storm']};
const wmo = c => { const w = WMO[c]; return w ? [t('w' + w[0]), w[1]] : [t('wX'), 'cloud']; };
function icon(kind, isDay = 1){
  const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFC93C"/><g stroke="#FFC93C" stroke-width="3" stroke-linecap="round">` +
    [0,45,90,135,180,225,270,315].map(a => { const t = a * Math.PI / 180, r1 = r + 5, r2 = r + 10;
      return `<path d="M${x + r1 * Math.cos(t)} ${y + r1 * Math.sin(t)}L${x + r2 * Math.cos(t)} ${y + r2 * Math.sin(t)}"/>`; }).join('') + '</g>';
  const moon = (x, y, r) => `<path d="M${x + r * .3} ${y - r}a${r} ${r} 0 1 0 ${r * .7} ${r * 1.55} ${r * .8} ${r * .8} 0 0 1 -${r * .7} -${r * 1.55}z" fill="#FFE59A"/>`;
  const cloud = (dy = 0, fill = '#F4F7FB') => `<path transform="translate(0 ${dy})" d="M18 50h30a11 11 0 0 0 1-22 15 15 0 0 0-28.6 3.6A9.3 9.3 0 0 0 18 50z" fill="${fill}"/>`;
  const drops = n => Array.from({length:n}, (_, i) => `<path d="M${24 + i * 9} 54l-3 7" stroke="#5AB0FF" stroke-width="3.2" stroke-linecap="round"/>`).join('');
  const flakes = [22, 33, 44].map(x => `<circle cx="${x}" cy="58" r="2.6" fill="#fff"/>`).join('');
  const body = {
    clear: isDay ? sun(32, 32, 12) : moon(28, 32, 14),
    partly: (isDay ? sun(24, 24, 9) : moon(22, 22, 10)) + cloud(4),
    cloud: cloud(-2, '#C9D3E1') + `<path transform="translate(-8 4) scale(.8)" d="M18 50h30a11 11 0 0 0 1-22 15 15 0 0 0-28.6 3.6A9.3 9.3 0 0 0 18 50z" fill="#F4F7FB"/>`,
    fog: cloud(-6, '#C9D3E1') + '<g stroke="#E5EAF2" stroke-width="3.5" stroke-linecap="round"><path d="M12 50h40M18 58h30"/></g>',
    drizzle: cloud(-6, '#D6DEE9') + drops(2),
    rain: cloud(-6, '#AFBACB') + drops(3),
    snow: cloud(-6, '#D6DEE9') + flakes,
    storm: cloud(-6, '#8E99AB') + '<path d="M34 44l-7 10h7l-4 9 11-13h-7l4-6z" fill="#FFC93C"/>'
  }[kind] || cloud();
  return `<svg viewBox="0 0 64 64">${body}</svg>`;
}

let shownKey = null, loadToken = 0;
// 미세먼지가 48시간 내내 정확히 0이면 '진짜 0'이 아니라 자료가 빠진 것
// (유럽 정밀 모델 CAMS Europe이 비어 있을 때 이런 값이 옴) → 세계 모델(CAMS Global)로 다시 받음
const airBlank = a => { if(!a || !a.hourly || !a.hourly.pm10) return true;
  const v = a.hourly.pm10.concat(a.hourly.pm2_5 || []).filter(x => x != null); return !v.length || v.every(x => x === 0); };
async function fetchAir(lat, lon){
  let a = null;
  try{ a = await getJSON(API.air(lat, lon)); }catch(e){}
  if(airBlank(a)){
    try{ const g = await getJSON(API.air(lat, lon, 'cams_global')); if(!airBlank(g)){ g._src = 'global'; return g; } }catch(e){}
    return null;   // 둘 다 없으면 '정보 없음'으로 표시 (0으로 표시하지 않음)
  }
  return a;
}
const EMPTY_AIR = {current: {pm10: null, pm2_5: null}, hourly: {time: [], pm10: [], pm2_5: []}};

/* ── 미세먼지·습도 아이콘과 상태 막대 ── */
// 등급 얼굴 (0 좋음 😊 · 1 보통 🙂 · 2 나쁨 🙁 · 3 매우나쁨 😷) — 색은 등급 색을 따름
function faceSVG(g){
  const mouth = ['M8.5 14.2c1.9 2.3 5.1 2.3 7 0', 'M9 14.6c1.7 1 4.3 1 6 0', 'M9 16c1.7-1.6 4.3-1.6 6 0', ''][g] ?? 'M9 15.2h6';
  const eyes = g === 0 ? '<path d="M8 10.2c.6-.8 1.6-.8 2.2 0M13.8 10.2c.6-.8 1.6-.8 2.2 0"/>'
    : g === 3 ? '<path d="M7.8 9.2l2.2 1.4M16.2 9.2L14 10.6"/>'
    : '<circle cx="9.2" cy="10.2" r=".9" fill="currentColor" stroke="none"/><circle cx="14.8" cy="10.2" r=".9" fill="currentColor" stroke="none"/>';
  const extra = g === 3 ? '<path d="M6.6 13.2c2.8-.9 8-.9 10.8 0l-.8 3.6c-2.9 1.4-6.3 1.4-9.2 0z" fill="currentColor" fill-opacity=".25"/><path d="M6.6 13.2 4.6 12.4M17.4 13.2l2-.8"/>'
    : g === 2 ? '<path d="M7.6 7.8l2.2.6M16.4 7.8l-2.2.6"/>' : '';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/>${eyes}${mouth ? `<path d="${mouth}"/>` : ''}${extra}</svg>`;
}
const NOFACE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9.2" stroke-dasharray="2 2.6"/><path d="M9 12h6"/></svg>';
const DROP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.2c3.2 4 5.6 7.3 5.6 10.4a5.6 5.6 0 0 1-11.2 0c0-3.1 2.4-6.4 5.6-10.4z" fill="currentColor" fill-opacity=".18"/><path d="M9.4 14.4a2.7 2.7 0 0 0 2.4 2.4" stroke-linecap="round"/></svg>';
// 생활 지수 아이콘
const LIFE_ICON = {
  outdoor: '<path d="M13.5 4.5a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0z"/><path d="M11 21l1.4-6 2.6 2.4V21M8.6 12.4l2-4.4 3.4 1.6 1.6 3M12.4 15l-1.4-4"/>',
  vent: '<rect x="4.5" y="3.5" width="15" height="17" rx="1.5"/><path d="M12 3.5v17M4.5 12h15"/><path d="M14.5 7.2c1 0 1.6-.8 2.6-.8M14.5 9c1 0 1.6-.8 2.6-.8"/>',
  mask: '<path d="M4 9.5c2.7-1.5 13.3-1.5 16 0l-1 5.3c-4 2.6-10 2.6-14 0z"/><path d="M4 9.5 2.2 8.6M20 9.5l1.8-.9M4.9 14.6 2.6 15.4M19.1 14.6l2.3.8M8 11.6h8M8.6 13.8h6.8"/>',
  sensitive: '<path d="M12 20s-7.2-4.4-7.2-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7.2 2.4C19.2 15.6 12 20 12 20z"/><path d="M8.4 12.2h2l1-1.8 1.6 3.4 1-1.6h1.6"/>',
  laundry: '<path d="M8.5 4 4 6.5l1.6 3.4 2-1V20h8.8V8.9l2 1L20 6.5 15.5 4c-.4 1.4-1.8 2.3-3.5 2.3S8.9 5.4 8.5 4z"/>',
  skin: '<path d="M12 3.5c3 3.7 5.2 6.8 5.2 9.6a5.2 5.2 0 0 1-10.4 0c0-2.8 2.2-5.9 5.2-9.6z"/><path d="M19 4.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="currentColor"/>',
  mold: '<path d="M4 20.5h16M6 20.5V10l6-5 6 5v10.5"/><circle cx="10" cy="13.5" r="1.1"/><circle cx="14" cy="15.5" r="1.4"/><circle cx="11.5" cy="17.6" r=".8"/>'
};
const lifeSVG = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${LIFE_ICON[k]}</svg>`;
const LIFE_COL = ['var(--g1)', 'var(--g3)', 'var(--g4)'];
function renderLife(id, items){
  $(id).innerHTML = items.map(([k, s, txt]) => `<li style="--c:${s < 0 ? 'var(--none)' : LIFE_COL[s]}"><span class="li">${lifeSVG(k)}</span><span class="lt"><small>${esc(t(k))}</small><b>${esc(s < 0 ? '--' : txt || t(['sGood', 'sFair', 'sBad'][s]))}</b></span></li>`).join('');
}
// 앞으로 24시간 막대 (미세먼지: 등급 색 / 습도: 높이 = 습도)
function renderStrips(w, a, i0){
  const H = w.hourly, A = a.hourly || {}, aq = {};
  (A.time || []).forEach((tm, i) => aq[tm] = i);
  const end = Math.min(i0 + 24, H.time.length);
  const ticks = [], dBars = [], hBars = [];
  let best = null;
  for(let i = i0; i < end; i++){
    const k = i - i0, hr = +H.time[i].slice(11, 13), ai = aq[H.time[i]];
    const p10 = ai === undefined ? null : A.pm10[ai], p25 = ai === undefined ? null : A.pm2_5[ai];
    const gi = Math.max(gradeIdx(p10, PM10_MAX), gradeIdx(p25, PM25_MAX));
    const lab = k === 0 ? t('now') : fmtHour(hr);
    dBars.push(`<i style="--c:${gColor(gi)}" title="${esc(lab)} · ${gi < 0 ? '--' : esc(grade(gi))}${p25 != null ? ' · PM2.5 ' + Math.round(p25) : ''}"></i>`);
    const hv = (H.relative_humidity_2m || [])[i];
    hBars.push(`<i style="--h:${hv == null ? 4 : Math.max(6, Math.min(100, hv))}%;--c:${hv == null ? 'var(--none)' : hv < 40 ? '#f5b85b' : hv <= 60 ? '#7ed7a8' : '#6ec6ff'}" title="${esc(lab)} · ${hv == null ? '--' : Math.round(hv) + '%'}"></i>`);
    if(k % 6 === 0) ticks.push(`<span style="grid-column:${k + 1} / span 6">${esc(lab)}</span>`);
    if(gi >= 0){ const sc = gi * 1000 + (p25 || 0); if(!best || sc < best.sc) best = {sc, lab}; }
  }
  const has = dBars.length && best;
  $('dStrip').innerHTML = `<div class="shead"><span>${esc(t('next24'))}</span>${has ? `<span class="best">${esc(t('bestTime', {t: best.lab}))}</span>` : ''}</div>` +
    `<div class="sbars" style="--n:${dBars.length || 24}">${dBars.join('')}</div><div class="sticks" style="--n:${dBars.length || 24}">${ticks.join('')}</div>`;
  $('hStrip').innerHTML = `<div class="shead"><span>${esc(t('humNext'))}</span></div>` +
    `<div class="sbars hbars" style="--n:${hBars.length || 24}">${hBars.join('')}</div><div class="sticks" style="--n:${hBars.length || 24}">${ticks.join('')}</div>`;
}
function setDustLook(worst, i10, i25){
  const face = worst < 0 ? NOFACE : faceSVG(worst);
  $('qFace').innerHTML = face; $('dFace').innerHTML = face;
  $('qDust').dataset.g = worst; $('dHero').dataset.g = worst;
  $('dHero').style.setProperty('--c', gColor(worst));
  $('dGrade').textContent = worst < 0 ? '--' : grade(worst);
  const withPM = (name, pm) => new RegExp(pm.replace('.', '[.,]'), 'i').test(name) ? name : name + ' ' + pm;
  $('dBasis').textContent = worst < 0 ? t('noAir') : t('basedOn', {p: i25 >= i10 ? withPM(t('ultrafine'), 'PM2.5') : withPM(t('dust'), 'PM10')});
  // 생활 지수
  const g = worst;
  renderLife('dLife', [
    ['outdoor', g < 0 ? -1 : [0, 0, 2, 2][g]],
    ['vent', g < 0 ? -1 : [0, 0, 1, 2][g]],
    ['mask', g < 0 ? -1 : [0, 0, 1, 2][g], g < 0 ? '' : t(['maskNo', 'maskNo', 'maskRec', 'maskMust'][g])],
    ['sensitive', g < 0 ? -1 : [0, 1, 2, 2][g]]
  ]);
}
function setHumLook(h){
  $('qDrop').innerHTML = DROP;
  const zone = h == null ? -1 : h < 40 ? 0 : h <= 60 ? 1 : 2;
  $('qHumBox').dataset.z = zone;
  $('qHumMark').style.left = Math.max(0, Math.min(100, h || 0)) + '%';
  $('qHumMark').hidden = h == null;
  renderLife('hLife', [
    ['laundry', h == null ? -1 : h < 50 ? 0 : h < 70 ? 1 : 2],
    ['skin', h == null ? -1 : h < 30 ? 2 : h < 40 ? 1 : 0],
    ['mold', h == null ? -1 : h <= 60 ? 0 : h <= 75 ? 1 : 2]
  ]);
}
// 화면의 날씨 숫자를 비움 (다른 지역 값이 남아 보이지 않게)
function clearWeather(){
  ['nowTemp', 'feels', 'tmin', 'tmax', 'wind', 'pop', 'hum'].forEach(id => $(id).textContent = '--');
  $('qHum').textContent = '--%'; $('qDust').querySelector('b').textContent = '--';
  $('qDust').style.setProperty('--c', gColor(-1)); $('nowIcon').innerHTML = icon('cloud');
  ['r10', 'r25'].forEach(id => { $(id).querySelector('.pmval b').textContent = '--'; $(id).querySelector('.badge').textContent = '--'; $(id).style.setProperty('--c', gColor(-1)); });
  $('dustTip').textContent = ''; $('humTip').textContent = '';
  setDustLook(-1, -1, -1); setHumLook(null); $('dStrip').innerHTML = ''; $('hStrip').innerHTML = '';
  $('hcells').innerHTML = ''; $('tline').innerHTML = ''; $('nowDesc').textContent = t('loading');
  if(WIDGET) $('wHours').innerHTML = '';
}
async function load(){
  const token = ++loadToken, place = {...current};
  const key = place.lat + ',' + place.lon + '|' + place.name, ck = place.lat + ',' + place.lon;
  if(key !== shownKey){ shownKey = key; tzOffset = null; applyPlace(matchCity(place)); clearWeather(); renderTod(); }
  renderChips();
  showErr('');
  $('updated').textContent = t('loading');
  // 날씨는 꼭 필요, 미세먼지는 실패해도 날씨는 보여줌
  const airP = fetchAir(place.lat, place.lon);
  try{
    const w = await getJSON(API.weather(place.lat, place.lon));
    const a = await airP;
    if(token !== loadToken) return;          // 그 사이 다른 지역을 골랐으면 버림
    cacheSet('wx', ck, {w, a, at: Date.now()}, 8);
    render(w, a || EMPTY_AIR);
    lastLoad = Date.now();
    $('updated').textContent = t('updatedAt', {t: fmtTime(new Date())});
    if(!a) showErr(t('errAir'));
  }catch(err){
    if(token !== loadToken) return;
    const c = cacheGet('wx', ck);
    if(c){
      render(c.w, c.a || EMPTY_AIR);
      const st = fmtStamp(new Date(c.at));
      $('updated').textContent = t('savedAt', {t: st});
      showErr(t('errStale', {t: st}));
    } else {
      clearWeather();
      $('nowDesc').textContent = t('disconnected');
      $('updated').textContent = t('offline');
      let framed = false; try{ framed = window.top !== window; }catch(e){ framed = true; }
      showErr(framed
        ? t('errPreview')
        : t('errNet', {e: err.message}));
    }
  }
}

const num = (v, d = 0) => (v == null || !isFinite(v)) ? '--' : (d ? (+v).toFixed(d) : Math.round(v));
function render(w, a){
  const c = w.current, H = w.hourly;
  if(isFinite(w.utc_offset_seconds)){ tzOffset = w.utc_offset_seconds; renderTod(); }
  a = a && a.current ? a : EMPTY_AIR;
  if(!a.hourly || !a.hourly.time) a = {...a, hourly: EMPTY_AIR.hourly};
  const nowKey = c.time.slice(0, 13);
  let i0 = H.time.findIndex(t => t.slice(0, 13) === nowKey); if(i0 < 0) i0 = 0;
  const [txt, kind] = wmo(c.weather_code);
  $('nowIcon').innerHTML = icon(kind, c.is_day);
  $('nowTemp').textContent = num(c.temperature_2m);
  $('nowDesc').textContent = txt;
  $('feels').textContent = num(c.apparent_temperature) + '°';
  $('wind').textContent = num(c.wind_speed_10m, 1) + 'm/s';
  $('pop').textContent = num((H.precipitation_probability || [])[i0]) + '%';
  if(w.daily){ $('tmin').textContent = num(w.daily.temperature_2m_min[0]) + '°'; $('tmax').textContent = num(w.daily.temperature_2m_max[0]) + '°'; }

  const p10 = a.current.pm10, p25 = a.current.pm2_5;
  const i10 = gradeIdx(p10, PM10_MAX), i25 = gradeIdx(p25, PM25_MAX);
  setPM('r10', p10, i10, PM10_MAX, 180);
  setPM('r25', p25, i25, PM25_MAX, 90);
  const worst = Math.max(i10, i25);
  $('dustTip').textContent = worst < 0 ? t('noAir') : t('adv' + worst) + (a._src === 'global' ? ' ' + t('airGlobal') : '');
  $('dustTip').style.setProperty('--c', gColor(worst));
  const q = $('qDust'); q.style.setProperty('--c', gColor(worst));
  q.querySelector('b').textContent = worst < 0 ? '--' : grade(worst);
  setDustLook(worst, i10, i25);

  const h = c.relative_humidity_2m;
  $('hum').textContent = num(h); $('qHum').textContent = num(h) + '%';
  $('humMark').style.left = Math.max(0, Math.min(100, h || 0)) + '%';
  $('humTip').textContent = h == null ? '' : t('hum' + (h < 30 ? 0 : h < 40 ? 1 : h <= 60 ? 2 : h <= 75 ? 3 : 4));
  setHumLook(h);
  renderHourly(w, a, i0);
  if(!WIDGET) renderStrips(w, a, i0);
}
function setPM(id, v, gi, maxes, scaleMax){
  const row = $(id);
  row.style.setProperty('--c', gColor(gi));
  row.querySelector('.pmval b').textContent = v == null ? '--' : Math.round(v);
  row.querySelector('.badge').textContent = gi < 0 ? '--' : grade(gi);
  const p = x => (Math.min(x, scaleMax) / scaleMax * 100).toFixed(1) + '%';
  const m = row.querySelector('.meter');
  // 등급 경계에서 부드럽게 이어지는 그라데이션
  m.style.background = `linear-gradient(90deg,var(--g1) 0,var(--g1) ${p(maxes[0] * .8)},var(--g2) ${p(maxes[0] * 1.2)},var(--g2) ${p(maxes[1] * .9)},var(--g3) ${p(maxes[1] * 1.1)},var(--g3) ${p(maxes[2] * .92)},var(--g4) ${p(maxes[2] * 1.08)},var(--g4) 100%)`;
  m.querySelector('i').style.left = p(v || 0);
}
// 아이콘 설명(말풍선)용 속성: 마우스를 올리거나 누르면 보이고, 화면 낭독기도 같은 글을 읽음
const tipAttr = s => ` data-tip="${esc(s)}" role="img" aria-label="${esc(s)}"`;
const popTip = v => tipAttr(t('popTip') + ' ' + num(v) + '%'), humTip = v => tipAttr(t('humidity') + ' ' + num(v) + '%');
const dustTip = g => tipAttr(t('dust') + ' ' + (g < 0 ? '--' : grade(g)));
const CELL = 72;
function renderHourly(w, a, i0){
  const H = w.hourly, A = a.hourly;
  const aq = {}; A.time.forEach((t, i) => aq[t] = i);
  const end = Math.min(i0 + 24, H.time.length);
  const temps = [], cells = [];
  for(let i = i0; i < end; i++){
    const ts = H.time[i], hr = +ts.slice(11, 13);
    const [txt, kind] = wmo(H.weather_code[i]);
    const ai = aq[ts];
    const gi = ai === undefined ? -1 : Math.max(gradeIdx(A.pm10[ai], PM10_MAX), gradeIdx(A.pm2_5[ai], PM25_MAX));
    temps.push(H.temperature_2m[i]);
    cells.push(
      `<div class="hc${i === i0 ? ' nowc' : ''}">` +
      `<div class="hd">${hr === 0 && i !== i0 ? esc(t('tomorrow')) : ''}</div><div class="ht">${i === i0 ? esc(t('now')) : fmtHour(hr)}</div>` +
      `<div class="hi"${tipAttr(txt)}>${icon(kind, H.is_day ? H.is_day[i] : 1)}</div><div class="gap"></div>` +
      `<div class="hp"${popTip((H.precipitation_probability || [])[i])}>☂ ${num((H.precipitation_probability || [])[i])}%</div>` +
      `<div class="hh"${humTip((H.relative_humidity_2m || [])[i])}>💧 ${num((H.relative_humidity_2m || [])[i])}%</div>` +
      `<div class="hb" style="--c:${gColor(gi)}"${dustTip(gi)}></div></div>`);
  }
  $('hcells').innerHTML = cells.join('');
  drawTempLine(temps);
  if(WIDGET){
    const parts = [];
    for(let i = i0 + 1; i < Math.min(i0 + 7, H.time.length); i++){
      const ai = aq[H.time[i]], gi = ai === undefined ? -1 : Math.max(gradeIdx(A.pm10[ai], PM10_MAX), gradeIdx(A.pm2_5[ai], PM25_MAX));
      parts.push(`<div><small>${fmtHour(+H.time[i].slice(11, 13))}</small><span class="wi">${icon(wmo(H.weather_code[i])[1], H.is_day ? H.is_day[i] : 1)}</span><b>${num(H.temperature_2m[i])}°</b><i style="--c:${gColor(gi)}"></i></div>`);
    }
    $('wHours').innerHTML = parts.join('');
  }
  $('hscroll').scrollLeft = 0;
}
function drawTempLine(raw){
  const svg = $('tline'), n = raw.length, W = n * CELL, Hh = 66, pad = 22;
  const valid = raw.filter(t => t != null && isFinite(t));
  if(!valid.length){ svg.innerHTML = ''; return; }
  let last = valid[0];
  const temps = raw.map(t => (t != null && isFinite(t)) ? (last = t) : last);
  svg.setAttribute('width', W); svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  const lo = Math.min(...temps), hi = Math.max(...temps), span = Math.max(1, hi - lo);
  const pts = temps.map((t, i) => [i * CELL + CELL / 2, pad + (1 - (t - lo) / span) * (Hh - pad - 6)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for(let i = 0; i < pts.length - 1; i++){
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>` +
    pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 0 ? 5 : 3.5}" fill="${i === 0 ? 'var(--accent)' : '#fff'}"/>` +
      `<text x="${x}" y="${y - 10}">${num(raw[i])}°</text>`).join('');
}
$('hPrev').onclick = () => $('hscroll').scrollBy({left: -CELL * 4, behavior: 'smooth'});
$('hNext').onclick = () => $('hscroll').scrollBy({left: CELL * 4, behavior: 'smooth'});

/* 아이콘 설명 말풍선: PC는 마우스를 올리면, 휴대폰은 누르면(3초) 표시 */
(() => {
  const box = document.createElement('div'); box.id = 'tipBox'; box.setAttribute('aria-hidden', 'true'); document.body.appendChild(box);
  let cur = null, tm = 0;
  const hide = () => { clearTimeout(tm); cur = null; box.classList.remove('show'); };
  const show = el => {
    clearTimeout(tm); cur = el; box.textContent = el.dataset.tip;
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), W = document.documentElement.clientWidth;
    const x = Math.max(8, Math.min(W - b.width - 8, r.left + r.width / 2 - b.width / 2)), up = r.top - b.height - 9 > 8;
    box.style.left = x + 'px'; box.style.top = (up ? r.top - b.height - 9 : r.bottom + 9) + 'px';
    box.classList.toggle('below', !up); box.style.setProperty('--ax', Math.max(12, Math.min(b.width - 12, r.left + r.width / 2 - x)) + 'px');
    box.classList.add('show');
  };
  const at = e => e.target.closest && e.target.closest('[data-tip]');
  document.addEventListener('pointerover', e => { if(e.pointerType !== 'mouse') return; const el = at(e); if(el){ if(el !== cur) show(el); } else if(cur) hide(); });
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('click', e => {
    const el = at(e); if(matchMedia('(hover: hover)').matches) return;
    if(!el || el === cur) return hide();
    show(el); tm = setTimeout(hide, 3000);
  });
  addEventListener('scroll', hide, {passive: true, capture: true});
  addEventListener('resize', hide);
  document.addEventListener('keydown', e => { if(e.key === 'Escape') hide(); });
})();

/* ───────── 7일 자세히 보기 (시간별 예보 · 미세먼지 · 습도의 '자세히 보기') ─────────
   날씨는 Open-Meteo 7일 예보(1시간 간격), 미세먼지는 CAMS 대기질 예보(유럽 약 4일 · 세계 약 5일까지) — 예보가 없는 날은 '없음'으로 표시 */
const API_WEEK = {
  weather: (lat, lon) => 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,is_day,wind_speed_10m,uv_index' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,sunrise,sunset' +
    '&timezone=auto&forecast_days=7&wind_speed_unit=ms',
  air: (lat, lon, domain = 'auto') => 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lat + '&longitude=' + lon +
    '&hourly=pm10,pm2_5&timezone=auto&forecast_days=7&domains=' + domain
};
const WK = {tab: 'weather', day: 0, data: null, key: '', focus: null, token: 0};
async function fetchWeek(place){
  const ck = place.lat + ',' + place.lon, hit = cacheGet('wk', ck);
  if(hit && Date.now() - hit.at < 30 * 60000) return hit;
  const airP = (async () => {
    let a = null;
    try{ a = await getJSON(API_WEEK.air(place.lat, place.lon), 12000); }catch(e){}
    if(airBlank(a)){ try{ const g = await getJSON(API_WEEK.air(place.lat, place.lon, 'cams_global'), 12000); if(!airBlank(g)){ g._src = 'global'; return g; } }catch(e){} return null; }
    return a;
  })();
  const w = await getJSON(API_WEEK.weather(place.lat, place.lon), 12000);
  const a = await airP;
  const out = {w, a, at: Date.now()};
  cacheSet('wk', ck, out, 6);
  return out;
}
// 시간별 자료를 날짜별로 묶기
function weekDays(w, a){
  const H = w.hourly, D = w.daily, A = (a && a.hourly) || {}, aq = {};
  (A.time || []).forEach((tm, i) => aq[tm] = i);
  return D.time.map((date, di) => {
    const hrs = [];
    H.time.forEach((tm, i) => {
      if(tm.slice(0, 10) !== date) return;
      const ai = aq[tm], p10 = ai === undefined ? null : A.pm10[ai], p25 = ai === undefined ? null : A.pm2_5[ai];
      hrs.push({tm, hr: +tm.slice(11, 13), i, temp: H.temperature_2m[i], hum: H.relative_humidity_2m[i], pop: (H.precipitation_probability || [])[i],
        prec: (H.precipitation || [])[i], code: H.weather_code[i], isDay: H.is_day ? H.is_day[i] : 1, wind: (H.wind_speed_10m || [])[i], uv: (H.uv_index || [])[i],
        p10, p25, g: Math.max(gradeIdx(p10, PM10_MAX), gradeIdx(p25, PM25_MAX))});
    });
    const vals = k => hrs.map(h => h[k]).filter(v => v != null && isFinite(v));
    const avg = arr => arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null;
    const dayH = hrs.filter(h => h.hr >= 7 && h.hr <= 21);                       // 생활 지수는 사람이 움직이는 낮 시간 기준
    const gs = hrs.filter(h => h.g >= 0), dgs = dayH.filter(h => h.g >= 0);
    const hum = vals('hum'), dHum = dayH.map(h => h.hum).filter(v => v != null);
    let best = null;
    dgs.forEach(h => { const sc = h.g * 1000 + (h.p25 || 0); if(!best || sc < best.sc) best = {sc, hr: h.hr}; });
    return {date, di, hrs,
      code: D.weather_code[di], tmax: D.temperature_2m_max[di], tmin: D.temperature_2m_min[di],
      popMax: (D.precipitation_probability_max || [])[di], precSum: (D.precipitation_sum || [])[di],
      windMax: (D.wind_speed_10m_max || [])[di], uvMax: (D.uv_index_max || [])[di],
      sunrise: (D.sunrise || [])[di], sunset: (D.sunset || [])[di],
      airHours: gs.length, gWorst: gs.length ? Math.max(...gs.map(h => h.g)) : -1, gDay: dgs.length ? Math.max(...dgs.map(h => h.g)) : (gs.length ? Math.max(...gs.map(h => h.g)) : -1),
      p10max: vals('p10').length ? Math.max(...vals('p10')) : null, p25max: vals('p25').length ? Math.max(...vals('p25')) : null,
      p10avg: avg(vals('p10')), p25avg: avg(vals('p25')), best,
      humMin: hum.length ? Math.min(...hum) : null, humMax: hum.length ? Math.max(...hum) : null, humAvg: avg(hum), humDayAvg: avg(dHum.length ? dHum : hum)};
  });
}
const dustLifeItems = g => [
  ['outdoor', g < 0 ? -1 : [0, 0, 2, 2][g]],
  ['vent', g < 0 ? -1 : [0, 0, 1, 2][g]],
  ['mask', g < 0 ? -1 : [0, 0, 1, 2][g], g < 0 ? '' : t(['maskNo', 'maskNo', 'maskRec', 'maskMust'][g])],
  ['sensitive', g < 0 ? -1 : [0, 1, 2, 2][g]]
];
const humLifeItems = (laundryH, skinH, moldH) => [
  ['laundry', laundryH == null ? -1 : laundryH < 50 ? 0 : laundryH < 70 ? 1 : 2],
  ['skin', skinH == null ? -1 : skinH < 30 ? 2 : skinH < 40 ? 1 : 0],
  ['mold', moldH == null ? -1 : moldH <= 60 ? 0 : moldH <= 75 ? 1 : 2]
];
const lifeHTML = items => items.map(([k, s, txt]) => `<li style="--c:${s < 0 ? 'var(--none)' : LIFE_COL[s]}"><span class="li">${lifeSVG(k)}</span><span class="lt"><small>${esc(t(k))}</small><b>${esc(s < 0 ? '--' : txt || t(['sGood', 'sFair', 'sBad'][s]))}</b></span></li>`).join('');
const humColor = v => v == null ? 'var(--none)' : v < 40 ? '#f5b85b' : v <= 60 ? '#7ed7a8' : '#6ec6ff';
function dayLabel(d){
  const dt = new Date(d.date + 'T12:00:00Z');
  const wd = (() => { try{ return new Intl.DateTimeFormat(intlLang(), {weekday: 'short', timeZone: 'UTC'}).format(dt); }catch(e){ return ''; } })();
  const md = (() => { try{ return new Intl.DateTimeFormat(intlLang(), {month: 'numeric', day: 'numeric', timeZone: 'UTC'}).format(dt); }catch(e){ return d.date.slice(5); } })();
  return {top: d.di === 0 ? t('today') : d.di === 1 ? t('tomorrow') : wd, sub: d.di <= 1 ? wd + ' ' + md : md};
}
const hm = iso => { if(!iso) return '--'; const hh = +iso.slice(11, 13), mm = iso.slice(14, 16); try{ return new Intl.DateTimeFormat(intlLang(), Object.assign({hour: 'numeric', minute: '2-digit', timeZone: 'UTC'}, LANG === 'ko' ? {hourCycle: 'h23'} : {})).format(Date.UTC(2020, 0, 1, hh, +mm)); }catch(e){ return iso.slice(11, 16); } };
function renderWeekDays(days){
  const lo = Math.min(...days.map(d => d.tmin).filter(isFinite)), hi = Math.max(...days.map(d => d.tmax).filter(isFinite)), span = Math.max(1, hi - lo);
  $('wDays').innerHTML = days.map(d => {
    const L = dayLabel(d), [txt, kind] = wmo(d.code);
    const a = ((d.tmin - lo) / span * 100).toFixed(1), b = ((d.tmax - lo) / span * 100).toFixed(1);
    const dg = d.gDay;
    return `<li><button type="button" class="wday${d.di === WK.day ? ' on' : ''}" data-day="${d.di}" aria-pressed="${d.di === WK.day}">` +
      `<span class="wdl"><b>${esc(L.top)}</b><small>${esc(L.sub)}</small></span>` +
      `<span class="wdi" data-tip="${esc(txt)}">${icon(kind, 1)}</span>` +
      `<span class="wdp" data-tip="${esc(t('popTip') + ' ' + num(d.popMax) + '%')}">☂ ${num(d.popMax)}%</span>` +
      `<span class="wdt"><small>${num(d.tmin)}°</small><span class="wbar"><i style="left:${a}%;right:${(100 - b).toFixed(1)}%"></i></span><b>${num(d.tmax)}°</b></span>` +
      `<span class="wdd" style="--c:${gColor(dg)}" data-tip="${esc(t('dust') + ' ' + (dg < 0 ? '--' : grade(dg)))}">${dg < 0 ? '--' : esc(grade(dg))}</span>` +
      `<span class="wdh" style="--c:${humColor(d.humAvg)}" data-tip="${esc(t('avg') + ' ' + t('humidity') + ' ' + num(d.humAvg) + '%')}">💧 ${num(d.humAvg)}%</span>` +
      `</button></li>`;
  }).join('');
}
function hourCells(d, nowTm){
  return d.hrs.map(h => { const [txt, kind] = wmo(h.code), now = h.tm === nowTm;
    return `<div class="whc${now ? ' nowc' : ''}"><small>${now ? esc(t('now')) : fmtHour(h.hr)}</small><span class="wi"${tipAttr(txt)}>${icon(kind, h.isDay)}</span>` +
      `<b>${num(h.temp)}°</b><span class="hp"${popTip(h.pop)}>☂ ${num(h.pop)}%</span><span class="hh"${humTip(h.hum)}>💧 ${num(h.hum)}%</span><i style="--c:${gColor(h.g)}"${dustTip(h.g)}></i></div>`; }).join('');
}
function barsHTML(d, kind, nowTm){
  const bars = d.hrs.map(h => {
    const lab = fmtHour(h.hr);
    if(kind === 'dust') return `<i class="${h.tm === nowTm ? 'nowb' : ''}" style="--c:${gColor(h.g)}" title="${esc(lab)} · ${h.g < 0 ? '--' : esc(grade(h.g))}${h.p10 != null ? ' · PM10 ' + Math.round(h.p10) : ''}${h.p25 != null ? ' · PM2.5 ' + Math.round(h.p25) : ''}"></i>`;
    return `<i class="${h.tm === nowTm ? 'nowb' : ''}" style="--h:${h.hum == null ? 4 : Math.max(6, Math.min(100, h.hum))}%;--c:${humColor(h.hum)}" title="${esc(lab)} · ${h.hum == null ? '--' : Math.round(h.hum) + '%'}"></i>`;
  });
  const ticks = d.hrs.filter((h, k) => k % 6 === 0).map((h, k) => `<span style="grid-column:${k * 6 + 1} / span 6">${esc(fmtHour(h.hr))}</span>`);
  return `<div class="sbars${kind === 'hum' ? ' hbars' : ''}" style="--n:${d.hrs.length || 24}">${bars.join('')}</div><div class="sticks" style="--n:${d.hrs.length || 24}">${ticks.join('')}</div>`;
}
const stat = (label, val) => `<div class="wst"><small>${esc(label)}</small><b>${val}</b></div>`;
function renderWeekDetail(){
  const days = WK.days; if(!days) return;
  const d = days[WK.day] || days[0], L = dayLabel(d);
  const nowTm = (() => { if(tzOffset == null) return ''; const x = new Date(Date.now() + tzOffset * 1000); return x.toISOString().slice(0, 13) + ':00'; })();
  let html = `<h3 class="wdh3">${esc(L.top)} <small>${esc(L.sub)}</small></h3>`;
  if(WK.tab === 'weather'){
    const [txt, kind] = wmo(d.code);
    html += `<div class="wsum"><span class="wbig">${icon(kind, 1)}</span><div><b class="wdesc">${esc(txt)}</b><span class="wtemp">${num(d.tmax)}° <small>/ ${num(d.tmin)}°</small></span></div></div>` +
      `<div class="wstats">${stat(t('rain'), num(d.popMax) + '%')}${stat(t('rainAmt'), num(d.precSum, 1) + ' mm')}${stat(t('wind'), num(d.windMax, 1) + ' m/s')}${stat(t('uv'), num(d.uvMax, 1))}${stat(t('sunrise'), esc(hm(d.sunrise)))}${stat(t('sunset'), esc(hm(d.sunset)))}</div>` +
      `<h4 class="wh4">${esc(t('dayHours'))}</h4><div class="whscroll" tabindex="0"><div class="whcells">${hourCells(d, nowTm)}</div></div>` +
      `<p class="legend"><i class="g1"></i>${esc(t('g0'))} <i class="g2"></i>${esc(t('g1'))} <i class="g3"></i>${esc(t('g2'))} <i class="g4"></i>${esc(t('g3'))} <em>${esc(t('barNote'))}</em></p>`;
  } else if(WK.tab === 'dust'){
    if(!d.airHours){
      html += `<p class="advice wnone">${esc(t('noAirFc'))}</p>`;
    } else {
      const g = d.gDay, gw = d.gWorst;
      html += `<div class="dhero wdhero" data-g="${gw}" style="--c:${gColor(gw)}"><span class="dface">${gw < 0 ? NOFACE : faceSVG(gw)}</span><div class="dgrade"><b>${esc(grade(gw))}</b><small>${esc(t('worstDay'))}</small></div></div>` +
        `<div class="wstats">${stat('PM10 ' + t('high'), num(d.p10max) + ' ㎍/㎥')}${stat('PM10 ' + t('avg'), num(d.p10avg) + ' ㎍/㎥')}${stat('PM2.5 ' + t('high'), num(d.p25max) + ' ㎍/㎥')}${stat('PM2.5 ' + t('avg'), num(d.p25avg) + ' ㎍/㎥')}</div>` +
        `<p class="advice" style="--c:${gColor(g)}">${esc(t('adv' + Math.max(0, g)))}</p>` +
        `<div class="strip"><div class="shead"><span>${esc(t('dayHours'))}</span>${d.best ? `<span class="best">${esc(t('bestTime', {t: fmtHour(d.best.hr)}))}</span>` : ''}</div>${barsHTML(d, 'dust', nowTm)}</div>` +
        `<h4 class="wh4">${esc(t('dayLife'))}</h4><ul class="life">${lifeHTML(dustLifeItems(g))}</ul>` +
        (d.airHours < d.hrs.length ? `<p class="fine">${esc(t('noAirFc'))}</p>` : '') +
        (WK.data.a && WK.data.a._src === 'global' ? `<p class="fine">${esc(t('airGlobal'))}</p>` : '');
    }
  } else {
    const h = d.humAvg;
    html += `<div class="whum"><div class="bignum"><span>${num(h)}</span><small>%</small></div><p class="muted">${esc(t('humRange', {a: num(d.humMin), b: num(h), c: num(d.humMax)}))}</p></div>` +
      `<div class="humbar"><div class="zone"></div><i style="left:${Math.max(0, Math.min(100, h || 0))}%"></i></div>` +
      `<div class="humlabels"><span>${esc(t('dry'))}</span><span>${esc(t('comfy'))}</span><span>${esc(t('humid'))}</span></div>` +
      (h == null ? '' : `<p class="advice">${esc(t('hum' + (h < 30 ? 0 : h < 40 ? 1 : h <= 60 ? 2 : h <= 75 ? 3 : 4)))}</p>`) +
      `<div class="strip hstrip"><div class="shead"><span>${esc(t('dayHours'))}</span></div>${barsHTML(d, 'hum', nowTm)}</div>` +
      `<h4 class="wh4">${esc(t('dayLife'))}</h4><ul class="life life3">${lifeHTML(humLifeItems(d.humDayAvg, d.humMin, d.humAvg))}</ul>`;
  }
  $('wDetail').innerHTML = html;
  const sc = $('wDetail').querySelector('.whscroll');
  if(sc){ const n = sc.querySelector('.nowc'); sc.scrollLeft = n ? Math.max(0, n.offsetLeft - 8) : (WK.day === 0 ? 0 : sc.scrollLeft); }
}
function setWeekTab(tab){
  WK.tab = tab;
  $('wTabs').querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('weekBg').querySelector('.weeksheet').dataset.tab = tab;
  renderWeekDetail();
}
async function openWeek(tab){
  WK.focus = document.activeElement;
  const place = {...current}; if(!place || !isFinite(place.lat)) return;
  $('weekPlace').textContent = '· ' + ($('cityKo').textContent || place.name || '');
  $('weekBg').hidden = false;
  document.documentElement.classList.add('noscroll');
  const key = place.lat + ',' + place.lon;
  if(WK.key !== key){ WK.day = 0; WK.days = null; }
  setWeekTab(tab);
  setTimeout(() => $('closeWeek').focus({preventScroll: true}), 30);
  if(WK.days && WK.key === key && Date.now() - WK.data.at < 30 * 60000) return;
  const tok = ++WK.token;
  $('wDays').innerHTML = `<li class="wload">${esc(t('loading'))}</li>`; $('wDetail').innerHTML = '';
  try{
    const data = await fetchWeek(place);
    if(tok !== WK.token || $('weekBg').hidden) return;
    if(isFinite(data.w.utc_offset_seconds) && tzOffset == null) tzOffset = data.w.utc_offset_seconds;
    WK.data = data; WK.key = key; WK.days = weekDays(data.w, data.a);
    renderWeekDays(WK.days); renderWeekDetail();
  }catch(err){
    if(tok !== WK.token) return;
    $('wDays').innerHTML = `<li class="wload">${esc(t('errNet', {e: err.message}))}</li>`;
  }
}
function closeWeek(){
  $('weekBg').hidden = true; WK.token++;
  if(!$('viewer') || $('viewer').hidden) document.documentElement.classList.remove('noscroll');
  if(WK.focus && WK.focus.focus) WK.focus.focus({preventScroll: true});
}
document.querySelectorAll('.morebtn').forEach(b => b.addEventListener('click', () => openWeek(b.dataset.week)));
$('closeWeek').onclick = closeWeek;
$('weekBg').addEventListener('click', e => { if(e.target === $('weekBg')) closeWeek(); });
$('wTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if(b) setWeekTab(b.dataset.tab); });
$('wTabs').addEventListener('keydown', e => {
  if(e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = [...$('wTabs').querySelectorAll('[data-tab]')], i = tabs.findIndex(b => b.dataset.tab === WK.tab);
  const n = tabs[(i + ((e.key === 'ArrowRight') !== (LG.dir === 'rtl') ? 1 : tabs.length - 1)) % tabs.length];
  setWeekTab(n.dataset.tab); n.focus();
});
$('wDays').addEventListener('click', e => {
  const b = e.target.closest('.wday'); if(!b || !WK.days) return;
  WK.day = +b.dataset.day;
  $('wDays').querySelectorAll('.wday').forEach(x => { const on = +x.dataset.day === WK.day; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  renderWeekDetail();
  const det = $('wDetail'); if(det && det.getBoundingClientRect().top > innerHeight * .7) det.scrollIntoView({behavior: 'smooth', block: 'start'});
});
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('weekBg').hidden) closeWeek(); });

function renderChips(){
  // 즐겨찾기(★)를 맨 앞에, 그다음 저장된 지역
  const rest = (places.some(p => samePlace(p, current)) || favIdx(current) >= 0 ? places : [current, ...places]).filter(p => favIdx(p) < 0);
  const list = [...favs.map(f => ({...f, fav: true})), ...rest];
  $('chips').innerHTML = list.map((p, i) => `<button class="chip${p.fav ? ' fav' : ''}${samePlace(p, current) || (p.fav && km(p, current) < 1) ? ' on' : ''}" data-i="${i}">${p.fav ? '<span class="cstar" aria-hidden="true">★</span>' : ''}${esc(p.name)}</button>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('.chip'); if(b){ const p = list[+b.dataset.i]; choose({name: p.name, lat: p.lat, lon: p.lon}, false); } };
  $('chips').hidden = list.length < 2;
  renderFavBtn();
}

/* ───────── 6. 지도 (OpenFreeMap + MapLibre, 키·주소 확인 없이 동작) ───────── */
let mapStatus = '';
function mapMsg(el, html){
  let d = el.parentElement.querySelector('.mapmsg');
  if(!d){ d = document.createElement('div'); d.className = 'mapmsg over'; el.parentElement.appendChild(d); }
  d.innerHTML = html;
}
function clearMapMsg(el){ const d = el.parentElement.querySelector('.mapmsg'); if(d) d.remove(); }
// 지도 프로그램(약 800KB)은 지도를 처음 볼 때만 받아요 → 첫 화면이 빨라짐
let mapLibP = null;
function loadMapLib(){
  if(typeof maplibregl !== 'undefined') return Promise.resolve();
  if(mapLibP) return mapLibP;
  mapLibP = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre-gl.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'vendor/maplibre-gl.js'; s.async = true;
    s.onload = () => typeof maplibregl !== 'undefined' ? res() : rej(new Error('maplibre'));
    s.onerror = () => { mapLibP = null; s.remove(); rej(new Error('maplibre')); };
    document.head.appendChild(s);
  });
  return mapLibP;
}
// 지도 스타일: 한 번 받아서 이 앱에 필요 없는 층(지도 자체 상점 아이콘·3D 건물·터널·일방통행 화살표 등)을 빼고 씀
// → 그릴 층이 111개 → 55개로 줄어 휴대폰에서 더 가볍게 그려짐 (명소는 우리 번호 핀으로 보여 줌)
const MAP_DROP = /^(natural_earth|tunnel_|.*_hatching$|road_one_way|road_area_pattern|building-3d|poi_|highway-shield|road_shield|aeroway_taxiway|landuse_(pitch|track|cemetery|hospital|school)|landcover_(ice|wetland|sand)|park_outline|bridge_.*casing|highway-name-path|waterway_other|label_other)/;
let mapStyleObj = null, mapStyleP = null;
function loadMapStyle(){
  if(mapStyleObj) return Promise.resolve(mapStyleObj);
  if(mapStyleP) return mapStyleP;
  mapStyleP = fetch(CFG.mapStyle).then(r => r.ok ? r.json() : Promise.reject(new Error(r.status))).then(st => {
    st.layers = st.layers.filter(l => !MAP_DROP.test(l.id));
    if(!st.layers.some(l => l.source === 'natural_earth')) delete st.sources.natural_earth;
    Object.values(st.sources).forEach(src => { if(src.url) fetch(src.url).catch(() => {}); });   // 지도 조각 목록도 미리
    return (mapStyleObj = st);
  }).catch(() => { mapStyleP = null; return null; });
  return mapStyleP;
}
// 위쪽 날씨를 보는 동안(브라우저가 한가할 때) 지도 프로그램·스타일을 미리 받아 둠 → 지도까지 내려오면 바로 그려짐
function warmMap(){
  if(WIDGET) return;
  const go = () => { loadMapStyle(); loadMapLib().catch(() => {}); };
  if('requestIdleCallback' in window) requestIdleCallback(go, {timeout: 3000}); else setTimeout(go, 1500);
}
// 스타일이 준비될 때까지 최대 2.5초만 기다림 (늦으면 원래 주소로 바로 시작)
const mapReady = () => Promise.all([loadMapLib(), Promise.race([loadMapStyle(), new Promise(r => setTimeout(r, 2500))])]);
/* 지도 글자도 설정한 언어로: ① 지도 자료의 그 언어 이름 → ② 현지 이름이 이미 그 언어 글자(서울 지도 + 한국어) → ③ 자동 번역
   셋 다 없으면 다른 나라 글자를 보여 주는 대신 비워 둠. 로마자를 쓰는 언어는 마지막에 로마자 표기 사용 */
const TILE_LANG = {'zh-CN': ['zh-Hans', 'zh'], 'zh-TW': ['zh-Hant', 'zh'], nb: ['no'], km: [], lo: [], my: [], mn: [], ms: [], fil: []};
const mapDict = {}; const liveMaps = new Set();
function mapTextField(){
  const own = (TILE_LANG[LANG] || [LANG]).map(l => ['get', 'name:' + l]), r = scriptOf();
  const latin = [['get', 'name_en'], ['get', 'name:latin'], ['get', 'name_int']];
  if(LANG === 'en') return ['to-string', ['coalesce', ['get', 'name:en'], ...latin]];
  if(!r) return ['to-string', ['coalesce', ...own, ['case', ['has', 'name:nonlatin'], ['get', 'name_en'], ['get', 'name:latin']], ...latin]];
  const nm = ['to-string', ['get', 'name']], tail = own.length ? [] : latin;
  return ['to-string', ['coalesce', ...own,
    ['case', ['all', ['>=', nm, String.fromCharCode(r[0])], ['<', nm, String.fromCharCode(r[1])]], ['get', 'name'], ['get', nm, ['literal', mapDict[LANG] || {}]]], ...tail]];
}
const isNameLayer = l => l.layout && l.layout['text-field'] && !/shield/.test(l.id);
function applyMapLang(m){
  const f = mapTextField();
  (m.getStyle().layers || []).forEach(l => { if(isNameLayer(l)) m.setLayoutProperty(l.id, 'text-field', f); });
}
function relabelMaps(){ liveMaps.forEach(m => { try{ if(m.isStyleLoaded() || m._neonReady) applyMapLang(m); }catch(e){} }); }
// 지도에 보이는 지명 가운데 설정 언어 이름이 없는 것을 번역해서 채움 (큰 도시부터. 길 이름은 기기 안 번역이 될 때만)
let harvestT = 0, harvesting = false;
function harvestMap(){ clearTimeout(harvestT); harvestT = setTimeout(harvestNow, 700); }
async function harvestNow(){
  const own = TILE_LANG[LANG] || [LANG];
  if(!mainMap || !mainMap._neonReady || !scriptOf() || !own.length || harvesting || nearLocP) return;
  harvesting = true;
  const lg = LANG, dict = mapDict[lg] ||= {};
  try{
    const src = Object.keys(mainMap.getStyle().sources).find(k => mainMap.getSource(k).type === 'vector'); if(!src) return;
    const b = mainMap.getBounds(), dev = !!(await deviceTranslator('en')), found = new Map();
    const take = (layer, max) => {
      const got = new Map();
      mainMap.querySourceFeatures(src, {sourceLayer: layer}).forEach(ft => {
        const p = ft.properties, n = p.name; if(!n || got.has(n) || dict[n] || own.some(l => p['name:' + l]) || inMyScript(n[0])) return;
        const g = ft.geometry; if(layer === 'place' && !(g.type === 'Point' && b.contains(g.coordinates))) return;
        got.set(n, {n, s: p.name_en || p['name:latin'] || n, r: p.rank || 99});
      });
      [...got.values()].sort((x, y) => x.r - y.r).slice(0, max).forEach(o => found.set(o.n, o));
    };
    take('place', dev ? 60 : 10); take('water_name', dev ? 20 : 3);
    if(dev && mainMap.getZoom() >= 12) take('transportation_name', 80);
    const list = [...found.values()]; if(!list.length) return;
    armTranslator();
    await translateAll(list.map(o => o.s), 'en');
    let ch = 0; list.forEach(o => { const r = lg === LANG && mtGet(o.s); if(r){ dict[o.n] = r; ch++; } });
    if(ch && lg === LANG) relabelMaps();
  }catch(e){} finally { harvesting = false; }
}
let rtlSet = false;
function setRtl(){   // 아랍어·페르시아어·히브리어 글자를 바르게 이어 쓰기
  if(rtlSet || LG.dir !== 'rtl' || !maplibregl.setRTLTextPlugin) return; rtlSet = true;
  try{ const r = maplibregl.setRTLTextPlugin(new URL('vendor/rtl-text.js', document.baseURI).href, false); if(r && r.catch) r.catch(() => {}); }catch(e){}
}
function makeMap(el, lat, lon, zoom){
  if(typeof maplibregl === 'undefined'){ mapStatus = t('mapNoLib'); mapMsg(el, esc(t('mapNoLib'))); return null; }
  let m, st = CFG.mapStyle;
  setRtl();
  if(mapStyleObj){ st = JSON.parse(JSON.stringify(mapStyleObj)); const f = mapTextField(); st.layers.forEach(l => { if(isNameLayer(l)) l.layout['text-field'] = f; }); }
  try{
    m = new maplibregl.Map({ container: el, style: st, center: [lon, lat], zoom,
      attributionControl: {compact: true}, dragRotate: false, pitchWithRotate: false,
      fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });   // 글자 서서히 나타나기 끔, 초고해상도 화면에서도 2배까지만
  }catch(e){ mapStatus = 'WebGL off'; mapMsg(el, esc(t('mapNoGL'))); return null; }
  m.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');
  m.touchZoomRotate.disableRotation();
  liveMaps.add(m); const made = LANG;
  m.once('style.load', () => { m._neonReady = true; if(typeof st === 'string' || made !== LANG) applyMapLang(m); });
  let ok = false;
  m.on('load', () => { ok = true; mapStatus = 'OK'; clearMapMsg(el); });
  m.on('error', e => { if(!ok){ mapStatus = 'tiles.openfreemap.org ✕'; mapMsg(el, esc(t('mapFail'))); } });
  setTimeout(() => { if(!ok){ mapStatus = 'timeout'; mapMsg(el, esc(t('mapSlow'))); } }, 15000);
  return m;
}
const pinEl = (cls, text, title) => { const d = document.createElement('div'); d.className = 'npin ' + cls; d.textContent = text || ''; if(title) d.title = title; return d; };

// 메인 화면 지도: 지금 위치 + 주변 명소 번호 핀
let mainMap = null, mainMarkers = [];
let mainMapList = [], mainMapSeen = false, mainMapOpt = {};
// 메인 지도는 화면에 가까워졌을 때 처음 만들어요
if(!WIDGET && 'IntersectionObserver' in window){
  const io = new IntersectionObserver(es => { if(es.some(e => e.isIntersecting)){ io.disconnect(); mainMapSeen = true; renderMainMap(mainMapList, mainMapOpt); } }, {rootMargin: '1200px'});
  io.observe($('mainMap'));
} else mainMapSeen = true;
const viewKey = () => { const c = mainMap.getCenter(); return LANG + mainMap.getZoom().toFixed(1) + c.lng.toFixed(2) + c.lat.toFixed(2); };
function renderMainMap(){
  if(WIDGET) return;   // 위젯 모드에선 지도를 만들지 않아 가볍게
  if(!mainMapSeen || mainMap) return;
  if(typeof maplibregl === 'undefined' || (!mapStyleObj && !renderMainMap.waited)){
    renderMainMap.waited = true;
    mapReady().then(() => renderMainMap(), () => makeMap($('mainMap'), current.lat, current.lon, NEAR_ZOOM));
    return;
  }
  const c = NEAR.me || {lat: current.lat, lon: current.lon};
  mainMap = makeMap($('mainMap'), c.lat, c.lon, NEAR.me ? 14 : NEAR_ZOOM); if(!mainMap) return;
  // 움직임이 끝날 때마다 그 범위를 채움 (사람이 직접 움직였는지도 구분)
  let userMove = false;
  mainMap.on('movestart', e => { userMove = !!(e && e.originalEvent); });
  mainMap.on('idle', () => { if(mainMap._harvZ !== viewKey()){ mainMap._harvZ = viewKey(); harvestMap(); } });
  mainMap.on('moveend', () => { const u = userMove; userMove = false; onMapMoved(u); });
  startTiles();
}
// 지도 핀: 목록과 같은 번호 (앞 12곳은 크게, 나머지는 작게)
// 목록이 바뀔 때마다 핀 수십 개를 지우고 새로 만들면 휴대폰에서 버벅여서, 그대로인 핀은 두고 바뀐 것만 고침
const pinById = new Map(); let homePin = null;
function drawNearPins(){
  if(!mainMap || typeof maplibregl === 'undefined') return;
  if(NEAR.mode !== 'me'){
    if(!homePin) homePin = new maplibregl.Marker({element: pinEl('me', '', t('meHere'))});
    homePin.setLngLat([current.lon, current.lat]).addTo(mainMap);
  } else if(homePin) homePin.remove();
  const keep = new Set();
  NEAR.list.forEach((x, i) => {
    keep.add(x.id);
    let mk = pinById.get(x.id);
    if(!mk){
      const el = pinEl('', '', nearName(x).main);
      el.addEventListener('click', () => { const j = NEAR.list.findIndex(y => y.id === x.id); const li = $('nearList').querySelector(`li[data-i="${j}"]`); if(li){ li.click(); li.scrollIntoView({block: 'nearest', behavior: 'smooth'}); } });
      mk = new maplibregl.Marker({element: el}).setLngLat([x.lon, x.lat]).addTo(mainMap); mk._nearId = x.id; pinById.set(x.id, mk);
    }
    const el = mk.getElement(), n = String(i + 1); el.title = nearName(x).main;
    if(el.textContent !== n) el.textContent = n;
    el.classList.toggle('sm', i >= 12); el.classList.toggle('on', x.id === NEAR.sel);
  });
  for(const [id, mk] of pinById) if(!keep.has(id)){ mk.remove(); pinById.delete(id); }
  mainMarkers = [...pinById.values()];
}

// 지역 고르기 지도
let map = null, pickMarker = null, gmap = null, gmarker = null, pick = null;
const gKey = () => store.get('gkey', '') || CFG.googleMapsKey;
function initMap(){
  if(map){ setTimeout(() => { map.resize(); if(!pick){ map.jumpTo({center: [current.lon, current.lat], zoom: 11}); pickMarker && pickMarker.setLngLat([current.lon, current.lat]); } }, 60); return; }
  if(gmap) return;
  const key = gKey();
  if(!key && typeof maplibregl === 'undefined'){
    mapReady().then(initMap, () => { makeMap($('map'), current.lat, current.lon, 11); });
    return;
  }
  if(key){
    window.__gm = () => {
      gmap = new google.maps.Map($('map'), {center: {lat: current.lat, lng: current.lon}, zoom: 10, streetViewControl: false, mapTypeControl: false, fullscreenControl: false});
      gmarker = new google.maps.Marker({position: {lat: current.lat, lng: current.lon}, map: gmap});
      gmap.addListener('click', e => setPick(e.latLng.lat(), e.latLng.lng()));
    };
    const s = document.createElement('script');
    s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&callback=__gm&language=ko&region=KR';
    s.async = true;
    s.onerror = () => { toast(t('googleFail')); useFreeMap(); };
    document.head.appendChild(s);
  } else useFreeMap();
}
function useFreeMap(){
  if(map) return;
  map = makeMap($('map'), current.lat, current.lon, 11);
  if(!map) return;
  pickMarker = new maplibregl.Marker({element: pinEl('me', '', t('meHere'))}).setLngLat([current.lon, current.lat]).addTo(map);
  map.on('click', e => setPick(e.lngLat.lat, e.lngLat.lng));
  setTimeout(() => map.resize(), 80);
}

/* ───────── 7. 지역 설정 시트 ───────── */
let lastFocus = null;
function openSheet(){
  lastFocus = document.activeElement;
  $('sheetBg').hidden = false; renderSaved(); renderHistory(); initMap();
  setTimeout(() => $('q').focus({preventScroll: true}), 60);
}
function closeSheet(){ $('sheetBg').hidden = true; if(lastFocus) lastFocus.focus(); }
$('openSettings').onclick = openSheet;
$('closeSheet').onclick = closeSheet;
$('sheetBg').addEventListener('click', e => { if(e.target === $('sheetBg')) closeSheet(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('sheetBg').hidden) closeSheet(); });

const renderPicks = () => { $('picks').innerHTML = CITIES.map((c, i) => `<button data-i="${i}">${esc(cityLabel(c))}</button>`).join(''); };
renderPicks();
$('picks').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const c = CITIES[+b.dataset.i];
  choose({name: cityLabel(c), lat: c.lat, lon: c.lon}, true);
});

function choose(p, save){
  pick = null; $('pickRow').hidden = true;
  current = {name: p.name, lat: round4(p.lat), lon: round4(p.lon)};
  store.set('current', current);
  if(save && !places.some(x => samePlace(x, current))){ places.push(current); store.set('places', places); }
  try{ if(location.search && !WIDGET) history.replaceState(null, '', location.pathname); }catch(e){}
  closeSheet(); window.scrollTo({top: 0, behavior: 'smooth'}); load();
}
function renderSaved(){
  $('savedList').innerHTML = places.length ? places.map((p, i) =>
    `<li><button class="go${samePlace(p, current) ? ' cur' : ''}" data-i="${i}">${esc(p.name)}<small>${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}</small></button>` +
    `<button class="del" data-del="${i}" aria-label="${esc(t('del', {name: p.name}))}">✕</button></li>`).join('')
    : '<li class="empty">' + esc(t('savedEmpty')) + '</li>';
}
$('savedList').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  if(b.dataset.del !== undefined){ places.splice(+b.dataset.del, 1); store.set('places', places); renderSaved(); renderChips(); }
  else choose(places[+b.dataset.i], false);
});

let lastResults = [], searchToken = 0;
$('searchForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('q').value.trim(); if(q.length < 2){ toast(t('twoChars')); return; }
  if(/^[ㄱ-ㅎㅏ-ㅣ\s]+$/.test(q)){ $('results').innerHTML = '<p class="hint">자음·모음만으로는 찾을 수 없어요. 지역 이름을 완성해서 입력해 주세요.</p>'; return; }
  const token = ++searchToken;
  $('results').innerHTML = '<p class="hint">' + esc(t('searching')) + '</p>';
  try{
    // ① 앱에 들어 있는 추천 도시 (정확한 위치) ② Open-Meteo 지명 검색 ③ 한글 검색이거나 결과가 적으면 OSM 검색도 합침
    const ql = q.toLowerCase().replace(/\s+/g, '');
    let res = CITIES.filter(c => [c.ko, c.en, ...c.alias].some(x => { const xl = x.toLowerCase().replace(/\s+/g, ''); return xl === ql || (ql.length >= 2 && xl.startsWith(ql)); }))
      .map(c => ({name: cityLabel(c), lat: c.lat, lon: c.lon, sub: LG.regionName(c.cc) + ' · ' + t('picks')}));
    let firstErr = null, geoN = 0;
    try{
      const d = await getJSON(API.geo(q), 8000);
      const g = (d.results || []).map(r => ({name: r.name, lat: r.latitude, lon: r.longitude, sub: [r.admin2, r.admin1, r.country].filter(Boolean).join(', ')}));
      geoN = g.length; res = res.concat(g);
    }catch(err){ firstErr = err; }
    if(geoN < 3 && (/[가-힣]/.test(q) || res.length < 2)){
      try{
        const n = await getJSON(API.nomSearch(q), 8000);
        res = res.concat((Array.isArray(n) ? n : []).map(r => ({name: (r.name || shortName(r)).slice(0, 24), lat: +r.lat, lon: +r.lon, sub: r.display_name || ''})));
      }catch(err){ if(firstErr && !res.length) throw firstErr; }
    }
    // 같은 곳(3km 이내) 중복 제거
    const uniq = [];
    res.forEach(r => { if(isFinite(r.lat) && isFinite(r.lon) && !uniq.some(u => km(u, r) < 3)) uniq.push(r); });
    res = uniq.slice(0, 10);
    if(token !== searchToken) return;
    lastResults = res;
    $('results').innerHTML = lastResults.length
      ? lastResults.map((r, i) => `<button data-i="${i}">${esc(r.name)}<small>${esc(r.sub)}</small></button>`).join('')
      : '<p class="hint">' + esc(t('noResults')) + '</p>';
  }catch(err){ if(token === searchToken) $('results').innerHTML = '<p class="hint">' + esc(t('searchFail', {e: err.message})) + '</p>'; }
});
// 검색 결과를 누르면 바로 그 지역으로 이동 (저장 목록에도 추가)
$('results').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  const r = lastResults[+b.dataset.i]; if(!r) return;
  $('results').innerHTML = ''; $('q').value = '';
  addHistory(r);
  choose({name: r.name, lat: r.lat, lon: r.lon}, true);
  toast(t('loadingPlace', {name: r.name}));
});

/* 밝은 모드 · 어두운 모드 (이 기기에 저장, 처음엔 어두운 모드) */
const THEME_ICON = {
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 14.6A8.4 8.4 0 0 1 9.4 3.8a8.4 8.4 0 1 0 10.8 10.8z"/></svg>'
};
const curTheme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
function renderThemeBtn(){
  const b = $('themeBtn'); if(!b) return;
  const light = curTheme() === 'light', next = light ? 'themeDark' : 'themeLight';
  b.innerHTML = light ? THEME_ICON.dark : THEME_ICON.light;   // 누르면 바뀔 모드의 아이콘
  b.setAttribute('aria-pressed', light ? 'true' : 'false');
  b.setAttribute('aria-label', t(next)); b.title = t(next);
}
function setTheme(mode, say){
  const root = document.documentElement;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){ root.classList.add('theming'); clearTimeout(setTheme._t); setTheme._t = setTimeout(() => root.classList.remove('theming'), 600); }
  if(mode === 'light') root.dataset.theme = 'light'; else delete root.dataset.theme;
  store.set('theme', mode);
  const m = document.querySelector('meta[name=theme-color]'); if(m) m.content = mode === 'light' ? '#F3F5FA' : '#0b0d14';
  renderThemeBtn();
  if(say) toast(t(mode === 'light' ? 'themeLightOn' : 'themeDarkOn'));
}
$('themeBtn').addEventListener('click', () => setTheme(curTheme() === 'light' ? 'dark' : 'light', true));
renderThemeBtn();

/* 즐겨찾기: ★ 로 고정한 지역 (이 기기에만 저장, 최대 20곳, 검색 기록을 지워도 남음) */
const FAV_MAX = 20;
let favs = (() => { const f = store.get('favs', []); return Array.isArray(f) ? f.filter(x => x && isFinite(x.lat) && isFinite(x.lon) && x.name).slice(0, FAV_MAX) : []; })();
function favIdx(p){ return p && isFinite(p.lat) ? favs.findIndex(f => km(f, p) < 1) : -1; }
function toggleFav(p, btn){
  if(!p || !isFinite(p.lat)) return;
  const i = favIdx(p);
  if(i >= 0){ favs.splice(i, 1); toast(t('favRemoved')); }
  else if(favs.length >= FAV_MAX){ toast(t('favFull')); return; }
  else { favs.unshift({name: String(p.name).slice(0, 40), sub: String(p.sub || '').slice(0, 80), lat: round4(+p.lat), lon: round4(+p.lon)}); toast(t('favAdded')); }
  store.set('favs', favs);
  renderChips(); renderHistory();
  if(i < 0){   // 새로 추가할 때 별이 톡 튀는 효과
    const sel = btn && btn.id ? '#' + btn.id : null;
    const el = sel ? document.querySelector(sel) : document.querySelector('#history .fcard .fgo');
    const star = el && (el.querySelector('.fstar') || el);
    if(star && !matchMedia('(prefers-reduced-motion: reduce)').matches){ star.classList.remove('pop'); void star.offsetWidth; star.classList.add('pop'); }
  }
}
function renderFavBtn(){
  const b = $('favBtn'); if(!b) return;
  const ok = current && isFinite(current.lat);
  b.hidden = !ok; if(!ok) return;
  const on = favIdx(current) >= 0, name = current.name || '';
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.textContent = on ? '★' : '☆';
  const lbl = t(on ? 'favDel' : 'favAdd', {name}); b.setAttribute('aria-label', lbl); b.title = lbl;
}
$('favBtn').addEventListener('click', e => toggleFav({...current, sub: $('country').textContent.trim()}, e.currentTarget));

/* 검색 기록: 검색해서 고른 도시·지역·나라 (이 기기에만 저장, 최대 15개) */
const HIST_MAX = 15;
let searchHist = (() => { const h = store.get('history', []); return Array.isArray(h) ? h.filter(x => x && isFinite(x.lat) && isFinite(x.lon) && x.name) : []; })();
function addHistory(r){
  const item = {name: String(r.name).slice(0, 40), sub: String(r.sub || '').slice(0, 80), lat: round4(+r.lat), lon: round4(+r.lon)};
  searchHist = [item, ...searchHist.filter(x => !(x.name === item.name && km(x, item) < 1))].slice(0, HIST_MAX);
  store.set('history', searchHist);
}
function renderHistory(){
  const box = $('history');
  const show = (searchHist.length || favs.length) && !$('q').value.trim() && !$('results').children.length;
  box.hidden = !show;
  if(!show){ box.innerHTML = ''; return; }
  let html = '';
  if(favs.length){
    html += `<div class="hhead fhead"><span><span class="fico" aria-hidden="true">★</span>${esc(t('favs'))}</span><small class="fnum">${favs.length}/${FAV_MAX}</small></div>` +
      '<ul class="favgrid">' + favs.map((f, i) => `<li class="fcard${km(f, current || {lat: 999, lon: 999}) < 1 ? ' cur' : ''}"><button type="button" class="fgo" data-f="${i}"><span class="fstar" aria-hidden="true">★</span><span class="ftxt"><b>${esc(f.name)}</b><small>${esc(f.sub || (f.lat.toFixed(2) + ', ' + f.lon.toFixed(2)))}</small></span></button>` +
        `<button type="button" class="fdel" data-fdel="${i}" aria-label="${esc(t('favDel', {name: f.name}))}" title="${esc(t('favDel', {name: f.name}))}">✕</button></li>`).join('') + '</ul>';
  }
  if(searchHist.length){
    html += `<div class="hhead"><span>${esc(t('recent'))}</span><button type="button" class="linkbtn" id="histClear">${esc(t('clearAll'))}</button></div>` +
      '<ul>' + searchHist.map((h, i) => { const on = favIdx(h) >= 0, lbl = esc(t(on ? 'favDel' : 'favAdd', {name: h.name}));
        return `<li><button type="button" class="hgo" data-i="${i}"><span aria-hidden="true">🕘</span> ${esc(h.name)}${h.sub ? `<small>${esc(h.sub)}</small>` : ''}</button>` +
        `<button type="button" class="hfav${on ? ' on' : ''}" data-hfav="${i}" aria-pressed="${on}" aria-label="${lbl}" title="${lbl}">${on ? '★' : '☆'}</button>` +
        `<button type="button" class="hdel" data-hdel="${i}" aria-label="${esc(t('delHist', {name: h.name}))}" title="${esc(t('delHist', {name: h.name}))}">✕</button></li>`; }).join('') + '</ul>';
  }
  box.innerHTML = html;
}
$('history').addEventListener('click', e => {
  const b = e.target.closest('button'); if(!b) return;
  if(b.id === 'histClear'){ searchHist = []; store.set('history', searchHist); renderHistory(); toast(t('histCleared')); return; }
  if(b.dataset.hdel !== undefined){ searchHist.splice(+b.dataset.hdel, 1); store.set('history', searchHist); renderHistory(); $('q').focus({preventScroll: true}); return; }
  if(b.dataset.hfav !== undefined){
    const i = +b.dataset.hfav, h = searchHist[i]; if(!h) return;
    toggleFav(h);
    const nb = $('history').querySelector(`[data-hfav="${i}"]`); if(nb){ nb.focus({preventScroll: true}); if(nb.classList.contains('on')) { nb.classList.add('pop'); } }
    return;
  }
  if(b.dataset.fdel !== undefined){ const f = favs[+b.dataset.fdel]; if(f) toggleFav(f); return; }
  if(b.dataset.f !== undefined){
    const f = favs[+b.dataset.f]; if(!f) return;
    choose({name: f.name, lat: f.lat, lon: f.lon}, false);
    toast(t('loadingPlace', {name: f.name}));
    return;
  }
  const h = searchHist[+b.dataset.i]; if(!h) return;
  addHistory(h);   // 다시 고른 기록은 맨 위로
  choose({name: h.name, lat: h.lat, lon: h.lon}, true);
  toast(t('loadingPlace', {name: h.name}));
});
$('q').addEventListener('input', () => { if(!$('q').value.trim()){ $('results').innerHTML = ''; } renderHistory(); });
new MutationObserver(renderHistory).observe($('results'), {childList: true});

$('gpsBtn').onclick = async () => {
  const me = await getMyPosition();   // 동의 문구 → 브라우저 허용 → 위치
  if(me) setPick(me.lat, me.lon);
};

async function setPick(lat, lon, name){
  pick = {lat: round4(lat), lon: round4(lon)};
  $('pickRow').hidden = false;
  setTimeout(() => $('pickRow').scrollIntoView({behavior: 'smooth', block: 'nearest'}), 50);
  $('pickInfo').textContent = t('pickedAt', {lat: pick.lat.toFixed(4), lon: pick.lon.toFixed(4)});
  $('pickName').value = name || '';
  if(map && pickMarker){ pickMarker.setLngLat([lon, lat]); map.flyTo({center: [lon, lat], zoom: Math.max(map.getZoom(), 11)}); }
  if(gmap){ gmarker.setPosition({lat, lng: lon}); gmap.panTo({lat, lng: lon}); }
  if(!name){
    $('pickName').placeholder = t('nameFinding');
    try{ const r = await reverseInfo(pick.lat, pick.lon); if(!$('pickName').value) $('pickName').value = r.name; }catch(e){}
    $('pickName').placeholder = t('pickPh');
  }
}
$('savePick').onclick = () => {
  if(!pick) return;
  choose({name: $('pickName').value.trim() || t('placeAt', {lat: pick.lat.toFixed(2), lon: pick.lon.toFixed(2)}), lat: pick.lat, lon: pick.lon}, true);
};
$('gkey').value = store.get('gkey', '');
$('saveKey').onclick = () => { store.set('gkey', $('gkey').value.trim()); location.reload(); };
$('clearKey').onclick = () => { store.set('gkey', ''); location.reload(); };

/* ───────── 8. 연결 점검 (문제 원인 찾기) ───────── */
async function runDiag(){
  const box = $('diagOut'); box.innerHTML = '<li>' + esc(t('dRun')) + '</li>';
  const rows = [];
  const add = (ok, name, msg) => { rows.push({ok, name, msg}); box.innerHTML = rows.map(r =>
    `<li class="${r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'warn'}"><b>${r.ok === true ? '✅' : r.ok === false ? '❌' : '⚠️'} ${esc(r.name)}</b><span>${esc(r.msg)}</span></li>`).join(''); };
  const timed = (p, ms = 9000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error(t('timeout'))), ms))]);
  const img = src => timed(new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => rej(new Error('blocked')); i.src = src; }));
  const fileMode = location.protocol === 'file:';
  add(window.isSecureContext ? true : null, t('dMode'), (fileMode ? t('dFile') : t('dHost', {h: location.host})) + (window.isSecureContext ? '' : ' — ' + t('dNoGps')));
  add(navigator.onLine, t('dNet'), navigator.onLine ? t('dOnline') : t('offline'));
  const probe = async (name, url, ms = 9000, opt) => { try{ await getJSON(url, ms, opt); add(true, name, t('dOk', {h: new URL(url).host})); return true; } catch(e){ add(false, name, t('dFail', {h: new URL(url).host, e: e.message})); return false; } };
  await probe(t('dWeather'), API.weather(current.lat, current.lon));
  await probe(t('dAir'), API.air(current.lat, current.lon));
  if(await probe(t('dPhotoInfo'), 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&meta=siteinfo')){
    try{ await img(thumbOf('Colosseo_2020.jpg', 120) + '&t=' + Date.now()); add(true, t('dPhoto'), t('dPhotoOk')); }
    catch(e){ add(false, t('dPhoto'), t('dPhotoBad')); }
  }
  await probe(t('dSights'), API.sparql('ASK { wd:Q90 ?p ?o }'));
  await probe(t('dTips'), API.voy('action=query&meta=siteinfo'));
  await probe(t('dMap'), CFG.mapStyle);
  await loadMapLib().catch(() => {});
  add(typeof maplibregl !== 'undefined', t('dMapLib'), typeof maplibregl !== 'undefined' ? t('dMapOk', {s: mapStatus || '-'}) : t('dMapBad'));
  try{
    const p = navigator.permissions ? await navigator.permissions.query({name: 'geolocation'}) : null;
    const st = !window.isSecureContext ? t('dGeoNA') : p ? ({granted: t('dGeoGranted'), denied: t('dGeoDenied'), prompt: t('dGeoPrompt')})[p.state] : t('dUnknown');
    add(!window.isSecureContext || (p && p.state === 'denied') ? false : true, t('dGeo'), st);
  }catch(e){ add(null, t('dGeo'), t('dUnknown')); }
  add(bgStatus === 'stOk' ? true : bgStatus === 'stWait' ? null : false, t('dBg'), t(bgStatus));
  $('diagCopy').hidden = false;
  $('diagCopy').onclick = async () => {
    const txt = rows.map(r => (r.ok === true ? 'OK ' : r.ok === false ? 'FAIL ' : 'WARN ') + r.name + ': ' + r.msg).join('\n') + '\n' + navigator.userAgent;
    try{ await navigator.clipboard.writeText(txt); toast(t('copiedDiag')); }catch(e){ prompt(t('copyThis'), txt); }
  };
}
$('diagBtn').onclick = runDiag;
$('footDiag').onclick = () => { openSheet(); setTimeout(() => { $('diag').open = true; $('diag').scrollIntoView({behavior: 'smooth'}); runDiag(); }, 120); };

/* ───────── 9. 공유·설치·시작 ───────── */
$('shareBtn').onclick = async () => {
  const u = new URL(location.href.split('?')[0]);
  u.searchParams.set('name', current.name); u.searchParams.set('lat', current.lat); u.searchParams.set('lon', current.lon);
  const data = {title: 'NEON SKY · ' + current.name, text: t('shareText', {name: current.name}), url: u.toString()};
  try{
    if(navigator.share){ await navigator.share(data); return; }
    await navigator.clipboard.writeText(u.toString()); toast(t('copied'));
  }catch(e){ if(e.name !== 'AbortError') prompt(t('copyThis'), u.toString()); }
};
let deferredPrompt = null;
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('installBtn').hidden = false; });
if(isIOS && !isStandalone) $('installBtn').hidden = false;
$('installBtn').onclick = async () => {
  if(deferredPrompt){ deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('installBtn').hidden = true; }
  else if(isIOS) toast(t('installIOS'));
};
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; toast(t('installed')); });
if('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)){
  // 새 버전을 올리면: sw.js 를 항상 새로 확인 → 새 서비스워커가 자리 잡는 순간 한 번만 새로고침
  const hadSW = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if(hadSW && !reloaded){ reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(reg => {
    document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}

$('refreshBtn').onclick = load;
// 작은 위젯 창 열기 (Windows·Mac 바탕화면에 띄워두기용)
$('widgetBtn').onclick = () => {
  const u = new URL(location.href.split('?')[0]);
  u.searchParams.set('widget', '1'); u.searchParams.set('name', current.name); u.searchParams.set('lat', current.lat); u.searchParams.set('lon', current.lon);
  const w = window.open(u.toString(), 'neonsky_widget', 'popup=yes,width=380,height=460');
  if(!w) location.href = u.toString();
};
if(WIDGET){
  $('openApp').onclick = () => { const u = new URL(location.href.split('?')[0]); u.searchParams.set('name', current.name); u.searchParams.set('lat', current.lat); u.searchParams.set('lon', current.lon); window.open(u.toString(), '_blank'); };
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && Date.now() - lastLoad > 10 * 60 * 1000) load(); });
setInterval(() => { if(document.visibilityState === 'visible') load(); }, CFG.refreshMinutes * 60 * 1000);

/* ───────── 10. 언어 선택 ───────── */
// 지금 언어로 바뀌어야 하는 고정 문구 (각주·기준표 등)
function renderStatic(){
  // 언어에 따라 이름에 이미 'PM10/PM2.5'가 들어 있으면 아래 작은 글씨는 숨김 (중복 방지)
  [['r10', 'PM10'], ['r25', 'PM2.5']].forEach(([id, pm]) => { const n = $(id).querySelector('.pmname'); const sm = n.querySelector('small'); sm.hidden = new RegExp(pm.replace('.', '[.,]'), 'i').test(n.querySelector('span').textContent); });
  $('langName').textContent = LG.byCode[LANG].name;
  $('scaleNote').textContent = t('dustScale') + ' PM10 ' + grade(0) + ' 0–30 · ' + grade(1) + ' 31–80 · ' + grade(2) + ' 81–150 · ' + grade(3) + ' 151+ / PM2.5 0–15 · 16–35 · 36–75 · 76+';
  const A = (h, txt) => `<a href="${h}" target="_blank" rel="noopener">${esc(txt)}</a>`;
  const off = isKo() ? A('https://www.airkorea.or.kr', t('officialName')) : A('https://aqicn.org', t('officialName'));
  $('footWx').innerHTML = esc(t('footWeather')).replace('{src}', A('https://open-meteo.com', 'Open-Meteo')) + ' ' + esc(t('officialMeas')) + ' ' + off;
  $('footCr').innerHTML = esc(t('footCredits')) + ' ' + A('https://commons.wikimedia.org', 'Wikimedia Commons') + ' / Wikipedia · ' +
    esc(t('footMap')) + ' ' + A('https://openfreemap.org', 'OpenFreeMap') + ' © ' + A('https://www.openstreetmap.org/copyright', 'OpenStreetMap') + ' contributors · ' +
    esc(t('footSights')) + ' ' + A('https://www.wikidata.org', 'Wikidata') + ' · ' + esc(t('footTips')) + ' ' + A('https://en.wikivoyage.org', 'Wikivoyage') + ' (CC BY-SA)';
  $('tipsTr').hidden = LANG === 'en';
}
// 추천 도시 이름을 그 언어로 (한 번에 받아서 저장)
function localizePicks(){
  if(isKo()) return renderPicks();
  wdLabels(CITIES.map(c => c.q)).then(() => { renderPicks(); renderSaved(); }).catch(() => {});
}
function buildLangList(filter){
  const f = (filter || '').trim().toLowerCase();
  const html = LG.REGIONS.map(r => {
    const rows = r.countries.map(c => {
      const cname = LG.regionName(c.cc);
      let en = c.cc; try{ en = new Intl.DisplayNames(['en'], {type: 'region'}).of(c.cc); }catch(e){}
      const langs = c.langs.filter(l => LG.byCode[l]);
      const hay = (cname + ' ' + en + ' ' + c.cc + ' ' + langs.map(l => l + ' ' + LG.byCode[l].name).join(' ')).toLowerCase();
      if(f && !hay.includes(f)) return '';
      return `<li><span class="lc">${esc(cname)}</span><span class="ll">` +
        langs.map(l => `<button data-code="${l}" lang="${l}" dir="${LG.byCode[l].dir}"${l === LANG ? ' class="on" aria-pressed="true"' : ''}>${esc(LG.byCode[l].name)}</button>`).join('') + '</span></li>';
    }).join('');
    return rows ? `<section><h3>${esc(t(r.key))}</h3><ul>${rows}</ul></section>` : '';
  }).join('');
  $('langList').innerHTML = html || '<p class="hint">' + esc(t('noResults')) + '</p>';
  $('langAuto').classList.toggle('on', langChoice === 'auto');
}
let langFocus = null;
function openLang(){ langFocus = document.activeElement; $('langQ').value = ''; buildLangList(''); $('langBg').hidden = false; setTimeout(() => $('langQ').focus({preventScroll: true}), 30); }
function closeLang(){ $('langBg').hidden = true; if(langFocus) langFocus.focus(); }
$('langBtn').onclick = openLang;
$('closeLang').onclick = closeLang;
$('langBg').addEventListener('click', e => { if(e.target === $('langBg')) closeLang(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape' && !$('langBg').hidden) closeLang(); });
$('langQ').addEventListener('input', e => buildLangList(e.target.value));
function loadLang(code){
  if(window.NEON_I18N[code]) return Promise.resolve();
  return new Promise(res => { const s = document.createElement('script'); s.src = 'lang/' + code + '.js'; s.onload = s.onerror = () => res(); document.head.appendChild(s); });
}
function switchLang(choice){
  const want = choice === 'auto' ? (LG.pickLang(navigator.languages || [navigator.language]) || 'en') : choice;
  loadLang(want).then(() => applyLangChoice(choice));
}
function applyLangChoice(choice){
  langChoice = choice;
  try{ localStorage.setItem('neon_lang', JSON.stringify(choice)); }catch(e){}
  const code = choice === 'auto' ? (LG.pickLang(navigator.languages || [navigator.language]) || 'en') : choice;
  LANG = LG.setLang(code);
  try{ const u = new URL(location.href); if(u.searchParams.has('lang')){ u.searchParams.delete('lang'); history.replaceState(null, '', u.toString()); } }catch(e){}
  renderStatic(); localizePicks(); renderSaved(); renderChips(); renderHistory(); renderThemeBtn();
  tipKey = 'See'; [...$('tipTabs').children].forEach(b => b.classList.toggle('on', b.dataset.k === 'See'));
  // 이전 언어로 받아 둔 명소·지도 글자를 비우고 새 언어로 다시
  SIGHTS.clear(); NEAR.list = []; Object.keys(tileState).forEach(k => delete tileState[k]);
  pinById.forEach(m => m.remove()); pinById.clear(); if(homePin){ homePin.remove(); homePin = null; }
  if(typeof maplibregl !== 'undefined') setRtl(); relabelMaps();
  shownKey = null; load();
  // 직접 검색해 고른 지역 이름도 새 언어로 (좌표가 가까운 같은 곳만)
  if(!matchCity(current)){
    const at = current, lg = LANG;
    getJSON(API.geo(at.name), 8000).then(d => {
      const g = (d.results || []).map(x => ({x, d: km(at, {lat: x.latitude, lon: x.longitude})})).filter(o => o.d < 15).sort((a, b) => a.d - b.d)[0];
      if(g && current === at && LANG === lg && g.x.name !== at.name){ at.name = g.x.name; store.set('current', at); shownKey = null; load(); }
    }).catch(() => {});
  }
  closeLang();
  toast(LG.byCode[LANG].name);
}
$('langList').addEventListener('click', e => { const b = e.target.closest('button[data-code]'); if(b) switchLang(b.dataset.code); });
$('langAuto').onclick = () => switchLang('auto');
renderStatic(); localizePicks();

// 날씨가 화면에 뜬 뒤에 지도 준비물을 미리 받음 (날씨 표시를 늦추지 않도록)
load().finally(() => setTimeout(warmMap, 1200));
if(!WIDGET && !store.get('current', null) && !placeFromURL()) setTimeout(() => toast(t('setTip')), 1400);
}
