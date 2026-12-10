'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Activity,ArrowDown,ArrowUp,Briefcase,Clock3,Globe2,KeyRound,LoaderCircle,LogOut,Map as MapIcon,MapPin,RefreshCw,Scale,Search,ShieldCheck,Users} from 'lucide-react';
import {ACTIVITY_LABELS,ACTIVITY_SITES,type ActivityReport,type ActivityConfidence,type ActivityEvent,type ActivitySite} from '@/lib/activity-types';
import './console.css';
import {SphActivityPanel} from './sph-panel';
import {SphGuidePanel} from './sph-guide-panel';
import {watchActivityRefresh,type ActivityRefreshState} from '@/lib/activity-refresh';
import {activityMatches,activityViewQuery,parseActivityView,PC_IP,MOBILE_IP,OWNER_IP,activityDeviceLabel,activityRowContent,isActivityRelayAddress,portfolioDwellLabel,type ActivityView,type SphView} from '@/lib/activity-view';
/** Portfolio, Scout, MapForYou, then Law: one console, one tracking pipeline per site. */
const SITE_ORDER:ActivitySite[]=['portfolio','scout','mapforyou','law','sph'];
const SPH_TABS={sales:'영업 발굴',guide:'가이드'} as const;
const SITE_META={portfolio:{label:ACTIVITY_SITES.portfolio.label,host:ACTIVITY_SITES.portfolio.host,url:ACTIVITY_SITES.portfolio.url,icon:Briefcase,title:'포트폴리오 활동 기록',description:'포트폴리오 방문 위치와 프로젝트 조회 흐름을 한곳에서 확인합니다.',queryLabel:'프로젝트 조회',empty:'포트폴리오 방문 기록이 여기에 표시됩니다.'},scout:{label:ACTIVITY_SITES.scout.label,host:ACTIVITY_SITES.scout.host,url:ACTIVITY_SITES.scout.url,icon:Users,title:'시딩 에이전트 활동 기록',description:'시딩 에이전트의 접속 위치와 대화 요청 흐름을 한곳에서 확인합니다.',queryLabel:'대화 요청',empty:'시딩 에이전트에서 발생한 활동이 여기에 표시됩니다.'},mapforyou:{label:ACTIVITY_SITES.mapforyou.label,host:ACTIVITY_SITES.mapforyou.host,url:ACTIVITY_SITES.mapforyou.url,icon:MapIcon,title:'맛집 지도 활동 기록',description:'지도 방문 위치와 검색, 가게 조회 흐름을 한곳에서 확인합니다.',queryLabel:'검색어',empty:'맛집 지도 방문 기록이 여기에 표시됩니다.'},law:{label:ACTIVITY_SITES.law.label,host:ACTIVITY_SITES.law.host,url:ACTIVITY_SITES.law.url,icon:Scale,title:'법률 서비스 활동 기록',description:'접속 위치와 질문, 서비스 이용 흐름을 한곳에서 확인합니다.',queryLabel:'입력한 질문',empty:'서비스에서 발생한 활동이 여기에 표시됩니다.'},sph:{label:ACTIVITY_SITES.sph.label,host:ACTIVITY_SITES.sph.host,url:ACTIVITY_SITES.sph.url,icon:Activity,title:'SPH 활동 기록',description:'접속과 주요 버튼 클릭을 간단하게 확인합니다.',queryLabel:'검색 적용',empty:'아직 SPH 기록이 없습니다.'}} as const;
const dateFormatter=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const dateTime=(value:string)=>dateFormatter.format(new Date(value));
const number=(value:number|undefined)=>value===undefined?'—':value.toLocaleString('ko-KR');
const confidenceLabels:Record<ActivityConfidence,string>={high:'정확도 높음',medium:'정확도 보통',low:'정확도 낮음'};
const confidenceOf=(event:ActivityEvent):ActivityConfidence|''=>!event.district?'':event.districtConfidence||(event.districtSource==='ip-postal'?'high':event.districtSource==='ip-coordinate'?'low':'medium');
const methodLabel=(event:ActivityEvent)=>{
 switch(event.districtSource){
  case 'verified':return '브라우저 위치 확인';
  case 'ip-postal':return '서울시 우편번호';
  case 'geo-postal':return 'IP DB 우편번호';
  case 'ip-city':return 'IP 도시명';
  case 'geo-city':return 'IP DB 도시명';
  case 'ip-coordinate':return '서울시 대표좌표';
  case 'geo-coordinate':return 'IP DB 대표좌표';
  default:return event.country&&event.country!=='KR'?'해외 IP':event.districtSource==='unavailable'?'구 판별 정보 없음':'이전 기록';
 }
};
const countryNames=new Intl.DisplayNames(['ko'],{type:'region'});
const locationLabel=(event:ActivityEvent)=>event.country&&event.country!=='KR'&&/^[A-Z]{2}$/.test(event.country)?`${countryNames.of(event.country)} · ${event.city||'도시 확인 불가'}`:event.location;
/** One compact line: how many signals agreed, then who the network belongs to. */
const locationSummary=(event:ActivityEvent)=>{
 const parts=(event.districtEvidence||'').split(' · ').filter(Boolean);
 const agreed=parts.filter(part=>part.endsWith(' '+event.district)).length;
 const others=[...new Set(parts.filter(part=>!part.endsWith(' '+event.district)).map(part=>part.split(' ').pop()||'').filter(Boolean))];
 const evidence=event.district?[`근거 ${agreed}/${parts.length}`,others.length?`불일치 ${others.join('·')}`:''].filter(Boolean).join(' · '):methodLabel(event);
 return [evidence,event.isp?`${event.isp} ${event.networkType||''}`.trim():'',event.networkRisk?`${event.networkRisk} IP`:''].filter(Boolean).join(' · ');
};
const locationDetail=(event:ActivityEvent)=>[event.districtEvidence&&'근거: '+event.districtEvidence,event.locationNote].filter(Boolean).join('\n');
export function PrivateActivityConsole({initiallyAuthenticated,initialView,archiveAvailable}:{initiallyAuthenticated:boolean;initialView:ActivityView;archiveAvailable:boolean}){
 const [authenticated,setAuthenticated]=useState(initiallyAuthenticated),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [report,setReport]=useState<ActivityReport|null>(null),[days,setDays]=useState(initialView.days),[search,setSearch]=useState(''),[appliedSearch,setAppliedSearch]=useState(''),[action,setAction]=useState(initialView.action),[newest,setNewest]=useState(initialView.newest),[locationFilter,setLocationFilter]=useState(initialView.location);
 const [site,setSite]=useState<ActivitySite>(initialView.site);
 const [source,setSource]=useState<'database'|'archive'>(initialView.source),[archiveDate,setArchiveDate]=useState(initialView.date);
 const [cursors,setCursors]=useState<(string|null)[]>([null]);
 const cursor=cursors[cursors.length-1];
 const [verifying,setVerifying]=useState(false),[verified,setVerified]=useState('');
 const activeRequest=useRef<AbortController|null>(null);
 const lastRead=useRef(0);
 const retryAfter=useRef(0);
 const [autoRefresh,setAutoRefresh]=useState(true);
 const [refreshState,setRefreshState]=useState<ActivityRefreshState>('live');
 const [sphView,setSphView]=useState<SphView>(initialView.sphView||'sales');
 const showActivity=site!=='sph'||sphView==='sales';
 const expireSession=useCallback(()=>setAuthenticated(false),[]);
 const lastResponse=useRef<{key:string;etag:string;report:ActivityReport}|null>(null);
 const endpoint=(suffix:string)=>window.location.pathname.replace(/\/$/,'')+suffix;
 const load=useCallback(async()=>{
  activeRequest.current?.abort();
  if(source==='archive'&&!archiveAvailable){activeRequest.current=null;setBusy(false);setReport(null);setError('');return}
  const controller=new AbortController();activeRequest.current=controller;
  const timeout=setTimeout(()=>controller.abort(),25000);
  lastRead.current=Date.now();setBusy(true);setError('');
  try{
   const query=activityViewQuery({days,site,source,date:archiveDate,search:'',action,location:locationFilter,newest});if(cursor)query.set('cursor',cursor);
   const requestKey=query.toString()+'|'+appliedSearch;
   const saved=source==='database'&&lastResponse.current?.key===requestKey?lastResponse.current:null;
   const requestHeaders:Record<string,string>=saved?{'If-None-Match':saved.etag}:{};
   if(appliedSearch&&source==='database')requestHeaders['Content-Type']='application/json';
   const response=await fetch(window.location.pathname.replace(/\/$/,'')+'/events?'+query,{cache:'no-store',signal:controller.signal,headers:requestHeaders,...(appliedSearch&&source==='database'?{method:'POST',body:JSON.stringify({search:appliedSearch})}:{})});
   if(activeRequest.current!==controller)return;
   if(response.status===304&&saved){const current={...saved.report,generatedAt:response.headers.get('X-Activity-Checked-At')||saved.report.generatedAt};lastResponse.current={...saved,report:current};retryAfter.current=0;setReport(current);return}
   const data=await response.json();
   if(activeRequest.current!==controller)return;
   if(response.status===401){lastResponse.current=null;setAuthenticated(false);setReport(null);return}
   if(!response.ok){retryAfter.current=Date.now()+(response.status===429?Math.max(5,Number(response.headers.get('Retry-After'))||60):15)*1000;throw new Error(data.error||'기록을 불러오지 못했습니다.')}
   if(data.site!==site||data.days!==days)throw new Error('기록을 다시 불러와주세요.');
   const etag=response.headers.get('ETag');lastResponse.current=source==='database'&&etag?{key:requestKey,etag,report:data}:null;retryAfter.current=0;setReport(data);
  }
  catch(error){if(activeRequest.current===controller)setError(controller.signal.aborted?'응답이 지연되고 있습니다. 새로고침해주세요.':error instanceof Error?error.message:'기록을 불러오지 못했습니다.')}
  finally{clearTimeout(timeout);if(activeRequest.current===controller){activeRequest.current=null;setBusy(false)}}
 },[days,site,source,archiveDate,cursor,action,locationFilter,newest,appliedSearch,archiveAvailable]);
 const resetPage=()=>{activeRequest.current?.abort();activeRequest.current=null;lastResponse.current=null;setCursors([null]);setReport(null)};
 const switchSite=(next:ActivitySite)=>{if(next===site)return;resetPage();setSite(next);setSource('database');setAutoRefresh(true);setSearch('');setAppliedSearch('');setAction('all');setLocationFilter('all')};
 useEffect(()=>{
  const query=activityViewQuery({days,site,source,date:archiveDate,search:'',action,location:locationFilter,newest,sphView});
  window.history.replaceState(window.history.state,'',window.location.pathname+'?'+query);
 },[days,site,source,archiveDate,action,locationFilter,newest,sphView]);
 useEffect(()=>{const restore=()=>{const view=parseActivityView(new URLSearchParams(window.location.search));resetPage();setSite(view.site);setSphView(view.sphView||'sales');setDays(view.days);setSource(view.source);setArchiveDate(view.date);setAction(view.action);setLocationFilter(view.location);setNewest(view.newest);setSearch('');setAppliedSearch('')};window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore)},[]);
 useEffect(()=>{
  if(typeof document.getElementById!=='function')return;
  const tab=document.getElementById('private-tab-'+site),nav=tab?.parentElement;
  if(!tab||!nav)return;
  const selected=tab.getBoundingClientRect(),visible=nav.getBoundingClientRect();
  if(selected.left<visible.left)nav.scrollLeft-=visible.left-selected.left+6;
  else if(selected.right>visible.right)nav.scrollLeft+=selected.right-visible.right+6;
 },[site]);
 useEffect(()=>{
  if(authenticated&&showActivity)void load();
  else if(authenticated)setBusy(false);
  return()=>{activeRequest.current?.abort();activeRequest.current=null};
 },[authenticated,showActivity,load]);
 useEffect(()=>{
  // Keep current records live, without moving an older page while it is being read.
  if(!authenticated||!showActivity||source!=='database'||!autoRefresh||cursor||!newest)return;
  // SPH is a small visit counter: poll at most once per minute, only while this
  // authenticated admin view is active. All other sites keep their existing cadence.
  const refreshGap=site==='sph'?60000:1000;
  const refresh=()=>{if(document.visibilityState==='visible'&&!activeRequest.current&&Date.now()>=retryAfter.current&&Date.now()-lastRead.current>=refreshGap)void load()};
  return watchActivityRefresh(refresh,setRefreshState);
 },[authenticated,showActivity,source,autoRefresh,cursor,newest,load]);
 const login=async(event:React.FormEvent)=>{
  event.preventDefault();if(busy)return;setBusy(true);setError('');
  try{const response=await fetch(endpoint('/access'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const data=await response.json();if(!response.ok)throw new Error(data.error||'로그인하지 못했습니다.');setPassword('');setAuthenticated(true)}
  catch(error){setError(error instanceof Error?error.message:'로그인하지 못했습니다.')}
  finally{setBusy(false)}
 };
 const logout=async()=>{setBusy(true);try{const response=await fetch(endpoint('/access'),{method:'DELETE'});if(!response.ok)throw new Error();lastResponse.current=null;setAuthenticated(false);setReport(null);setError('')}catch{setError('로그아웃하지 못했습니다. 다시 시도해주세요.')}finally{setBusy(false)}};
 const verify=async()=>{
  if(verifying)return;setVerifying(true);setError('');setVerified('');
  try{
   const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:15000,maximumAge:0,enableHighAccuracy:true}));
   const response=await fetch(endpoint('/verify-location'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({latitude:position.coords.latitude,longitude:position.coords.longitude})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'위치를 확인하지 못했습니다.');
   setVerified(data.location||data.district);await load();
  }catch(cause){setError(typeof cause==='object'&&cause!==null&&'code' in cause?'브라우저가 위치 제공을 허용하지 않았습니다. 주소창의 위치 권한을 확인해주세요.':cause instanceof Error?cause.message:'위치를 확인하지 못했습니다.')}
  finally{setVerifying(false)}
 };
 if(!authenticated)return <main className="private-activity private-login"><form className="private-login-card" onSubmit={login}>
  <div className="private-emblem"><ShieldCheck size={24}/></div><span className="private-kicker">PRIVATE ACCESS</span><h1>활동 기록</h1><p>관리자 비밀번호로 접속합니다.</p>
  <label htmlFor="private-password">비밀번호</label><div className="private-password"><KeyRound size={17}/><input id="private-password" type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required maxLength={256} autoFocus/></div>
  {error&&<p className="private-error" role="alert">{error}</p>}<button className="private-primary" disabled={busy||!password}>{busy?<LoaderCircle className="private-spin" size={18}/>:null}접속하기</button><small>관리자 전용 · 아이디 입력 없음</small>
 </form></main>;
 const filtered=source==='archive'?(report?.events||[]).filter(event=>activityMatches(event,{search:appliedSearch,action,location:locationFilter,newest})):report?.events||[];
 const rows=source==='archive'&&!newest?[...filtered].reverse():filtered;
 const matched=rows.filter(event=>event.district).length;
 const siteInfo=SITE_META[site];
 /** The most frequent home-district IP is flagged in both tabs so the owner's own visits stand out. */
 const selfIp=report?.selfIp&&!isActivityRelayAddress(report.selfIp)?report.selfIp:'';
 return <main className="private-activity"><div className="private-wrap">
  <header className="private-header"><div><div className="private-kicker"><span/>PRIVATE WORKSPACE</div><h1>{siteInfo.title}</h1>{site!=='sph'&&<p>{siteInfo.description} <a className="private-site-link" href={siteInfo.url} target="_blank" rel="noreferrer">{siteInfo.host} ↗</a></p>}</div><div className="private-actions">
   {site!=='sph'&&<button className="private-button" onClick={verify} disabled={verifying||busy} title="이 브라우저의 실제 위치로 구를 한 번 확인하면, 이 IP의 기록이 정확해집니다.">{verifying?<LoaderCircle className="private-spin" size={16}/>:<MapPin size={16}/>}내 위치로 구 확인</button>}
   <button className="private-button" onClick={logout} disabled={busy}><LogOut size={16}/>로그아웃</button>
  </div></header>
  <nav className="private-tabs" role="tablist" aria-label="추적할 사이트">{SITE_ORDER.map(key=>{const info=SITE_META[key],Icon=info.icon;return <button key={key} id={'private-tab-'+key} role="tab" aria-selected={site===key} aria-controls="private-panel" className={'private-tab'+(site===key?' private-tab-active':'')} onClick={()=>switchSite(key)}><Icon size={16}/><span>{info.label}</span><small>{info.host}</small></button>})}</nav>
  {site==='sph'?<section id="private-panel" role="tabpanel" aria-labelledby="private-tab-sph">
   <nav className="private-tabs sph-service-tabs" role="tablist" aria-label="SPH 서비스" onKeyDown={event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?'sales':event.key==='End'?'guide':sphView==='sales'?'guide':'sales';
    setSphView(next);document.getElementById('sph-tab-'+next)?.focus();
   }}>
    {(Object.keys(SPH_TABS) as SphView[]).map(key=><button key={key} id={'sph-tab-'+key} type="button" role="tab" aria-selected={sphView===key} aria-controls={'sph-panel-'+key}
     tabIndex={sphView===key?0:-1} className={'private-tab'+(sphView===key?' private-tab-active':'')} onClick={()=>setSphView(key)}>{SPH_TABS[key]}</button>)}
   </nav>
   <section id="sph-panel-sales" role="tabpanel" aria-labelledby="sph-tab-sales" hidden={sphView!=='sales'}>
   {sphView==='sales'&&<SphActivityPanel
    report={report} busy={busy} error={error} days={days} action={action}
    page={cursors.length} canPrevious={cursors.length>1} canNext={!!report?.nextCursor}
    onDays={next=>{resetPage();setDays(next)}}
    onAction={next=>{resetPage();setAction(next)}}
    onRefresh={()=>{if(cursor)resetPage();else void load()}}
    onPrevious={()=>{setCursors(values=>values.slice(0,-1));setReport(null)}}
    onNext={()=>{if(report?.nextCursor){setCursors(values=>[...values,report.nextCursor!]);setReport(null)}}}
   />}
   </section>
   <section id="sph-panel-guide" role="tabpanel" aria-labelledby="sph-tab-guide" hidden={sphView!=='guide'}>
    {sphView==='guide'&&<SphGuidePanel days={days} onDays={next=>{resetPage();setDays(next)}} onSessionExpired={expireSession}/>}
   </section>
  </section>:<>
  {source==='database'&&<div className="private-self-note private-live-status"><label><input type="checkbox" checked={autoRefresh} onChange={event=>setAutoRefresh(event.target.checked)}/>자동 업데이트</label><strong>{!autoRefresh?'자동 업데이트 꺼짐':cursor||!newest?'이전 기록 조회 중 · 자동 업데이트 일시 중지':refreshState==='idle'?'5분 이상 활동 없음 · 자동 업데이트 대기':refreshState==='offline'?'인터넷 연결 대기':'30초마다 새 기록 확인'}</strong><span>{error?'최근 조회 실패 · 표시된 기록은 마지막 성공 기준':busy?'새 기록 확인 중':report?'마지막 확인 '+dateTime(report.generatedAt):'첫 기록 확인 중'} · 한국 시간</span></div>}
  {(site==='portfolio'||site==='law')&&<p className="private-self-note">Portfolio의 Law Map 카드는 프로젝트 소개(/law-project)를 엽니다. 소개 조회·서비스 보기 클릭은 Portfolio에, 실제 법률 서비스 접속은 Law에 기록됩니다. 소개만 조회하면 Law 접속 수는 늘지 않습니다.</p>}
  {verified&&<p className="private-verified" role="status"><MapPin size={15}/>이 브라우저 위치를 {verified}(으)로 확인했습니다. 이 IP의 기록은 정확도 높음으로 표시됩니다.</p>}
  <div className="private-summary">{[{label:'서비스 접속',value:report?.visits,icon:Globe2},{label:siteInfo.queryLabel,value:site==='portfolio'?report?.views:report?.queries,icon:Search},{label:'고유 방문자',value:report?.visitors,icon:Users},{label:'고유 IP',value:report?.uniqueIps,icon:ShieldCheck},{label:'전체 활동',value:report?.total,icon:Activity}].map(({label,value,icon:Icon})=><section key={label}><span>{label}<Icon size={17}/></span><strong>{number(value)}</strong><small>{source==='archive'?'과거 기록 · 이 페이지':days===1?'오늘 전체 · 한국 시간':`최근 ${days}일 전체`}</small></section>)}</div>
  <p className="private-self-note"><strong>관리자 조회 화면</strong><span>상단 수치·지역 통계는 선택 사이트·기간 전체 기준이며, 아래 검색·필터는 기록 목록에 적용됩니다. 탭·기간·종류·위치·정렬은 브라우저 새로고침 후에도 유지됩니다. 검색어와 페이지는 초기화됩니다.</span></p>
  {source==='archive'&&!archiveAvailable&&<p className="private-verified" role="status">과거 암호화 기록은 기존 계정에 그대로 보존되어 있습니다. 현재 관리자에는 연결되지 않았으며 Blob 조회는 실행하지 않습니다.</p>}
  {source==='database'&&report?.recordedFrom&&<p className="private-self-note">신규 DB 수집 기록: {dateTime(report.recordedFrom)} 이후 · 이전 Blob 기록은 별도 보존</p>}
  {!!report?.regions?.length&&<details className="private-region-summary"><summary>지역별 활동 통계 · {report.regions.length}개 지역</summary><ul>{report.regions.map(region=><li key={region.country+'|'+region.district}>{region.country&&/^[A-Z]{2}$/.test(region.country)?countryNames.of(region.country):'국가 미확인'} · {region.district||'구 정보 없음'} <strong>{number(region.total)}건</strong></li>)}</ul></details>}
  <p className="private-self-note"><span className="private-self-tag">내 IP</span><strong>{OWNER_IP}</strong><span>직접 지정한 본인 IP입니다. 활동 기록에서 같은 IP에 표시합니다.</span></p>
  <p className="private-self-note"><span className="private-self-tag">내 PC</span><strong>{PC_IP}</strong><span>등록한 PC 접속 IP입니다. 네 탭의 같은 IP에 표시합니다.{report?.viewerIp===PC_IP?' 현재 관리자 접속 IP와 일치합니다.':''}</span></p>
  {selfIp&&selfIp!==PC_IP&&selfIp!==MOBILE_IP&&<p className="private-self-note"><span className="private-self-tag">내 접속</span><strong>{selfIp}</strong><span>광진구에서 가장 자주 기록된 IP입니다. Portfolio·Scout·MapForYou·Law 네 탭 모두 같은 IP에 표시합니다.</span></p>}
  <p className="private-self-note"><span className="private-self-tag">내 핸드폰</span><strong>{MOBILE_IP}</strong><span>직접 확인한 핸드폰 IP입니다. 네 탭의 같은 IP에 별도 표시합니다.</span></p>
  <section className="private-records" id="private-panel" role="tabpanel" aria-labelledby={'private-tab-'+site}><div className="private-toolbar"><form className="private-search" onSubmit={event=>{event.preventDefault();if(cursor||appliedSearch!==search.trim()){resetPage();setAppliedSearch(search.trim())}else void load()}}><Search size={17}/><input aria-label="활동 기록 검색" placeholder="IP, 지역, 페이지, 질문 내용 검색" value={search} maxLength={200} onChange={event=>setSearch(event.target.value)}/><button className="private-button" type="submit" disabled={busy}>검색 적용</button>{appliedSearch&&<button type="button" className="private-button" onClick={()=>{resetPage();setSearch('');setAppliedSearch('')}}>검색 해제</button>}</form><div className="private-filters"><select aria-label="기록 저장소" value={source} onChange={event=>{resetPage();setSource(event.target.value as 'database'|'archive');setDays(1)}}><option value="database">신규 기록</option><option value="archive">과거 암호화 기록</option></select>{source==='archive'&&<input aria-label="과거 기록 날짜" type="date" value={archiveDate} onChange={event=>{resetPage();setArchiveDate(event.target.value)}}/>}<select aria-label="조회 기간" value={days} disabled={source==='archive'} onChange={event=>{resetPage();setDays(Number(event.target.value))}}><option value={1}>오늘</option><option value={7}>최근 7일</option><option value={30}>최근 30일</option></select><select aria-label="활동 종류" value={action} onChange={event=>{resetPage();setAction(event.target.value)}}><option value="all">전체 활동</option>{Object.entries(ACTIVITY_LABELS).map(([key,label])=><option key={key} value={key}>{site==='portfolio'&&key==='location'?portfolioDwellLabel:label}</option>)}</select><select aria-label="구 판별 정확도" value={locationFilter} onChange={event=>{resetPage();setLocationFilter(event.target.value)}}><option value="all">전체 위치</option><option value="district">구 판별됨</option><option value="high">정확도 높음</option><option value="medium">정확도 보통</option><option value="low">정확도 낮음</option><option value="missing">구 정보 없음</option></select><button className="private-button" onClick={()=>{if(cursor){resetPage()}else void load()}} disabled={busy||source==='archive'&&!archiveAvailable}><RefreshCw size={16} className={busy?'private-spin':''}/>조회 새로고침</button></div></div>
   {error&&<p className="private-error" role="alert">{error}</p>}
   <div className="private-table-scroll"><table><thead><tr><th><button onClick={()=>{resetPage();setNewest(value=>!value)}} aria-label="시간 순서 바꾸기">접속·활동 시각 {newest?<ArrowDown size={13}/>:<ArrowUp size={13}/>}</button></th><th>IP 주소</th><th>추정 지역 (시·구)</th><th>활동</th><th>내용</th></tr></thead><tbody>
    {rows.map(event=>{
     const anonymous=isActivityRelayAddress(event.ip);
     const registeredIp=site==='portfolio'&&anonymous?event.registeredIp:'';
     const visibleIp=anonymous?registeredIp:event.ip;
     const deviceLabel=activityDeviceLabel(visibleIp||'')||(
      site==='portfolio'&&visibleIp&&visibleIp===report?.viewerIp?'내 IP':'');
     const level=anonymous?'':confidenceOf(event);
     const content=activityRowContent(event,site);
     return <tr key={event.id}>
      <td className="private-time"><Clock3 size={13}/><time dateTime={event.at}>{dateTime(event.at)}</time></td>
      <td className="private-ip-cell">{anonymous?registeredIp?<><span className="private-ip">{registeredIp}</span>{deviceLabel&&<span className="private-self-tag">{deviceLabel}</span>}</>:'익명':<><button className="private-ip" onClick={()=>{if(cursor||appliedSearch!==event.ip){resetPage();setSearch(event.ip);setAppliedSearch(event.ip)}else void load()}}>{event.ip}</button>{deviceLabel&&<span className="private-self-tag" title={deviceLabel==='내 IP'?'현재 접속 IP 또는 등록된 본인 IP':event.ip===PC_IP?'등록한 PC 접속 IP':'직접 확인한 핸드폰 IP'}>{deviceLabel}</span>}{!deviceLabel&&event.ip===selfIp&&<span className="private-self-tag" title="광진구에서 가장 자주 기록된 IP입니다. 본인 접속으로 추정합니다.">내 접속</span>}{event.ipVersion&&<small className="private-ip-version">{event.ipVersion}</small>}</>}</td>
      <td className="private-location-cell">
       <div className="private-location-line"><strong className="private-location">{locationLabel(event)}</strong>{level&&<span className={'private-confidence private-confidence-'+level}>{confidenceLabels[level]}</span>}</div>
       {!anonymous&&<small className={'private-summary-line'+(event.locationNote?' private-summary-warn':'')} title={locationDetail(event)}>{locationSummary(event)}</small>}
      </td>
      <td><span className={'private-tag private-tag-'+event.action}>{content.label}</span></td>
      <td className="private-detail">
       {event.page&&<small className="private-event-page">페이지: {event.page}</small>}
       {content.text?content.formatted?content.text:<details><summary>{content.text.slice(0,80)}{content.text.length>80?'…':''}</summary><p>{content.text}</p></details>:<span className="private-muted">—</span>}
      </td>
     </tr>;
    })}
   </tbody></table>{!rows.length&&<div className="private-empty"><Activity size={26}/><strong>{busy?'기록을 불러오고 있습니다.':error?'기록 조회에 실패했습니다.':source==='archive'&&!archiveAvailable?'과거 기록은 별도 보존 중입니다.':report?.searchLimited?'이 구간에는 일치하는 기록이 없습니다.':report?.total?'조회 조건에 맞는 기록이 없습니다.':'선택 기간에 기록된 활동이 없습니다.'}</strong><span>{busy?'잠시만 기다려주세요.':report?.nextCursor?'다음 페이지에서 이어서 확인할 수 있습니다.':siteInfo.empty}</span></div>}</div>
   {report?.searchLimited&&<p className="private-self-note" role="status">암호화 기록을 한 번에 최대 200건 확인했습니다. 검색이 끝난 것이 아닙니다. 다음 페이지를 눌러 나머지 기록에서 계속 검색하세요.</p>}<div className="private-actions"><button className="private-button" disabled={busy||cursors.length===1} onClick={()=>{setCursors(value=>value.slice(0,-1));setReport(null)}}>이전 페이지</button><span>{cursors.length} 페이지</span><button className="private-button" disabled={busy||!report?.nextCursor} onClick={()=>{if(report?.nextCursor){setCursors(value=>[...value,report.nextCursor!]);setReport(null)}}}>다음 페이지</button></div>{source==='archive'&&<p className="private-self-note">과거 원본은 보존됩니다. 날짜별로 직접 페이지를 넘겨 조회하며, 과거 통계는 현재 페이지 기준입니다. 신규 기록 통계는 선택 기간 전체 기준입니다.</p>}<footer className="private-table-footer"><span>{number(rows.length)}건 표시 · 구 판별 {number(matched)}건{report?.limited?' · 다음 페이지 있음':''}</span><span>{report?'업데이트 '+dateTime(report.generatedAt):error?'조회 실패':source==='archive'&&!archiveAvailable?'과거 원본 미연결':'기록 불러오는 중'} · 한국 시간</span></footer>
  </section><p className="private-footnote">구는 ① 브라우저 위치 확인 ② 서울시 우편번호 ③ IP 데이터베이스의 도시명·우편번호·좌표 순서로 판단합니다. Vercel이 주는 한국 우편번호는 서울시 중심 기본값인 경우가 많아, IP 데이터베이스가 다른 구를 가리키면 그쪽을 채택합니다. 회선 상세는 줄에 마우스를 올리면 전체 근거가 보입니다. IP만으로는 VPN·모바일 회선에서 실제 위치와 다를 수 있으니, 정확한 구는 “내 위치로 구 확인”을 한 번 눌러 확정하세요. 광진구에서 가장 자주 기록된 IP는 본인 접속으로 추정해 ‘내 접속’으로 표시합니다.</p>
  </>}
 </div></main>;
}
