/* 마이카로그 · 앱 본체: API 호출, 상태, 화면 그리기, 버튼 동작. common.js, mock.js 다음에 불러온다. */
/* ================= API 호출 (서버 / 시연 공통) ================= */
const onServer=(location.protocol.startsWith('http')&&!/^(localhost|127\.0\.0\.1)$/.test(location.hostname))||new URLSearchParams(location.search).has('api');
const BASE=new URLSearchParams(location.search).get('api')||'/api';
let S;
async function api(method,path,body){
  if(S.mode==='demo'){await new Promise(r=>setTimeout(r,120));return Mock.call(method,path,body,S.token);}
  const res=await fetch(BASE+path,{method,headers:{'Content-Type':'application/json',...(S.token?{Authorization:'Bearer '+S.token}:{})},body:body?JSON.stringify(body):undefined});
  if(res.status===204)return null;
  const ct=res.headers.get('content-type')||'';
  const data=ct.includes('json')?await res.json():await res.text();
  if(!res.ok){if(res.status===401&&S.user){logout('로그인이 만료됐어요. 다시 로그인해 주세요.');}throw new ApiError(res.status,data.code||'ERROR',data.message||'요청을 처리하지 못했어요.');}
  return data;
}

/* ================= 상태 ================= */
function fresh(){return{mode:onServer?'server':'demo',token:null,user:null,org:null,tab:'home',screen:null,back:null,
  authTab:'login',form:{},error:null,busy:false,day:today(),month:today().slice(0,7),vid:null,d:{},year:new Date().getFullYear()};}
S=fresh();
const app=document.getElementById('app');
let toastTimer;
function ask(title,body,okLabel,noLabel){return new Promise(res=>{
  const prev=document.activeElement,w=document.createElement('div');w.className='ask';
  w.innerHTML=`<div class="askBox" role="alertdialog" aria-modal="true" aria-labelledby="askT" aria-describedby="askB"><h2 id="askT"></h2><p id="askB"></p><div class="two"><button class="mini" data-no>${noLabel}</button><button class="mini danger solid" data-ok>${okLabel}</button></div></div>`;
  w.querySelector('#askT').textContent=title;w.querySelector('#askB').textContent=body;
  const done=v=>{document.removeEventListener('keydown',key);w.remove();prev?.focus?.();res(v);};
  const key=e=>{if(e.key==='Escape')done(false);};
  w.addEventListener('click',e=>{if(e.target===w||e.target.closest('[data-no]'))done(false);else if(e.target.closest('[data-ok]'))done(true);});
  document.addEventListener('keydown',key);document.body.appendChild(w);w.querySelector('[data-no]').focus();});}
function flash(msg){clearTimeout(toastTimer);const t=document.getElementById('toast');if(!t)return;t.textContent=msg;t.hidden=false;toastTimer=setTimeout(()=>{const x=document.getElementById('toast');if(x)x.hidden=true;},3000);}
function logout(msg){const mode=S.mode;S=fresh();S.mode=mode;render();if(msg)flash(msg);}

/* ================= 정비 상태 판정 (앱이 계산) ================= */
function judge(g,odo){
  if(!g.is_active)return null;
  const days=g.next_due_on?Math.round((pd(g.next_due_on)-pd(today()))/DAY):null;
  const kmL=g.next_due_km!=null?g.next_due_km-odo:null;
  const nd=days!=null?days/30:Infinity,nk=kmL!=null?kmL/500:Infinity;
  let rank=2,label='예정';
  if((days!=null&&days<=0)||(kmL!=null&&kmL<=0)){rank=0;label='기준 도달';}
  else if((days!=null&&days<=30)||(kmL!=null&&kmL<=500)){rank=1;label='임박';}
  const remain=nd<=nk?(days>0?days+'일 남음':days===0?'오늘':(-days)+'일 지남'):(kmL>0?won(kmL)+' km 남음':kmL===0?'도달':won(-kmL)+' km 초과');
  const next=[g.next_due_on,g.next_due_km!=null?won(g.next_due_km)+' km':null].filter(Boolean).join(' 또는 ');
  let frac=0;if(g.last_serviced_on&&g.next_due_on)frac=(pd(today())-pd(g.last_serviced_on))/Math.max(1,pd(g.next_due_on)-pd(g.last_serviced_on));
  if(g.interval_km&&g.last_odometer_km!=null)frac=Math.max(frac,(odo-g.last_odometer_km)/g.interval_km);
  const planned=g.planned_on&&g.planned_on>=today()?g.planned_on:null;
  return{rank,label:planned&&rank<2?'예약됨 '+md(planned):label,cls:planned&&rank<2?3:rank,remain,next,frac:Math.max(0,Math.min(1,frac)),urg:Math.min(nd,nk)};
}

/* ================= 데이터 불러오기 ================= */
async function loadVehicles(){S.d.vehicles=await api('GET','/vehicles');if(!S.vid&&S.d.vehicles.length)S.vid=S.d.vehicles[0].id;}
async function loadDayReservations(){
  const s=at(S.day,'00:00'),e=at(addD(S.day,1),'00:00');
  const lists=await Promise.all(S.d.vehicles.map(v=>api('GET',`/vehicles/${v.id}/reservations?start=${encodeURIComponent(s)}&end=${encodeURIComponent(e)}`)));
  S.d.dayRes={};S.d.vehicles.forEach((v,i)=>S.d.dayRes[v.id]=lists[i]);
}
async function loadAllGoals(){const lists=await Promise.all(S.d.vehicles.map(v=>api('GET',`/vehicles/${v.id}/goals`)));S.d.goals={};S.d.vehicles.forEach((v,i)=>S.d.goals[v.id]=lists[i]);}
const loaders={
  home:async()=>{await loadVehicles();S.d.mine=await api('GET','/reservations/me');await loadAllGoals();},
  admin:async()=>{await loadVehicles();S.day=today();await loadDayReservations();await loadAllGoals();S.d.members=await api('GET','/org/members');},
  book:async()=>{if(S.day<today())S.day=today();S.month=S.day.slice(0,7);await loadVehicles();const v=vById(S.vid)||S.d.vehicles[0];if(!v)return;S.vid=v.id;
    const s=at(S.month+'-01','00:00'),e=at(addM(S.month+'-01',1),'00:00');
    S.d.monthRes=await api('GET',`/vehicles/${v.id}/reservations?start=${encodeURIComponent(s)}&end=${encodeURIComponent(e)}`);},
  cars:async()=>{await loadVehicles();await loadAllGoals();},
  mine:async()=>{await loadVehicles();S.d.mine=await api('GET','/reservations/me');},
  report:async()=>{await loadVehicles();S.d.ratio=await api('GET','/reports/business-ratio?year='+S.year);},
  vehicle:async()=>{await loadVehicles();const id=S.vid;[S.d.goalsOne,S.d.records]=await Promise.all([api('GET',`/vehicles/${id}/goals`),api('GET',`/vehicles/${id}/records`)]);const t=new Date();S.d.trips=await api('GET',`/vehicles/${id}/trips?year=${t.getFullYear()}&month=${t.getMonth()+1}`);},
  trip:async()=>{await loadVehicles();S.d.mine=await api('GET','/reservations/me');},
  record:async()=>{await loadVehicles();S.d.goalsOne=await api('GET',`/vehicles/${S.vid}/goals`);},
  plan:async()=>{},addCar:async()=>{},addGoal:async()=>{await loadVehicles();S.d.records=await api('GET',`/vehicles/${S.vid}/records`);}
};
async function go(view,extra){
  Object.assign(S,extra||{});
  const tabs=['home','admin','book','cars','mine','report'];
  if(tabs.includes(view)){S.tab=view;S.screen=null;}else S.screen=view;
  S.error=null;S.loading=true;render();
  try{await loaders[view]();}catch(e){S.error=e;}
  S.loading=false;render();const m=app.querySelector('main');if(m)m.scrollTop=0;
}
const curView=()=>S.screen||S.tab;
const vById=id=>(S.d.vehicles||[]).find(v=>v.id===+id);

