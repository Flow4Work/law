import {randomUUID} from 'node:crypto';
import {ACTIVITY_LABELS,type ActivityAction,type ActivitySite} from './activity-types';
import {activityLocation,requestAddress} from './activity-location';
import {appendActivity,readIpLocation,readVerifiedDistrict,saveIpLocation} from './activity-store';
import {activityDatabaseConfigured,prepareDatabaseActivity} from './activity-db';
/** One shared pipeline for every tracked site, so location and privacy rules never diverge. */
const recent=new Map<string,{start:number;count:number}>();
export async function ingestActivity(request:Request,site:ActivitySite,registeredIp=''){
 if(!process.env.LEGAL_ADMIN_PATH||!process.env.LEGAL_CONNECTION_SECRET)return new Response(null,{status:503});
 if(Number(request.headers.get('content-length'))>2000)return new Response(null,{status:413});
 let body;try{const text=await request.text();if(text.length>2000)return new Response(null,{status:413});body=JSON.parse(text)}catch{return new Response(null,{status:400})}
 if(!body||typeof body.action!=='string'||!Object.hasOwn(ACTIVITY_LABELS,body.action))return new Response(null,{status:400});
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 if(body.id!==undefined&&(typeof body.id!=='string'||!uuid.test(body.id)))return new Response(null,{status:400});
 if(body.visitorId!==undefined&&(typeof body.visitorId!=='string'||!uuid.test(body.visitorId)))return new Response(null,{status:400});
 // Timestamp receipt before database/geolocation waits, rather than their completion.
 const receivedAt=new Date().toISOString();
 const eventId=body.id||randomUUID();
 const {ip,ipVersion}=requestAddress(request.headers);
 const locationIp=registeredIp||ip;
 const now=Date.now();
 const limit=recent.get(ip);if(limit&&now-limit.start<60000){if(limit.count>=60)return new Response(null,{status:429});limit.count++}else recent.set(ip,{start:now,count:1});
 while(recent.size>1000)recent.delete(recent.keys().next().value!);
 try{
 const prepared=activityDatabaseConfigured()?await prepareDatabaseActivity(ip,eventId,locationIp):null;
 if(prepared&&!prepared.allowed)return new Response(null,{status:429,headers:{'Retry-After':'60'}});
 if(prepared?.recorded)return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 const verified=prepared?prepared.verified:await readVerifiedDistrict(locationIp);
 const remembered=verified?null:prepared?prepared.location:await readIpLocation(locationIp)||(
  registeredIp?await readIpLocation(ip):null);
 const locationHeaders=registeredIp&&!verified&&!remembered?new Headers(request.headers):request.headers;
 if(registeredIp&&!verified&&!remembered)locationHeaders.set('x-vercel-forwarded-for',registeredIp);
 const location={...await activityLocation(locationHeaders,verified,remembered||undefined),ip,ipVersion};
 const event={id:eventId,visitorId:body.visitorId,page:typeof body.page==='string'&&body.page.startsWith('/')?body.page.split(/[?#]/)[0].slice(0,200):'/',at:receivedAt,...location,site,action:body.action as ActivityAction,detail:typeof body.detail==='string'?body.detail.trim().slice(0,400):''};
 try{await appendActivity(event)}catch{console.warn('[private-activity] Storage write failed');return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
 if(!verified&&!remembered&&(location.district||location.isp)){
  try{await saveIpLocation(ip,location)}catch{/* a failed cache write must never lose the record */}
 }
 return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 }catch{console.warn('[private-activity] Activity database unavailable');return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
}
