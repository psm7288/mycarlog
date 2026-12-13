/* 마이카로그 · 공통 도구 (날짜·숫자·이스케이프·아이콘, 오류 형식) */
/* ================= 공통 도구 ================= */
const ITEMS=['엔진오일 교체','타이어 위치 교환','와이퍼 교체','브레이크 패드 교체','에어컨 필터 교체','기타'];
const PUR={business:'일반 업무',commute:'출퇴근',personal:'비업무'};
const DAY=86400000;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const won=n=>Number(n||0).toLocaleString('ko-KR');
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const pd=s=>{const a=String(s).split('-').map(Number);return new Date(a[0],a[1]-1,a[2]);};
const addD=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d);};
const addM=(s,n)=>{const d=pd(s),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return ymd(d);};
const today=()=>ymd(new Date());
const isDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s))&&ymd(pd(s))===s;
const isInt=s=>/^\d+$/.test(String(s).trim());
const wd=s=>'일월화수목금토'[pd(s).getDay()];
const hm=iso=>{const d=new Date(iso);return pad(d.getHours())+':'+pad(d.getMinutes());};
const dayOf=iso=>ymd(new Date(iso));
const at=(date,time)=>{const [h,m]=time.split(':').map(Number);const d=pd(date);d.setHours(h,m,0,0);return d.toISOString();};
const md=s=>Number(s.slice(5,7))+'/'+Number(s.slice(8,10));
const dayLabel=s=>{const t=today();return s===t?'오늘':s===addD(t,1)?'내일':s===addD(t,-1)?'어제':md(s)+'('+wd(s)+')';};
const ic={
  back:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  home:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  cal:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  car:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/></svg>',
  list:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  chart:'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  out:'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>'
};


/* API 오류 형식: 서버와 시연 모드가 같은 모양으로 던진다 */
class ApiError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}

