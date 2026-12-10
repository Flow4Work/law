export const ACTIVITY_LABELS={visit:'서비스 접속',query:'질문 입력',answer:'확인 질문 응답',new_case:'새 대화',example:'예시 선택',view_step:'상세 보기',click:'버튼 클릭',model:'모델 선택',settings:'설정 열기',sources:'공식 자료 보기',map_update:'지도 업데이트',map_start:'절차 펼치기',location:'위치 확인'} as const;
export type ActivityAction=keyof typeof ACTIVITY_LABELS;
export const GUIDE_ACTIVITY_LABELS={visit:'방문',service:'서비스 선택',example:'예시 선택',query:'질문 전송',click:'버튼 클릭'} as const;
export type GuideAction=keyof typeof GUIDE_ACTIVITY_LABELS;
export type GuideActivityDay={date:string}&Record<GuideAction,number>;
export type GuideActivityRecord={id:string;at:string;ip:string;ipVersion?:string;visitorId?:string;anonymous?:true;action:GuideAction;detail:string;page:string;country:string;city:string};
export type ActivityDistrictSource='verified'|'ip-city'|'ip-postal'|'ip-coordinate'|'geo-city'|'geo-postal'|'geo-coordinate'|'unavailable';
export type ActivityConfidence='high'|'medium'|'low';
/** Which tracked site produced a record. Records saved before multi-site tracking are Law. */
export const ACTIVITY_SITES={law:{label:'Law',host:'law-lake-theta.vercel.app',url:'https://law-lake-theta.vercel.app/'},portfolio:{label:'Portfolio',host:'leopark-portfolio.vercel.app',url:'https://leopark-portfolio.vercel.app/'},mapforyou:{label:'MapForYou',host:'mapforyou.vercel.app',url:'https://mapforyou.vercel.app/'},scout:{label:'Scout',host:'influencer-scout-ten.vercel.app',url:'https://influencer-scout-ten.vercel.app/'},sph:{label:'SPH',host:'sph-opportunity-agent.vercel.app',url:'https://sph-opportunity-agent.vercel.app/'}} as const;
export type ActivitySite=keyof typeof ACTIVITY_SITES;
export const isActivitySite=(value:unknown):value is ActivitySite=>value==='law'||value==='portfolio'||value==='mapforyou'||value==='scout'||value==='sph';
export type ActivityEvent={id:string;at:string;visitorId?:string;anonymous?:true;page?:string;ip:string;ipVersion?:string;country:string;city:string;district:string;location:string;districtSource?:ActivityDistrictSource;districtConfidence?:ActivityConfidence;districtEvidence?:string;locationNote?:string;isp?:string;asn?:string;networkType?:string;networkRisk?:string;site?:ActivitySite;action:ActivityAction;detail:string};
/** Everything one IP resolves to, without the per-request address fields. */
export type ActivityLocationSnapshot={country:string;city:string;district:string;location:string;districtSource:ActivityDistrictSource;districtConfidence:ActivityConfidence;districtEvidence:string;locationNote:string;isp:string;asn:string;networkType:string;networkRisk:string};
export type ActivityReport={events:(ActivityEvent&{registeredIp?:string})[];total:number;visits:number;queries:number;clicks?:number;views:number;uniqueIps:number;visitors?:number;regions?:{country:string;district:string;total:number}[];days:number;site:ActivitySite;selfIp?:string;viewerIp?:string;generatedAt:string;limited:boolean;source?:'database'|'archive';statisticsScope?:'period'|'page';nextCursor?:string|null;scanned?:number;searchLimited?:boolean;recordedFrom?:string};
