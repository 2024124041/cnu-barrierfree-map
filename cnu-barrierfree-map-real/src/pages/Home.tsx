import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Accessibility, ArrowDownUp, BookOpen, Building2, Check, ChevronRight, CircleHelp, Contrast, Copy, ExternalLink, Eye, Footprints, Globe2, Info, LocateFixed, Map, MapPin, Navigation, Phone, Route, Search, Store, Type, Volume2, VolumeX, X } from 'lucide-react';
import CampusMap from './CampusMap';
import { BuildingsDirectory, facilityText, PlaceField, PlaceInfo, shopTagText, tags, text, type PlaceValue } from './PlaceDirectory';
import { defaultFrom, defaultTo, externalAdapter, kakaoSearch, naverSearch, normalize, placeName, places, searchPlaces, shops, type Language, type Mode, type Shop } from '../lib/campus';
import { campusGeodata } from '../lib/campus-geodata';
import type { Facility } from '../lib/campus-buildings';
import './campus.css';

type Notice=readonly [string,string];
const modes:readonly {id:Mode;title:Notice;short:Notice;description:Notice;Icon:typeof Accessibility}[] = [
  {id:'a',title:['휠체어·유모차','Wheelchair & stroller'],short:['건물 편의시설 확인','Building accessibility information'],description:['안내지도에 표기된 경사로와 승강기를 확인해요. 접근성 경로 안내는 준비 중이에요.','Check ramps and elevators listed on the guide. Accessible routing is not available yet.'],Icon:Accessibility},
  {id:'b',title:['음성 안내','Voice guidance'],short:['화면 정보 읽기 · 자동 음성','Read screen information automatically'],description:['선택한 장소와 편의시설을 읽어줘요. 점자블록 경로 안내는 준비 중이에요.','Hear selected places and facilities. Tactile-paving routing is not available yet.'],Icon:Volume2},
  {id:'c',title:['시각 안내','Visual guidance'],short:['실제 지도 · 건물 위치','Geographic map and building locations'],description:['실제 지도에서 건물 위치를 확인하고, 필요하면 음성으로 들어요.','Explore building locations on a geographic map and play audio when needed.'],Icon:Eye},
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
  const [planned,setPlanned]=useState({from:defaultFrom,to:defaultTo,submitted:false});
  const [error,setError]=useState<Notice|null>(null);
  const [help,setHelp]=useState(false),[mapPicked,setMapPicked]=useState<string|null>(null);
  const [mapViewRequest,setMapViewRequest]=useState(0);
  const [filter,setFilter]=useState<Tag[]>([]),[query,setQuery]=useState(''),[shop,setShop]=useState<Shop|null>(null);
  const [building,setBuilding]=useState<string|null>(null),[buildingQuery,setBuildingQuery]=useState(''),[buildingFilters,setBuildingFilters]=useState<Facility[]>([]);
  const [tracking,setTracking]=useState(false),[coords,setCoords]=useState<GeolocationCoordinates|null>(null);
  const [gpsStatus,setGpsStatus]=useState<Notice|null>(null),[copyStatus,setCopyStatus]=useState<Notice|null>(null),[voiceStatus,setVoiceStatus]=useState<Notice|null>(null);
  const [speaking,setSpeaking]=useState(false);
  const watch=useRef<number|null>(null),utterance=useRef<SpeechSynthesisUtterance|null>(null),modeSection=useRef<HTMLElement>(null);
  const {from:activeFrom,to:activeTo}=planned;
  const start=places[activeFrom],end=places[activeTo];
  const location=coords?{lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy}:null;
  const mapsQuery=(p:typeof start)=>p.outside?`대전 유성구 ${p.name}`:`충남대학교 ${p.name.replace('충남대학교 ','')}`;
  const filtered=shops.filter(s=>filter.every(k=>s[k])&&[s.name,s.en,s.category,categories[s.category]??''].some(v=>normalize(v).includes(normalize(query))));
  const visibleBuildings=useMemo(()=>new Set(searchPlaces(buildingQuery,'campus').filter(id=>buildingFilters.every(k=>places[id].facilities?.includes(k)))),[buildingQuery,buildingFilters]);
  const shownBuilding=building&&visibleBuildings.has(building)?building:null;
  const missingEndpointNames=[...new Set([activeFrom,activeTo])].filter(id=>!campusGeodata[id]).map(id=>placeName(places[id],lang)).join(', ');
  const locationSpeech=missingEndpointNames?t(` ${missingEndpointNames}의 지도 위치는 확인이 필요해요. 해당 장소의 핀은 표시하지 않습니다.`,` Map locations for ${missingEndpointNames} need verification. Their pins are not displayed.`):'';
  const guidance=t(`출발지는 ${start.name}, 도착지는 ${end.name}입니다. 지도에서 장소 위치를 확인할 수 있어요. 실제 보행 경로와 이동 시간 안내는 준비 중이며, 휠체어와 점자블록 경로의 접근성은 확인되지 않았어요.`,`Departure: ${start.en}. Destination: ${end.en}. You can view place locations on the map. Walking routes and travel times are not available yet. Wheelchair and tactile-paving route accessibility is unverified.`)+locationSpeech;
  const infoSpeech=planned.submitted?[start,end].map(p=>`${placeName(p,lang)}: ${facilityText(p,lang)||(p.shopId?shopTagText(shops.find(s=>s.id===p.shopId)!,lang):t('지도에 표기된 심볼 없음','No symbols on the map'))}.`).join(' '):'';
  const viewText=help?t('도움 요청. GPS 좌표를 확인하고 복사하거나, 장애학생지원센터 또는 정문 경비실로 전화할 수 있어요.','Request help. Get and copy your coordinates or call the Student Support Center or Main Gate Security.'):shop?`${placeName(shop,lang)}. ${shopTagText(shop,lang)}. ${t('최신 정보는 네이버 지도에서 확인해 주세요.','Check Naver Map for current information.')}`:tab==='shops'?t(`궁동 배리어프리 상점 ${filtered.length}곳. 이름이나 편의시설로 검색할 수 있어요.`,`${filtered.length} accessible shops in Gung-dong. Search by name or filter by accessibility feature.`):tab==='buildings'?(shownBuilding?`${placeName(places[shownBuilding],lang)}. ${facilityText(places[shownBuilding],lang)||t('지도에 표기된 심볼 없음','No symbols on the map')}. ${campusGeodata[shownBuilding]?'':t('지도 위치 확인이 필요한 건물입니다. 핀은 표시하지 않습니다.','This building needs location verification. No pin is shown.')}`:t(`교내 건물 ${visibleBuildings.size}곳. 건물 이름과 동 번호를 검색할 수 있어요.`,`${visibleBuildings.size} campus buildings. Search by name or code.`)):`${t('캠퍼스 길찾기. 출발지와 도착지를 선택해 주세요.','Campus directions. Select a departure and destination.')} ${guidance} ${infoSpeech}`;

  function stopSpeech(){if(speechAvailable())window.speechSynthesis.cancel();utterance.current=null;setSpeaking(false);}
  function speak(messageText:string){
    if(!speechAvailable()){setVoiceStatus(['이 브라우저는 음성 안내를 지원하지 않아요.','This browser does not support speech guidance.']);return;}
    stopSpeech();setVoiceStatus(null);
    const message=new SpeechSynthesisUtterance(messageText);
    message.lang=lang==='ko'?'ko-KR':'en-US';message.rate=.95;
    const voice=window.speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(lang));if(voice)message.voice=voice;
    utterance.current=message;
    message.onstart=()=>{if(utterance.current===message)setSpeaking(true);};
    message.onend=()=>{if(utterance.current===message)setSpeaking(false);};
    message.onerror=e=>{if(utterance.current===message){setSpeaking(false);if(e.error!=='canceled'&&e.error!=='interrupted')setVoiceStatus(['음성을 재생할 수 없어요. 기기의 음성 설정을 확인해 주세요.','Could not play guidance. Check your device’s voice settings.']);}};
    window.speechSynthesis.speak(message);
  }
  const readView=useRef(speak),skipAuto=useRef(false);
  useEffect(()=>{readView.current=speak;});
  useEffect(()=>{if(mode==='b'){if(skipAuto.current){skipAuto.current=false;return;}readView.current(error?text(lang,...error):viewText);}},[mode,viewText,error,lang]);
  useEffect(()=>{document.documentElement.lang=lang;document.title=text(lang,...siteName);return ()=>{document.documentElement.lang='ko';};},[lang]);
  useEffect(()=>()=>{if(watch.current!==null)navigator.geolocation?.clearWatch(watch.current);if(speechAvailable())window.speechSynthesis.cancel();},[]);
  useEffect(()=>{if(!shop)return;let live=true;externalAdapter.shopDetails(shop).then(detail=>{if(live&&detail)setShop(s=>s&&s.id===shop.id?{...s,...detail}:s);}).catch(()=>{});return ()=>{live=false;};},[shop?.id]);

  function choose(next:Mode){if(next==='b'&&mode!=='b'){skipAuto.current=true;speak(t('화면 정보 자동 음성 안내를 켰어요. 보행 경로 안내는 준비 중이에요.','Automatic screen reading is on. Walking route guidance is not available yet.'));}else if(next!=='b')stopSpeech();setMode(next);save('cnu-access-mode',next);}
  function changeTab(next:Tab){setParams(next==='route'?{}:{view:next},{preventScrollReset:true});setError(null);setField(null);if(mode!=='b')stopSpeech();}
  function showModes(){if(tab!=='route')changeTab('route');requestAnimationFrame(()=>modeSection.current?.querySelector('button')?.focus());}
  function changeLanguage(next:Language){if(lang===next)return;stopSpeech();setLang(next);save('cnu-language',next);}
  function onSearch(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;
    const resolve=(v:PlaceValue)=>{if(v.id)return v.id;const hits=searchPlaces(v.query);const q=normalize(v.query);return q?(hits.find(id=>[places[id].code,places[id].name,places[id].en].some(s=>s&&normalize(s)===q))??(hits.length===1?hits[0]:undefined)):undefined;};
    const first=resolve(from),last=resolve(to);
    if(!first||!last||first===last){setError(first&&last?['출발지와 도착지를 다르게 선택해 주세요.','Choose two different places.']:['목록에서 출발지와 도착지를 선택해 주세요.','Select a departure and destination from the list.']);form.querySelector<HTMLInputElement>(`[name="${first?'destination':'departure'}"]`)?.focus();return;}
    setFrom({id:first,query:''});setTo({id:last,query:''});setField(null);setError(null);setMapPicked(null);setMapViewRequest(n=>n+1);setPlanned({from:first,to:last,submitted:true});
    if(mode==='b'&&planned.submitted&&first===activeFrom&&last===activeTo)speak(`${guidance} ${infoSpeech}`);
  }
  function chooseEndpoint(id:string,kind:'from'|'to'){
    if(!places[id])return;
    const departure=kind==='from'?id:(from.id??activeFrom);
    const destination=kind==='to'?id:(to.id??activeTo);
    if(departure===destination){
      if(tab!=='route')changeTab('route');
      setError(['출발지와 도착지를 다르게 선택해 주세요.','Choose two different places.']);return;
    }
    setFrom({id:departure,query:''});setTo({id:destination,query:''});
    setPlanned({from:departure,to:destination,submitted:true});
    setMapPicked(id);setMapViewRequest(n=>n+1);setField(null);setError(null);
    if(tab!=='route')changeTab('route');
  }
  function gpsError(e:GeolocationPositionError){setGpsStatus(e.code===1?['브라우저 설정에서 위치를 허용해 주세요.','Allow location access in your browser settings.']:['현재 위치를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.','Could not get your location. Try again in a moment.']);}
  function toggleLocation(){
    if(watch.current!==null){navigator.geolocation.clearWatch(watch.current);watch.current=null;setTracking(false);setCoords(null);setGpsStatus(['위치 추적을 껐어요.','Location tracking is off.']);return;}
    if(!navigator.geolocation){setGpsStatus(unavailable);return;}
    setTracking(true);setGpsStatus(locating);
    try {
      watch.current=navigator.geolocation.watchPosition(p=>{
        setCoords(p.coords);
        setGpsStatus([`현재 위치와 정확도 약 ${Math.round(p.coords.accuracy)}m 범위를 표시했어요.`,`Location shown with an accuracy of about ${Math.round(p.coords.accuracy)} m.`]);
      },e=>{
        gpsError(e);
        if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);
        watch.current=null;setTracking(false);
      }, {enableHighAccuracy:true,timeout:12000,maximumAge:5000});
    } catch {
      watch.current=null;setTracking(false);
      setGpsStatus(['위치 확인을 시작할 수 없어요. 브라우저 권한을 확인해 주세요.','Could not start location services. Check browser permissions.']);
    }
  }
  function getHelpLocation(){if(!navigator.geolocation){setCopyStatus(unavailable);return;}setCopyStatus(locating);navigator.geolocation.getCurrentPosition(p=>{setCoords(p.coords);setCopyStatus(['좌표를 확인했어요.','Coordinates received.']);},e=>setCopyStatus(e.code===1?['브라우저에서 위치 권한을 허용해 주세요.','Allow location access in your browser.']:['현재 위치를 가져오지 못했어요.','Could not get your current location.']),{enableHighAccuracy:true,timeout:12000,maximumAge:0});}
  const coordText=coords?`${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`:'';
  async function copyCoordinates(){try{await navigator.clipboard.writeText(coordText);setCopyStatus(['GPS 좌표를 복사했어요.','GPS coordinates copied.']);}catch{setCopyStatus(['자동 복사가 안 돼요. 표시된 좌표를 선택해 복사해 주세요.','Could not copy automatically. Select and copy the coordinates.']);}}
  const modeLabel=mode?t(...modes.find(m=>m.id===mode)!.title):t('접근성 모드 선택','Choose accessibility mode');
  const locationProps={location:tracking?location:null,tracking,onLocate:toggleLocation};
  const sosLabel=t('도움 요청','Get help'), unknown=t('미확인','Unverified');
  const speechButton=(detail=false)=><button className={detail?'primary-button':undefined} onClick={()=>speaking?stopSpeech():speak(detail?viewText:`${guidance} ${infoSpeech}`)}>{speaking?<VolumeX size={16}/>:<Volume2 size={16}/>} {speaking?t('음성 정지','Stop audio'):t('음성 안내','Play guidance')}</button>;

  return <div className={`campus-app${contrast?' high-contrast':''}${large?' large-text':''}`}>
    <a className="skip-link" href="#campus-main">{t('본문으로 건너뛰기','Skip to main content')}</a>
    <header className="site-head"><div className="campus-wrap head-row"><div className="brand"><span className="brand-mark" aria-hidden="true"><svg width="31" height="31" viewBox="0 0 32 32" fill="none"><path d="M6 13v11m5-11v11m10-11v11m5-11v11M4 11l12-6 12 6H4Zm1 15h22M13 23v-6a3 3 0 0 1 6 0v6M16 1.5v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></span><div><strong>{t('충남대학교','Chungnam National University')}</strong><span>{t('CHUNGNAM NATIONAL UNIVERSITY','DAEJEON, SOUTH KOREA')}</span></div></div><span className="brand-divider"/><span className="brand-service">{t('배리어프리 길안내','Accessible Campus Guide')}</span>
    <div className="head-actions"><button aria-pressed={contrast} onClick={()=>{setContrast(!contrast);save('cnu-contrast',contrast?'no':'yes');}}><Contrast size={17}/><span>{t('고대비 모드','High contrast')}</span></button><button aria-pressed={large} onClick={()=>{setLarge(!large);save('cnu-large',large?'no':'yes');}}><Type size={18}/><span>{t('글자 크게 보기','Large text')}</span></button><label className="language-control"><Globe2 size={16} aria-hidden="true"/><span className="sr-only">{t('언어 선택','Language')}</span><select name="language" value={lang} onChange={e=>changeLanguage(e.target.value as Language)}><option value="ko" lang="ko">한국어</option><option value="en" lang="en">English</option></select></label></div></div></header>
    <nav className="site-nav" aria-label={t('주 메뉴','Main navigation')}><div className="campus-wrap nav-row">{tabs.map(({id,label,Icon})=><a key={id} href={id==='route'?'/':`?view=${id}`} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey){e.preventDefault();changeTab(id);}}}><Icon size={19}/>{t(...label)}</a>)}</div></nav>
    <main id="campus-main" className="campus-wrap campus-main"><div className="page-intro"><div><p className="region"><MapPin size={16}/>{t('대덕캠퍼스','Daedeok Campus')} <span/> {t('대전 궁동','Gung-dong, Daejeon')}</p><h1>{tab==='route'?t('캠퍼스 배리어프리 길안내','Accessible Campus Directions'):tab==='buildings'?t('교내 건물 배리어프리 정보','Campus Building Accessibility'):t('궁동 배리어프리 상점','Accessible Shops in Gung-dong')}</h1><p className="intro-copy">{tab==='route'?t('나에게 맞는 이동 방법으로 캠퍼스와 궁동을 둘러보세요.','Explore campus and Gung-dong with guidance that fits your needs.'):tab==='buildings'?t('건물별 승강기, 경사로, 장애인 화장실과 주차구역을 확인해 보세요.','Check the map for elevators, ramps, accessible restrooms and parking.'):t('안내지도에 표기된 경사로와 점자 메뉴판 정보를 확인해 보세요.','Browse ramp and Braille-menu information from the supplied guide.')}</p></div><button className="mode-status" onClick={showModes}><Accessibility size={19}/>{modeLabel}<ChevronRight size={16}/></button></div>
    {tab==='route'?<><section ref={modeSection} className="mode-section mode-first" aria-labelledby="mode-heading"><ModeChoices lang={lang} mode={mode} choose={choose}/></section>
      <div className="atlas-layout"><div className="route-sidebar"><section className="route-card"><div className="card-heading"><span className="section-icon"><Route size={21}/></span><div><h2>{t('출발지·도착지','Departure and destination')}</h2><p>{t('출발지와 도착지를 선택해 주세요.','Choose a departure and destination.')}</p></div></div>
      <form className="route-form" onSubmit={onSearch}><div className="fields route-pickers"><PlaceField kind="departure" lang={lang} value={from} onChange={v=>{setFrom(v);setError(null);}} open={field==='departure'} setOpen={v=>setField(f=>v?'departure':f==='departure'?null:f)}/><button type="button" className="swap-locations" aria-label={t('출발지와 도착지 바꾸기','Swap departure and destination')} onClick={()=>{setFrom(to);setTo(from);setField(null);setError(null);}}><ArrowDownUp size={16}/></button><PlaceField kind="destination" lang={lang} value={to} onChange={v=>{setTo(v);setError(null);}} open={field==='destination'} setOpen={v=>setField(f=>v?'destination':f==='destination'?null:f)}/></div>{error&&<p className="form-error" role="alert">{t(...error)}</p>}<button className="primary-button" type="submit"><Navigation size={17}/>{t('지도에서 위치 확인','Show places on map')}</button></form></section>
      <section className="route-summary" aria-label={t('장소 위치와 경로 상태','Place locations and routing status')}>
        <div aria-live="polite"><div className="summary-top"><span><Footprints size={16}/>{t('선택한 장소','Selected places')}</span><span className="small-badge">{t('실제 지도','Geographic map')}</span></div>
          <p className="selected-places"><strong>{placeName(start,lang)}</strong><span>{t('에서','to')}</span><strong>{placeName(end,lang)}</strong></p>
          {(!campusGeodata[activeFrom]||!campusGeodata[activeTo])&&<p className="coordinate-notice">{t('선택한 장소 중 실제 좌표가 확인되지 않은 곳이 있어요. 확인된 장소만 지도에 표시합니다.','Some selected places have no confirmed coordinates. Only sourced locations are shown on the map.')}</p>}
          <p className="route-pending"><strong>{t('보행 경로 안내 준비 중','Walking routes are not available yet')}</strong>{t('실제 보행로와 접근성 정보를 확인한 뒤 경로와 이동 시간을 제공할 예정이에요. 현재는 건물 위치와 편의시설을 확인할 수 있어요.','Routes and travel times require verified pedestrian and accessibility data. Building locations and guide-map facilities are available now.')}</p>
        </div>
        <div className="summary-actions">{speechButton()}</div>
        <div className="external-links"><a href={kakaoSearch(mapsQuery(end))} target="_blank" rel="noreferrer">{t('카카오맵에서 도착지 검색','Find destination on Kakao Map')} <ExternalLink size={13}/></a><a href={naverSearch(mapsQuery(end))} target="_blank" rel="noreferrer">{t('네이버 지도에서 도착지 검색','Find destination on Naver Map')} <ExternalLink size={13}/></a></div>
      </section>
      {planned.submitted&&<section className="route-endpoints" aria-label={t('출발지·도착지 편의시설','Departure and destination facilities')}><PlaceInfo lang={lang} place={start} title={t('출발지','Departure')}/><PlaceInfo lang={lang} place={end} title={t('도착지','Destination')}/></section>}</div>
      <CampusMap lang={lang} from={activeFrom} to={activeTo} selected={mapPicked} viewRequest={mapViewRequest} {...locationProps} onPlace={setMapPicked} onChooseEndpoint={chooseEndpoint}/></div></>
      :tab==='buildings'?<div className="atlas-layout shop-layout"><div className="route-sidebar"><BuildingsDirectory lang={lang} selected={shownBuilding} select={setBuilding} query={buildingQuery} onQuery={setBuildingQuery} filters={buildingFilters} setFilters={setBuildingFilters} visible={visibleBuildings}/>{shownBuilding&&<PlaceInfo lang={lang} place={places[shownBuilding]}/>}</div><CampusMap key="buildings" lang={lang} buildingFilter={visibleBuildings} selected={shownBuilding} onPlace={setBuilding} onChooseEndpoint={chooseEndpoint} {...locationProps}/></div>
      :<div className="atlas-layout shop-layout"><section className="shop-sidebar"><div className="card-heading"><span className="section-icon"><Store size={20}/></span><div><h2>{t('상점 찾기','Find a shop')}</h2><p>{t('첨부 안내지도에 기재된 상점이에요.','Shops listed on the supplied guide map.')}</p></div></div><label className="shop-search"><Search size={18}/><span className="sr-only">{t('상점명 또는 업종','Shop name or category')}</span><input name="shop" autoComplete="off" placeholder={t('상점명 또는 업종 검색…','Search by shop name or category…')} value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="filter-row" aria-label={t('상점 접근성 필터','Shop accessibility filters')}>{tags.map(([key,ko,en])=><button key={key} aria-pressed={filter.includes(key)} onClick={()=>setFilter(f=>f.includes(key)?f.filter(v=>v!==key):[...f,key])}>{t(ko,en)}</button>)}</div><p className="shop-count" aria-live="polite">{t(`상점 ${filtered.length}곳`,`${filtered.length} shops`)}</p><div className="shop-results">{filtered.length?filtered.map(s=><button className="shop-row" key={s.id} onClick={()=>setShop(s)}><span className="shop-index">{s.id}</span><span><strong>{placeName(s,lang)}</strong><small>{shopCategory(s,lang)} · {shopTagText(s,lang)}</small></span><ChevronRight size={17}/></button>):<p className="empty-shops">{filter.includes('groundFloor')?t('첨부 지도에는 1층 여부가 없어요. 방문 전에 상점에 확인해 주세요.','The map does not list floor levels. Check with the shop before visiting.'):t('조건에 맞는 상점이 없어요. 검색어나 필터를 바꿔 보세요.','No shops match. Try another search or filter.')}</p>}</div></section><CampusMap key="shops" lang={lang} shopList={filtered} onShop={setShop} onChooseEndpoint={chooseEndpoint}/></div>}
    {gpsStatus&&tab!=='shops'&&<p className="feedback" role="status"><LocateFixed size={16}/>{t(...gpsStatus)}</p>}{voiceStatus&&<p className="feedback" role="status"><Volume2 size={16}/>{t(...voiceStatus)}</p>}
    <p className="page-note"><Info size={17}/>{t('건물 핀은 공개 지도 자료의 대표 위치입니다. 편의시설은 기존 안내지도 표기이며, 접근 가능한 출입구와 실제 보행 경로는 별도 확인이 필요합니다.','Pins represent locations from public map data. Facility information comes from the supplied guide. Accessible entrances and walking routes need separate verification.')}</p>
    </main><footer className="site-foot"><div className="campus-wrap"><span>{t(...siteName)}</span><span>{t('대덕캠퍼스 · 대전 궁동','Daedeok Campus · Gung-dong, Daejeon')}</span></div></footer>
    <button className="sos-button" onClick={()=>{setCopyStatus(null);setHelp(true);}}><CircleHelp size={21}/><strong>{sosLabel}</strong><span>SOS</span></button>
    {shop&&<Modal lang={lang} title={placeName(shop,lang)} close={()=>setShop(null)}><p>{shopCategory(shop,lang)} · {t('궁동 안내지도','Gung-dong guide map')} {shop.mapNumbers.map(p=>`#${p.id}`).join(', ')}</p><div className="filter-row detail-tags">{tags.filter(([k])=>shop[k]).map(([k,ko,en])=><span key={k}>{t(ko,en)}</span>)}</div><p>{shop.ramp?t('첨부 지도에는 입간판식 경사로가 표시되어 있어요. ','The guide shows a portable ramp. '):''}{t('현재 이용 가능 여부는 방문 전에 상점에 확인해 주세요.','Check current availability with the shop before visiting.')}</p><dl className="shop-details"><dt>{t('대표 메뉴','Signature menu')}</dt><dd>{shop.menu||unknown}</dd><dt>{t('가격','Price')}</dt><dd>{shop.price||unknown}</dd><dt>{t('영업시간','Hours')}</dt><dd>{shop.opens&&shop.closes?`${shop.opens} – ${shop.closes}`:unknown}</dd><dt>{t('전화번호','Phone')}</dt><dd>{shop.phone?<a href={`tel:${shop.phone}`}>{shop.phone}</a>:unknown}</dd></dl><a className="primary-button" href={naverSearch(`대전 궁동 ${shop.name}`)} target="_blank" rel="noreferrer">{t('네이버 지도에서 검색','Search on Naver Map')} <ExternalLink size={16}/></a></Modal>}
    {help&&<Modal lang={lang} title={`${sosLabel} (SOS)`} close={()=>setHelp(false)}><p>{t('이 화면에서 직접 전화할 수 있어요. 위치는 자동으로 전송되지 않아요.','Call directly from this screen. Your location is not sent automatically.')}</p><section className="gps-card"><h3><LocateFixed size={17}/>{t('현재 GPS 좌표','Current GPS coordinates')}</h3>{coords?<><output>{coordText}</output><p>{t(`위치 정확도 약 ${Math.round(coords.accuracy)}m`,`Accuracy: about ${Math.round(coords.accuracy)} m`)}</p></>:<p>{t('좌표를 보려면 위치 권한을 허용해 주세요.','Allow location access to see your coordinates.')}</p>}<div className="gps-actions"><button className="secondary-button" onClick={getHelpLocation}>{t('현재 위치 확인','Get location')}</button>{coords&&<button className="secondary-button" onClick={copyCoordinates}><Copy size={15}/>{t('좌표 복사','Copy coordinates')}</button>}</div>{copyStatus&&<p role="status">{t(...copyStatus)}</p>}</section><div className="phone-links">{([['0428215057','042-821-5057','장애학생지원센터','Disability Student Support Center'],['0428215119','042-821-5119','교내 경비실 (정문수위실)','Campus Security (Main Gate)'],['119','119','응급 상황 신고','Emergency services']] as const).map(([number,display,ko,en])=><a key={number} href={`tel:${number}`}><Phone size={18}/><span><strong>{t(ko,en)}</strong><small>{display}</small></span><ChevronRight size={17}/></a>)}</div><p className="source-links"><BookOpen size={15}/><a href="https://doumi.cnu.ac.kr/doumi/intro/location.do" target="_blank" rel="noreferrer">{t('지원센터 연락처 출처','Support center contact source')}</a><a href="https://plus.cnu.ac.kr/html/hub/gaffair/gaffair_060304.html" target="_blank" rel="noreferrer">{t('교내 비상 연락처 출처','Campus emergency contact source')}</a></p></Modal>}
  </div>;
}