/* ================= 화면 ================= */
function errBox(){return S.error?`<div class="err" role="alert"><b>${esc(S.error.code||'ERROR')}</b>${esc(S.error.message)}</div>`:'';}
function modeTag(){return S.mode==='demo'?'<span class="mode b3">시연 모드</span>':'';}

function vAuth(){
  const f=S.form,t=S.authTab;
  const demo=S.mode==='demo';
  return `<div class="card pad" style="display:flex;flex-direction:column;gap:6px">
    <div class="row"><b style="font-size:22px">마이카로그</b>${modeTag()}</div>
    <p class="small" style="margin:0">회사 차량을 함께 쓰는 배차 · 운행일지 · 정비 관리</p></div>
  <div class="seg" role="group" aria-label="로그인 또는 가입"><button data-act="authTab" data-v="login" aria-pressed="${t==='login'}">로그인</button><button data-act="authTab" data-v="signup" aria-pressed="${t!=='login'}">가입</button></div>
  ${t==='login'?`
    <div class="field"><label for="em">이메일</label><input class="in" id="em" type="email" autocomplete="username" data-f="email" value="${esc(f.email||'')}"></div>
    <div class="field"><label for="pw">비밀번호</label><input class="in" id="pw" type="password" autocomplete="current-password" data-f="password" value="${esc(f.password||'')}"></div>
    ${errBox()}<button class="btn" data-act="login">로그인</button>
    ${demo?`<div class="sec"><h2>시연 계정으로 바로 들어가기</h2></div>
    <div class="quick"><button data-act="quick" data-e="admin@demo.kr"><b>박수민</b>관리자</button><button data-act="quick" data-e="driver1@demo.kr"><b>이선협</b>운전자</button><button data-act="quick" data-e="driver2@demo.kr"><b>최명찬</b>운전자</button></div>
    <p class="tiny" style="margin:0">비밀번호는 모두 demo1234${demo?'':' (서버에 시연 데이터를 넣은 경우)'}</p>`:''}`
  :`<div class="seg" role="group" aria-label="가입 유형"><button data-act="suType" data-v="driver" aria-pressed="${f.suType!=='admin'}">초대 코드로 합류</button><button data-act="suType" data-v="admin" aria-pressed="${f.suType==='admin'}">회사 새로 만들기</button></div>
    ${f.suType==='admin'?`<div class="field"><label for="on">회사 이름</label><input class="in" id="on" data-f="org_name" value="${esc(f.org_name||'')}"></div>`
      :`<div class="field"><label for="ic">초대 코드</label><input class="in" id="ic" data-f="invite_code" value="${esc(f.invite_code||'')}" placeholder="관리자에게 받은 8자리${demo?' (시연: UCDEMO24)':''}" style="text-transform:uppercase"></div>`}
    <div class="field"><label for="nm">이름</label><input class="in" id="nm" data-f="name" value="${esc(f.name||'')}"></div>
    <div class="field"><label for="em2">이메일</label><input class="in" id="em2" type="email" data-f="email" value="${esc(f.email||'')}"></div>
    <div class="field"><label for="pw2">비밀번호 (8자 이상)</label><input class="in" id="pw2" type="password" autocomplete="new-password" data-f="password" value="${esc(f.password||'')}"></div>
    ${errBox()}<button class="btn" data-act="signup">${f.suType==='admin'?'회사 만들고 관리자로 가입':'가입하고 합류하기'}</button>`}
  ${demo?'<p class="tiny" style="margin:4px 0 0">시연 모드는 서버와 같은 규칙으로 화면 안에서만 동작해요. 새로고침하면 처음 상태로 돌아가요.</p>':''}`;
}

/* --- 운전자 홈 --- */
function vHome(){
  const now=Date.now(),mine=S.d.mine||[];
  const toLog=mine.filter(r=>r.status==='booked'&&new Date(r.start_at)<=now).sort((a,b)=>a.start_at.localeCompare(b.start_at));
  const up=mine.filter(r=>r.status==='booked'&&new Date(r.start_at)>now).sort((a,b)=>a.start_at.localeCompare(b.start_at));
  const alerts=[];(S.d.vehicles||[]).forEach(v=>(S.d.goals[v.id]||[]).forEach(g=>{const j=judge(g,v.odometer_km);if(j&&j.rank<2)alerts.push({v,g,j});}));
  alerts.sort((a,b)=>a.j.rank-b.j.rank||a.j.urg-b.j.urg);
  return `<div class="card pad"><div class="row"><span class="small">${esc(S.org?.name||'')}</span>${modeTag()}</div><b style="font-size:20px">${esc(S.user.name)}님, 안녕하세요</b></div>
  ${toLog.length?`<div class="sec"><h2>운행일지를 써 주세요</h2><span class="tiny">${toLog.length}건</span></div>
  <div class="card" style="border-color:light-dark(#F1C4C0,#5A2A2A)">${toLog.map(r=>{const v=vById(r.vehicle_id)||{};return`<div class="li"><div class="row"><b>${esc(v.model)} · ${esc(v.plate_no)}</b><span class="badge b0">미작성</span></div>
    <span class="small">${dayLabel(dayOf(r.start_at))} ${hm(r.start_at)}–${hm(r.end_at)} · ${esc(r.purpose)}</span>
    <button class="btn" style="height:42px;margin-top:6px" data-act="tripFor" data-id="${r.id}">운행 종료 · 일지 쓰기</button></div>`;}).join('')}</div>`:''}
  <div class="sec"><h2>다가오는 배차</h2><button class="link" data-act="tab" data-t="book">+ 배차 예약</button></div>
  <div class="card">${up.length?up.slice(0,4).map(r=>{const v=vById(r.vehicle_id)||{};return`<div class="li"><div class="row"><b>${dayLabel(dayOf(r.start_at))} ${hm(r.start_at)}–${hm(r.end_at)}</b><span class="badge b3">예약됨</span></div><span class="small">${esc(v.model)} · ${esc(v.plate_no)} · ${esc(r.purpose)}</span></div>`;}).join(''):'<p class="empty">다가오는 배차가 없어요.</p>'}</div>
  <div class="sec"><h2>정비가 필요한 차량</h2><span class="tiny">${alerts.length}건</span></div>
  <div class="card">${alerts.length?alerts.map(a=>`<button class="li" data-act="openCar" data-id="${a.v.id}"><div class="row"><b>${esc(a.g.item)}</b><span class="badge b${a.j.cls}">${a.j.label}</span></div><span class="small">${esc(a.v.model)} · ${esc(a.v.plate_no)} · ${a.j.remain}</span></button>`).join(''):'<p class="empty">지금 정비가 필요한 차량이 없어요.</p>'}</div>
  ${vAccount()}`;
}

