import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import { Info, Layers3, LocateFixed, MapPin, Minus, Plus, RotateCcw, TriangleAlert } from 'lucide-react';
import { placeName, places, type Language, type RouteResult, type Shop } from '../lib/campus';
import { campusBounds, campusCenter, campusGeodata, geodataRetrievedAt, type GeoPosition } from '../lib/campus-geodata';
import 'leaflet/dist/leaflet.css';
import './real-map.css';

export type MapLocation = { lat: number; lng: number; accuracy: number };
type Props = {
  lang: Language;
  /** Legacy schematic routes are deliberately not rendered on the geographic map. */
  route?: RouteResult | null;
  from?: string;
  to?: string;
  location?: MapLocation | null;
  tracking?: boolean;
  onLocate?: () => void;
  onPlace?: (id: string) => void;
  onChooseEndpoint?: (id: string, kind: 'from' | 'to') => void;
  buildingFilter?: Set<string>;
  selected?: string | null;
  /** Reframe a submitted pair even when its place ids have not changed. */
  viewRequest?: number;
  shopList?: Shop[];
  onShop?: (shop: Shop) => void;
};
type TileStatus = 'loading' | 'ready' | 'error';
const tileUrl = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const facilityNames: Record<string, [string, string]> = {
  elevator: ['장애인용 승강기', 'Accessible elevator'], ramp: ['경사로', 'Ramp'],
  restroom: ['장애인 화장실', 'Accessible restroom'], parking: ['장애인 주차구역', 'Accessible parking'],
};
function position(id?: string | null): GeoPosition | undefined {
  const p = id ? campusGeodata[id] : undefined;
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? p : undefined;
}
const latLng = (p: GeoPosition | MapLocation): L.LatLngTuple => [p.lat, p.lng];
function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, value: string, className?: string) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (className) el.className = className;
  return el;
}
function markerIcon(id: string, lang: Language, from?: string, to?: string, selected?: string | null) {
  const place = places[id], endpoint = id === from ? 'from' : id === to ? 'to' : '';
  const element = document.createElement('span');
  element.className = `real-marker${endpoint ? ` is-${endpoint}` : ''}${selected === id ? ' is-selected' : ''}`;
  element.append(textElement('span', endpoint === 'from' ? 'A' : endpoint === 'to' ? 'B' : '', 'real-marker-dot'));
  element.append(textElement('span', endpoint ? placeName(place, lang) : place.code || placeName(place, lang), 'real-marker-label'));
  return L.divIcon({ className: 'real-marker-host', html: element, iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -18] });
}

