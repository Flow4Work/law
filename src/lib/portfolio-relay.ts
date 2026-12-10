import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {isActivityRelayAddress,MOBILE_IP,OWNER_IP,PC_IP} from './activity-view';
const GEO_HEADERS=['x-vercel-forwarded-for','x-vercel-ip-country','x-vercel-ip-country-region','x-vercel-ip-city','x-vercel-ip-postal-code','x-vercel-ip-latitude','x-vercel-ip-longitude'];
const registeredAddresses=[OWNER_IP,PC_IP,MOBILE_IP];

/** Match older pseudonyms against registered addresses or the authenticated viewer's own address. */
export function registeredPortfolioIp(relayIp:string,receivedAt:number,viewerIp=''){
 const secret=process.env.LEGAL_PORTFOLIO_RELAY_SECRET;
 if(!secret||secret.length<32||!Number.isFinite(receivedAt)||!isActivityRelayAddress(relayIp))return '';
 const day=(at:number)=>new Date(at).toISOString().slice(0,10);
 // A signed request can reach the collector on the other side of midnight UTC.
 const dates=new Set([day(receivedAt),day(receivedAt-60_000)]);
 const token=relayIp.slice(5).replaceAll(':','').toLowerCase();
 const candidates=isIP(viewerIp)&&!registeredAddresses.includes(viewerIp)?[...registeredAddresses,viewerIp]:registeredAddresses;
 for(const date of dates){
  for(const address of candidates){
   for(const value of [address,'::ffff:'+address]){
    const candidate=createHmac('sha256',secret).update('portfolio-network\n'+date+'\n'+value).digest('hex').slice(0,28);
    if(candidate===token)return address;
   }
  }
 }
 return '';
}
/** Signed first-party relay; never trust a public caller's forwarded visitor IP. */
export async function decodePortfolioRelay(request:Request):Promise<Request|null>{
 const secret=process.env.LEGAL_PORTFOLIO_RELAY_SECRET,time=request.headers.get('x-law-relay-time')||'',signature=request.headers.get('x-law-relay-signature')||'';
 if(!secret||secret.length<32||!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>60000||!/^[a-f0-9]{64}$/.test(signature))return null;
 const raw=await request.text();if(raw.length>4000)return null;
 const expected=createHmac('sha256',secret).update(time+'\n'+raw).digest();
 const supplied=Buffer.from(signature,'hex');if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return null;
 try{
  const {event,visitor}=JSON.parse(raw);if(!visitor||typeof visitor['x-vercel-forwarded-for']!=='string')return null;
  const headers=new Headers({'content-type':'application/json'});
  for(const key of GEO_HEADERS){const value=visitor[key];if(typeof value==='string'&&value.length<=200)headers.set(key,value)}
  return new Request(request.url,{method:'POST',headers,body:JSON.stringify(event)});
 }catch{return null}
}
