import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import { Info, Layers3, LocateFixed, MapPin, Minus, Plus, RotateCcw, Route, TriangleAlert } from 'lucide-react';
import { placeName, places, type Language, type Shop } from '../lib/campus';
import { campusBounds, campusCenter, campusGeodata, geodataRetrievedAt, type GeoPosition } from '../lib/campus-geodata';
import { fieldMapNotes, fieldReportDate } from '../lib/campus-field-reports';
import type { GeoPoint, WalkingRoute } from '../lib/routing-types';
import 'leaflet/dist/leaflet.css';
import './real-map.css';

export type MapLocation = { lat: number; lng: number; accuracy: number };
type Props = {
  lang: Language;
  /** Only real, sourced walking-network geometry is accepted here. */
  route?: WalkingRoute | null;
  activeStep?: number | null;
  /** Reframe a selected instruction only after an explicit user action. */
  stepViewRequest?: number;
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
const latLng = (p: GeoPoint): L.LatLngTuple => [p.lat, p.lng];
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
  const { lang, from, to, location, tracking, onLocate, buildingFilter, selected, shopList, viewRequest, route, activeStep, stepViewRequest } = props;
  const tr = (ko: string, en: string) => lang === 'en' ? en : ko;
  const host = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), tiles = useRef<L.TileLayer | null>(null);
  const markerLayer = useRef<L.LayerGroup | null>(null), locationLayer = useRef<L.LayerGroup | null>(null);
  const routeLayer = useRef<L.LayerGroup | null>(null), stepLayer = useRef<L.LayerGroup | null>(null);
  const fieldLayer = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<string, L.Marker>()), current = useRef(props), popupId = useRef<string | null>(null);
  const centeredLocation = useRef(false);
  const tileFailures = useRef(0);
  const cameraInitialized = useRef(false);
  const framedRoute = useRef<WalkingRoute | null | undefined>(null), framedRequest = useRef<number | undefined>(undefined);
  current.current = props;
  const [tileStatus, setTileStatus] = useState<TileStatus>('loading'), [zoom, setZoom] = useState(16);
  const [ready, setReady] = useState(false), [mapError, setMapError] = useState(false);
  const [showReports, setShowReports] = useState(true);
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
      const instance = L.map(host.current, {
        center: campusCenter, zoom: 16, minZoom: 8, maxZoom: 19, zoomControl: false,
        scrollWheelZoom: false, keyboard: true, touchZoom: true, dragging: true,
        zoomSnap: 0.5, bounceAtZoomLimits: false, zoomAnimation: !reduced, fadeAnimation: !reduced,
      });
      map.current = instance;
      instance.attributionControl.setPrefix(false);
      instance.fitBounds(campusBounds, { padding: [35, 35], animate: false, maxZoom: 17 });
      const layer = L.tileLayer(tileUrl, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>', updateWhenIdle: true, keepBuffer: 1 });
      tiles.current = layer;
      layer.on('loading', () => { tileFailures.current = 0; if (active) setTileStatus('loading'); });
      layer.on('tileerror', () => { tileFailures.current += 1; if (active) setTileStatus('error'); });
      layer.on('load', () => { if (active) setTileStatus(tileFailures.current ? 'error' : 'ready'); });
      layer.addTo(instance);
      routeLayer.current = L.layerGroup().addTo(instance);
      stepLayer.current = L.layerGroup().addTo(instance);
      fieldLayer.current = L.layerGroup().addTo(instance);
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
      routeLayer.current = null; stepLayer.current = null; framedRoute.current = null; framedRequest.current = undefined;
      fieldLayer.current = null;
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
      popup.append(textElement('p', point.kind === 'building' ? tr('건물 대표 위치 · 출입구 위치는 별도 확인', 'Building location · check the entrance separately') : point.kind === 'entrance' ? tr('지도에 등록된 출입 지점', 'Mapped access point') : tr('문 주변 보행로 기준점 · 정확한 출입 위치 미확인', 'Nearby mapped sidewalk · exact gate location unverified'), 'real-map-popup-note'));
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
    const layer = fieldLayer.current;
    if (!ready || !layer) return;
    layer.clearLayers();
    if (!showReports || shopView || buildingFilter) return;
    for (const note of fieldMapNotes) {
      if (note.kind === 'crossing' && zoom < 17) continue;
      const name = note.label[lang === 'ko' ? 0 : 1];
      if (note.coordinates && note.coordinates.length > 1) L.polyline(note.coordinates.map(latLng), {
        color: '#1854a5', weight: 3, dashArray: '3 9', opacity: .85, interactive: false,
        className: 'field-no-sidewalk-line',
      }).addTo(layer);
      const glyph = note.kind === 'ramp' ? '⑤' : note.kind === 'crossing' ? '≋' :
        note.kind === 'no-sidewalk' || note.kind === 'blocked' ? '×' : note.kind === 'approach' ? 'B' : '!';
      const element = textElement('span', glyph, `field-map-symbol is-${note.kind}`);
      const icon = L.divIcon({ className: 'field-map-marker', html: element, iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -14] });
      const marker = L.marker(latLng(note.point), { icon, title: name, alt: name, keyboard: true, zIndexOffset: note.kind === 'crossing' ? 400 : 800 });
      const popup = document.createElement('div'); popup.className = 'real-map-popup';
      popup.append(textElement('strong', name, 'real-map-popup-name'));
      popup.append(textElement('p', note.detail[lang === 'ko' ? 0 : 1], 'real-map-popup-note'));
      popup.append(textElement('p', tr(`사용자 지도 표시 · ${fieldReportDate}`, `User-supplied map · ${fieldReportDate}`), 'real-map-popup-note'));
      marker.bindPopup(popup, { minWidth: 210, maxWidth: 285 });
      marker.bindTooltip(textElement('span', name), { direction: 'top', className: 'real-map-tooltip' });
      marker.addTo(layer);
    }
  }, [ready, showReports, shopView, buildingFilter, zoom, lang]);

  useEffect(() => {
    const layer = routeLayer.current;
    if (!ready || !layer) return;
    layer.clearLayers();
    if (!route || route.coordinates.length < 2) return;
    const line = route.coordinates.map(latLng);
    L.polyline(line, { color: '#fff', weight: 11, opacity: 0.98, interactive: false, lineCap: 'round', lineJoin: 'round', className: 'real-route-halo' }).addTo(layer);
    const color = '#bd3f2d';
    const sections: Array<{ field: boolean; line: L.LatLngTuple[] }> = [];
    for (const segment of route.segments) {
      const field = segment.source === 'field-report', last = sections[sections.length - 1];
      if (last && last.field === field) last.line.push(latLng(segment.to));
      else sections.push({ field, line: [latLng(segment.from), latLng(segment.to)] });
    }
    for (const section of sections) L.polyline(section.line, { color, weight: 6, opacity: 1, interactive: false,
      dashArray: section.field ? '8 5' : undefined, lineCap: 'round', lineJoin: 'round',
      className: `real-route-line${route.guide ? ' is-reported-guide' : ''}${section.field ? ' is-traced' : ''}` }).addTo(layer);
    if (route.guide && showReports) for (const segment of route.segments) {
      if (segment.crossing) L.polyline([latLng(segment.from), latLng(segment.to)], { color: '#ffd400', weight: 7, opacity: 1,
        interactive: false, className: 'real-route-crossing' }).addTo(layer);
    }
    for (const [key, letter] of [['start', 'A'], ['end', 'B']] as const) {
      const endpoint = route[key];
      const name = key === 'start' ? tr('길 안내 시작 지점', 'Start of mapped route') : tr('길 안내 끝 지점', 'End of mapped route');
      const element = textElement('span', letter, `real-route-endpoint is-${key}`);
      const icon = L.divIcon({ className: 'real-route-endpoint-host', html: element, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16] });
      const marker = L.marker(latLng(endpoint.snapped), { icon, title: name, alt: name, keyboard: true, zIndexOffset: 950 });
      const popup = document.createElement('div'); popup.className = 'real-map-popup';
      popup.append(textElement('strong', name, 'real-map-popup-name'));
      popup.append(textElement('p', route.guide
        ? tr('공개 지도와 사용자 표시를 연결한 참고 경로의 지점입니다.', 'This point is on a reference route combining public map data and user annotations.')
        : tr('길 자료에 등록된 지점입니다.', 'This point lies on a path recorded in the route data.'), 'real-map-popup-note'));
      if (endpoint.kind === 'building' || endpoint.gapMeters > 3) {
        popup.append(textElement('p', tr(`선택한 위치와 약 ${Math.round(endpoint.gapMeters)}m 떨어져 있어요. 그 사이의 이동 구간과 실제 출입구는 안내 경로에 포함되지 않아요.`, `About ${Math.round(endpoint.gapMeters)} m from the selected location. The gap and the actual entrance are not included in the route.`), 'real-map-popup-note'));
      }
      marker.bindPopup(popup, { minWidth: 205, maxWidth: 275 });
      marker.bindTooltip(textElement('span', name), { direction: key === 'start' ? 'left' : 'right', className: 'real-map-tooltip' });
      marker.addTo(layer);
    }
  }, [ready, route, lang, showReports]);

  useEffect(() => {
    const layer = stepLayer.current;
    if (!ready || !layer) return;
    layer.clearLayers();
    const step = activeStep == null ? undefined : route?.steps[activeStep];
    if (!route || !step) return;
    const until = route.steps[(activeStep ?? 0) + 1]?.atMeters ?? route.meters;
    let walked = 0;
    const highlighted: L.LatLngTuple[] = [];
    for (const segment of route.segments) {
      const endMeters = walked + segment.meters;
      if (endMeters > step.atMeters + 0.1 && walked < until - 0.1) {
        if (!highlighted.length) highlighted.push(latLng(segment.from));
        highlighted.push(latLng(segment.to));
      }
      walked = endMeters;
    }
    if (highlighted.length > 1) L.polyline(highlighted, { color: '#c55a00', weight: 7, opacity: 1, interactive: false, lineCap: 'round', lineJoin: 'round', className: 'real-route-highlight' }).addTo(layer);
    L.circleMarker(latLng(step.point), { radius: 9, color: '#fff', weight: 3, fillColor: '#a94c00', fillOpacity: 1 })
      .bindTooltip(textElement('span', step.text[lang === 'ko' ? 0 : 1]), { direction: 'top', className: 'real-map-tooltip real-route-step-tooltip' }).addTo(layer);
  }, [ready, route, activeStep, lang]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const firstView = !cameraInitialized.current;
    cameraInitialized.current = true;
    const routeChanged = framedRoute.current !== route || framedRequest.current !== viewRequest;
    framedRoute.current = route; framedRequest.current = viewRequest;
    if (route && route.coordinates.length > 1 && (firstView || routeChanged)) {
      instance.fitBounds(L.latLngBounds(route.coordinates.map(latLng)), { padding: [65, 65], maxZoom: 18, animate: false });
      return;
    }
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
  }, [ready, from, to, selected, shopView, viewRequest, route]);

  useEffect(() => {
    if (!ready || !map.current || !stepViewRequest) return;
    const stepIndex = current.current.activeStep;
    const step = stepIndex == null ? undefined : current.current.route?.steps[stepIndex];
    if (step) map.current.setView(latLng(step.point), Math.max(17, map.current.getZoom()), { animate: false });
  }, [ready, stepViewRequest]);

  useEffect(() => {
    const instance = map.current, layer = locationLayer.current;
    if (!ready || !instance || !layer) return;
    layer.clearLayers();
    if (!tracking || !location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) { centeredLocation.current = false; return; }
    const accuracy = Number.isFinite(location.accuracy) ? Math.max(0, location.accuracy) : 0;
    const circle = L.circle(latLng(location), { radius: accuracy, color: '#1968d9', weight: 1, fillColor: '#3478db', fillOpacity: 0.12, interactive: false }).addTo(layer);
    L.circleMarker(latLng(location), { radius: 7, color: '#fff', weight: 3, fillColor: '#1764ce', fillOpacity: 1 }).bindTooltip(tr(`내 위치 · 정확도 약 ${Math.round(accuracy)}m`, `My location · about ${Math.round(accuracy)} m accuracy`), { direction: 'top' }).addTo(layer);
    if (!centeredLocation.current) {
      if (!current.current.route) instance.fitBounds(circle.getBounds(), { padding: [60, 60], maxZoom: 17, animate: false });
      centeredLocation.current = true;
    }
  }, [ready, tracking, location?.lat, location?.lng, location?.accuracy, lang]);

  function resetView() {
    if (shopView && position('town')) map.current?.setView(latLng(position('town')!), 16, { animate: false });
    else map.current?.fitBounds(campusBounds, { padding: [35, 35], maxZoom: 17, animate: false });
  }
  function showRoute() {
    if (route && route.coordinates.length > 1) map.current?.fitBounds(L.latLngBounds(route.coordinates.map(latLng)), { padding: [65, 65], maxZoom: 18, animate: false });
  }
  function retryTiles() { tileFailures.current = 0; setTileStatus('loading'); tiles.current?.redraw(); }

  return <section className="map-panel real-map-panel" aria-label={label}>
    <div className="map-panel-top real-map-heading"><strong><MapPin size={17} aria-hidden="true"/>{label}</strong><span className="real-map-badge">OpenStreetMap</span></div>
    {!shopView && !buildingFilter && <div className="field-map-toolbar"><button type="button" aria-pressed={showReports} onClick={() => setShowReports(value => !value)}><Layers3 size={16} aria-hidden="true"/>{showReports ? tr('현장 제보 표시 켜짐', 'Field reports shown') : tr('현장 제보 표시 꺼짐', 'Field reports hidden')}</button><span>{tr('⑤ 경사로 · × 인도 없음/막힘 · ! 급경사', '⑤ Ramp · × No sidewalk/blocked · ! Steep')}</span></div>}
    <div className={`real-map-surface${zoom >= 17 ? ' show-building-labels' : ''}`}>
      <div ref={host} className="real-map-canvas" role="region" aria-label={tr('실제 지도. 두 손가락으로 확대·축소할 수 있어요. 키보드 방향키로 이동하고 더하기·빼기 키로 확대·축소할 수 있어요.', 'Geographic map. Pinch with two fingers to zoom. Use arrow keys to pan and plus or minus keys to zoom.')} tabIndex={0}/>
      <div className="real-map-controls" aria-label={tr('지도 조작', 'Map controls')}>
        {onLocate && <button type="button" title={tracking ? tr('위치 표시 끄기','Hide my location') : tr('내 위치 표시','Show my location')} aria-label={tracking ? tr('위치 표시 끄기','Hide my location') : tr('내 위치 표시','Show my location')} aria-pressed={!!tracking} onClick={onLocate}><LocateFixed size={20} aria-hidden="true"/></button>}
        <div className="real-map-zoom-controls"><button type="button" aria-label={tr('지도 확대','Zoom in')} onClick={() => map.current?.zoomIn()} disabled={!ready || zoom >= 19}><Plus size={20} aria-hidden="true"/></button><button type="button" aria-label={tr('지도 축소','Zoom out')} onClick={() => map.current?.zoomOut()} disabled={!ready || zoom <= 8}><Minus size={20} aria-hidden="true"/></button></div>
        {route && <button type="button" title={tr('경로 전체 보기','Show full route')} aria-label={tr('경로 전체 보기','Show full route')} onClick={showRoute} disabled={!ready}><Route size={20} aria-hidden="true"/></button>}
        <button type="button" title={tr('전체 보기','Show full area')} aria-label={tr('지도 전체 보기','Show full map area')} onClick={resetView} disabled={!ready}><RotateCcw size={19} aria-hidden="true"/></button>
      </div>
      {tileStatus === 'loading' && !mapError && <div className="real-map-loading" role="status">{tr('지도 불러오는 중…','Loading map…')}</div>}
      {(tileStatus === 'error' || mapError) && <div className="real-map-load-error" role="status"><TriangleAlert size={18} aria-hidden="true"/><div><strong>{tr('지도 배경을 불러오지 못했어요','The map background could not load')}</strong><span>{tr('인터넷 연결을 확인하고 다시 시도해 주세요.','Check your connection and try again.')}</span></div>{!mapError && <button type="button" onClick={retryTiles}>{tr('다시 시도','Retry')}</button>}</div>}
    </div>
    <div className="real-map-legend"><strong><Layers3 size={16} aria-hidden="true"/>{tr('표시','Legend')}</strong><span><i className="real-legend-dot"/>{tr('건물·장소','Buildings & places')}</span>{!shopView && <><span><i className="real-legend-from"/>A · {tr('출발','Departure')}</span><span><i className="real-legend-to"/>B · {tr('도착','Destination')}</span></>}{route && <><span><i className={`real-legend-route${route.guide ? ' is-reported' : ''}`}/>{route.guide ? tr('제보 반영 경로','Reported route') : tr('계산 경로','Calculated route')}</span>{route.stats.fieldReportedMeters > 0 && <span><i className="real-legend-traced"/>{tr('점선: 지도 표시를 옮긴 구간','Dashed: traced from supplied map')}</span>}<span><i className="real-legend-route-end"/>{tr('길 위 안내 시작·끝','Route endpoints on path')}</span></>}{showReports && !shopView && !buildingFilter && <span><i className="real-legend-crossing"/>{tr('횡단 구간','Crossing')}</span>}<span className="real-map-gesture">{tr('끌어서 이동 · 두 손가락으로 확대·축소','Drag to pan · Pinch to zoom')}</span></div>
    {route && <p className="real-map-route-note"><Info size={16} aria-hidden="true"/><span>{tr('빈 원은 등록된 길 위의 안내 시작·끝입니다. 건물 출입구까지의 미확인 구간은 경로선에 포함하지 않았어요.', 'Hollow circles mark the route endpoints on mapped paths. Unverified approaches to building entrances are not drawn.')}</span></p>}
    {!!unlocatedSelection.length && <p className="real-map-selection-note" role="status"><Info size={16} aria-hidden="true"/><span>{tr(`${unlocatedNames}: 실제 위치를 확인 중이에요. 핀은 확인 후 표시합니다.`, `${unlocatedNames}: the geographic location is not confirmed. A pin will appear once verified.`)}</span></p>}
    {shopView && missingCount > 0 && <p className="real-map-selection-note"><Info size={16} aria-hidden="true"/><span>{tr('상점의 정확한 위치를 확인 중이에요. 목록에서 상점 정보를 선택하거나 외부 지도로 검색해 주세요.', 'Exact shop locations are not confirmed. Select a shop in the list or search an external map.')}</span></p>}
    <div className="real-map-footer"><span>{tr(`위치 등록 ${listedIds.length - missingCount}곳`, `${listedIds.length - missingCount} mapped places`)}{missingCount > 0 ? tr(` · 위치 확인 필요 ${missingCount}곳`, ` · ${missingCount} awaiting location verification`) : ''}</span><span>{tr('좌표 자료','Location data')} {geodataRetrievedAt.slice(0,10)}</span></div>
  </section>;
}