export default function CampusMap(props: Props) {
  const { lang, from, to, location, tracking, onLocate, buildingFilter, selected, shopList, viewRequest } = props;
  const tr = (ko: string, en: string) => lang === 'en' ? en : ko;
  const host = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), tiles = useRef<L.TileLayer | null>(null);
  const markerLayer = useRef<L.LayerGroup | null>(null), locationLayer = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<string, L.Marker>()), current = useRef(props), popupId = useRef<string | null>(null);
  const centeredLocation = useRef(false);
  const tileFailures = useRef(0);
  const cameraInitialized = useRef(false);
  current.current = props;
  const [tileStatus, setTileStatus] = useState<TileStatus>('loading'), [zoom, setZoom] = useState(16);
  const [ready, setReady] = useState(false), [mapError, setMapError] = useState(false);
  const shopView = !!shopList;
  const listedIds = shopList ? shopList.map(s => `shop-${s.id}`) : Object.keys(places).filter(id => !places[id].outside && (!buildingFilter || buildingFilter.has(id)));
  const visibleIds = [...new Set([...listedIds, ...(!buildingFilter ? [from, to] : []), selected].filter((id): id is string => !!id && !!places[id]))];
  const markerKey = visibleIds.filter(id => position(id)).join('|');
  const missingCount = listedIds.filter(id => !position(id)).length;
  const unlocatedSelection = [...new Set([selected, ...(!buildingFilter && !shopView ? [from, to] : [])].filter((id): id is string => !!id && !!places[id] && !position(id)))];
  const unlocatedNames = unlocatedSelection.map(id => placeName(places[id], lang)).join(', ');
  const label = shopView ? tr('대덕캠퍼스·궁동 실제 지도', 'Daedeok Campus & Gung-dong map') : tr('대덕캠퍼스 실제 지도', 'Daedeok Campus map');

  useEffect(() => {
    if (!host.current) return;
    let active = true;
    tileFailures.current = 0;
    let observer: ResizeObserver | undefined;
    try {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const instance = L.map(host.current, { center: campusCenter, zoom: 16, minZoom: 8, maxZoom: 19, zoomControl: false, scrollWheelZoom: false, keyboard: true, zoomAnimation: !reduced, fadeAnimation: !reduced });
      map.current = instance;
      instance.attributionControl.setPrefix(false);
      instance.fitBounds(campusBounds, { padding: [35, 35], animate: false, maxZoom: 17 });
      const layer = L.tileLayer(tileUrl, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>', updateWhenIdle: true, keepBuffer: 1 });
      tiles.current = layer;
      layer.on('loading', () => { tileFailures.current = 0; if (active) setTileStatus('loading'); });
      layer.on('tileerror', () => { tileFailures.current += 1; if (active) setTileStatus('error'); });
      layer.on('load', () => { if (active) setTileStatus(tileFailures.current ? 'error' : 'ready'); });
      layer.addTo(instance);
      markerLayer.current = L.layerGroup().addTo(instance);
      locationLayer.current = L.layerGroup().addTo(instance);
      L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 95 }).addTo(instance);
      instance.on('zoomend', () => { if (active) setZoom(instance.getZoom()); });
      instance.on('popupclose', () => { popupId.current = null; });
      if ('ResizeObserver' in window) {
        observer = new ResizeObserver(() => { if (active) instance.invalidateSize({ pan: false }); });
        observer.observe(host.current);
      }
      setZoom(instance.getZoom()); setReady(true);
    } catch { setMapError(true); }
    return () => {
      active = false; observer?.disconnect(); tiles.current?.off(); map.current?.off(); map.current?.remove();
      map.current = null; tiles.current = null; markerLayer.current = null; locationLayer.current = null;
      markers.current.clear(); centeredLocation.current = false; cameraInitialized.current = false;
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current || !markerLayer.current) return;
    const wasOpen = popupId.current;
    markerLayer.current.clearLayers(); markers.current.clear(); popupId.current = wasOpen;
    for (const id of markerKey ? markerKey.split('|') : []) {
      const point = position(id), place = places[id];
      if (!point || !place) continue;
      const name = placeName(place, lang);
      const marker = L.marker(latLng(point), { icon: markerIcon(id, lang, from, to, selected), title: name, alt: name, keyboard: true, riseOnHover: true, zIndexOffset: id === selected ? 900 : id === from || id === to ? 700 : 0 });
      const popup = document.createElement('div'); popup.className = 'real-map-popup';
      if (place.code) popup.append(textElement('span', place.code, 'real-map-popup-code'));
      popup.append(textElement('strong', name, 'real-map-popup-name'));
      popup.append(textElement('p', point.kind === 'building' ? tr('건물 대표 위치 · 출입구 위치는 별도 확인', 'Building location · check the entrance separately') : point.kind === 'entrance' ? tr('지도에 등록된 출입 지점', 'Mapped access point') : tr('지도에 등록된 장소', 'Mapped place'), 'real-map-popup-note'));
      if (place.facilities?.length) {
        popup.append(textElement('p', place.facilities.map(key => facilityNames[key]?.[lang === 'ko' ? 0 : 1] || key).join(' · '), 'real-map-popup-facilities'));
        popup.append(textElement('p', tr('편의시설은 기존 안내지도 표기입니다. 현재 상태를 확인해 주세요.', 'Facilities are symbols from the supplied guide. Check current conditions.'), 'real-map-popup-note'));
      }
      try {
        const url = new URL(point.source);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
          const source = textElement('a', tr('위치 정보 출처 보기', 'View location source'), 'real-map-popup-source');
          source.href = url.href; source.target = '_blank'; source.rel = 'noopener noreferrer'; popup.append(source);
        }
      } catch { /* Never use an invalid source as a link. */ }
      if (current.current.onChooseEndpoint) {
        const actions = document.createElement('div'); actions.className = 'real-map-popup-actions';
        for (const kind of ['from', 'to'] as const) {
          const button = textElement('button', kind === 'from' ? tr('출발지로 지정', 'Set departure') : tr('도착지로 지정', 'Set destination'));
          button.type = 'button'; button.className = kind === 'to' ? 'is-primary' : '';
          button.addEventListener('click', () => { popupId.current = id; current.current.onChooseEndpoint?.(id, kind); });
          actions.append(button);
        }
        popup.append(actions);
      }
      const shop = current.current.shopList?.find(s => `shop-${s.id}` === id);
      if (shop && current.current.onShop) {
        const details = textElement('button', tr('상점 정보 보기', 'Shop details'), 'real-map-shop-details');
        details.type = 'button'; details.addEventListener('click', () => current.current.onShop?.(shop)); popup.append(details);
      }
      marker.bindPopup(popup, { minWidth: 215, maxWidth: 290, autoPanPadding: [24, 45], closeButton: true });
      marker.bindTooltip(textElement('span', name), { direction: 'top', offset: [0, -18], className: 'real-map-tooltip' });
      marker.on('click', () => { popupId.current = id; current.current.onPlace?.(id); });
      marker.on('popupopen', () => { popupId.current = id; });
      marker.addTo(markerLayer.current); markers.current.set(id, marker);
    }
    const activeId = selected === undefined ? wasOpen : selected;
    if (activeId) markers.current.get(activeId)?.openPopup();
  }, [ready, markerKey, lang, from, to, selected]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const firstView = !cameraInitialized.current;
    cameraInitialized.current = true;
    const focus = position(selected);
    if (focus) {
      instance.setView(latLng(focus), Math.max(17, instance.getZoom()), { animate: false });
      markers.current.get(selected!)?.openPopup(); return;
    }
    if (firstView) {
      instance.fitBounds(campusBounds, { padding: [35, 35], maxZoom: 17, animate: false });
      return;
    }
    const ends = [position(from), position(to)].filter((p): p is GeoPosition => !!p);
    if (!shopView && ends.length > 1) instance.fitBounds(L.latLngBounds(ends.map(latLng)), { padding: [65, 65], maxZoom: 17, animate: false });
    else if (!shopView && ends.length === 1) instance.setView(latLng(ends[0]), 17, { animate: false });
    else if (shopView && position('town')) instance.setView(latLng(position('town')!), 16, { animate: false });
    else instance.fitBounds(campusBounds, { padding: [35, 35], maxZoom: 17, animate: false });
  }, [ready, from, to, selected, shopView, viewRequest]);

  useEffect(() => {
    const instance = map.current, layer = locationLayer.current;
    if (!ready || !instance || !layer) return;
    layer.clearLayers();
    if (!tracking || !location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) { centeredLocation.current = false; return; }
    const accuracy = Number.isFinite(location.accuracy) ? Math.max(0, location.accuracy) : 0;
    const circle = L.circle(latLng(location), { radius: accuracy, color: '#1968d9', weight: 1, fillColor: '#3478db', fillOpacity: 0.12, interactive: false }).addTo(layer);
    L.circleMarker(latLng(location), { radius: 7, color: '#fff', weight: 3, fillColor: '#1764ce', fillOpacity: 1 }).bindTooltip(tr(`내 위치 · 정확도 약 ${Math.round(accuracy)}m`, `My location · about ${Math.round(accuracy)} m accuracy`), { direction: 'top' }).addTo(layer);
    if (!centeredLocation.current) { instance.fitBounds(circle.getBounds(), { padding: [60, 60], maxZoom: 17, animate: false }); centeredLocation.current = true; }
  }, [ready, tracking, location?.lat, location?.lng, location?.accuracy, lang]);

  function resetView() {
    if (shopView && position('town')) map.current?.setView(latLng(position('town')!), 16, { animate: false });
    else map.current?.fitBounds(campusBounds, { padding: [35, 35], maxZoom: 17, animate: false });
  }
  function retryTiles() { tileFailures.current = 0; setTileStatus('loading'); tiles.current?.redraw(); }

  return <section className="map-panel real-map-panel" aria-label={label}>
    <div className="map-panel-top real-map-heading"><strong><MapPin size={17} aria-hidden="true"/>{label}</strong><span className="real-map-badge">OpenStreetMap</span></div>
    <div className={`real-map-surface${zoom >= 17 ? ' show-building-labels' : ''}`}>
      <div ref={host} className="real-map-canvas" role="region" aria-label={tr('실제 지도. 방향키로 이동하고 더하기·빼기 키로 확대·축소할 수 있어요.', 'Geographic map. Use arrow keys to pan and plus or minus keys to zoom.')} tabIndex={0}/>
      <div className="real-map-controls" aria-label={tr('지도 조작', 'Map controls')}>
        {onLocate && <button type="button" title={tracking ? tr('위치 표시 끄기','Hide my location') : tr('내 위치 표시','Show my location')} aria-label={tracking ? tr('위치 표시 끄기','Hide my location') : tr('내 위치 표시','Show my location')} aria-pressed={!!tracking} onClick={onLocate}><LocateFixed size={20} aria-hidden="true"/></button>}
        <div className="real-map-zoom-controls"><button type="button" aria-label={tr('지도 확대','Zoom in')} onClick={() => map.current?.zoomIn()} disabled={!ready || zoom >= 19}><Plus size={20} aria-hidden="true"/></button><button type="button" aria-label={tr('지도 축소','Zoom out')} onClick={() => map.current?.zoomOut()} disabled={!ready || zoom <= 8}><Minus size={20} aria-hidden="true"/></button></div>
        <button type="button" title={tr('전체 보기','Show full area')} aria-label={tr('지도 전체 보기','Show full map area')} onClick={resetView} disabled={!ready}><RotateCcw size={19} aria-hidden="true"/></button>
      </div>
      {tileStatus === 'loading' && !mapError && <div className="real-map-loading" role="status">{tr('지도 불러오는 중…','Loading map…')}</div>}
      {(tileStatus === 'error' || mapError) && <div className="real-map-load-error" role="status"><TriangleAlert size={18} aria-hidden="true"/><div><strong>{tr('지도 배경을 불러오지 못했어요','The map background could not load')}</strong><span>{tr('인터넷 연결을 확인하고 다시 시도해 주세요.','Check your connection and try again.')}</span></div>{!mapError && <button type="button" onClick={retryTiles}>{tr('다시 시도','Retry')}</button>}</div>}
    </div>
    <div className="real-map-legend"><strong><Layers3 size={16} aria-hidden="true"/>{tr('표시','Legend')}</strong><span><i className="real-legend-dot"/>{tr('건물·장소','Buildings & places')}</span>{!shopView && <><span><i className="real-legend-from"/>A · {tr('출발','Departure')}</span><span><i className="real-legend-to"/>B · {tr('도착','Destination')}</span></>}<span className="real-map-gesture">{tr('끌어서 이동 · 두 손가락으로 확대','Drag to pan · Pinch to zoom')}</span></div>
    {!!unlocatedSelection.length && <p className="real-map-selection-note" role="status"><Info size={16} aria-hidden="true"/><span>{tr(`${unlocatedNames}: 실제 위치를 확인 중이에요. 핀은 확인 후 표시합니다.`, `${unlocatedNames}: the geographic location is not confirmed. A pin will appear once verified.`)}</span></p>}
    {shopView && missingCount > 0 && <p className="real-map-selection-note"><Info size={16} aria-hidden="true"/><span>{tr('상점의 정확한 위치를 확인 중이에요. 목록에서 상점 정보를 선택하거나 외부 지도로 검색해 주세요.', 'Exact shop locations are not confirmed. Select a shop in the list or search an external map.')}</span></p>}
    <div className="real-map-footer"><span>{tr(`위치 등록 ${listedIds.length - missingCount}곳`, `${listedIds.length - missingCount} mapped places`)}{missingCount > 0 ? tr(` · 위치 확인 필요 ${missingCount}곳`, ` · ${missingCount} awaiting location verification`) : ''}</span><span>{tr('좌표 자료','Location data')} {geodataRetrievedAt.slice(0,10)}</span></div>
  </section>;
}