/* --- 내 계정 (운전자 홈 · 관리자 대시보드 맨 아래) --- */
function vAccount(){
  return `<div class="sec"><h2>내 계정</h2></div>
  <div class="card pad"><div class="row"><span class="small">${esc(S.user.name)} · ${esc(S.user.email)}</span><button class="mini danger" data-act="withdraw">회원 탈퇴</button></div></div>`;
}

/* --- 관리자 대시보드 --- */
function vAdmin(){
  const vs=S.d.vehicles||[],now=Date.now();
  let inUse=0,booked=0;const rows=vs.map(v=>{const rs=S.d.dayRes[v.id]||[];const cur=rs.find(r=>new Date(r.start_at)<=now&&now<new Date(r.end_at));if(cur)inUse++;booked+=rs.length;return{v,rs,cur};});
  const alerts=[];vs.forEach(v=>(S.d.goals[v.id]||[]).forEach(g=>{const j=judge(g,v.odometer_km);if(j&&j.rank<2)alerts.push({v,g,j});}));alerts.sort((a,b)=>a.j.rank-b.j.rank||a.j.urg-b.j.urg);
  const drivers=(S.d.members||[]).filter(m=>m.role==='driver').length;
  return `<div class="card pad"><div class="row"><span class="small">${esc(S.org?.name||'')} · 관리자</span>${modeTag()}</div>
    <div class="ratio" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><span class="tiny">지금 운행 중</span><b>${inUse} / ${vs.length}대</b></div><div><span class="tiny">오늘 배차</span><b>${booked}건</b></div><div><span class="tiny">정비 필요</span><b style="color:${alerts.some(a=>a.j.rank===0)?'var(--red)':'inherit'}">${alerts.length}건</b></div></div></div>
  <div class="sec"><h2>오늘 차량 현황</h2><button class="link" data-act="tab" data-t="book">배차표 보기</button></div>
  <div class="card">${rows.map(({v,rs,cur})=>`<button class="li" data-act="openCar" data-id="${v.id}"><div class="row"><b>${esc(v.model)} · ${esc(v.plate_no)}</b><span class="badge ${cur?'b3':'b4'}">${cur?'운행 중':'대기'}</span></div>
    <span class="small">${cur?esc(cur.user_name)+' · '+hm(cur.start_at)+'–'+hm(cur.end_at)+' · '+esc(cur.purpose):rs.length?'오늘 예약 '+rs.map(r=>hm(r.start_at)+' '+esc(r.user_name)).join(', '):'오늘 예약 없음'} · ${won(v.odometer_km)} km</span></button>`).join('')||'<p class="empty">등록된 차량이 없어요.</p>'}</div>
  <div class="sec"><h2>정비가 필요한 차량</h2><span class="tiny">${alerts.length}건</span></div>
  <div class="card">${alerts.length?alerts.map(a=>`<button class="li" data-act="openCar" data-id="${a.v.id}"><div class="row"><b>${esc(a.v.plate_no)} · ${esc(a.g.item)}</b><span class="badge b${a.j.cls}">${a.j.label}</span></div><span class="small">다음 ${a.j.next} · ${a.j.remain}</span></button>`).join(''):'<p class="empty">정비가 필요한 차량이 없어요.</p>'}</div>
  <div class="sec"><h2>구성원 · 초대</h2><span class="tiny">운전자 ${drivers}명</span></div>
  <div class="card pad" style="display:flex;flex-direction:column;gap:8px">
    <div class="row"><span class="small">운전자 초대 코드</span><b style="font-size:20px;letter-spacing:.08em">${esc(S.org?.invite_code||'-')}</b></div>
    <div class="cxl" style="margin-top:4px">${(S.d.members||[]).map(m=>`<div class="row"><span class="small"><b>${esc(m.name)}</b> <span class="badge ${m.role==='admin'?'b3':'b2'}">${m.role==='admin'?'관리자':'운전자'}</span> ${esc(m.email)}</span>${m.id===S.user.id?'<span class="tiny">나</span>':`<button class="mini danger" data-act="removeMember" data-id="${m.id}" data-name="${esc(m.name)}" aria-label="${esc(m.name)} 삭제">삭제</button>`}</div>`).join('')}</div></div>
  ${vAccount()}`;
}

