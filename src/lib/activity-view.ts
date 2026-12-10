import {ACTIVITY_LABELS,isActivitySite,type ActivityEvent,type ActivitySite} from './activity-types';

export type ActivityFilters={search:string;action:string;location:string;newest:boolean};
export type SphView='sales'|'guide';
export type ActivityView=ActivityFilters&{site:ActivitySite;days:number;source:'database'|'archive';date:string;sphView?:SphView};
export const defaultActivityFilters:ActivityFilters={search:'',action:'all',location:'all',newest:true};
export const PC_IP='175.193.2.26',MOBILE_IP='211.234.207.181',OWNER_IP='14.40.72.231';
export const activityDeviceLabel=(ip:string)=>ip===OWNER_IP?'내 IP':ip===PC_IP?'내 PC':ip===MOBILE_IP?'내 핸드폰':'';
const relayAddress=/^fd00:(?:[a-f0-9]{4}:){6}[a-f0-9]{4}$/i;
export const isActivityRelayAddress=(ip:string)=>relayAddress.test(ip);
export const portfolioDwellLabel='체류 시간';
const deviceNames=new Map([['Desktop','PC'],['Mobile','모바일'],['Tablet','태블릿']]);

export function activityRowContent(event:Pick<ActivityEvent,'action'|'detail'>,site:ActivitySite){
 const fallback={label:ACTIVITY_LABELS[event.action],text:event.detail,formatted:false};
 if(site!=='portfolio'||!['visit','location'].includes(event.action)||!event.detail.startsWith('{'))return fallback;
 try{
  const data=JSON.parse(event.detail);
  if(event.action==='location'&&data?.type==='dwell'&&Number.isInteger(data.seconds)&&data.seconds>=1&&data.seconds<=1800){
   const minutes=Math.floor(data.seconds/60),seconds=data.seconds%60;
   const text=[minutes&&minutes+'분',seconds&&seconds+'초'].filter(Boolean).join(' ');
   return {label:portfolioDwellLabel,text,formatted:true};
  }
  if(event.action==='visit'&&data?.type==='visit'){
   const platform=[data.os,data.browser].filter(value=>typeof value==='string'&&value&&value!=='Other');
   const device=deviceNames.get(data.device);
   const referrer=typeof data.referrer==='string'&&data.referrer?'유입 '+data.referrer:'';
   const text=[[...platform,device].filter(Boolean).join(' · '),referrer].filter(Boolean).join(' / ');
   return {label:fallback.label,text,formatted:true};
  }
 }catch{}
 return fallback;
}
export function parseActivityView(query:URLSearchParams):ActivityView{
 const site=query.get('site'),days=Number(query.get('days')||1),action=query.get('action')||'all',location=query.get('location')||'all';
 const date=query.get('date')||new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 return {...defaultActivityFilters,site:isActivitySite(site)?site:'law',days:[1,7,30].includes(days)?days:1,
  ...(site==='sph'?{sphView:query.get('sphView')==='guide'?'guide':'sales'}:{}),
  source:site==='sph'?'database':query.get('source')==='archive'?'archive':'database',date:/^20\d{2}-\d{2}-\d{2}$/.test(date)?date:new Date(Date.now()+9*3600000).toISOString().slice(0,10),
  action:action==='all'||Object.hasOwn(ACTIVITY_LABELS,action)?action:'all',location:['all','district','missing','high','medium','low'].includes(location)?location:'all',newest:query.get('order')!=='oldest'};
}
/** Only non-sensitive view settings belong in the URL. Search text stays in memory. */
export function activityViewQuery(view:ActivityView){
 return new URLSearchParams({site:view.site,days:String(view.days),source:view.source,...(view.source==='archive'?{date:view.date}:{}),action:view.action,location:view.location,order:view.newest?'newest':'oldest',
  ...(view.site==='sph'&&view.sphView==='guide'?{sphView:view.sphView}:{})});
}
export function activityMatches(event:ActivityEvent,filters:ActivityFilters){
 const level=!event.district?'':event.districtConfidence||(event.districtSource==='ip-postal'?'high':event.districtSource==='ip-coordinate'?'low':'medium');
 if(filters.action!=='all'&&event.action!==filters.action)return false;
 if(filters.location==='district'&&!event.district||filters.location==='missing'&&event.district||['high','medium','low'].includes(filters.location)&&level!==filters.location)return false;
 const country=event.country&&/^[A-Z]{2}$/.test(event.country)?new Intl.DisplayNames(['ko'],{type:'region'}).of(event.country):'';
 const content=activityRowContent(event,event.site||'law');
 const ip=isActivityRelayAddress(event.ip)?'익명':event.ip;
 const text=[ip,activityDeviceLabel(ip),event.ipVersion,event.page,event.location,event.city,event.district,country,event.isp,event.districtEvidence,event.detail,content.text,content.label].join(' ').toLowerCase();
 return text.includes(filters.search.trim().toLowerCase());
}
