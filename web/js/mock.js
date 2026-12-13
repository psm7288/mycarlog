/* 마이카로그 · 시연 모드: 서버 API를 브라우저 안에서 같은 규칙으로 흉내 낸다.
   127.0.0.1 / localhost(Live Server)로 열 때만 쓰인다. common.js 다음에 불러온다. */
/* ================= 시연 모드: 서버 API를 같은 규칙으로 흉내 ================= */
const Mock=(()=>{
  let D,seq=1000;
  const E=(s,c,m)=>{throw new ApiError(s,c,m);};
  const id=()=>++seq;
  function seed(){
    const t=today(),now=new Date();
    D={orgs:[{id:1,name:'유씨물류',invite_code:'UCDEMO24'}],
      users:[{id:1,org_id:1,email:'admin@demo.kr',name:'박수민',pw:'demo1234',role:'admin'},
             {id:2,org_id:1,email:'driver1@demo.kr',name:'이선협',pw:'demo1234',role:'driver'},
             {id:3,org_id:1,email:'driver2@demo.kr',name:'최명찬',pw:'demo1234',role:'driver'}],
      vehicles:[{id:1,org_id:1,plate_no:'12가3456',model:'아반떼 CN7',odometer_km:45100,odometer_updated_at:at(addD(t,-5),'16:00'),is_active:true},
                {id:2,org_id:1,plate_no:'34나7890',model:'쏘나타 DN8',odometer_km:61200,odometer_updated_at:at(addD(t,-2),'18:00'),is_active:true},
                {id:3,org_id:1,plate_no:'56다1122',model:'스타리아',odometer_km:23800,odometer_updated_at:at(addD(t,-9),'11:00'),is_active:true}],
      reservations:[],trips:[],goals:[],records:[]};
    const R=(vid,uid,date,s,e,purpose,status)=>{const r={id:id(),vehicle_id:vid,user_id:uid,start_at:at(date,s),end_at:at(date,e),purpose,status};D.reservations.push(r);return r;};
    const T=(r,sk,ek,p,dest)=>D.trips.push({id:id(),vehicle_id:r.vehicle_id,user_id:r.user_id,reservation_id:r.id,trip_date:dayOf(r.start_at),start_km:sk,end_km:ek,purpose_type:p,destination:dest,memo:''});
    T(R(1,2,addD(t,-7),'09:00','12:00','거래처 방문','completed'),45000,45062,'business','판교 거래처');
    T(R(1,2,addD(t,-6),'18:00','19:00','퇴근','completed'),45062,45080,'commute','자택');
    T(R(1,3,addD(t,-5),'13:00','15:00','개인 용무','completed'),45080,45100,'personal','마트');
    T(R(2,3,addD(t,-2),'10:00','17:00','지방 출장','completed'),60980,61200,'business','대전 지점');
    // 오늘: 운전자1이 아침에 쓴 차(운행일지 아직 안 씀), 오후 예약 하나
    const sh=Math.max(7,Math.min(now.getHours()-2,18));
    R(2,2,t,pad(sh)+':00',pad(sh+1)+':00','고객사 미팅','booked');
    R(1,3,t,'14:00','17:00','거래처 납품','booked');
    R(3,1,addD(t,1),'09:00','12:00','신입 교육 이동','booked');
    D.records.push({id:id(),vehicle_id:1,item:'엔진오일 교체',serviced_on:addD(t,-28),odometer_km:45050,cost_won:68000,memo:'합성유 4L',created_by:2},
                   {id:id(),vehicle_id:2,item:'타이어 위치 교환',serviced_on:addM(t,-9),odometer_km:51600,cost_won:30000,memo:'',created_by:3});
    D.goals.push({id:id(),vehicle_id:1,item:'엔진오일 교체',interval_months:12,interval_km:10000,planned_on:null,base_serviced_on:null,base_odometer_km:null,is_active:true},
                 {id:id(),vehicle_id:1,item:'와이퍼 교체',interval_months:6,interval_km:null,planned_on:null,base_serviced_on:addD(addM(t,-6),-5),base_odometer_km:38900,is_active:true},
                 {id:id(),vehicle_id:2,item:'타이어 위치 교환',interval_months:null,interval_km:10000,planned_on:null,base_serviced_on:null,base_odometer_km:null,is_active:true},
                 {id:id(),vehicle_id:3,item:'엔진오일 교체',interval_months:12,interval_km:10000,planned_on:null,base_serviced_on:addM(t,-11),base_odometer_km:15000,is_active:true});
  }
  seed();
  const uname=uid=>{const x=D.users.find(u=>u.id===uid)||{};return x.deleted?x.name+' (탈퇴)':x.name;};
  const live=u=>!u.deleted;
  function withdraw(actor,t){if(!t||t.org_id!==actor.org_id||t.deleted)E(404,'NOT_FOUND','구성원을(를) 찾을 수 없어요.');if(actor.id!==t.id)admin(actor);
    if(t.role==='admin'&&D.users.filter(z=>z.org_id===t.org_id&&z.role==='admin'&&live(z)).length<=1)E(409,'LAST_ADMIN','회사에 관리자가 한 명뿐이라 탈퇴할 수 없어요.');
    const now=Date.now();D.reservations.forEach(r=>{if(r.user_id===t.id&&r.status==='booked'&&new Date(r.start_at)>now)r.status='cancelled';});t.deleted=true;return null;}
  const pub=u=>({id:u.id,org_id:u.org_id,email:u.email,name:u.name,role:u.role});
  const tok=u=>({access_token:'demo.'+u.id,token_type:'bearer',user:pub(u)});
  const veh=(u,vid)=>{const v=D.vehicles.find(x=>x.id===+vid&&x.org_id===u.org_id);if(!v)E(404,'NOT_FOUND','차량을(를) 찾을 수 없어요.');return v;};
  const admin=u=>{if(u.role!=='admin')E(403,'FORBIDDEN','관리자만 할 수 있어요.');};
  const bump=(v,km)=>{if(km>v.odometer_km){v.odometer_km=km;v.odometer_updated_at=new Date().toISOString();}};
  const lastRec=(vid,item,ex)=>D.records.filter(r=>r.vehicle_id===vid&&r.item===item&&r.id!==ex).sort((a,b)=>b.serviced_on.localeCompare(a.serviced_on)||b.odometer_km-a.odometer_km)[0];
  const resOut=r=>({...r,user_name:uname(r.user_id)});
  const tripOut=t=>({...t,distance_km:t.end_km-t.start_km,user_name:uname(t.user_id)});
  const routes=[
    ['POST',/^\/auth\/login$/,(u,b)=>{const x=D.users.find(z=>live(z)&&z.email===String(b.email).toLowerCase());if(!x||x.pw!==b.password)E(401,'INVALID_CREDENTIALS','이메일이나 비밀번호가 틀렸어요.');return tok(x);},true],
    ['POST',/^\/auth\/admin-signup$/,(u,b)=>{if(D.users.some(z=>live(z)&&z.email===b.email.toLowerCase()))E(409,'EMAIL_TAKEN','이미 가입된 이메일이에요.');const o={id:id(),name:b.org_name,invite_code:Math.random().toString(36).slice(2,10).toUpperCase()};D.orgs.push(o);const x={id:id(),org_id:o.id,email:b.email.toLowerCase(),name:b.name,pw:b.password,role:'admin'};D.users.push(x);return tok(x);},true],
    ['POST',/^\/auth\/signup$/,(u,b)=>{const o=D.orgs.find(z=>z.invite_code===String(b.invite_code).toUpperCase());if(!o)E(404,'INVITE_NOT_FOUND','초대 코드가 올바르지 않아요.');if(D.users.some(z=>live(z)&&z.email===b.email.toLowerCase()))E(409,'EMAIL_TAKEN','이미 가입된 이메일이에요.');const x={id:id(),org_id:o.id,email:b.email.toLowerCase(),name:b.name,pw:b.password,role:'driver'};D.users.push(x);return tok(x);},true],
    ['GET',/^\/auth\/me$/,u=>pub(u)],
    ['GET',/^\/org$/,u=>{const o=D.orgs.find(z=>z.id===u.org_id);return{id:o.id,name:o.name,invite_code:u.role==='admin'?o.invite_code:null};}],
    ['GET',/^\/org\/members$/,u=>{admin(u);return D.users.filter(z=>z.org_id===u.org_id&&live(z)).map(pub);}],
    ['DELETE',/^\/auth\/me$/,u=>withdraw(u,u)],
    ['DELETE',/^\/org\/members\/(\d+)$/,(u,b,m)=>{admin(u);return withdraw(u,D.users.find(z=>z.id===+m[1]));}],
    ['GET',/^\/vehicles$/,u=>D.vehicles.filter(v=>v.org_id===u.org_id).sort((a,b)=>a.plate_no.localeCompare(b.plate_no))],
    ['POST',/^\/vehicles$/,(u,b)=>{admin(u);if(D.vehicles.some(v=>v.org_id===u.org_id&&v.plate_no===b.plate_no.trim()))E(409,'PLATE_TAKEN','이미 등록된 차량 번호예요.');const v={id:id(),org_id:u.org_id,plate_no:b.plate_no.trim(),model:b.model,odometer_km:+b.odometer_km,odometer_updated_at:new Date().toISOString(),is_active:true};D.vehicles.push(v);return v;}],
    ['GET',/^\/vehicles\/(\d+)$/,(u,b,m)=>veh(u,m[1])],
    ['POST',/^\/vehicles\/(\d+)\/odometer$/,(u,b,m)=>{const v=veh(u,m[1]);if(+b.odometer_km<=v.odometer_km)E(422,'ODOMETER_NOT_INCREASED',`현재 기록(${won(v.odometer_km)} km)보다 큰 값을 입력해 주세요.`);bump(v,+b.odometer_km);return v;}],
    ['GET',/^\/vehicles\/(\d+)\/reservations$/,(u,b,m,q)=>{const v=veh(u,m[1]);return D.reservations.filter(r=>r.vehicle_id===v.id&&r.status!=='cancelled'&&(!q.start||new Date(r.end_at)>new Date(q.start))&&(!q.end||new Date(r.start_at)<new Date(q.end))).sort((a,b)=>a.start_at.localeCompare(b.start_at)).map(resOut);}],
    ['POST',/^\/reservations$/,(u,b)=>{const v=veh(u,b.vehicle_id);if(!v.is_active)E(422,'VEHICLE_INACTIVE','운행 중지된 차량이에요.');const s=new Date(b.start_at),e=new Date(b.end_at);if(!(e>s))E(422,'VALIDATION_ERROR','종료 시각은 시작 시각보다 뒤여야 해요');
      // 서버의 EXCLUDE USING gist (vehicle_id =, tstzrange [) &&) WHERE status <> 'cancelled' 와 같은 규칙
      if(D.reservations.some(r=>r.vehicle_id===v.id&&r.status!=='cancelled'&&new Date(r.start_at)<e&&s<new Date(r.end_at)))E(409,'RESERVATION_CONFLICT','이미 예약된 시간이에요. 다른 시간이나 차량을 골라 주세요.');
      const r={id:id(),vehicle_id:v.id,user_id:u.id,start_at:s.toISOString(),end_at:e.toISOString(),purpose:b.purpose,status:'booked'};D.reservations.push(r);return resOut(r);}],
    ['GET',/^\/reservations\/me$/,u=>D.reservations.filter(r=>r.user_id===u.id).sort((a,b)=>b.start_at.localeCompare(a.start_at)).map(resOut)],
    ['POST',/^\/reservations\/(\d+)\/cancel$/,(u,b,m)=>{const r=D.reservations.find(x=>x.id===+m[1]);if(!r)E(404,'NOT_FOUND','예약을(를) 찾을 수 없어요.');veh(u,r.vehicle_id);if(u.role!=='admin'&&r.user_id!==u.id)E(403,'FORBIDDEN','본인 예약만 취소할 수 있어요.');if(r.status!=='booked')E(422,'RESERVATION_CLOSED','이미 끝났거나 취소된 예약이에요.');r.status='cancelled';return resOut(r);}],
    ['POST',/^\/trips$/,(u,b)=>{const v=veh(u,b.vehicle_id);let r=null;
      if(b.reservation_id){r=D.reservations.find(x=>x.id===+b.reservation_id);if(!r||r.vehicle_id!==v.id)E(404,'NOT_FOUND','예약을(를) 찾을 수 없어요.');if(u.role!=='admin'&&r.user_id!==u.id)E(403,'FORBIDDEN','본인 예약의 운행만 기록할 수 있어요.');if(r.status==='cancelled')E(422,'RESERVATION_CLOSED','취소된 예약이에요.');if(D.trips.some(t=>t.reservation_id===r.id))E(409,'TRIP_EXISTS','이 예약의 운행일지는 이미 있어요.');}
      else if(u.role!=='admin')E(422,'RESERVATION_REQUIRED','운전자는 배차 예약을 골라 운행을 기록해야 해요.');
      if(+b.end_km<+b.start_km)E(422,'VALIDATION_ERROR','도착 주행거리는 출발 주행거리보다 작을 수 없어요');
      const t={id:id(),vehicle_id:v.id,user_id:r?r.user_id:u.id,reservation_id:r?r.id:null,trip_date:b.trip_date,start_km:+b.start_km,end_km:+b.end_km,purpose_type:b.purpose_type,destination:b.destination||'',memo:b.memo||''};
      D.trips.push(t);bump(v,t.end_km);if(r)r.status='completed';return tripOut(t);}],
    ['GET',/^\/vehicles\/(\d+)\/trips$/,(u,b,m,q)=>{const v=veh(u,m[1]);const y=+q.year,mo=+q.month,s=`${y}-${pad(mo)}-01`,e=mo===12?`${y+1}-01-01`:`${y}-${pad(mo+1)}-01`;return D.trips.filter(t=>t.vehicle_id===v.id&&t.trip_date>=s&&t.trip_date<e).sort((a,b)=>a.trip_date.localeCompare(b.trip_date)||a.start_km-b.start_km).map(tripOut);}],
    ['GET',/^\/vehicles\/(\d+)\/goals$/,(u,b,m)=>{const v=veh(u,m[1]);return D.goals.filter(g=>g.vehicle_id===v.id).sort((a,b)=>a.item.localeCompare(b.item)).map(g=>{const r=lastRec(v.id,g.item);const on=r?r.serviced_on:g.base_serviced_on,km=r?r.odometer_km:g.base_odometer_km;return{...g,last_serviced_on:on,last_odometer_km:km,next_due_on:on&&g.interval_months?addM(on,g.interval_months):null,next_due_km:km!=null&&g.interval_km?km+g.interval_km:null};});}],
    ['POST',/^\/vehicles\/(\d+)\/goals$/,(u,b,m)=>{admin(u);const v=veh(u,m[1]);if(!b.interval_months&&!b.interval_km)E(422,'VALIDATION_ERROR','주기는 개월이나 km 중 하나 이상 입력해야 해요');if(!lastRec(v.id,b.item)&&(!b.base_serviced_on||b.base_odometer_km==null))E(422,'BASE_REQUIRED','정비 기록이 없는 항목은 마지막 정비일과 당시 주행거리를 입력해 주세요.');if(D.goals.some(g=>g.vehicle_id===v.id&&g.item===b.item))E(409,'GOAL_EXISTS','이 항목의 관리 주기가 이미 있어요.');const g={id:id(),vehicle_id:v.id,item:b.item,interval_months:b.interval_months||null,interval_km:b.interval_km||null,planned_on:null,base_serviced_on:b.base_serviced_on||null,base_odometer_km:b.base_odometer_km??null,is_active:true};D.goals.push(g);return g;}],
    ['PUT',/^\/goals\/(\d+)\/plan$/,(u,b,m)=>{const g=D.goals.find(x=>x.id===+m[1]);if(!g)E(404,'NOT_FOUND','관리 주기을(를) 찾을 수 없어요.');veh(u,g.vehicle_id);g.planned_on=b.planned_on;return g;}],
    ['GET',/^\/vehicles\/(\d+)\/records$/,(u,b,m)=>{const v=veh(u,m[1]);return D.records.filter(r=>r.vehicle_id===v.id).sort((a,b)=>b.serviced_on.localeCompare(a.serviced_on)||b.id-a.id).map(r=>({...r,created_by_name:uname(r.created_by)}));}],
    ['POST',/^\/vehicles\/(\d+)\/records$/,(u,b,m)=>{const v=veh(u,m[1]);const r={id:id(),vehicle_id:v.id,item:b.item,serviced_on:b.serviced_on,odometer_km:+b.odometer_km,cost_won:+b.cost_won,memo:b.memo||'',created_by:u.id};D.records.push(r);if(lastRec(v.id,r.item).id===r.id)D.goals.filter(g=>g.vehicle_id===v.id&&g.item===r.item).forEach(g=>g.planned_on=null);bump(v,r.odometer_km);return{...r,created_by_name:u.name};}],
    ['GET',/^\/reports\/business-ratio$/,(u,b,m,q)=>{admin(u);const y=String(q.year);return D.vehicles.filter(v=>v.org_id===u.org_id).sort((a,b)=>a.plate_no.localeCompare(b.plate_no)).map(v=>{const ts=D.trips.filter(t=>t.vehicle_id===v.id&&t.trip_date.startsWith(y));const k=p=>ts.filter(t=>t.purpose_type===p).reduce((a,t)=>a+t.end_km-t.start_km,0);const tot=ts.reduce((a,t)=>a+t.end_km-t.start_km,0);return{vehicle_id:v.id,plate_no:v.plate_no,model:v.model,trips:ts.length,total_km:tot,business_km:k('business'),commute_km:k('commute'),personal_km:k('personal'),business_ratio:tot?Math.round((k('business')+k('commute'))/tot*10000)/10000:0};});}],
    ['GET',/^\/reports\/trip-log\.csv$/,(u,b,m,q)=>{admin(u);const v=veh(u,q.vehicle_id);const y=String(q.year);const rows=[['차종',v.model,'자동차등록번호',v.plate_no,'과세기간',`${y}-01-01 ~ ${y}-12-31`],['사용일자','사용자','주행 전 계기판 거리(km)','주행 후 계기판 거리(km)','주행거리(km)','출퇴근용(km)','일반 업무용(km)','비고']];let tot=0,used=0;
      D.trips.filter(t=>t.vehicle_id===v.id&&t.trip_date.startsWith(y)).sort((a,b)=>a.trip_date.localeCompare(b.trip_date)||a.start_km-b.start_km).forEach(t=>{const d=t.end_km-t.start_km;tot+=d;const c=t.purpose_type==='commute'?d:0,bz=t.purpose_type==='business'?d:0;used+=c+bz;rows.push([t.trip_date,uname(t.user_id),t.start_km,t.end_km,d,c,bz,[t.purpose_type==='personal'?'비업무용':'',t.destination].filter(Boolean).join(' ')]);});
      rows.push([]);rows.push(['과세기간 총주행거리(km)',tot,'업무용 사용거리(km)',used,'업무사용비율(%)',(tot?used/tot*100:0).toFixed(1)]);
      return rows.map(r=>r.map(c=>/[",\n]/.test(String(c))?'"'+String(c).replace(/"/g,'""')+'"':c).join(',')).join('\n');}]
  ];
  function call(method,path,body,token){
    const [p,qs]=path.split('?');const q=Object.fromEntries(new URLSearchParams(qs||''));
    for(const [mth,re,fn,open] of routes){const m=p.match(re);if(m&&mth===method){
      let u=null;if(!open){const uid=token&&+String(token).replace('demo.','');u=D.users.find(x=>x.id===uid&&!x.deleted);if(!u)E(401,'UNAUTHORIZED','로그인이 필요해요.');}
      return JSON.parse(JSON.stringify(fn(u,body||{},m,q)));}}
    E(404,'NOT_FOUND','없는 주소예요.');
  }
  return{call,reset:()=>{seq=1000;seed();}};
})();