/* --- 배차 (타임라인) --- */
function vBook(){
  const vs=S.d.vehicles||[],v=vById(S.vid)||vs[0];if(!v)return'<p class="empty">등록된 차량이 없어요.</p>';
  const rs=(S.d.monthRes||[]).filter(r=>dayOf(r.start_at)===S.day);const f=S.form;
  const st=f.start||'',en=f.end||'';
  // 배차표 범위: 기본 7–21시, 그날 예약 · 고른 시각 · 지금 시각이 밖에 있으면 그만큼 넓힘
  const hrOf=iso=>Math.max(0,Math.min(24,(new Date(iso)-pd(S.day))/3600000));
  let lo=7,hi=21;const fit=(a,b)=>{lo=Math.min(lo,Math.floor(a));hi=Math.max(hi,Math.ceil(b));};
  rs.forEach(r=>fit(hrOf(r.start_at),hrOf(r.end_at)));
  if(st)fit(+st.slice(0,2),+st.slice(0,2));if(en)fit(+en.slice(0,2),+en.slice(0,2)+(en.endsWith('30')?1:0));
  if(S.day===today()){const h=new Date().getHours();fit(h,h+1);}
  const H0=lo,H1=Math.min(24,hi);
  const pos=iso=>{const d=new Date(iso);const base=pd(S.day);return Math.max(0,Math.min(H1-H0,(d-base)/3600000-H0));};
  const HH=56;let pending='';
  if(st&&en&&en>st){const s=at(S.day,st),e=at(S.day,en);const clash=rs.some(r=>new Date(r.start_at)<new Date(e)&&new Date(s)<new Date(r.end_at));
    pending=`<div class="blk ${clash?'bad':'new'}" style="top:${pos(s)*HH}px;height:${Math.max(18,(pos(e)-pos(s))*HH-2)}px">${clash?'겹침':'새 예약'} ${st}–${en}</div>`;}
  const nowLine=S.day===today()?(()=>{const p=pos(new Date().toISOString());return p>0&&p<H1-H0?`<div class="now" style="top:${p*HH}px" aria-hidden="true"></div>`:'';})():'';
  const times=[];for(let h=0;h<24;h++)for(const m of [0,30])times.push(pad(h)+':'+pad(m));
  // 달력: 이번 달 칸 + 날짜별 예약 수
  const first=pd(S.month+'-01'),lead=first.getDay(),dim=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
  const cnt={};(S.d.monthRes||[]).forEach(r=>{const k=dayOf(r.start_at);cnt[k]=(cnt[k]||0)+1;});
  const t0=today(),canPrev=S.month>t0.slice(0,7);
  const cells=Array.from({length:lead},()=>'<span></span>').join('')+Array.from({length:dim},(_,i)=>{const d=S.month+'-'+pad(i+1),dow=(lead+i)%7;
    return `<button class="${dow===0?'sun':dow===6?'sat':''} ${d===t0?'today':''}" data-act="day" data-v="${d}" aria-pressed="${S.day===d}" ${d<t0?'disabled':''} aria-label="${Number(S.month.slice(5))}월 ${i+1}일${cnt[d]?' 예약 '+cnt[d]+'건':''}">${i+1}<i>${cnt[d]?cnt[d]+'건':''}</i></button>`;}).join('');
  return `<div class="field"><span class="lbl">차량</span><div class="chips" role="group" aria-label="차량">${vs.map(x=>`<button class="chip" aria-pressed="${x.id===v.id}" data-act="pickV" data-id="${x.id}">${esc(x.model)} <span class="tiny" style="color:inherit">${esc(x.plate_no.slice(-4))}</span></button>`).join('')}</div></div>
  <div class="card pad">
    <div class="row" style="margin-bottom:6px"><button class="icon" style="margin:0" aria-label="이전 달" data-act="mon" data-n="-1" ${canPrev?'':'disabled'}>${ic.back}</button><b style="font-size:17px">${first.getFullYear()}년 ${first.getMonth()+1}월</b><button class="icon" style="margin:0;transform:scaleX(-1)" aria-label="다음 달" data-act="mon" data-n="1">${ic.back}</button></div>
    <div class="cal">${['일','월','화','수','목','금','토'].map((w,i)=>`<span class="wk ${i===0?'sun':i===6?'sat':''}">${w}</span>`).join('')}${cells}</div>
    <p class="tiny" style="margin:8px 0 0">날짜를 누르면 그날 ${esc(v.model)} 배차표가 아래에 열려요. 숫자는 그날 예약 수예요.</p></div>
  <div class="card pad" id="dayTl"><div class="row" style="margin-bottom:8px"><b>${/^[오내어]/.test(dayLabel(S.day))?dayLabel(S.day)+' ':''}${md(S.day)}(${wd(S.day)}) · ${esc(v.model)}</b><span class="tiny">${rs.length}건 예약</span></div>
    <div class="tl" style="--h:${H1-H0}">
      ${Array.from({length:H1-H0+1},(_,i)=>`<div class="hr" style="top:${i*HH}px"><span>${H0+i}</span></div>`).join('')}
      ${rs.map(r=>{const mine=r.user_id===S.user.id;return`<button class="blk ${mine?'me':''}" style="top:${pos(r.start_at)*HH+1}px;height:${Math.max(18,(pos(r.end_at)-pos(r.start_at))*HH-2)}px" tabindex="-1"><b>${hm(r.start_at)}–${hm(r.end_at)} ${esc(r.user_name)}</b>${(pos(r.end_at)-pos(r.start_at))*HH<44?' · ':'<br>'}${esc(r.purpose)}${r.status==='completed'?' · 완료':''}</button>`;}).join('')}
      ${pending}${nowLine}
    </div>
    <p class="tiny" style="margin:8px 0 0">파란색은 내 예약, 남색은 다른 사람 예약이에요.</p>
    ${(()=>{const cx=rs.filter(r=>(r.user_id===S.user.id||S.user.role==='admin')&&r.status==='booked'&&new Date(r.start_at)>Date.now());
      return cx.length?`<div class="cxl">${cx.map(r=>`<div class="row"><span class="small"><b>${hm(r.start_at)}–${hm(r.end_at)}</b> ${esc(r.user_name)} · ${esc(r.purpose)}</span><button class="mini danger" data-act="cancelRes" data-id="${r.id}" data-msg="${esc(md(S.day)+'('+wd(S.day)+') '+hm(r.start_at)+'–'+hm(r.end_at)+' '+v.model+(r.user_id===S.user.id?'':' ('+r.user_name+')'))}" aria-label="${hm(r.start_at)} 예약 취소">예약 취소</button></div>`).join('')}</div>`:'';})()}</div>
  <div class="sec"><h2>새 배차 예약</h2></div>
  <div class="two"><div class="field"><label for="bs">시작</label><select class="in" id="bs" data-f="start" data-live="1"><option value="">선택</option>${times.map(t=>`<option ${t===st?'selected':''}>${t}</option>`).join('')}</select></div>
  <div class="field"><label for="be">종료</label><select class="in" id="be" data-f="end" data-live="1"><option value="">선택</option>${times.slice(1).map(t=>`<option ${t===en?'selected':''}>${t}</option>`).join('')}</select></div></div>
  <div class="field"><label for="bp">목적</label><input class="in" id="bp" data-f="purpose" value="${esc(f.purpose||'')}" placeholder="예: 판교 거래처 방문"></div>
  ${errBox()}
  <button class="btn" data-act="reserve">${md(S.day)}(${wd(S.day)}) ${esc(v.model)} 예약하기</button>`;
}

/* --- 차량 목록 --- */
function vCars(){
  const vs=S.d.vehicles||[];
  return `${S.user.role==='admin'?'<button class="ghost" data-act="addCar">+ 차량 등록</button>':''}
  <div class="card">${vs.map(v=>{const js=(S.d.goals[v.id]||[]).map(g=>judge(g,v.odometer_km)).filter(Boolean).sort((a,b)=>a.rank-b.rank||a.urg-b.urg);const w=js[0];
    return`<button class="li" data-act="openCar" data-id="${v.id}"><div class="row"><b style="font-size:16px">${esc(v.model)}</b>${w&&w.rank<2?`<span class="badge b${w.cls}">${w.label}</span>`:'<span class="badge b4">정상</span>'}</div><span class="small">${esc(v.plate_no)} · ${won(v.odometer_km)} km · 관리 항목 ${js.length}개</span></button>`;}).join('')||'<p class="empty">등록된 차량이 없어요.</p>'}</div>`;
}

