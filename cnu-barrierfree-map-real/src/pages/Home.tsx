import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Accessibility, ArrowDownUp, BookOpen, Building2, Check, ChevronRight, CircleHelp, Contrast, Copy, ExternalLink, Eye, Footprints, Globe2, Info, LocateFixed, Map, MapPin, Navigation, Phone, Route, Search, Store, Type, Volume2, VolumeX, X } from 'lucide-react';
import CampusMap from './CampusMap';
import EntranceChoice from './EntranceChoice';
import RouteDetails, { routeSpeech } from './RouteDetails';
import { preferredDeparture, preferredEntrance, useWalkingRoute, type RoutePlan } from '../lib/use-walking-route';
import { progressAlongRoute } from '../lib/walking-route';
import type { RoutingOptions } from '../lib/routing-types';
import { BuildingsDirectory, PlaceField, PlaceInfo, shopTagText, tags, text, type PlaceValue } from './PlaceDirectory';
import { externalAdapter, kakaoSearch, naverSearch, normalize, placeName, places, searchPlaces, shops, type Language, type Mode, type Shop } from '../lib/campus';
import { getRecognition, matchSpokenPlace } from '../lib/voice-route';
import type { Facility } from '../lib/campus-buildings';
import './campus.css';
import './routing.css';

type Notice=readonly [string,string];
const modes:readonly {id:Mode;title:Notice;short:Notice;description:Notice;Icon:typeof Accessibility}[] = [
  {id:'a',title:['휠체어·유모차','Wheelchair & stroller'],short:['등록된 계단 회피 · 접근성 확인','Avoid mapped stairs · check access'],description:['등록된 계단과 이용 불가 구간을 피하는 참고 경로예요. 미등록 경사로·턱·출입구는 확인이 필요해요.','Reference routes avoid mapped stairs and known barriers. Unmapped slopes, kerbs and entrances need checking.'],Icon:Accessibility},
  {id:'b',title:['시각장애','Blind or low vision'],short:['음성으로 장소 선택 · 길안내','Voice selection and directions'],description:['보행 경로와 단계별 이동 안내를 읽어줘요. 점자블록이 이어진 경로인지는 확인되지 않았어요.','Hear walking directions step by step. Continuous tactile paving is not verified.'],Icon:Volume2},
  {id:'c',title:['시각 안내','Visual guidance'],short:['보행 경로 · 거리 · 예상 시간','Walking route · distance · estimate'],description:['공개지도에 등록된 길을 따라 경로선과 방향 안내를 확인해요.','View a route and directions along paths registered on the public map.'],Icon:Eye},
] as const;
type Tab='route'|'shops'|'buildings';
type Tag=typeof tags[number][0];
const siteName=['충남대학교 배리어프리 길안내','CNU Accessible Campus Guide'] as const;
const tabs:readonly {id:Tab;label:Notice;Icon:typeof Map}[]=[{id:'route',label:['캠퍼스 길찾기','Campus Directions'],Icon:Map},{id:'buildings',label:['교내 건물 정보','Campus Buildings'],Icon:Building2},{id:'shops',label:['궁동 배리어프리 상점','Accessible Shops'],Icon:Store}];
const categories:Record<string,string>={'식당':'Restaurant','카페':'Café','세탁소':'Dry cleaner','편의점':'Convenience store','정육점':'Butcher shop','안경점':'Optical shop','토스트':'Toast shop'};
const shopCategory=(shop:Shop,lang:Language)=>lang==='en'?categories[shop.category]??shop.category:shop.category;
function saved(key:string){try{return localStorage.getItem(key);}catch{return null;}}
function save(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Optional storage. */}}
function initialMode():Mode|null{const v=saved('cnu-access-mode');return v==='a'||v==='b'||v==='c'?v:null;}
const speechAvailable=()=> 'speechSynthesis' in window&&'SpeechSynthesisUtterance' in window;
const unavailable=['이 브라우저는 위치 확인을 지원하지 않아요.','This browser does not support location services.'] as const;
const locating=['현재 위치를 확인하고 있어요.','Getting your location…'] as const;
const defaultFrom='E10-1',defaultTo='W10';

function FieldObservations({lang}:{lang:Language}){
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  return <details className="field-observations">
    <summary><Info size={17} aria-hidden="true"/>{t('반영한 현장 정보','Included field reports')}</summary>
    <div>
      <p className="field-observations-source">{t('사용자 제공 지도 표시 · 2026.11.30','User-provided map annotations · 30 Nov 2026')}</p>
      <ul>
        <li><strong>{t('농대 1호관 출입구','Agriculture 1 entrance')}</strong><span>{t('안뜰 쪽 경사로 입구는 제보 사진에서 ⑤로 표시된 곳이에요. 공개지도 출입구 번호와는 달라요.','The courtyard ramp entrance is circled ⑤ in the supplied photo. That number differs from public-map entrance numbering.')}</span></li>
        <li><strong>{t('횡단보도와 인도','Crossings and sidewalks')}</strong><span>{t('제보 사진의 민트색은 횡단보도, 파란색은 인도가 없는 구간이에요. 도로 양쪽을 구분해 반영했어요.','Mint marks identify crossings; blue marks identify stretches without a sidewalk. The two sides of the road are treated separately.')}</span></li>
        <li><strong>{t('급경사 구간','Steep section')}</strong><span>{t('아리랑고개 일부 구간에 급경사 제보가 있어요. 정확한 기울기는 측정되지 않았어요.','Part of Arirang Hill is reported to be steep. Its exact gradient has not been measured.')}</span></li>
      </ul>
      <p>{t('제보된 위치와 통행 조건을 반영한 참고 안내예요. 경사로의 폭·기울기와 횡단보도의 턱 높이는 별도 확인이 필요해요.','This reference guide incorporates reported locations and conditions. Ramp width and gradient, and kerb heights at crossings, still need checking.')}</p>
    </div>
  </details>;
}

