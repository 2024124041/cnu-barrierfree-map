import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Accessibility, Building2, ChevronDown, ChevronRight, CircleParking, DoorOpen, MapPin, Search, Toilet, type LucideIcon } from 'lucide-react';
import { buildings, type Facility } from '../lib/campus-buildings';
import { campusGeodata } from '../lib/campus-geodata';
import { placeName, places, searchPlaces, shops, type Language, type Place, type Shop } from '../lib/campus';

export const text=(lang:Language,...[ko,en]:readonly [string,string])=>lang==='en'?en:ko;
export const labels:Record<Facility,readonly [string,string]> = { elevator:['장애인용 승강기','Accessible elevator'], ramp:['경사로','Ramp'], restroom:['장애인 화장실','Accessible restroom'], parking:['장애인 주차구역','Accessible parking'] };
const facilityIcons:Record<Facility,LucideIcon> = { elevator:DoorOpen, ramp:Accessibility, restroom:Toilet, parking:CircleParking };
export const tags = [['ramp','#경사로있음','#Ramp'],['braille','#점자메뉴판','#BrailleMenu'],['groundFloor','#1층매장','#GroundFloor']] as const;
export const shopTagText=(shop:Shop,lang:Language)=>tags.filter(([k])=>shop[k]).map(([,ko,en])=>text(lang,ko,en).slice(1)).join(', ');
export const facilityText=(p:Place,lang:Language)=>(p.facilities??[]).map(k=>text(lang,...labels[k])).join(', ');

export type PlaceValue = {id?:string;query:string};
export function PlaceField({kind,lang,value,onChange,open,setOpen}:{kind:'departure'|'destination';lang:Language;value:PlaceValue;onChange:(v:PlaceValue)=>void;open:boolean;setOpen:(v:boolean)=>void}) {
  const id=useId(), input=useRef<HTMLInputElement>(null);
  const [active,setActive]=useState(-1);
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  const label=kind==='departure'?t('출발지','Departure'):t('도착지','Destination');
  const matches=open?searchPlaces(value.id?'':value.query):[];
  const listId=`${id}-choices`;
  const select=(id:string)=>{onChange({id,query:''});setActive(-1);setOpen(false);};
  useEffect(()=>{if(open&&active>=0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({block:'nearest'});},[active,listId,open]);
  function keyDown(e:KeyboardEvent<HTMLInputElement>){
    if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);setActive(-1);}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault(); if(!open){setOpen(true);setActive(0);return;}
      setActive(a=>matches.length?Math.max(0,Math.min(matches.length-1,a+(e.key==='ArrowDown'?1:-1))):-1);
    }
    if(e.key==='Enter'&&open&&active>=0&&matches[active]){e.preventDefault();select(matches[active]);}
  }
  return <div className="place-field" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){setOpen(false);setActive(-1);}}}>
    <label className="location-field">{kind==='departure'?<span className="field-dot"/>:<MapPin size={16} className="field-pin" aria-hidden="true"/>}<span className="field-content"><span>{label}</span><input ref={input} name={kind} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId} aria-activedescendant={open&&active>=0&&matches[active]?`${listId}-${active}`:undefined} autoComplete="off" value={value.id?placeName(places[value.id],lang):value.query} onFocus={e=>{setOpen(true);if(value.id)e.target.select();}} onClick={()=>setOpen(true)} onKeyDown={keyDown} onChange={e=>{onChange({query:e.target.value});setActive(-1);setOpen(true);}} placeholder={t('건물명·동 번호·상점명…','Building, code or shop…')}/></span><Search size={16} aria-hidden="true"/></label>
    <button className="place-list-toggle" type="button" aria-expanded={open} aria-controls={listId} onClick={()=>{if(open){setOpen(false);}else{input.current?.focus();setOpen(true);}setActive(-1);}}><span>{label} · {t('목록에서 선택','Browse places')}</span><ChevronDown size={14} aria-hidden="true"/></button>
    <div hidden={!open} className="place-popup"><p className="place-count" role="status">{t(`장소 ${matches.length}곳`,` ${matches.length} places`)}</p><div role="listbox" id={listId} aria-label={label} className="place-options">{matches.map((key,i)=>{const p=places[key];return <div id={`${listId}-${i}`} key={key} role="option" aria-selected={value.id===key} className={`place-option${i===active?' keyboard-active':''}`} onMouseDown={e=>e.preventDefault()} onClick={()=>select(key)}><span className="place-code">{p.code??(p.shopId?`#${p.shopId}`:<MapPin size={13}/>)}</span><span><strong>{placeName(p,lang)}</strong><small>{p.shopId?t('궁동 상점','Gung-dong shop'):p.outside?t('교외 거점','Off-campus landmark'):t('교내','Campus')}{!campusGeodata[key]&&` · ${t('지도 위치 확인 필요','Map location unverified')}`}</small></span></div>;})}</div>{!matches.length&&<p className="place-empty">{t('일치하는 장소가 없어요. 다른 이름이나 동 번호를 입력해 보세요.','No matches. Try another name or building code.')}</p>}</div>
  </div>;
}