/* --- 차량 상세 --- */
function vVehicle(){
  const v=vById(S.vid);if(!v)return errBox()||'<p class="empty">차량을 찾을 수 없어요.</p>';
  const gs=(S.d.goalsOne||[]).map(g=>({g,j:judge(g,v.odometer_km)})).filter(x=>x.j).sort((a,b)=>a.j.rank-b.j.rank||a.j.urg-b.j.urg);
  const trips=S.d.trips||[];const tk=trips.reduce((a,t)=>a+t.distance_km,0);
  return `<div class="card pad"><div class="row"><span class="small">${esc(v.plate_no)}</span><span class="tiny">${dayLabel(dayOf(v.odometer_updated_at))} 갱신</span></div>
    <div class="big">${won(v.odometer_km)} <span class="small">km</span></div>
    <div class="two" style="margin-top:10px"><button class="ghost" data-act="tab" data-t="book" data-vid="${v.id}">배차 예약</button><button class="ghost" data-act="newRecord">정비 기록</button></div></div>
  <div class="sec"><h2>다음 관리</h2>${S.user.role==='admin'?'<button class="link" data-act="addGoal">+ 관리 주기</button>':''}</div>
  <div class="card">${gs.length?gs.map(({g,j})=>`<div class="li"><div class="row"><b>${esc(g.item)}</b><span class="badge b${j.cls}">${j.label}</span></div>
    <div class="row small"><span>다음 ${j.next}</span><span>${j.remain}</span></div>
    <div class="prog"><i style="width:${Math.round(j.frac*100)}%;background:${['var(--red)','var(--yel)','var(--pri)'][j.rank]}"></i></div>
    <span class="tiny">${[g.interval_months?g.interval_months+'개월':null,g.interval_km?won(g.interval_km)+' km':null].filter(Boolean).join(' · ')}마다 · 마지막 정비 ${g.last_serviced_on||'-'}${g.planned_on?' · 예정일 '+g.planned_on:''}</span>
    ${j.rank<2?`<div class="two" style="margin-top:6px"><button class="mini p" data-act="newRecord" data-item="${esc(g.item)}">정비 완료 기록</button><button class="mini" data-act="plan" data-id="${g.id}">${g.planned_on?'예정일 변경':'예정일 정하기'}</button></div>`:''}</div>`).join(''):'<p class="empty">관리 주기가 없어요.</p>'}</div>
  <div class="sec"><h2>정비 기록</h2><span class="tiny">${(S.d.records||[]).length}건</span></div>
  <div class="card">${(S.d.records||[]).slice(0,6).map(r=>`<div class="li"><div class="row"><b>${esc(r.item)}</b><span class="won">${won(r.cost_won)}원</span></div><span class="small">${r.serviced_on} · ${won(r.odometer_km)} km · 기록 ${esc(r.created_by_name||'-')}</span></div>`).join('')||'<p class="empty">정비 기록이 없어요.</p>'}</div>
  <div class="sec"><h2>이번 달 운행</h2><span class="tiny">${trips.length}회 · ${won(tk)} km</span></div>
  <div class="card">${trips.slice().reverse().slice(0,6).map(t=>`<div class="li"><div class="row"><b>${dayLabel(t.trip_date)} · ${esc(t.user_name)}</b><span class="badge ${t.purpose_type==='personal'?'b2':'b3'}">${PUR[t.purpose_type]}</span></div><span class="small">${won(t.start_km)} → ${won(t.end_km)} km (${t.distance_km} km)${t.destination?' · '+esc(t.destination):''}</span></div>`).join('')||'<p class="empty">이번 달 운행 기록이 없어요.</p>'}</div>`;
}

/* --- 운행일지 작성 --- */
function vTrip(){
  const f=S.form;const mine=(S.d.mine||[]).filter(r=>r.status==='booked'&&new Date(r.start_at)<=Date.now());
  const r=mine.find(x=>x.id===+f.reservation_id);const v=r?vById(r.vehicle_id):null;
  const dist=isInt(f.start_km)&&isInt(f.end_km)?(+f.end_km)-(+f.start_km):null;
  return `<div class="field"><span class="lbl">배차 예약</span>${mine.length?`<div class="chips">${mine.map(x=>{const vv=vById(x.vehicle_id)||{};return`<button class="chip" aria-pressed="${+f.reservation_id===x.id}" data-act="pickRes" data-id="${x.id}">${dayLabel(dayOf(x.start_at))} ${hm(x.start_at)} ${esc(vv.model)}</button>`;}).join('')}</div>`:'<p class="small" style="margin:0">운행일지를 쓸 예약이 없어요. 먼저 배차를 예약해 주세요.</p>'}</div>
  ${v?`<div class="note">${esc(v.model)} · ${esc(v.plate_no)} · 현재 ${won(v.odometer_km)} km · ${esc(r.purpose)}</div>
  <div class="field"><span class="lbl">운행 목적 (운행기록부 구분)</span><div class="chips">${Object.entries(PUR).map(([k,n])=>`<button class="chip" aria-pressed="${f.purpose_type===k}" data-act="pickPur" data-v="${k}">${n}</button>`).join('')}</div></div>
  <div class="two"><div class="field"><label for="sk">출발 계기판 (km)</label><input class="in" id="sk" inputmode="numeric" data-f="start_km" data-live="1" value="${esc(f.start_km||'')}"></div>
  <div class="field"><label for="ek">도착 계기판 (km)</label><input class="in" id="ek" inputmode="numeric" data-f="end_km" data-live="1" value="${esc(f.end_km||'')}"></div></div>
  <p class="small" id="dist" style="margin:0">${dist!=null?(dist>=0?`주행거리 <b>${won(dist)} km</b> · 저장하면 차량 주행거리가 ${won(Math.max(v.odometer_km,+f.end_km))} km로 바뀌어요`:'도착이 출발보다 작아요'):'출발은 현재 주행거리로 채워져 있어요'}</p>
  <div class="field"><label for="ds">방문지</label><input class="in" id="ds" data-f="destination" value="${esc(f.destination||'')}" placeholder="예: 판교 거래처"></div>`:''}
  ${errBox()}`;
}