function ModeChoices({mode,choose,lang}:{mode:Mode|null;choose:(id:Mode)=>void;lang:Language}){
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  return <><div className="mode-heading"><div className="card-heading"><span className="section-icon"><Accessibility size={22} aria-hidden="true"/></span><div><h2 id="mode-heading">{t('나에게 맞는 접근성 모드','Choose an accessibility mode')}</h2><p>{t('필요한 안내 방식을 골라 주세요. 언제든 바꿀 수 있어요.','Choose how you want to be guided. You can change this anytime.')}</p></div></div>{!mode&&<span className="small-badge">{t('처음이신가요?','New here?')}</span>}</div><div className="mode-grid">{modes.map(({id,title,short,description,Icon})=><button key={id} className={`mode-choice mode-${id}`} aria-pressed={mode===id} onClick={()=>choose(id)}><span className="mode-icon"><Icon size={21} aria-hidden="true"/></span><span><strong>{t(...title)}</strong><small>{t(...short)}</small><span className="sr-only">{t(...description)}</span></span>{mode===id?<Check className="mode-arrow" size={18} aria-hidden="true"/>:<ChevronRight className="mode-arrow" size={18} aria-hidden="true"/>}</button>)}</div></>;
}

function Modal({title,children,close,lang}:{title:string;children:ReactNode;close:()=>void;lang:Language}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=ref.current;node?.showModal();return ()=>node?.close();},[]);
  return <dialog ref={ref} className="campus-modal" aria-label={title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.currentTarget===e.target)close();}}><div className="modal-inner"><div className="modal-title"><h2>{title}</h2><button className="icon-button" aria-label={text(lang,'닫기','Close')} onClick={close}><X size={21}/></button></div>{children}</div></dialog>;
}

