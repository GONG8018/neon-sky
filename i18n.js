/* ─────────────────────────────────────────────────────────
   NEON SKY 다국어 엔진
   · 지역(대륙) → 나라 → 그 나라에서 쓰는 언어 순서로 고를 수 있어요.
   · 문구 사전은 lang.js 에 있어요 (NEON_I18N[언어코드][키]).
   · 사전에 없는 문구는 영어 → 한국어 순서로 대신 보여줘요.
   ───────────────────────────────────────────────────────── */
(function(){
// 언어 목록: code(앱 내부) · 원어 이름 · 쓰기 방향 · 위키백과 코드 · 위키보이지 · 번역 서비스 코드
const LANGS = [
  ['ko','한국어'],['ja','日本語'],['zh-CN','简体中文'],['zh-TW','繁體中文'],['mn','Монгол'],
  ['th','ไทย'],['vi','Tiếng Việt'],['id','Bahasa Indonesia'],['ms','Bahasa Melayu'],['fil','Filipino'],
  ['km','ខ្មែរ'],['lo','ລາວ'],['my','မြန်မာ'],
  ['ar','العربية','rtl'],['fa','فارسی','rtl'],['he','עברית','rtl'],['tr','Türkçe'],
  ['ru','Русский'],
  ['en','English'],['fr','Français'],['de','Deutsch'],['it','Italiano'],['es','Español'],['pt','Português'],
  ['nl','Nederlands'],['ca','Català'],['pl','Polski'],['cs','Čeština'],['sk','Slovenčina'],['hu','Magyar'],
  ['ro','Română'],['bg','Български'],['el','Ελληνικά'],['sv','Svenska'],['da','Dansk'],['nb','Norsk bokmål'],
  ['fi','Suomi'],['is','Íslenska'],['et','Eesti'],['lv','Latviešu'],['lt','Lietuvių'],['hr','Hrvatski'],
  ['sl','Slovenščina'],['sr','Српски'],['mk','Македонски'],['sq','Shqip'],['uk','Українська'],
  ['ka','ქართული'],['hy','Հայերեն'],['az','Azərbaycanca']
].map(([code, name, dir]) => ({code, name, dir: dir || 'ltr'}));

// 위키백과·번역 서비스에서 쓰는 코드가 앱 코드와 다를 때
const WIKI = {'zh-CN':'zh', 'zh-TW':'zh', nb:'no', fil:'tl'};
const WIKI_VARIANT = {'zh-CN':'zh-cn', 'zh-TW':'zh-tw'};
// 위키보이지(여행 가이드)가 있는 언어
const VOYAGE = ['en','de','fr','it','es','pt','ru','nl','pl','sv','zh-CN','zh-TW','ja','fa','he','uk','vi','fi','el','tr'];

// 대륙(지역) → 나라(ISO 코드) → 그 나라 언어들 (첫 번째가 대표 언어)
const REGIONS = [
  ['rEA', [['KR','ko'],['KP','ko'],['JP','ja'],['CN','zh-CN'],['TW','zh-TW'],['HK','zh-TW en'],['MO','zh-TW pt'],['MN','mn']]],
  ['rSEA', [['TH','th'],['VN','vi'],['ID','id'],['MY','ms en zh-CN'],['SG','en zh-CN ms'],['PH','fil en'],['KH','km'],['LA','lo'],['MM','my'],['BN','ms en'],['TL','pt']]],
  ['rME', [['AE','ar en'],['SA','ar'],['QA','ar'],['KW','ar'],['BH','ar'],['OM','ar'],['YE','ar'],['IQ','ar'],['JO','ar'],['LB','ar fr'],['SY','ar'],['PS','ar'],['EG','ar'],['IL','he ar'],['IR','fa'],['TR','tr'],['CY','el tr']]],
  ['rRU', [['RU','ru']]],
  ['rEU', [['GB','en'],['IE','en'],['FR','fr'],['DE','de'],['AT','de'],['CH','de fr it'],['LI','de'],['LU','fr de'],['BE','nl fr de'],['NL','nl'],['MC','fr'],
           ['IT','it'],['SM','it'],['VA','it'],['MT','en'],['ES','es ca'],['AD','ca'],['PT','pt'],
           ['PL','pl'],['CZ','cs'],['SK','sk'],['HU','hu'],['RO','ro'],['MD','ro ru'],['BG','bg'],['GR','el'],
           ['SE','sv'],['DK','da'],['NO','nb'],['FI','fi sv'],['IS','is'],['EE','et'],['LV','lv'],['LT','lt'],
           ['HR','hr'],['SI','sl'],['RS','sr'],['BA','hr sr'],['ME','sr'],['MK','mk'],['AL','sq'],['XK','sq sr'],
           ['UA','uk'],['BY','ru'],['GE','ka'],['AM','hy'],['AZ','az']]],
  ['rNA', [['US','en es'],['CA','en fr'],['MX','es'],['GT','es'],['BZ','en'],['HN','es'],['SV','es'],['NI','es'],['CR','es'],['PA','es'],
           ['CU','es'],['DO','es'],['HT','fr'],['JM','en'],['BS','en'],['TT','en'],['PR','es en']]],
  ['rSA', [['BR','pt'],['AR','es'],['CL','es'],['CO','es'],['PE','es'],['VE','es'],['EC','es'],['BO','es'],['PY','es'],['UY','es'],['GY','en'],['SR','nl']]]
].map(([key, list]) => ({key, countries: list.map(([cc, ls]) => ({cc, langs: ls.split(' ')}))}));

const byCode = Object.fromEntries(LANGS.map(l => [l.code, l]));
function pickLang(list){
  for(const raw of list || []){
    if(!raw) continue;
    const s = String(raw).toLowerCase();
    if(/^zh/.test(s)) return /tw|hk|mo|hant/.test(s) ? 'zh-TW' : 'zh-CN';
    if(s === 'no' || s.startsWith('nn') || s.startsWith('nb')) return 'nb';
    if(s.startsWith('tl') || s.startsWith('fil')) return 'fil';
    if(s.startsWith('iw')) return 'he';
    if(s.startsWith('in')) return 'id';
    const base = s.split('-')[0];
    if(byCode[base]) return base;
  }
  return null;
}

const I = window.NEON_I18N = window.NEON_I18N || {};
let cur = 'ko';
function t(key, vars){
  let s = (I[cur] && I[cur][key]) ?? (I.en && I.en[key]) ?? (I.ko && I.ko[key]) ?? key;
  if(vars) s = s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  return s;
}
function setLang(code){
  cur = byCode[code] ? code : 'en';
  const L = byCode[cur];
  document.documentElement.lang = cur;
  document.documentElement.dir = L.dir;
  document.documentElement.classList.toggle('rtl', L.dir === 'rtl');
  // data-i18n="키" → 글자, data-i18n-attr="속성:키,속성:키" → 속성
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-attr]').forEach(el => el.dataset.i18nAttr.split(',').forEach(p => {
    const [a, k] = p.split(':'); el.setAttribute(a, t(k));
  }));
  return cur;
}
// 나라·지역 이름 (브라우저 내장 번역 사용)
function regionName(cc){
  try{
    let dn = new Intl.DisplayNames([cur, 'en'], {type: 'region'});
    // 브라우저에 그 언어 자료가 없으면 기기 언어로 떨어지므로 그땐 영어로
    let name = dn.of(cc);
    const dev = (navigator.language || 'en').split('-')[0];
    if(dn.resolvedOptions().locale.split('-')[0] !== cur.split('-')[0] ||
       (dev !== cur.split('-')[0] && name === new Intl.DisplayNames([navigator.language], {type: 'region'}).of(cc)))
      name = new Intl.DisplayNames(['en'], {type: 'region'}).of(cc);
    return name;
  }catch(e){ return cc; }
}

window.NEON_LANG = {
  LANGS, REGIONS, VOYAGE, byCode, t, setLang, pickLang, regionName,
  get code(){ return cur; },
  get dir(){ return byCode[cur].dir; },
  wiki: c => WIKI[c || cur] || (c || cur),
  variant: c => WIKI_VARIANT[c || cur] || '',
  voyage: c => VOYAGE.includes(c || cur) ? (WIKI[c || cur] || (c || cur)) : null,
  mt: c => ({'zh-CN':'zh-CN','zh-TW':'zh-TW', nb:'no', fil:'tl'})[c || cur] || (c || cur)   // 번역 서비스 코드
};
})();