/* --- 정비 기록 --- */
function vRecord(){
  const f=S.form,v=vById(S.vid);
  return `<div class="note">${esc(v?.model)} · ${esc(v?.plate_no)} · 현재 ${won(v?.odometer_km)} km</div>
  <div class="field"><span class="lbl">정비 항목</span><div class="chips">${ITEMS.map(i=>`<button class="chip" aria-pressed="${f.item===i}" data-act="pickItem" data-v="${esc(i)}">${esc(i)}</button>`).join('')}</div></div>
  <div class="two"><div class="field"><label for="rd">정비 실시일</label><input class="in" id="rd" data-f="serviced_on" value="${esc(f.serviced_on)}" placeholder="YYYY-MM-DD"></div>
  <div class="field"><label for="rk">당시 주행거리 (km)</label><input class="in" id="rk" inputmode="numeric" data-f="odometer_km" value="${esc(f.odometer_km)}"></div></div>
  <div class="field"><label for="rc">비용 (원)</label><input class="in" id="rc" inputmode="numeric" data-f="cost_won" value="${esc(f.cost_won||'')}" placeholder="예: 68000"></div>
  <div class="field"><label for="rm">메모</label><input class="in" id="rm" data-f="memo" value="${esc(f.memo||'')}"></div>
  <p class="tiny" style="margin:0">저장하면 기록자(${esc(S.user.name)})가 함께 남고, 이 항목의 예정일이 지워지며 다음 관리가 다시 계산돼요.</p>${errBox()}`;
}
function vPlan(){
  const f=S.form;
  return `<div class="card pad"><b>${esc(f.item)}</b><p class="small" style="margin:4px 0 0">예정일은 알림용 메모예요. 다음 관리 계산은 바뀌지 않고, 정비를 기록하면 자동으로 지워져요.</p></div>
  <div class="field"><label for="pdx">정비 예정일</label><input class="in" id="pdx" data-f="date" value="${esc(f.date)}" placeholder="YYYY-MM-DD"></div>
  <div class="chips">${[[3,'3일 뒤'],[7,'1주 뒤'],[14,'2주 뒤']].map(q=>`<button class="chip" aria-pressed="${f.date===addD(today(),q[0])}" data-act="quickPlan" data-d="${q[0]}">${q[1]}</button>`).join('')}</div>${errBox()}`;
}
function vAddCar(){
  const f=S.form;
  return `<div class="field"><label for="cp">차량 번호</label><input class="in" id="cp" data-f="plate_no" value="${esc(f.plate_no||'')}" placeholder="예: 78라3344"></div>
  <div class="field"><label for="cm">차종</label><input class="in" id="cm" data-f="model" value="${esc(f.model||'')}" placeholder="예: 그랜저 GN7"></div>
  <div class="field"><label for="co">현재 주행거리 (km)</label><input class="in" id="co" inputmode="numeric" data-f="odometer_km" value="${esc(f.odometer_km||'')}"></div>${errBox()}`;
}
function vAddGoal(){
  const f=S.form,has=(S.d.records||[]).some(r=>r.item===f.item);
  return `<div class="field"><span class="lbl">관리 항목</span><div class="chips">${ITEMS.filter(i=>i!=='기타').map(i=>`<button class="chip" aria-pressed="${f.item===i}" data-act="pickItem" data-v="${esc(i)}">${esc(i)}</button>`).join('')}</div></div>
  <div class="two"><div class="field"><label for="gm">주기 (개월)</label><input class="in" id="gm" inputmode="numeric" data-f="interval_months" value="${esc(f.interval_months||'')}"></div>
  <div class="field"><label for="gk">주기 (km)</label><input class="in" id="gk" inputmode="numeric" data-f="interval_km" value="${esc(f.interval_km||'')}"></div></div>
  ${has?'<p class="note" style="margin:0">이 항목의 최근 정비 기록을 기준으로 다음 관리를 계산해요.</p>':`<div class="two"><div class="field"><label for="gb">마지막 정비일</label><input class="in" id="gb" data-f="base_serviced_on" value="${esc(f.base_serviced_on||'')}" placeholder="YYYY-MM-DD"></div><div class="field"><label for="gbk">당시 주행거리</label><input class="in" id="gbk" inputmode="numeric" data-f="base_odometer_km" value="${esc(f.base_odometer_km||'')}"></div></div><p class="tiny" style="margin:0">정비 기록이 없는 항목이라 기준 시점을 입력해요.</p>`}${errBox()}`;
}

/* --- 내 배차 기록 --- */
function vMine(){
  const mine=S.d.mine||[];const st={booked:['b3','예약됨'],completed:['b4','완료'],cancelled:['b2','취소']};
  return `<span class="tiny">내 배차 ${mine.length}건 · 최신순</span><div class="card">${mine.map(r=>{const v=vById(r.vehicle_id)||{};const s=st[r.status];const past=new Date(r.start_at)<=Date.now();
    return`<div class="li"><div class="row"><b>${dayLabel(dayOf(r.start_at))} ${hm(r.start_at)}–${hm(r.end_at)}</b><span class="badge ${r.status==='booked'&&past?'b0':s[0]}">${r.status==='booked'&&past?'일지 미작성':s[1]}</span></div><span class="small">${esc(v.model)} · ${esc(v.plate_no)} · ${esc(r.purpose)}</span>
    ${r.status==='booked'?`<div class="two" style="margin-top:6px">${past?`<button class="mini p" data-act="tripFor" data-id="${r.id}">운행일지 쓰기</button>`:'<span></span>'}${!past?`<button class="mini danger" data-act="cancelRes" data-id="${r.id}" data-msg="${esc(md(dayOf(r.start_at))+'('+wd(dayOf(r.start_at))+') '+hm(r.start_at)+'–'+hm(r.end_at)+' '+(v.model||''))}">예약 취소</button>`:''}</div>`:''}</div>`;}).join('')||'<p class="empty">배차 기록이 없어요.</p>'}</div>`;
}

/* --- 리포트 --- */
function vReport(){
  const rows=S.d.ratio||[];const tot=rows.reduce((a,r)=>a+r.total_km,0),used=rows.reduce((a,r)=>a+r.business_km+r.commute_km,0);
  return `<div class="row"><b style="font-size:16px">업무사용비율</b><div class="row" style="gap:2px"><button class="icon" style="margin:0" data-act="year" data-n="-1" aria-label="이전 해 (${S.year-1}년)">${ic.back}</button><b style="font-size:17px;min-width:64px;text-align:center" aria-live="polite">${S.year}년</b><button class="icon" style="margin:0;transform:scaleX(-1)" data-act="year" data-n="1" aria-label="다음 해 (${S.year+1}년)" ${S.year>=new Date().getFullYear()?'disabled':''}>${ic.back}</button></div></div>
  <div class="card pad"><span class="small">회사 전체</span><div class="big" style="color:var(--pri)">${tot?(used/tot*100).toFixed(1):'0.0'}%</div><span class="tiny">업무용 사용거리 ${won(used)} km / 총 ${won(tot)} km · (일반 업무 + 출퇴근) ÷ 총 주행거리</span></div>
  <div class="card">${rows.map(r=>{const p=k=>r.total_km?r[k]/r.total_km*100:0;return`<div class="li"><div class="row"><b>${esc(r.model)} · ${esc(r.plate_no)}</b><b style="color:var(--pri)">${(r.business_ratio*100).toFixed(1)}%</b></div>
    <div class="stack" role="img" aria-label="일반 업무 ${r.business_km} km, 출퇴근 ${r.commute_km} km, 비업무 ${r.personal_km} km"><i style="width:${p('business_km')}%;background:var(--pri)"></i><i style="width:${p('commute_km')}%;background:light-dark(#8FA8F5,#4F6FC4)"></i><i style="width:${p('personal_km')}%;background:light-dark(#E8823A,#F0A060)"></i></div>
    <span class="tiny"><span class="dot" style="background:var(--pri)"></span>업무 ${won(r.business_km)} · <span class="dot" style="background:light-dark(#8FA8F5,#4F6FC4)"></span>출퇴근 ${won(r.commute_km)} · <span class="dot" style="background:light-dark(#E8823A,#F0A060)"></span>비업무 ${won(r.personal_km)} km · ${r.trips}회</span>
    <button class="mini" style="margin-top:6px;align-self:flex-start" data-act="csv" data-id="${r.vehicle_id}">운행기록부 CSV</button></div>`;}).join('')||'<p class="empty">차량이 없어요.</p>'}</div>
  <p class="tiny" style="margin:0">운행기록부는 국세청 업무용승용차 운행기록부 항목 순서로 내려받아요. 세무 신고 전에는 담당 세무사의 확인을 받으세요.</p>${errBox()}`;
}

