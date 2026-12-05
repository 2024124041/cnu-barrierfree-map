import { buildings, campusXY, type Facility } from './campus-buildings';
export type Mode = 'a' | 'b' | 'c';
export type Language = 'ko' | 'en';
export type Point = [number, number];
export type Place = { name:string; en:string; xy:Point; code?:string; outside?:boolean; facilities?:Facility[]; aliases?:string; shopId?:number };
export const defaultFrom='W3', defaultTo='N1';
const landmarks:Record<string, Place> = {
  gate:{name:'충남대학교 정문',en:'CNU Main Gate',xy:campusXY(934,907),aliases:'정문'},
  west:{name:'서문',en:'West Gate',xy:campusXY(320,508)},
  east:{name:'동문',en:'East Gate',xy:campusXY(1476,557)},
  town:{name:'궁동 상권',en:'Gung-dong Shopping District',xy:[32,409],outside:true},
  station:{name:'유성온천역',en:'Yuseong Spa Station',xy:[32,205],outside:true},
};

export type Surface = 'stepFree' | 'tactileSample' | 'gentle' | 'steep' | 'unknown';
type Edge = { from: string; to: string; meters: number; surface: Surface };
const edge = (from:string,to:string,meters:number,surface:Surface):Edge => ({from,to,meters,surface});
const walkPixels:Record<string,Point> = { low:[934,799], main:[934,640], middle:[934,574], square:[934,510], libs:[1049,485], n2road:[1150,451], east1:[1241,455], east2:[1310,490], east3:[1470,460], westMid:[700,575], west1:[393,587], west2:[356,652], west3:[310,690], centerW:[753,489], westN:[578,498], north1:[896,319], north2:[996,407], north3:[1021,447], northwest:[673,359], northSlope:[721,271], upper1:[757,194], upper2:[785,168], dormRoad:[956,215], westLow:[619,702], herb:[615,765], engineering:[1000,729], eastLow:[1180,632], eastWelfare:[1122,639], side:[1001,795] };
const walking = Object.fromEntries(Object.entries(walkPixels).map(([k,[x,y]])=>[k,campusXY(x,y)]));
const street = { marketA:[144,383],marketB:[340,370],marketC:[558,374],marketD:[760,390],marketE:[144,270],marketF:[340,270],marketG:[558,270],marketH:[760,270] } satisfies Record<string,Point>;
export const townNodes = new Set(['town','station',...Object.keys(street)]);
export type RouteResult = { nodes:string[]; edges:Edge[]; meters:number; minutes:number; steep:boolean; unknown:boolean; tactileCount:number };
export function findRoute(from:string, to:string, mode:Mode, avoidSteep = false):RouteResult | null {
  if(!places[from]||!places[to]||from===to)return null;
  return calculateRoute(from,to,mode,avoidSteep,false) ?? (mode==='a'?calculateRoute(from,to,mode,avoidSteep,true):null);
}
function calculateRoute(from:string, to:string, mode:Mode, avoidSteep:boolean, allowUnknown:boolean):RouteResult|null {
  const costs = new Map<string,number>([[from,0]]);
  const arrived = new Map<string, { node:string; e:Edge }>();
  const seen = new Set<string>();
  while (true) {
    const next = [...costs].filter(([id])=>!seen.has(id)).sort((a,b)=>a[1]-b[1])[0];
    if (!next) return null;
    const [id,cost] = next;
    if (id === to) {
      const edges:Edge[] = [], nodes = [to];
      let prev = arrived.get(id);
      while (prev) { edges.unshift(prev.e); nodes.unshift(prev.node); prev = arrived.get(prev.node); }
      const meters = edges.reduce((sum,e)=>sum+e.meters,0);
      return {nodes, edges, meters, minutes:Math.ceil(meters / (mode==='a'?52:70)), steep:edges.some(e=>e.surface==='steep'), unknown:edges.some(e=>e.surface==='unknown'), tactileCount:edges.filter(e=>e.surface==='tactileSample').length};
    }
    seen.add(id);
    for (const e of adjacency.get(id) ?? []) {
      if ((e.surface==='steep' && (mode==='a' || avoidSteep)) || (mode==='a' && !allowUnknown && e.surface==='unknown')) continue;
      const node = e.from===id ? e.to : e.to===id ? e.from : null;
      if (!node || seen.has(node)) continue;
      const factor = mode==='b' ? (e.surface==='tactileSample'?0.55:e.surface==='steep'?3:e.surface==='unknown'?2:1.45) : mode==='a'&&e.surface==='unknown'?3:1;
      const price = cost + e.meters * factor;
      if (price < (costs.get(node) ?? Infinity)) { costs.set(node,price); arrived.set(node,{node:id,e}); }
    }
  }
}