export function PlaceInfo({place,lang,title}:{place:Place;lang:Language;title?:string}){
  const shop=place.shopId?shops.find(s=>s.id===place.shopId):null;
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  return <article className="place-info"><div className="place-info-title">{title&&<span className="place-role">{title}</span>}<h3>{placeName(place,lang)}</h3>{place.code&&<span className="shop-index">{place.code}</span>}</div>
    {place.facilities?.length?<ul className="facility-list">{place.facilities.map(key=>{const Icon=facilityIcons[key];return <li key={key} className={`facility-${key}`}><Icon size={15} aria-hidden="true"/>{t(...labels[key])}</li>;})}</ul>:shop?<ul className="facility-list">{shop.ramp&&<li className="facility-ramp"><Accessibility size={15}/>{t('입간판식 경사로','Portable ramp')}</li>}{shop.braille&&<li><span aria-hidden="true">⠿</span>{t('점자 메뉴판','Braille menu')}</li>}</ul>:<p>{t('지도에 표기된 편의시설 심볼이 없어요.','No accessibility symbols are shown on the map for this location.')}</p>}
  </article>;
}

export function BuildingsDirectory({lang,selected,select,query,onQuery,filters,setFilters,visible}:{lang:Language;selected:string|null;select:(id:string)=>void;query:string;onQuery:(v:string)=>void;filters:Facility[];setFilters:(v:Facility[])=>void;visible:Set<string>}) {
  const t=(...pair:readonly [string,string])=>text(lang,...pair);
  return <section className="shop-sidebar building-sidebar"><div className="card-heading"><span className="section-icon"><Building2 size={20}/></span><div><h2>{t('건물 찾기','Find a building')}</h2><p>{t('첨부 지도에 표기된 편의시설을 확인해 보세요.','Browse accessibility symbols from the campus map.')}</p></div></div>
    <label className="shop-search"><Search size={18}/><span className="sr-only">{t('건물명 또는 동 번호','Building name or code')}</span><input name="building" autoComplete="off" placeholder={t('건물명 또는 동 번호…','Building name or code…')} value={query} onChange={e=>onQuery(e.target.value)}/></label>
    <div className="filter-row" aria-label={t('편의시설 필터','Accessibility features')}>{(Object.keys(labels) as Facility[]).map(key=><button key={key} type="button" aria-pressed={filters.includes(key)} onClick={()=>setFilters(filters.includes(key)?filters.filter(v=>v!==key):[...filters,key])}>{t(...labels[key])}</button>)}</div>
    <p className="shop-count" aria-live="polite">{t(`건물 ${visible.size}곳`,`${visible.size} buildings`)}</p>
    <div className="shop-results">{visible.size?buildings.filter(b=>visible.has(b.code)).map(b=><button className="shop-row" key={b.code} aria-pressed={selected===b.code} onClick={()=>select(b.code)}><span className="shop-index">{b.code}</span><span><strong>{placeName(b,lang)}</strong><small>{facilityText(b,lang)||t('지도에 표기 없음','No symbols on the map')}{!campusGeodata[b.code]&&` · ${t('지도 위치 확인 필요','Map location unverified')}`}</small></span><ChevronRight size={17}/></button>):<p className="empty-shops">{t('조건에 맞는 건물이 없어요. 검색어나 필터를 바꿔 보세요.','No buildings match. Try another search or filter.')}</p>}</div>
  </section>;
}