/* ================= 렌더 ================= */
function render(){
  if(!S.user){app.innerHTML=`<header class="top"><h1>마이카로그 <small>법인 차량 관리</small></h1></header><main>${vAuth()}</main><div class="toast" id="toast" role="status" hidden></div>`;return;}
  const admin=S.user.role==='admin';
  const tabs=admin?[['admin','대시보드',ic.home],['book','배차',ic.cal],['cars','차량',ic.car],['report','리포트',ic.chart]]:[['home','홈',ic.home],['book','배차',ic.cal],['cars','차량',ic.car],['mine','내 배차',ic.list]];
  const v=curView();const sub=!!S.screen;
  const titles={home:'마이카로그',admin:'대시보드',book:'배차 예약',cars:'회사 차량',mine:'내 배차',report:'리포트',vehicle:(vById(S.vid)||{}).model||'차량',trip:'운행일지 쓰기',record:'정비 기록',plan:'정비 예정일',addCar:'차량 등록',addGoal:'관리 주기 추가'};
  const views={home:vHome,admin:vAdmin,book:vBook,cars:vCars,mine:vMine,report:vReport,vehicle:vVehicle,trip:vTrip,record:vRecord,plan:vPlan,addCar:vAddCar,addGoal:vAddGoal};
  const body=S.loading&&!S.d.vehicles?'<p class="small">불러오는 중…</p>':(S.error&&!['book','trip','record','plan','addCar','addGoal','report'].includes(v)?errBox():'')+views[v]();
  const saveLbl={trip:'운행일지 저장',record:'정비 기록 저장',plan:'예정일 저장',addCar:'차량 등록',addGoal:'관리 주기 저장'}[v];
  app.innerHTML=`<header class="top">${sub?`<button class="icon" aria-label="뒤로" data-act="back">${ic.back}</button>`:''}<h1>${esc(titles[v])}${!sub?`<small>${esc(S.user.name)} · ${admin?'관리자':'운전자'}</small>`:''}</h1>${!sub?`<button class="icon" style="margin:0 -10px 0 0" aria-label="로그아웃" data-act="logout">${ic.out}</button>`:''}</header>
  <main aria-busy="${S.loading?'true':'false'}">${body}</main>
  ${sub&&saveLbl?`<div class="foot"><button class="btn" data-act="save">${saveLbl}</button>${v==='plan'&&S.form.had?'<button class="del" data-act="clearPlan">예정일 지우기</button>':''}</div>`:''}
  ${!sub?`<nav>${tabs.map(t=>`<button data-act="tab" data-t="${t[0]}" ${t[0]===S.tab?'aria-current="page"':''}>${t[2]}${t[1]}</button>`).join('')}</nav>`:''}
  <div class="toast" id="toast" role="status" hidden></div>`;
}

/* ================= 동작 ================= */
async function run(fn){if(S.busy)return;S.busy=true;try{await fn();}catch(e){if(e instanceof ApiError){S.error=e;render();}else{S.error={code:'ERROR',message:'예상하지 못한 오류가 났어요.'};render();console.error(e);}}finally{S.busy=false;}}
async function afterLogin(r){
  S.token=r.access_token;S.user=r.user;S.form={};S.error=null;S.org=await api('GET','/org');
  await go(S.user.role==='admin'?'admin':'home');flash(`${S.user.name}님으로 로그인했어요.`);
}
async function save(){
  const v=curView(),f=S.form;
  if(v==='trip'){
    if(!f.reservation_id)throw new ApiError(422,'VALIDATION_ERROR','배차 예약을 골라 주세요.');
    if(!f.purpose_type)throw new ApiError(422,'VALIDATION_ERROR','운행 목적을 골라 주세요.');
    if(!isInt(f.start_km)||!isInt(f.end_km))throw new ApiError(422,'VALIDATION_ERROR','주행거리는 km 단위 정수로 입력해 주세요.');
    const r=(S.d.mine||[]).find(x=>x.id===+f.reservation_id);
    const t=await api('POST','/trips',{vehicle_id:r.vehicle_id,reservation_id:r.id,trip_date:dayOf(r.start_at),start_km:+f.start_km,end_km:+f.end_km,purpose_type:f.purpose_type,destination:f.destination||''});
    await go(S.back||'home');flash(`운행일지를 저장했어요. ${t.distance_km} km · 차량 주행거리 ${won(t.end_km)} km`);
  }else if(v==='record'){
    if(!f.item)throw new ApiError(422,'VALIDATION_ERROR','정비 항목을 골라 주세요.');
    if(!isDate(f.serviced_on))throw new ApiError(422,'VALIDATION_ERROR','정비 실시일은 YYYY-MM-DD 형식이어야 해요.');
    if(!isInt(f.odometer_km)||!isInt(f.cost_won))throw new ApiError(422,'VALIDATION_ERROR','주행거리와 비용은 정수로 입력해 주세요.');
    await api('POST',`/vehicles/${S.vid}/records`,{item:f.item,serviced_on:f.serviced_on,odometer_km:+f.odometer_km,cost_won:+f.cost_won,memo:f.memo||''});
    await go('vehicle');flash(`${f.item} 기록을 저장했어요. 다음 관리가 다시 계산됐어요.`);
  }else if(v==='plan'){
    if(!isDate(f.date))throw new ApiError(422,'VALIDATION_ERROR','예정일은 YYYY-MM-DD 형식이어야 해요.');
    if(f.date<today())throw new ApiError(422,'VALIDATION_ERROR','예정일은 오늘이나 그 이후로 정해 주세요.');
    await api('PUT',`/goals/${f.id}/plan`,{planned_on:f.date});await go('vehicle');flash(`${f.item} 정비 예정일을 ${f.date}로 정했어요.`);
  }else if(v==='addCar'){
    if(!f.plate_no||!f.model||!isInt(f.odometer_km))throw new ApiError(422,'VALIDATION_ERROR','차량 번호, 차종, 주행거리를 모두 입력해 주세요.');
    const c=await api('POST','/vehicles',{plate_no:f.plate_no,model:f.model,odometer_km:+f.odometer_km});await go('cars');flash(`${c.model} · ${c.plate_no}를 등록했어요.`);
  }else if(v==='addGoal'){
    if(!f.item)throw new ApiError(422,'VALIDATION_ERROR','관리 항목을 골라 주세요.');
    const m=String(f.interval_months||'').trim(),k=String(f.interval_km||'').trim();
    if((m&&!isInt(m))||(k&&!isInt(k))||(!+m&&!+k))throw new ApiError(422,'VALIDATION_ERROR','주기는 개월이나 km 중 하나 이상을 정수로 입력해 주세요.');
    const body={item:f.item,interval_months:+m||null,interval_km:+k||null};
    if(f.base_serviced_on)body.base_serviced_on=f.base_serviced_on;if(isInt(f.base_odometer_km||''))body.base_odometer_km=+f.base_odometer_km;
    await api('POST',`/vehicles/${S.vid}/goals`,body);await go('vehicle');flash(`${f.item} 관리 주기를 저장했어요.`);
  }
}