export type Shop = { id:number; name:string; en:string; category:string; xy:Point; mapNumbers:{id:number;xy:Point}[]; ramp?:boolean; braille?:boolean; groundFloor?:boolean; menu?:string; price?:string; opens?:string; closes?:string; phone?:string };
const rampEntries: [string,string,number,number][] = [
  ['한솥도시락','식당',828,592],['Meal plan B','식당',291,759],['학생회관','식당',852,594],['크린토피아','세탁소',1001,825],['카페니치','카페',1145,768],['내가찜한닭','식당',556,679],['대복삼겹','식당',608,883],['라드커피','카페',400,648],['미니스톱','편의점',940,466],['봉추찜닭','식당',644,592],['사랑담은','식당',1297,758],['시장정육점','정육점',901,772],['싸다 돼지마을','식당',640,687],['안녕, 닭','식당',688,771],['엉터리생고기','식당',482,885],['오늘은 파스타','식당',445,650],['왔어커피','카페',351,560],['유가네닭갈비','식당',521,901],['으뜸 안경','안경점',447,556],['전통순대국밥','식당',1195,880],
];
const brailleEntries: [string,string,number,number][] = [
  ['SOSIN','카페',928,771],['파삼672','식당',404,703],['카페마을','카페',619,638],['카페니치','카페',1154,786],['카이로스','카페',377,648],['충만치킨','식당',798,709],['청춘우동 돈까스','식당',557,612],['청년다방','카페',582,522],['윤일중 커피','카페',299,519],['왔어커피','카페',340,542],['와플대학','카페',621,560],['오늘은 파스타','식당',424,650],['에그드랍','토스트',621,540],['안녕, 닭','식당',675,755],['아삼삼','식당',520,673],['신가네 매운 떡볶이','식당',269,747],['별리달리','식당',559,559],['메가커피','카페',472,555],['누오보 나폴리','식당',968,711],['내가찜한닭','식당',549,660],
];
export const shops:Shop[] = [];
const shopNames = ['Hansot Dosirak','Meal Plan B','Student Hall','Cleantopia','Café Nichi','Naega Jjimhann Dak','Daebok Samgyeop','Rad Coffee','Ministop','Bongchu Jjimdak','Sarang Dameun','Sijang Butcher Shop','Ssada Dwaeji Maeul','Hello, Chicken','Eongteori Saenggogi','Oneureun Pasta','Wasseo Coffee','Yoogane Dakgalbi','Eutteum Optical','Traditional Sundae Gukbap','SOSIN','Pasam 672','Café Maeul','Café Nichi','Kairos','Choongman Chicken','Cheongchun Udon & Pork Cutlet','Cheongnyeon Dabang','Yun Il-jung Coffee','Wasseo Coffee','Waffle University','Oneureun Pasta','Eggdrop','Hello, Chicken','Asamsam','Singane Spicy Tteokbokki','Byeollidalli','Mega Coffee','Nuovo Napoli','Naega Jjimhann Dak'];
const shopXY = (x:number,y:number):Point=>[(x-245)*920/1110,(y-160)*540/825];
for (const [i,[name,category,x,y]] of [...rampEntries,...brailleEntries].entries()) {
  const found = shops.find(s=>s.name===name);
  const xy=shopXY(x,y), pin={id:i+1,xy};
  if (found) { found.braille = true; found.mapNumbers.push(pin); continue; }
  shops.push({ id:i+1, name, en:shopNames[i], category, xy, mapNumbers:[pin], ramp:i<20 || undefined, braille:i>=20 || undefined });
}

