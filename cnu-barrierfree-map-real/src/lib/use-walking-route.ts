import { useEffect, useState } from 'react';
import { campusGeodata } from './campus-geodata';
import { campusEntrances } from './campus-entrances';
import { findWalkingRoute, loadWalkingNetwork } from './walking-route';
import type { GeoPoint, RouteEndpointInput, RouteFailureCode, RoutingOptions, WalkingRoute } from './routing-types';

export type RoutePlan = {
  from: string;
  to: string;
  submitted: boolean;
  currentStart: boolean;
  origin: GeoPoint | null;
  fromEntrance: string;
  toEntrance: string;
  revision: number;
};

type RouteState = {
  key: string;
  phase: 'idle' | 'loading' | 'ready' | 'error';
  route: WalkingRoute | null;
  error: readonly [string, string] | null;
  errorKind: RouteFailureCode | null;
};

export function routeEndpoint(id: string, entranceId: string): RouteEndpointInput | null {
  const entrance = campusEntrances[id]?.find(item => item.id === entranceId);
  if (entrance) return { point: { lat: entrance.lat, lng: entrance.lng }, kind: 'entrance', nodeId: entrance.nodeId };
  const geo = campusGeodata[id];
  return geo ? { point: { lat: geo.lat, lng: geo.lng }, kind: geo.kind === 'landmark' ? 'point' : 'building', nodeId: geo.nodeId } : null;
}

/** A sourced door can still have an unmapped approach; the result must expose that gap. */
export function preferredEntrance(id: string, wheelchair: boolean): string {
  const entrances = (campusEntrances[id] ?? []).filter(item =>
    !wheelchair || (item.wheelchair !== 'no' && !item.connectedToSteps && !item.fieldReport?.avoidForWheelchair));
  const chosen = entrances.find(item => item.fieldReport?.recommended) ?? entrances.find(item => item.wheelchair === 'yes') ??
    entrances.find(item => item.main && item.connected) ?? entrances.find(item => item.connected);
  return chosen?.id ?? '';
}

export function preferredDeparture(id: string, wheelchair: boolean): string {
  return campusEntrances[id]?.find(item => item.fieldReport?.recommended && !item.connectedToSteps && item.wheelchair !== 'no')?.id
    ?? preferredEntrance(id, wheelchair);
}

export function useWalkingRoute(plan: RoutePlan, options: RoutingOptions): RouteState {
  const key = JSON.stringify([plan, options]);
  const [state, setState] = useState<RouteState>({ key: '', phase: 'idle', route: null, error: null, errorKind: null });

  useEffect(() => {
    let canceled = false;
    if (!plan.submitted) return;
    const from: RouteEndpointInput | null = plan.currentStart
      ? (plan.origin ? { point: plan.origin, kind: 'location' } : null)
      : routeEndpoint(plan.from, plan.fromEntrance);
    const to = routeEndpoint(plan.to, plan.toEntrance);
    if (!from || !to) {
      setState({ key, phase: 'error', route: null, errorKind: 'invalid-location', error: [
        '선택한 장소의 실제 위치가 아직 확인되지 않았어요. 좌표가 확인된 교내 건물을 선택해 주세요.',
        'The selected place has no confirmed location. Choose a campus building with sourced coordinates.',
      ] });
      return;
    }
    setState({ key, phase: 'loading', route: null, error: null, errorKind: null });
    loadWalkingNetwork().then(network => {
      if (canceled) return;
      // This pair uses the reported sidewalk sides and crossing sequence. Do not
      // silently replace it with an unreported vehicle-road shortcut.
      const reportedPair = !plan.currentStart &&
        ((plan.from === 'E10-1' && plan.to === 'W10') || (plan.from === 'W10' && plan.to === 'E10-1'));
      const result = findWalkingRoute(network, from, to, { ...options, fieldGuide: reportedPair ? 'e10-w10' : undefined });
      if (canceled) return;
      setState(result.ok
        ? { key, phase: 'ready', route: result.route, error: null, errorKind: null }
        : { key, phase: 'error', route: null, error: result.message, errorKind: result.code });
    }).catch(() => {
      if (!canceled) setState({ key, phase: 'error', route: null, errorKind: 'no-network', error: [
        '보행로 자료를 불러오지 못했어요. 인터넷 연결을 확인하고 길찾기를 다시 눌러 주세요.',
        'Walking-path data could not be loaded. Check your connection and try finding the route again.',
      ] });
    });
    return () => { canceled = true; };
  }, [key]); // The complete immutable request is encoded in key; discard superseded results.

  if (!plan.submitted) return { key, phase: 'idle', route: null, error: null, errorKind: null };
  return state.key === key ? state : { key, phase: 'loading', route: null, error: null, errorKind: null };
}