app.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
  if(a==='authTab'){S.authTab=b.dataset.v;S.error=null;render();}
  else if(a==='suType'){S.form.suType=b.dataset.v;render();}
  else if(a==='quick')run(async()=>{S.form={email:b.dataset.e,password:'demo1234'};await afterLogin(await api('POST','/auth/login',{email:b.dataset.e,password:'demo1234'}));});
  else if(a==='login')run(async()=>afterLogin(await api('POST','/auth/login',{email:S.form.email||'',password:S.form.password||''})));
  else if(a==='signup')run(async()=>{const f=S.form;
    if(!f.name||!f.email||String(f.password||'').length<8)throw new ApiError(422,'VALIDATION_ERROR','이름, 이메일, 8자 이상 비밀번호를 입력해 주세요.');
    const r=f.suType==='admin'?await api('POST','/auth/admin-signup',{org_name:f.org_name||'',name:f.name,email:f.email,password:f.password}):await api('POST','/auth/signup',{invite_code:(f.invite_code||'').trim(),name:f.name,email:f.email,password:f.password});
    await afterLogin(r);});
  else if(a==='logout')logout('로그아웃했어요.');
  else if(a==='tab'){S.form={};const vid=b.dataset.vid?+b.dataset.vid:S.vid;run(()=>go(b.dataset.t,{vid,back:null}));}
  else if(a==='back'){S.form={};run(()=>go(S.screen==='record'||S.screen==='plan'||S.screen==='addGoal'?'vehicle':S.back||S.tab,{}));}
  else if(a==='day'){S.day=b.dataset.v;S.error=null;render();document.getElementById('dayTl')?.scrollIntoView({behavior:'smooth',block:'start'});}
  else if(a==='mon'&&curView()==='book'){const m=addM(S.month+'-01',+b.dataset.n).slice(0,7);const t0=today();S.month=m;S.day=m===t0.slice(0,7)?t0:m+'-01';run(()=>go('book'));}
  else if(a==='pickV'){S.vid=+b.dataset.id;run(()=>go('book'));}
  else if(a==='reserve')run(async()=>{const f=S.form,v=vById(S.vid);
    if(!f.start||!f.end)throw new ApiError(422,'VALIDATION_ERROR','시작과 종료 시각을 골라 주세요.');
    if(f.end<=f.start)throw new ApiError(422,'VALIDATION_ERROR','종료 시각은 시작 시각보다 뒤여야 해요.');
    if(!f.purpose)throw new ApiError(422,'VALIDATION_ERROR','목적을 입력해 주세요.');
    await api('POST','/reservations',{vehicle_id:v.id,start_at:at(S.day,f.start),end_at:at(S.day,f.end),purpose:f.purpose});
    S.form={};await go('book');flash(`${dayLabel(S.day)} ${f.start}–${f.end} ${v.model}을 예약했어요.`);});
  else if(a==='cancelRes')run(async()=>{
    const ok=await ask(`${b.dataset.msg||'이'} 예약을 취소할까요?`,'취소한 예약은 되돌릴 수 없어요.','예약 취소','돌아가기');
    if(!ok)return;
    await api('POST',`/reservations/${b.dataset.id}/cancel`);await go(curView());flash('예약을 취소했어요.');});
  else if(a==='removeMember')run(async()=>{
    const ok=await ask(`${b.dataset.name}님을 삭제할까요?`,'이 직원은 더 이상 로그인할 수 없고, 앞으로 남은 예약은 취소돼요. 지난 운행 기록은 회사 기록으로 남아요.','삭제','돌아가기');
    if(!ok)return;
    try{await api('DELETE',`/org/members/${b.dataset.id}`);}catch(e){if(e instanceof ApiError){flash(e.message);return;}throw e;}
    await go('admin');flash(`${b.dataset.name}님을 삭제했어요.`);});
  else if(a==='withdraw')run(async()=>{
    const ok=await ask('회원 탈퇴할까요?','탈퇴하면 이 계정으로 다시 로그인할 수 없고, 앞으로 남은 예약은 취소돼요. 지난 운행 기록은 회사 기록으로 남아요.','탈퇴','돌아가기');
    if(!ok)return;
    try{await api('DELETE','/auth/me');}catch(e){if(e instanceof ApiError){flash(e.message);return;}throw e;}
    logout('탈퇴했어요. 이용해 주셔서 감사해요.');});
  else if(a==='openCar'){S.form={};run(()=>go('vehicle',{vid:+b.dataset.id,back:S.tab}));}
  else if(a==='tripFor'){const id=+b.dataset.id;run(async()=>{await go('trip',{back:S.tab});const r=S.d.mine.find(x=>x.id===id);const v=vById(r.vehicle_id);S.form={reservation_id:id,start_km:String(v.odometer_km),end_km:'',purpose_type:/퇴근|출근/.test(r.purpose)?'commute':'business',destination:''};render();});}
  else if(a==='pickRes'){const r=S.d.mine.find(x=>x.id===+b.dataset.id),v=vById(r.vehicle_id);S.form={...S.form,reservation_id:r.id,start_km:String(v.odometer_km)};render();}
  else if(a==='pickPur'){S.form.purpose_type=b.dataset.v;render();}
  else if(a==='newRecord'){const v=vById(S.vid);run(()=>go('record',{form:{item:b.dataset.item||'',serviced_on:today(),odometer_km:String(v.odometer_km),cost_won:'',memo:''}}));}
  else if(a==='pickItem'){S.form.item=b.dataset.v;render();}
  else if(a==='plan'){const g=S.d.goalsOne.find(x=>x.id===+b.dataset.id);run(()=>go('plan',{form:{id:g.id,item:g.item,date:g.planned_on&&g.planned_on>=today()?g.planned_on:addD(today(),7),had:!!g.planned_on}}));}
  else if(a==='quickPlan'){S.form.date=addD(today(),+b.dataset.d);render();}
  else if(a==='clearPlan')run(async()=>{await api('PUT',`/goals/${S.form.id}/plan`,{planned_on:null});await go('vehicle');flash('정비 예정일을 지웠어요.');});
  else if(a==='addCar')run(()=>go('addCar',{form:{},back:'cars'}));
  else if(a==='addGoal')run(()=>go('addGoal',{form:{item:''}}));
  else if(a==='save')run(save);
  else if(a==='year'){const y=S.year+ +b.dataset.n;if(y>new Date().getFullYear())return;S.year=y;run(()=>go('report'));}
  else if(a==='csv')run(async()=>{const v=vById(b.dataset.id);const text=await api('GET',`/reports/trip-log.csv?vehicle_id=${v.id}&year=${S.year}`);
    const blob=new Blob(['﻿'+String(text).replace(/^﻿/,'')],{type:'text/csv'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`운행기록부-${v.plate_no}-${S.year}.csv`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    try{await navigator.clipboard.writeText(String(text));flash('운행기록부를 내려받았어요. 같은 내용을 클립보드에도 복사했어요.');}catch{flash('운행기록부를 내려받았어요.');}});
});
app.addEventListener('input',e=>{
  const f=e.target.dataset.f;if(!f)return;S.form[f]=e.target.value;
  if(S.error){S.error=null;const er=app.querySelector('.err');if(er)er.remove();}
  if(e.target.dataset.live){const keep=e.target.id;const pos=e.target.selectionStart;render();const el=document.getElementById(keep);if(el){el.focus();try{el.setSelectionRange(pos,pos);}catch{}}}
});
app.addEventListener('change',e=>{const f=e.target.dataset.f;if(f&&e.target.tagName==='SELECT'){S.form[f]=e.target.value;render();}});
app.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('#pw'))app.querySelector('[data-act=login]')?.click();});
render();