export const places:Record<string, Place> = {
  ...landmarks,
  ...Object.fromEntries(buildings.map(b=>[b.code,b])),
  ...Object.fromEntries(shops.map(s=>[`shop-${s.id}`,{name:s.name,en:s.en,xy:s.xy,shopId:s.id,outside:true,aliases:s.mapNumbers.map(p=>`#${p.id}`).join(' ')}])),
};
for (const shop of shops) townNodes.add(`shop-${shop.id}`);
export const points:Record<string,Point> = {...walking,...street,...Object.fromEntries(Object.entries(places).map(([id,p])=>[id,p.xy]))};
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const meters=(a:string,b:string)=>Math.max(15,Math.round(distance(points[a],points[b])*1.85/5)*5);
const chain = (ids:string[],surface:Surface)=>ids.slice(1).map((id,i)=>edge(ids[i],id,meters(ids[i],id),surface));
export const steepSegments = [['libs','n2road','east1','east2','east3'],['north3','n2road'],['west2','west3'],['northwest','northSlope','upper1','upper2']];
const graph:Edge[] = [
  ...chain(['gate','low','main'],'stepFree'),...chain(['main','middle','westMid'],'tactileSample'),...chain(['westMid','west1','west2'],'stepFree'),...chain(['west1','west'],'unknown'),
  ...chain(['middle','square','libs'],'gentle'),...chain(['square','centerW','westN','west'],'gentle'),...chain(['centerW','northwest'],'gentle'),
  ...chain(['centerW','north1','dormRoad'],'gentle'),...chain(['north1','north2','north3','libs'],'stepFree'),
  ...chain(['middle','eastWelfare','eastLow','east3','east'],'stepFree'),...chain(['main','eastWelfare'],'stepFree'),...chain(['main','engineering','side','low'],'stepFree'),
  ...chain(['westMid','westLow'],'stepFree'),...chain(['westLow','herb'],'unknown'),
  ...steepSegments.flatMap(ids=>chain(ids,'steep')),...chain(['northwest','north1'],'unknown'),...chain(['north1','upper1'],'unknown'),...chain(['upper1','upper2'],'unknown'),...chain(['west2','west3'],'unknown'),
  edge('square','N1',75,'gentle'),edge('westLow','W8-1',40,'stepFree'),edge('westMid','W3',60,'stepFree'),edge('west1','W7',30,'stepFree'),
  edge('east','town',355,'unknown'),edge('gate','town',570,'unknown'),edge('gate','station',920,'unknown'),
  ...chain(['town','marketA','marketB','marketC','marketD'],'unknown'),...chain(['marketA','marketE','marketF','marketG','marketH','marketD'],'unknown'),...chain(['marketB','marketF'],'unknown'),...chain(['marketC','marketG'],'unknown'),
];
function closest(xy:Point,keys:string[]){return keys.reduce((a,b)=>distance(xy,points[a])<=distance(xy,points[b])?a:b);}
for (const b of buildings) {
  if (['N1','W8-1','W3','W7'].includes(b.code))continue;
  const nearest=closest(b.xy,Object.keys(walking));
  graph.push(edge(b.code,nearest,meters(b.code,nearest),'unknown'));
  if (nearest==='n2road'||nearest==='east1'||nearest==='east2'||nearest==='northSlope') {
    // Reference-only links from the unverified side of a steep section so mode A can show a separately labelled connection.
    const alternate=closest(b.xy,['libs','eastLow','east3','northwest','north1','upper1']);
    graph.push(edge(b.code,alternate,meters(b.code,alternate)+90,'unknown'));
  }
}
for (const shop of shops) {
  const id=`shop-${shop.id}`, nearest=closest(shop.xy,Object.keys(street));
  graph.push(edge(nearest,id,meters(nearest,id),'unknown'));
}
const adjacency=new Map<string,Edge[]>();
for (const e of graph) for (const id of [e.from,e.to]) (adjacency.get(id)??(adjacency.set(id,[]),adjacency.get(id)!)).push(e);

export const placeName=(p:Place|Shop,lang:Language)=>lang==='en'?p.en:p.name;
export const normalize=(s:string)=>s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]/gu,'');
const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const hangulInitials=(s:string)=>Array.from(s,c=>{const n=c.charCodeAt(0)-0xac00;return n>=0&&n<=11171?initials[Math.floor(n/588)]:c;}).join('');
const searchIndex=Object.entries(places).filter(([id])=>id!=='town'&&id!=='station').map(([id,p])=>({id,text:[p.name,p.en,p.code??'',p.aliases??''].map(normalize),initials:normalize(hangulInitials(p.name))}));
export function searchPlaces(query:string,scope:'all'|'campus'|'shops'='all'):string[]{
  const q=normalize(query);
  const ranked=searchIndex.flatMap(entry=>{
    if(scope==='campus'&&!places[entry.id].code||scope==='shops'&&!places[entry.id].shopId)return [];
    if(!q)return [{id:entry.id,rank:0}];
    const rank=entry.text.some(s=>s===q)?0:entry.text.some(s=>s.startsWith(q))?1:entry.text.some(s=>s.includes(q))?2:entry.initials.includes(q)?3:4;
    return rank===4?[]:[{id:entry.id,rank}];
  });
  return ranked.sort((a,b)=>a.rank-b.rank).map(e=>e.id);
}

export const naverSearch = (name:string) => `https://map.naver.com/p/search/${encodeURIComponent(name)}`;
export const kakaoSearch = (name:string) => `https://map.kakao.com/?q=${encodeURIComponent(name)}`;
// The production adapter should combine a pedestrian network with independently verified accessibility data.
// Missing ramps, curb cuts and tactile paving stay unknown. Vehicle directions are not a substitute.
export interface ExternalAccessAdapter {
  pedestrianRoute(from: Place, to: Place, mode: Mode):Promise<{ provider:string; meters:number; segments:{ coordinates:{lat:number;lng:number}[]; ramp:'yes'|'no'|'unknown'; tactile:'yes'|'no'|'unknown'; stepFree:'yes'|'no'|'unknown'; gradePercent:number|null; source:string; checkedAt:string|null }[] } | null>;
  shopDetails(shop:Shop):Promise<Partial<Pick<Shop,'menu'|'price'|'opens'|'closes'|'phone'|'groundFloor'>> | null>;
}
export const externalAdapter:ExternalAccessAdapter = {
  pedestrianRoute: async () => null,
  shopDetails: async () => null,
};

// Schematic map georeference: approximate only, not a positional guarantee.
export function gpsPoint(lat:number,lng:number):Point | null {
  const x = (lng-127.3336)/0.017 * 920;
  const y = (36.3801-lat)/0.023 * 540;
  return x >= 0 && x <= 920 && y >= 0 && y <= 540 ? [x,y] : null;
}