export default function Home(){
  const [params,setParams]=useSearchParams();
  const page=params.get('view'),tab:Tab=page==='shops'||page==='buildings'?page:'route';
  const [lang,setLang]=useState<Language>(()=>saved('cnu-language')==='en'?'en':'ko');
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  const [mode,setMode]=useState(initialMode);
  const [contrast,setContrast]=useState(()=>saved('cnu-contrast')==='yes');
  const [large,setLarge]=useState(()=>saved('cnu-large')==='yes');
  const [from,setFrom]=useState<PlaceValue>({id:defaultFrom,query:''}),[to,setTo]=useState<PlaceValue>({id:defaultTo,query:''});
  const [field,setField]=useState<'departure'|'destination'|null>(null);
  const [currentStart,setCurrentStart]=useState(false);
  const [fromEntrance,setFromEntrance]=useState(()=>preferredDeparture(defaultFrom,mode==='a'));
  const [toEntrance,setToEntrance]=useState(()=>preferredEntrance(defaultTo,mode==='a'));
  const [planned,setPlanned]=useState<RoutePlan>({from:defaultFrom,to:defaultTo,submitted:false,currentStart:false,origin:null,fromEntrance:'',toEntrance:'',revision:0});
  const [verifiedOnly,setVerifiedOnly]=useState(false);
  const [pace,setPace]=useState(()=>mode==='a'?'3':'4');
  const [activeStep,setActiveStep]=useState<number|null>(null),[stepViewRequest,setStepViewRequest]=useState(0);
  const [navigationActive,setNavigationActive]=useState(false);
  const routingOptions=useMemo<RoutingOptions>(()=>({profile:mode==='a'?'wheelchair':'walking',avoidSteep:false,verifiedOnly:mode==='a'&&verifiedOnly,speedKmh:Number(pace)}),[mode,verifiedOnly,pace]);
  const routeState=useWalkingRoute(planned,routingOptions);
  const route=routeState.route;
  const [error,setError]=useState<Notice|null>(null);
  const [help,setHelp]=useState(false),[mapPicked,setMapPicked]=useState<string|null>(null);
  const [mapViewRequest,setMapViewRequest]=useState(0);
  const [filter,setFilter]=useState<Tag[]>([]),[query,setQuery]=useState(''),[shop,setShop]=useState<Shop|null>(null);
  const [building,setBuilding]=useState<string|null>(null),[buildingQuery,setBuildingQuery]=useState(''),[buildingFilters,setBuildingFilters]=useState<Facility[]>([]);
  const [tracking,setTracking]=useState(false),[coords,setCoords]=useState<GeolocationCoordinates|null>(null);
  const [coordsAt,setCoordsAt]=useState(0);
  const [locationClock,setLocationClock]=useState(()=>Date.now());
  const [gpsStatus,setGpsStatus]=useState<Notice|null>(null),[copyStatus,setCopyStatus]=useState<Notice|null>(null),[voiceStatus,setVoiceStatus]=useState<Notice|null>(null);
  const [speaking,setSpeaking]=useState(false),[voiceActive,setVoiceActive]=useState(false);
  const voiceSession=useRef(0), recognition=useRef<ReturnType<typeof getRecognition>>(null);
  function cancelVoice(){voiceSession.current++;recognition.current?.abort();recognition.current=null;if(voiceActive)stopSpeech();setVoiceActive(false);}
  useEffect(()=>()=>{voiceSession.current++;recognition.current?.abort();},[]);
  function startVoice(){
    if(mode!=='b'||tab!=='route')return;
    const mic=getRecognition();
    if(!mic){speak(t('이 브라우저에서는 음성 입력을 사용할 수 없어요.','Voice input is unavailable in this browser.'));setVoiceStatus(['이 브라우저에서는 음성 입력을 사용할 수 없어요.','Voice input is unavailable in this browser.']);return;}
    cancelVoice();const session=voiceSession.current;
    recognition.current=mic;setVoiceActive(true);mic.lang=lang==='ko'?'ko-KR':'en-US';
    let phase:0|1|2=0, departure='',destination='',answer='',attempts=0,failed=false;
    const finish=(message:string)=>{recognition.current=null;setVoiceActive(false);speak(message);};
    const ask=(message:string)=>speak(message,()=>{
      if(session!==voiceSession.current)return;
      answer='';failed=false;
      try{mic.start();}catch{finish(t('음성 입력을 시작할 수 없어요.','Could not start voice input.'));}
    });
    const prompt=()=>phase===0?t('출발지를 말씀해 주세요.','Say your departure.'):phase===1?t('도착지를 말씀해 주세요.','Say your destination.'):t('길찾기 또는 다시 선택이라고 말씀해 주세요.','Say find route or start over.');
    const retry=()=>{if(++attempts>=3){finish(t('음성 입력을 종료합니다. 다시 시도해 주세요.','Voice input ended. Please try again.'));return;}ask(`${t('다시 말씀해 주세요.','Please try again.')} ${prompt()}`);};
    mic.onresult=e=>{answer=e.results[0]?.[0]?.transcript??'';};
    mic.onerror=e=>{if(session!==voiceSession.current||e.error==='no-speech')return;failed=true;finish(t('음성 입력에 실패했어요. 마이크 권한과 연결을 확인해 주세요.','Voice input failed. Check microphone permission and connection.'));};
    mic.onend=()=>{
      if(session!==voiceSession.current||failed)return;
      const command=normalize(answer);
      if(['취소','그만','cancel','stop'].includes(command)){finish(t('음성 입력을 취소했어요.','Voice input canceled.'));return;}
      if(phase===2){
        if(['다시선택','다시','startover','restart'].includes(command)){phase=0;attempts=0;ask(prompt());return;}
        if(!['길찾기','길안내','시작','네','findroute','start','yes'].includes(command)){retry();return;}
        recognition.current=null;setVoiceActive(false);
        submitPlan(departure,destination,false,preferredDeparture(departure,false),preferredEntrance(destination,false));
        return;
      }
      const id=matchSpokenPlace(answer);
      if(!id){retry();return;}
      if(phase===1&&id===departure){ask(t('출발지와 다른 도착지를 말씀해 주세요.','Say a destination different from your departure.'));return;}
      attempts=0;
      if(phase===0){departure=id;phase=1;}else{destination=id;phase=2;}
      ask(`${placeName(places[id],lang)}. ${prompt()}`);
    };
    ask(prompt());
  }

  const watch=useRef<number|null>(null),utterance=useRef<SpeechSynthesisUtterance|null>(null),modeSection=useRef<HTMLElement>(null),voiceButton=useRef<HTMLButtonElement>(null);
  const {from:activeFrom,to:activeTo}=planned;
  const start=places[activeFrom],end=places[activeTo];
  const startName=planned.currentStart?t('현재 위치','My location'):placeName(start,lang);
  const progress=useMemo(()=>route&&planned.currentStart&&tracking&&coords&&coords.accuracy<=80&&locationClock-coordsAt<30000
    ?progressAlongRoute(route,{lat:coords.latitude,lng:coords.longitude}):null,[route,planned.currentStart,tracking,coords,coordsAt,locationClock]);
  const location=coords?{lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy}:null;
  const mapsQuery=(p:typeof start)=>p.outside?`대전 유성구 ${p.name}`:`충남대학교 ${p.name.replace('충남대학교 ','')}`;
  const filtered=shops.filter(s=>filter.every(k=>s[k])&&[s.name,s.en,s.category,categories[s.category]??''].some(v=>normalize(v).includes(normalize(query))));
  const visibleBuildings=useMemo(()=>new Set(searchPlaces(buildingQuery,'campus').filter(id=>buildingFilters.every(k=>places[id].facilities?.includes(k)))),[buildingQuery,buildingFilters]);
  const shownBuilding=building&&visibleBuildings.has(building)?building:null;
  const guidance=route
    ? `${t('출발지','Departure')}: ${startName}. ${t('도착지','Destination')}: ${placeName(end,lang)}. ${routeSpeech(route,lang)}`
    : routeState.error?t(...routeState.error):routeState.phase==='loading'
    ?t('공개지도에 등록된 길을 따라 경로를 찾고 있어요.','Finding a route along mapped paths…')
    :t('출발지와 도착지를 선택하고 길찾기를 눌러 주세요.','Choose a departure and destination, then find a route.');

  function stopSpeech(){utterance.current=null;if(speechAvailable())window.speechSynthesis.cancel();setSpeaking(false);}
  function speak(messageText:string, after?:()=>void){
    if(!speechAvailable()){setVoiceStatus(['이 브라우저는 음성 안내를 지원하지 않아요.','This browser does not support speech guidance.']);after?.();return;}
    stopSpeech();setVoiceStatus(null);
    const message=new SpeechSynthesisUtterance(messageText);
    message.lang=lang==='ko'?'ko-KR':'en-US';message.rate=.95;
    const voice=window.speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(lang));if(voice)message.voice=voice;
    utterance.current=message;
    message.onstart=()=>{if(utterance.current===message)setSpeaking(true);};
    message.onend=()=>{if(utterance.current===message){setSpeaking(false);after?.();}};
    message.onerror=e=>{if(utterance.current===message){setSpeaking(false);if(e.error!=='canceled'&&e.error!=='interrupted'){setVoiceStatus(['음성을 재생할 수 없어요. 기기의 음성 설정을 확인해 주세요.','Could not play guidance. Check your device’s voice settings.']);if(after){voiceSession.current++;recognition.current?.abort();recognition.current=null;setVoiceActive(false);}}}};
    window.speechSynthesis.speak(message);
  }
  const readView=useRef(speak);
  useEffect(()=>{readView.current=speak;});
  useEffect(()=>{if(mode==='b'&&tab==='route'&&planned.submitted&&(routeState.phase==='ready'||routeState.error))readView.current(guidance);},[mode,tab,planned.submitted,routeState.phase,guidance]);
  useEffect(()=>{document.documentElement.lang=lang;document.title=text(lang,...siteName);return ()=>{document.documentElement.lang='ko';};},[lang]);
  useEffect(()=>()=>{if(watch.current!==null)navigator.geolocation?.clearWatch(watch.current);if(speechAvailable())window.speechSynthesis.cancel();},[]);
  useEffect(()=>{if(!shop)return;let live=true;externalAdapter.shopDetails(shop).then(detail=>{if(live&&detail)setShop(s=>s&&s.id===shop.id?{...s,...detail}:s);}).catch(()=>{});return ()=>{live=false;};},[shop?.id]);

  function choose(next:Mode){if(next!==mode){cancelVoice();stopSpeech();}setMode(next);save('cnu-access-mode',next);if(next==='b')requestAnimationFrame(()=>voiceButton.current?.focus());}
  function changeTab(next:Tab){cancelVoice();setParams(next==='route'?{}:{view:next},{preventScrollReset:true});setError(null);setField(null);setStepViewRequest(0);if(mode!=='b')stopSpeech();}
  function showModes(){if(tab!=='route')changeTab('route');requestAnimationFrame(()=>modeSection.current?.querySelector('button')?.focus());}
  function changeLanguage(next:Language){if(lang===next)return;cancelVoice();stopSpeech();setLang(next);save('cnu-language',next);}
  function invalidateRoute(){
    setPlanned(value=>({...value,submitted:false,revision:value.revision+1}));
    setActiveStep(null);setNavigationActive(false);setError(null);setMapPicked(null);
  }
  function submitPlan(departure:string,destination:string,useGPS:boolean,firstEntrance:string,lastEntrance:string){
    if(!useGPS&&departure===destination){setError(['출발지와 도착지를 다르게 선택해 주세요.','Choose two different places.']);return false;}
    const freshLocation=!!coords&&coords.accuracy<=80&&Date.now()-coordsAt<60000;
    if(useGPS&&!freshLocation){
      setError(coords&&coords.accuracy>80?['위치 오차가 커서 길을 선택하기 어려워요. 실외에서 다시 확인하거나 건물을 출발지로 선택해 주세요.','GPS accuracy is too low to select a path. Try outdoors or choose a building as the start.']:['현재 위치를 먼저 확인해 주세요. 위치가 잡히면 길찾기를 다시 눌러 주세요.','Get a fresh location first, then find the route again.']);
      startLocation();return false;
    }
    setFrom({id:departure,query:''});setTo({id:destination,query:''});
    setFromEntrance(firstEntrance);setToEntrance(lastEntrance);setCurrentStart(useGPS);
    setField(null);setError(null);setMapPicked(null);setMapViewRequest(n=>n+1);setNavigationActive(false);
    setPlanned(value=>({from:departure,to:destination,submitted:true,currentStart:useGPS,
      origin:useGPS&&coords?{lat:coords.latitude,lng:coords.longitude}:null,
      fromEntrance:firstEntrance,toEntrance:lastEntrance,revision:value.revision+1}));
    return true;
  }
  function onSearch(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(voiceActive)cancelVoice();const form=e.currentTarget;
    const resolve=(v:PlaceValue)=>{if(v.id&&places[v.id])return v.id;const hits=searchPlaces(v.query);const q=normalize(v.query);return q?(hits.find(id=>[places[id].code,places[id].name,places[id].en].some(s=>s&&normalize(s)===q))??(hits.length===1?hits[0]:undefined)):undefined;};
    const first=currentStart?(from.id??defaultFrom):resolve(from),last=resolve(to);
    if(!first||!last){setError(['목록에서 출발지와 도착지를 선택해 주세요.','Select a departure and destination from the list.']);form.querySelector<HTMLInputElement>(`[name="${first?'destination':'departure'}"]`)?.focus();return;}
    submitPlan(first,last,currentStart,from.id===first?fromEntrance:preferredDeparture(first,mode==='a'),to.id===last?toEntrance:preferredEntrance(last,mode==='a'));
  }
  function chooseEndpoint(id:string,kind:'from'|'to'){
    if(!places[id])return;
    if(tab!=='route')changeTab('route');
    const departure=kind==='from'?id:(from.id??activeFrom);
    const destination=kind==='to'?id:(to.id??activeTo);
    const useGPS=kind==='to'&&currentStart;
    const firstEntrance=kind==='from'?preferredDeparture(id,mode==='a'):fromEntrance;
    const lastEntrance=kind==='to'?preferredEntrance(id,mode==='a'):toEntrance;
    if(submitPlan(departure,destination,useGPS,firstEntrance,lastEntrance))setMapPicked(id);
  }
  function startLocation(){
    if(watch.current!==null)return;
    if(!navigator.geolocation){setGpsStatus(unavailable);return;}
    setTracking(true);setGpsStatus(locating);
    try{
      watch.current=navigator.geolocation.watchPosition(p=>{
        setCoords(p.coords);setCoordsAt(p.timestamp||Date.now());setLocationClock(Date.now());
        setGpsStatus([`현재 위치와 정확도 약 ${Math.round(p.coords.accuracy)}m 범위를 표시했어요.`,`Location shown with an accuracy of about ${Math.round(p.coords.accuracy)} m.`]);
      },e=>{
        setGpsStatus(e.code===1?['브라우저 설정에서 위치를 허용해 주세요.','Allow location access in your browser settings.']:['현재 위치를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.','Could not get your location. Try again in a moment.']);
        if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);
        watch.current=null;setTracking(false);setCoords(null);setCoordsAt(0);setNavigationActive(false);
      },{enableHighAccuracy:true,timeout:12000,maximumAge:5000});
    }catch{watch.current=null;setTracking(false);setGpsStatus(['위치 확인을 시작할 수 없어요. 브라우저 권한을 확인해 주세요.','Could not start location services. Check browser permissions.']);}
  }
  function toggleLocation(){
    if(watch.current!==null){navigator.geolocation.clearWatch(watch.current);watch.current=null;setTracking(false);setCoords(null);setCoordsAt(0);setNavigationActive(false);setGpsStatus(['위치 추적을 껐어요.','Location tracking is off.']);return;}
    startLocation();
  }
  function useMyLocation(){invalidateRoute();setCurrentStart(true);setField(null);startLocation();}
  function reroute(){submitPlan(activeFrom,activeTo,true,planned.fromEntrance,planned.toEntrance);}
  function selectStep(index:number){
    setActiveStep(index);setStepViewRequest(n=>n+1);
    if(window.matchMedia('(max-width: 740px)').matches)requestAnimationFrame(()=>
      document.querySelector('.directions-layout .real-map-panel')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));
  }
  function toggleNavigation(){
    if(navigationActive){setNavigationActive(false);stopSpeech();return;}
    if(!tracking)startLocation();
    lastSpokenStep.current='';setNavigationActive(true);
  }
  const lastSpokenStep=useRef('');
  useEffect(()=>{
    if(!tracking)return;
    const timer=window.setInterval(()=>setLocationClock(Date.now()),5000);
    return ()=>window.clearInterval(timer);
  },[tracking]);
  useEffect(()=>{setActiveStep(route?0:null);setNavigationActive(false);lastSpokenStep.current='';},[route]);
  useEffect(()=>{
    if(!navigationActive||!progress||!route||tab!=='route'||help)return;
    if(progress.offRouteMeters>Math.max(30,(coords?.accuracy??0)*1.5))return;
    setActiveStep(progress.stepIndex);
    const key=`${planned.revision}:${progress.stepIndex}:${lang}`;
    if(mode==='b'&&lastSpokenStep.current!==key){lastSpokenStep.current=key;const step=route.steps[progress.stepIndex];if(step)readView.current(text(lang,...step.text));}
  },[navigationActive,progress?.stepIndex,progress?.offRouteMeters,route,mode,lang,tab,help,coords?.accuracy,planned.revision]);
  function getHelpLocation(){if(!navigator.geolocation){setCopyStatus(unavailable);return;}setCopyStatus(locating);navigator.geolocation.getCurrentPosition(p=>{setCoords(p.coords);setCoordsAt(p.timestamp||Date.now());setCopyStatus(['좌표를 확인했어요.','Coordinates received.']);},e=>setCopyStatus(e.code===1?['브라우저에서 위치 권한을 허용해 주세요.','Allow location access in your browser.']:['현재 위치를 가져오지 못했어요.','Could not get your current location.']),{enableHighAccuracy:true,timeout:12000,maximumAge:0});}
  const coordText=coords?`${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`:'';
  async function copyCoordinates(){try{await navigator.clipboard.writeText(coordText);setCopyStatus(['GPS 좌표를 복사했어요.','GPS coordinates copied.']);}catch{setCopyStatus(['자동 복사가 안 돼요. 표시된 좌표를 선택해 복사해 주세요.','Could not copy automatically. Select and copy the coordinates.']);}}
  const modeLabel=mode?t(...modes.find(m=>m.id===mode)!.title):t('접근성 모드 선택','Choose accessibility mode');
  const locationProps={location:tracking?location:null,tracking,onLocate:toggleLocation};
  const sosLabel=t('도움 요청','Get help'), unknown=t('미확인','Unverified');
  const speechButton=(detail=false)=><button className={detail?'primary-button':undefined} onClick={()=>speaking?stopSpeech():speak(guidance)}>{speaking?<VolumeX size={16}/>:<Volume2 size={16}/>} {speaking?t('음성 정지','Stop audio'):t('음성 안내','Play guidance')}</button>;

  return <div className={`campus-app${contrast?' high-contrast':''}${large?' large-text':''}`}>
    <a className="skip-link" href="#campus-main">{t('본문으로 건너뛰기','Skip to main content')}</a>
    <header className="site-head"><div className="campus-wrap head-row"><div className="brand"><span className="brand-mark" aria-hidden="true"><svg width="31" height="31" viewBox="0 0 32 32" fill="none"><path d="M6 13v11m5-11v11m10-11v11m5-11v11M4 11l12-6 12 6H4Zm1 15h22M13 23v-6a3 3 0 0 1 6 0v6M16 1.5v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></span><div><strong>{t('충남대학교','Chungnam National University')}</strong><span>{t('CHUNGNAM NATIONAL UNIVERSITY','DAEJEON, SOUTH KOREA')}</span></div></div><span className="brand-divider"/><span className="brand-service">{t('배리어프리 길안내','Accessible Campus Guide')}</span>
    <div className="head-actions"><button aria-pressed={contrast} onClick={()=>{setContrast(!contrast);save('cnu-contrast',contrast?'no':'yes');}}><Contrast size={17}/><span>{t('고대비 모드','High contrast')}</span></button><button aria-pressed={large} onClick={()=>{setLarge(!large);save('cnu-large',large?'no':'yes');}}><Type size={18}/><span>{t('글자 크게 보기','Large text')}</span></button><label className="language-control"><Globe2 size={16} aria-hidden="true"/><span className="sr-only">{t('언어 선택','Language')}</span><select name="language" value={lang} onChange={e=>changeLanguage(e.target.value as Language)}><option value="ko" lang="ko">한국어</option><option value="en" lang="en">English</option></select></label></div></div></header>
    <nav className="site-nav" aria-label={t('주 메뉴','Main navigation')}><div className="campus-wrap nav-row">{tabs.map(({id,label,Icon})=><a key={id} href={id==='route'?'/':`?view=${id}`} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey){e.preventDefault();changeTab(id);}}}><Icon size={19}/>{t(...label)}</a>)}</div></nav>
    <main id="campus-main" className="campus-wrap campus-main"><div className="page-intro"><div><p className="region"><MapPin size={16}/>{t('대덕캠퍼스','Daedeok Campus')} <span/> {t('대전 궁동','Gung-dong, Daejeon')}</p><h1>{tab==='route'?t('캠퍼스 배리어프리 길안내','Accessible Campus Directions'):tab==='buildings'?t('교내 건물 배리어프리 정보','Campus Building Accessibility'):t('궁동 배리어프리 상점','Accessible Shops in Gung-dong')}</h1><p className="intro-copy">{tab==='route'?t('나에게 맞는 이동 방법으로 캠퍼스와 궁동을 둘러보세요.','Explore campus and Gung-dong with guidance that fits your needs.'):tab==='buildings'?t('건물별 승강기, 경사로, 장애인 화장실과 주차구역을 확인해 보세요.','Check the map for elevators, ramps, accessible restrooms and parking.'):t('안내지도에 표기된 경사로와 점자 메뉴판 정보를 확인해 보세요.','Browse ramp and Braille-menu information from the supplied guide.')}</p><p className="build-version">{t('현장 제보 반영 · V3','Field reports included · V3')}</p></div><button className="mode-status" onClick={showModes}><Accessibility size={19}/>{modeLabel}<ChevronRight size={16}/></button></div>
    {tab==='route'?<><section ref={modeSection} className="mode-section mode-first" aria-labelledby="mode-heading"><ModeChoices lang={lang} mode={mode} choose={choose}/></section>
      <div className="atlas-layout directions-layout"><div className="route-sidebar directions-sidebar">
        <section className="route-card">
          <div className="card-heading"><span className="section-icon"><Route size={21}/></span><div><h2>{t('출발지·도착지','Departure and destination')}</h2></div></div>
          {mode==='b'&&<button type="button" className="text-action" ref={voiceButton} onClick={()=>voiceActive?cancelVoice():startVoice()}><Volume2 size={16}/>{voiceActive?t('음성 입력 중지','Stop voice input'):t('음성으로 길찾기','Find a route by voice')}</button>}
          <form className="route-form" onSubmit={onSearch}>
            <div className="fields route-pickers">
              {currentStart?<div className="current-location-field"><LocateFixed size={19}/><div><span>{t('출발지','Departure')}</span><strong>{t('현재 위치','My location')}</strong><small>{gpsStatus?t(...gpsStatus):t('위치 버튼을 눌러 현재 위치를 확인해 주세요.','Use the location button to get your position.')}</small></div><button type="button" onClick={()=>{setCurrentStart(false);invalidateRoute();}}>{t('변경','Change')}</button></div>
                :<PlaceField kind="departure" lang={lang} value={from} onChange={value=>{setFrom(value);setFromEntrance(value.id?preferredDeparture(value.id,mode==='a'):'');invalidateRoute();}} open={field==='departure'} setOpen={value=>setField(current=>value?'departure':current==='departure'?null:current)}/>}
              {!currentStart&&<EntranceChoice id={from.id} value={fromEntrance} onChange={value=>{setFromEntrance(value);invalidateRoute();}} lang={lang} role="from"/>}
              <div className="route-field-actions"><button type="button" className="text-action" onClick={useMyLocation}><LocateFixed size={15}/>{t('현재 위치에서 출발','Start from my location')}</button>
                {!currentStart&&<button type="button" className="swap-locations" aria-label={t('출발지와 도착지 바꾸기','Swap departure and destination')} onClick={()=>{setFrom(to);setTo(from);setFromEntrance(toEntrance);setToEntrance(fromEntrance);setField(null);invalidateRoute();}}><ArrowDownUp size={16}/></button>}</div>
              <PlaceField kind="destination" lang={lang} value={to} onChange={value=>{setTo(value);setToEntrance(value.id?preferredEntrance(value.id,mode==='a'):'');invalidateRoute();}} open={field==='destination'} setOpen={value=>setField(current=>value?'destination':current==='destination'?null:current)}/>
              <EntranceChoice id={to.id} value={toEntrance} onChange={value=>{setToEntrance(value);invalidateRoute();}} lang={lang} role="to"/>
            </div>
            <div className="routing-options">
              {mode==='a'&&<label className="route-check"><input type="checkbox" name="tagged-only" checked={verifiedOnly} onChange={event=>setVerifiedOnly(event.target.checked)}/><span>{t('휠체어 접근 가능 표시된 길만','Only paths tagged wheelchair accessible')}<small>{t('정보가 부족하면 경로를 제공하지 않아요.','No route is returned when the tags are insufficient.')}</small></span></label>}
              <label className="pace-choice"><span>{t('이동 속도','Travel speed')}</span><select name="pace" value={pace} onChange={event=>setPace(event.target.value)}>{[2,3,4,5].map(kmh=><option key={kmh} value={kmh}>{kmh} km/h</option>)}</select></label>
            </div>
            {error&&<p className="form-error" role="alert">{t(...error)}</p>}
            <button className="primary-button" type="submit" disabled={routeState.phase==='loading'}><Navigation size={17}/>{routeState.phase==='loading'?t('경로 찾는 중…','Finding route…'):t('길찾기','Find route')}</button>
          </form>
          <button type="button" className="sample-route text-action" onClick={()=>submitPlan('E10-1','W10',false,preferredDeparture('E10-1',mode==='a'),preferredEntrance('W10',mode==='a'))}>{t('농대 1호관 → 백마교양교육관 바로 찾기','Find Agriculture 1 → Baekma General Education')}</button>
          <FieldObservations lang={lang}/>
        </section>
        <section className="route-summary" aria-label={t('길찾기 결과','Route result')} data-route-state={routeState.phase} aria-busy={routeState.phase==='loading'}>
          <div aria-live="polite"><div className="summary-top"><span><Footprints size={16}/>{t('길찾기 결과','Route result')}</span><span className="small-badge">{t('지도·제보 반영','Map & reports')}</span></div>
            <p className="selected-places"><strong>{startName}</strong><span>{t('에서','to')}</span><strong>{placeName(end,lang)}</strong></p>
            {routeState.phase==='idle'&&<p className="route-empty">{t('출발지와 도착지를 정하고 길찾기를 눌러 주세요. 경로선·거리·예상 시간과 단계별 안내를 보여드려요.','Choose your endpoints and find a route to see its line, distance, estimated time and directions.')}</p>}
            {routeState.phase==='loading'&&<p className="route-empty" role="status">{t('보행로 자료에서 경로를 찾고 있어요…','Finding a route in the walking-path data…')}</p>}
            {routeState.error&&<><p className="route-error" role="alert">{t(...routeState.error)}</p>{mode==='a'&&(preferredEntrance(activeTo,true)!==planned.toEntrance||(!planned.currentStart&&preferredEntrance(activeFrom,true)!==planned.fromEntrance))&&<button type="button" className="text-action" onClick={()=>submitPlan(activeFrom,activeTo,planned.currentStart,preferredEntrance(activeFrom,true),preferredEntrance(activeTo,true))}>{t('다른 공개지도 출입구로 다시 찾기','Try another mapped entrance')}</button>}</>}
          </div>
          {route&&<RouteDetails route={route} lang={lang} selectedStep={activeStep} selectStep={selectStep} speak={speak} progress={progress} navigationActive={navigationActive} onNavigation={toggleNavigation} currentStart={planned.currentStart} accuracy={coords?.accuracy??null} reroute={reroute}/>}
          <div className="summary-actions">{speechButton()}</div>
          <div className="external-links"><a href={kakaoSearch(mapsQuery(end))} target="_blank" rel="noreferrer">{t('카카오맵에서 도착지 검색','Find destination on Kakao Map')} <ExternalLink size={13}/></a><a href={naverSearch(mapsQuery(end))} target="_blank" rel="noreferrer">{t('네이버 지도에서 도착지 검색','Find destination on Naver Map')} <ExternalLink size={13}/></a></div>
        </section>
        {planned.submitted&&<section className="route-endpoints" aria-label={t('출발지·도착지 편의시설','Departure and destination facilities')}>{!planned.currentStart&&<PlaceInfo lang={lang} place={start} title={t('출발지','Departure')}/>}<PlaceInfo lang={lang} place={end} title={t('도착지','Destination')}/></section>}
      </div>
      <CampusMap lang={lang} route={route} activeStep={activeStep} stepViewRequest={stepViewRequest} from={planned.currentStart?undefined:activeFrom} to={activeTo} selected={mapPicked} viewRequest={mapViewRequest} {...locationProps} onPlace={setMapPicked} onChooseEndpoint={chooseEndpoint}/>
      </div></>
      :tab==='buildings'?<div className="atlas-layout shop-layout"><div className="route-sidebar"><BuildingsDirectory lang={lang} selected={shownBuilding} select={setBuilding} query={buildingQuery} onQuery={setBuildingQuery} filters={buildingFilters} setFilters={setBuildingFilters} visible={visibleBuildings}/>{shownBuilding&&<PlaceInfo lang={lang} place={places[shownBuilding]}/>}</div><CampusMap key="buildings" lang={lang} buildingFilter={visibleBuildings} selected={shownBuilding} onPlace={setBuilding} onChooseEndpoint={chooseEndpoint} {...locationProps}/></div>
      :<div className="atlas-layout shop-layout"><section className="shop-sidebar"><div className="card-heading"><span className="section-icon"><Store size={20}/></span><div><h2>{t('상점 찾기','Find a shop')}</h2><p>{t('첨부 안내지도에 기재된 상점이에요.','Shops listed on the supplied guide map.')}</p></div></div><label className="shop-search"><Search size={18}/><span className="sr-only">{t('상점명 또는 업종','Shop name or category')}</span><input name="shop" autoComplete="off" placeholder={t('상점명 또는 업종 검색…','Search by shop name or category…')} value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="filter-row" aria-label={t('상점 접근성 필터','Shop accessibility filters')}>{tags.map(([key,ko,en])=><button key={key} aria-pressed={filter.includes(key)} onClick={()=>setFilter(f=>f.includes(key)?f.filter(v=>v!==key):[...f,key])}>{t(ko,en)}</button>)}</div><p className="shop-count" aria-live="polite">{t(`상점 ${filtered.length}곳`,`${filtered.length} shops`)}</p><div className="shop-results">{filtered.length?filtered.map(s=><button className="shop-row" key={s.id} onClick={()=>setShop(s)}><span className="shop-index">{s.id}</span><span><strong>{placeName(s,lang)}</strong><small>{shopCategory(s,lang)} · {shopTagText(s,lang)}</small></span><ChevronRight size={17}/></button>):<p className="empty-shops">{filter.includes('groundFloor')?t('첨부 지도에는 1층 여부가 없어요. 방문 전에 상점에 확인해 주세요.','The map does not list floor levels. Check with the shop before visiting.'):t('조건에 맞는 상점이 없어요. 검색어나 필터를 바꿔 보세요.','No shops match. Try another search or filter.')}</p>}</div></section><CampusMap key="shops" lang={lang} shopList={filtered} onShop={setShop} onChooseEndpoint={chooseEndpoint}/></div>}
    {gpsStatus&&tab!=='shops'&&<p className="feedback" role="status"><LocateFixed size={16}/>{t(...gpsStatus)}</p>}{voiceStatus&&<p className="feedback" role="status"><Volume2 size={16}/>{t(...voiceStatus)}</p>}
    <p className="page-note"><Info size={17}/>{t('경로는 공개지도와 사용자 지도 제보를 반영해 계산합니다. 현장 공사·문턱·경사·출입구 연결이 모두 확인된 것은 아닙니다. 건물 편의시설은 첨부 안내지도 표기이며, 표시 없음은 시설 없음이 아닙니다.','Routes use public map data and user-supplied map annotations. Construction, kerbs, slopes and entrance connections are not fully verified. Building facilities come from the supplied guide; a missing symbol does not mean a facility is absent.')}</p>
    </main><footer className="site-foot"><div className="campus-wrap"><span>{t(...siteName)}</span><span>{t('대덕캠퍼스 · 대전 궁동','Daedeok Campus · Gung-dong, Daejeon')}</span></div></footer>
    <button className="sos-button" onClick={()=>{setCopyStatus(null);setHelp(true);}}><CircleHelp size={21}/><strong>{sosLabel}</strong><span>SOS</span></button>
    {shop&&<Modal lang={lang} title={placeName(shop,lang)} close={()=>setShop(null)}><p>{shopCategory(shop,lang)} · {t('궁동 안내지도','Gung-dong guide map')} {shop.mapNumbers.map(p=>`#${p.id}`).join(', ')}</p><div className="filter-row detail-tags">{tags.filter(([k])=>shop[k]).map(([k,ko,en])=><span key={k}>{t(ko,en)}</span>)}</div><p>{shop.ramp?t('첨부 지도에는 입간판식 경사로가 표시되어 있어요. ','The guide shows a portable ramp. '):''}{t('현재 이용 가능 여부는 방문 전에 상점에 확인해 주세요.','Check current availability with the shop before visiting.')}</p><dl className="shop-details"><dt>{t('대표 메뉴','Signature menu')}</dt><dd>{shop.menu||unknown}</dd><dt>{t('가격','Price')}</dt><dd>{shop.price||unknown}</dd><dt>{t('영업시간','Hours')}</dt><dd>{shop.opens&&shop.closes?`${shop.opens} – ${shop.closes}`:unknown}</dd><dt>{t('전화번호','Phone')}</dt><dd>{shop.phone?<a href={`tel:${shop.phone}`}>{shop.phone}</a>:unknown}</dd></dl><a className="primary-button" href={naverSearch(`대전 궁동 ${shop.name}`)} target="_blank" rel="noreferrer">{t('네이버 지도에서 검색','Search on Naver Map')} <ExternalLink size={16}/></a></Modal>}
    {help&&<Modal lang={lang} title={`${sosLabel} (SOS)`} close={()=>setHelp(false)}><p>{t('이 화면에서 직접 전화할 수 있어요. 위치는 자동으로 전송되지 않아요.','Call directly from this screen. Your location is not sent automatically.')}</p><section className="gps-card"><h3><LocateFixed size={17}/>{t('현재 GPS 좌표','Current GPS coordinates')}</h3>{coords?<><output>{coordText}</output><p>{t(`위치 정확도 약 ${Math.round(coords.accuracy)}m`,`Accuracy: about ${Math.round(coords.accuracy)} m`)}</p></>:<p>{t('좌표를 보려면 위치 권한을 허용해 주세요.','Allow location access to see your coordinates.')}</p>}<div className="gps-actions"><button className="secondary-button" onClick={getHelpLocation}>{t('현재 위치 확인','Get location')}</button>{coords&&<button className="secondary-button" onClick={copyCoordinates}><Copy size={15}/>{t('좌표 복사','Copy coordinates')}</button>}</div>{copyStatus&&<p role="status">{t(...copyStatus)}</p>}</section><div className="phone-links">{([['0428215057','042-821-5057','장애학생지원센터','Disability Student Support Center'],['0428215119','042-821-5119','교내 경비실 (정문수위실)','Campus Security (Main Gate)'],['119','119','응급 상황 신고','Emergency services']] as const).map(([number,display,ko,en])=><a key={number} href={`tel:${number}`}><Phone size={18}/><span><strong>{t(ko,en)}</strong><small>{display}</small></span><ChevronRight size={17}/></a>)}</div><p className="source-links"><BookOpen size={15}/><a href="https://doumi.cnu.ac.kr/doumi/intro/location.do" target="_blank" rel="noreferrer">{t('지원센터 연락처 출처','Support center contact source')}</a><a href="https://plus.cnu.ac.kr/html/hub/gaffair/gaffair_060304.html" target="_blank" rel="noreferrer">{t('교내 비상 연락처 출처','Campus emergency contact source')}</a></p></Modal>}
  </div>;
}
