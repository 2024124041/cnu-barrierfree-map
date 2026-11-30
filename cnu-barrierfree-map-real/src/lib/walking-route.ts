import type {
  FieldGuide, GeoPoint, OsmTags, RouteEndpoint, RouteEndpointInput, RouteFailureCode, RouteProgress,
  RouteSearchResult, RouteSegment, RouteStep, RouteWarning, RoutingOptions, WalkingNetwork, WalkingRoute,
} from './routing-types';
import { applyCampusFieldReports } from './campus-field-reports';

export type { GeoPoint, RouteEndpointInput, RouteProgress, RouteSearchResult, RouteStep, RoutingOptions, WalkingNetwork, WalkingRoute } from './routing-types';

const EARTH_RADIUS = 6_371_008.8;
const radians = (degrees: number) => degrees * Math.PI / 180;
const degrees = (r: number) => r * 180 / Math.PI;
const acceptedAccess = new Set(['yes', 'designated', 'official', 'permissive']);
const ordinaryRoads = new Set(['service', 'residential', 'living_street', 'unclassified', 'tertiary', 'tertiary_link', 'secondary', 'secondary_link', 'primary', 'primary_link']);
const pedestrianWays = new Set(['footway', 'pedestrian', 'path', 'steps', 'track']);
const wheelchairTagged = (tags: OsmTags) => tags.wheelchair === 'yes' || tags.wheelchair === 'designated';

/** Great-circle distance, in metres. This does not turn an unmapped gap into a route. */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = radians(b.lat - a.lat), dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const validPoint = (p: GeoPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const withinBounds = (p: GeoPoint, network: WalkingNetwork) => p.lat >= network.bounds[0][0] && p.lat <= network.bounds[1][0] && p.lng >= network.bounds[0][1] && p.lng <= network.bounds[1][1];

function project(point: GeoPoint, a: GeoPoint, b: GeoPoint) {
  // Local equirectangular projection is appropriate for this campus-size data set.
  const cos = Math.cos(radians((a.lat + b.lat + point.lat) / 3));
  const x = radians(b.lng - a.lng) * cos, y = radians(b.lat - a.lat);
  const px = radians(point.lng - a.lng) * cos, py = radians(point.lat - a.lat);
  const t = Math.max(0, Math.min(1, (px * x + py * y) / (x * x + y * y || 1)));
  const snapped = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  return { point: snapped, t, gap: distanceMeters(point, snapped) };
}

function gradePercent(value?: string): number | null {
  if (!value) return null;
  const clean = value.trim();
  if (!/^[+-]?\d+(?:\.\d+)?\s*(?:%|°)?$/.test(clean)) return null;
  const n = Number.parseFloat(clean);
  return clean.endsWith('°') ? Math.tan(radians(n)) * 100 : n;
}

function metres(value?: string): number | null {
  if (!value || !/^\s*\d+(?:\.\d+)?\s*(?:m|cm)?\s*$/.test(value)) return null;
  return Number.parseFloat(value) / (value.trim().endsWith('cm') ? 100 : 1);
}

function footAllowed(tags: OsmTags): boolean {
  // Conditional/time-dependent access needs live evaluation; exclude it for this static snapshot.
  if (Object.keys(tags).some(key => /^(?:foot|access|oneway:foot)(?::(?:forward|backward))?:conditional$/.test(key))) return false;
  const access = tags.foot ?? tags.access;
  if (access && !acceptedAccess.has(access)) return false;
  return !['yes', '1', 'true'].includes(tags.locked ?? '');
}

function nodeAllowed(tags: OsmTags, options: RoutingOptions): boolean {
  if (!footAllowed(tags)) return false;
  const barrier = tags.barrier;
  if (barrier && !['no', 'entrance', 'kerb', 'gate', 'lift_gate', 'swing_gate', 'bollard', 'cycle_barrier', 'kissing_gate', 'stile', 'turnstile'].includes(barrier)) return false;
  if (options.profile !== 'wheelchair') return true;
  if (tags['wheelchair:conditional']) return false;
  if (tags.ford && tags.ford !== 'no') return false;
  if (tags['cnu:wheelchair'] === 'no' || tags.wheelchair === 'no' || tags.wheelchair === 'limited' || tags.highway === 'steps') return false;
  if (['stile', 'turnstile', 'kissing_gate'].includes(barrier ?? '')) return false;
  if (['gate', 'lift_gate', 'swing_gate', 'cycle_barrier'].includes(barrier ?? '') && !wheelchairTagged(tags)) return false;
  if (tags.kerb === 'raised' || tags.kerb === 'yes') return false;
  const kerb = metres(tags['kerb:height']);
  if (kerb !== null && kerb > 0.03) return false;
  const width = metres(tags.maxwidth ?? tags.width);
  if (width !== null && width < 0.9) return false;
  return true;
}

function wayAllowed(tags: OsmTags, options: RoutingOptions): boolean {
  if (!footAllowed(tags) || tags.area === 'yes' || tags.indoor === 'yes' || tags.indoor === 'corridor') return false;
  // Escalator/moving-walkway direction and current operation need a separate model.
  if (tags.conveying && tags.conveying !== 'no') return false;
  if (tags.construction && tags.construction !== 'no') return false;
  if (tags.proposed && tags.proposed !== 'no') return false;
  const highway = tags.highway;
  if (!pedestrianWays.has(highway) && !ordinaryRoads.has(highway)) {
    if (!['cycleway', 'bridleway', 'motorway', 'motorway_link', 'trunk', 'trunk_link'].includes(highway) || !acceptedAccess.has(tags.foot)) return false;
  }
  const grade = gradePercent(tags.incline);
  if (options.avoidSteep && grade !== null && Math.abs(grade) > 8) return false;
  if (options.profile !== 'wheelchair') return true;
  if (tags['wheelchair:conditional']) return false;
  if (tags.ford && tags.ford !== 'no') return false;
  if (tags['cnu:wheelchair'] === 'no' || highway === 'steps' || tags.wheelchair === 'no' || tags.wheelchair === 'limited') return false;
  if (options.verifiedOnly && !wheelchairTagged(tags)) return false;
  if (['sand', 'mud', 'deep_gravel', 'ground', 'grass', 'rock', 'rocks', 'dirt', 'woodchips', 'stepping_stones'].includes(tags.surface ?? '')) return false;
  if (tags.sac_scale && tags.sac_scale !== 'hiking') return false;
  if (['bad', 'very_bad', 'horrible', 'very_horrible', 'impassable'].includes(tags.smoothness ?? '')) return false;
  const width = metres(tags.width);
  if (width !== null && width < 0.9) return false;
  return true;
}

type NetworkNode = WalkingNetwork['nodes'][number];
type Edge = {
  index: number; a: NetworkNode; b: NetworkNode; meters: number; wayId: number; tags: OsmTags;
  forward: boolean; backward: boolean; weight: number;
  roadside?: [string, string]; reportedSteep: boolean;
};
type Arc = { to: number; edge: Edge; fromPoint: GeoPoint; toPoint: GeoPoint; meters: number; cost: number };
type Graph = { edges: Edge[]; adjacency: Map<number, Arc[]>; incident: Map<number, Edge[]>; nodes: Map<number, NetworkNode>; attached: Set<number> };
const graphCache = new WeakMap<WalkingNetwork, Map<string, Graph>>();
const edgeKey = (wayId: number, a: number, b: number) => `${wayId}:${Math.min(a, b)}:${Math.max(a, b)}`;

/** Guide edges must resolve to real adjacent nodes, including separately sourced local ways. */
function validatedGuide(network: WalkingNetwork, id: string): FieldGuide | null {
  const guide = network.fieldData?.guides.find(item => item.id === id);
  if (!guide?.edges.length) return null;
  const knownNodes = new Set(network.nodes.map(node => node.id));
  const existing = new Set<string>();
  for (const way of network.ways) {
    for (let i = 1; i < way.nodes.length; i++) {
      if (knownNodes.has(way.nodes[i - 1]) && knownNodes.has(way.nodes[i])) existing.add(edgeKey(way.id, way.nodes[i - 1], way.nodes[i]));
    }
  }
  return guide.edges.every(edge => edge.from !== edge.to && existing.has(edgeKey(edge.wayId, edge.from, edge.to))) ? guide : null;
}

function makeArc(to: number, edge: Edge, a: GeoPoint, b: GeoPoint): Arc {
  const meters = distanceMeters(a, b);
  return { to, edge, fromPoint: a, toPoint: b, meters, cost: meters * edge.weight };
}

function graphFor(network: WalkingNetwork, options: RoutingOptions): Graph {
  const key = JSON.stringify([options.profile, options.avoidSteep, options.verifiedOnly, options.fieldGuide ?? null]);
  let cache = graphCache.get(network);
  if (!cache) { cache = new Map(); graphCache.set(network, cache); }
  const cached = cache.get(key);
  if (cached) return cached;
  const graph: Graph = { edges: [], adjacency: new Map(), incident: new Map(), nodes: new Map(network.nodes.map(n => [n.id, n])), attached: new Set() };
  const guide = options.fieldGuide ? network.fieldData?.guides.find(item => item.id === options.fieldGuide) : undefined;
  // A requested but missing guide must never silently fall back to the unrestricted graph.
  const guideEdges = options.fieldGuide ? new Set((guide?.edges ?? []).map(edge => edgeKey(edge.wayId, edge.from, edge.to))) : null;
  const observations = new Map<string, Set<string>>();
  for (const observation of network.fieldData?.observations ?? []) {
    const id = edgeKey(observation.wayId, observation.from, observation.to), kinds = observations.get(id) ?? new Set<string>();
    kinds.add(observation.kind); observations.set(id, kinds);
  }
  const sides = new Map<string, [string, string]>();
  for (const item of guide ? [guide] : network.fieldData?.guides ?? []) {
    for (const edge of item.edges) if (edge.side) sides.set(edgeKey(edge.wayId, edge.from, edge.to), edge.side);
  }
  const add = (id: number, arc: Arc) => { const list = graph.adjacency.get(id) ?? []; list.push(arc); graph.adjacency.set(id, list); };
  for (const way of network.ways) {
    for (const id of way.nodes) graph.attached.add(id);
    if (!wayAllowed(way.tags, options)) continue;
    const oneWay = way.tags['oneway:foot'];
    if (oneWay && !['yes', 'no', '1', '0', 'true', 'false', '-1'].includes(oneWay)) continue;
    const directional = (tag?: string) => !tag || acceptedAccess.has(tag);
    const forward = oneWay !== '-1' && directional(way.tags['foot:forward']);
    const backward = !['yes', '1', 'true'].includes(oneWay ?? '') && directional(way.tags['foot:backward']);
    if (!forward && !backward) continue;
    for (let i = 1; i < way.nodes.length; i++) {
      const id = edgeKey(way.id, way.nodes[i - 1], way.nodes[i]);
      if (guideEdges && !guideEdges.has(id)) continue;
      const reports = observations.get(id);
      // User-reported missing sidewalks and blocked passages are not valid detours.
      if (reports?.has('no-sidewalk') || reports?.has('blocked') || (options.avoidSteep && reports?.has('steep'))) continue;
      const a = graph.nodes.get(way.nodes[i - 1]), b = graph.nodes.get(way.nodes[i]);
      if (!a || !b || a.id === b.id || !withinBounds(a, network) || !withinBounds(b, network) || !nodeAllowed(a.tags, options) || !nodeAllowed(b.tags, options)) continue;
      const length = distanceMeters(a, b);
      if (length < 0.01) continue;
      // Prefer pedestrian geometry over shared carriageways; displayed distance is never weighted.
      const weight = ordinaryRoads.has(way.tags.highway) ? 1.15 : way.tags.highway === 'steps' ? 1.15 : 1;
      const edge: Edge = { index: graph.edges.length, a, b, meters: length, wayId: way.id, tags: way.tags, forward, backward, weight,
        roadside: sides.get(id), reportedSteep: reports?.has('steep') ?? false };
      graph.edges.push(edge);
      for (const node of [a, b]) { const list = graph.incident.get(node.id) ?? []; list.push(edge); graph.incident.set(node.id, list); }
      if (forward) add(a.id, makeArc(b.id, edge, a, b));
      if (backward) add(b.id, makeArc(a.id, edge, b, a));
    }
  }
  cache.set(key, graph);
  return graph;
}

type Snap = { edge: Edge; point: GeoPoint; t: number; gap: number; nodeId: number | null };
function snapEndpoint(graph: Graph, input: RouteEndpointInput, options: RoutingOptions): Snap | 'restricted' | null {
  if (input.nodeId !== undefined) {
    const node = graph.nodes.get(input.nodeId);
    if (node && distanceMeters(node, input.point) < 1) {
      if (!nodeAllowed(node.tags, options)) return 'restricted';
      const incident = graph.incident.get(node.id);
      if (incident?.length) {
        const edge = incident[0];
        return { edge, point: { lat: node.lat, lng: node.lng }, t: edge.a.id === node.id ? 0 : 1, gap: distanceMeters(input.point, node), nodeId: node.id };
      }
      // A known entrance attached only to rejected ways must not jump across to a parallel footpath.
      if (graph.attached.has(node.id)) return 'restricted';
    }
  }
  let best: Snap | null = null;
  for (const edge of graph.edges) {
    const projected = project(input.point, edge.a, edge.b);
    if (!best || projected.gap < best.gap) {
      const nodeId = projected.t < 0.000001 ? edge.a.id : projected.t > 0.999999 ? edge.b.id : null;
      best = { edge, ...projected, nodeId };
    }
  }
  return best;
}

class MinHeap {
  private items: Array<{ id: number; cost: number }> = [];
  push(item: { id: number; cost: number }) {
    const list = this.items; list.push(item); let i = list.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (list[p].cost <= item.cost) break; list[i] = list[p]; i = p; }
    list[i] = item;
  }
  pop() {
    const list = this.items;
    if (!list.length) return undefined;
    const first = list[0], last = list.pop()!;
    if (list.length) {
      let i = 0;
      while (true) { let c = i * 2 + 1; if (c >= list.length) break; if (c + 1 < list.length && list[c + 1].cost < list[c].cost) c++; if (list[c].cost >= last.cost) break; list[i] = list[c]; i = c; }
      list[i] = last;
    }
    return first;
  }
}

function search(graph: Graph, start: Snap, end: Snap): Arc[] | null {
  const startId = start.nodeId ?? -1, endId = end.nodeId ?? -2;
  if (startId === endId) return [];
  const extras = new Map<number, Arc[]>();
  const add = (from: number, arc: Arc) => { const list = extras.get(from) ?? []; list.push(arc); extras.set(from, list); };
  const split = (snap: Snap, id: number) => {
    if (snap.nodeId !== null) return;
    const { edge, point } = snap;
    if (edge.forward) { add(edge.a.id, makeArc(id, edge, edge.a, point)); add(id, makeArc(edge.b.id, edge, point, edge.b)); }
    if (edge.backward) { add(edge.b.id, makeArc(id, edge, edge.b, point)); add(id, makeArc(edge.a.id, edge, point, edge.a)); }
  };
  split(start, startId); split(end, endId);
  if (start.edge.index === end.edge.index && start.nodeId === null && end.nodeId === null) {
    if ((end.t >= start.t && start.edge.forward) || (end.t <= start.t && start.edge.backward)) add(startId, makeArc(endId, start.edge, start.point, end.point));
  }
  const queue = new MinHeap(), costs = new Map<number, number>([[startId, 0]]), previous = new Map<number, { from: number; arc: Arc }>();
  queue.push({ id: startId, cost: 0 });
  let current;
  while ((current = queue.pop())) {
    if (current.cost !== costs.get(current.id)) continue;
    if (current.id === endId) {
      const path: Arc[] = []; let id = endId;
      while (id !== startId) { const prev = previous.get(id); if (!prev) return null; path.push(prev.arc); id = prev.from; }
      return path.reverse().filter(arc => arc.meters > 0.01);
    }
    for (const arc of [...(graph.adjacency.get(current.id) ?? []), ...(extras.get(current.id) ?? [])]) {
      const cost = current.cost + arc.cost;
      if (cost < (costs.get(arc.to) ?? Infinity)) { costs.set(arc.to, cost); previous.set(arc.to, { from: current.id, arc }); queue.push({ id: arc.to, cost }); }
    }
  }
  return null;
}

function bearing(a: GeoPoint, b: GeoPoint): number {
  const first = radians(a.lat), second = radians(b.lat), lng = radians(b.lng - a.lng);
  return (degrees(Math.atan2(Math.sin(lng) * Math.cos(second), Math.cos(first) * Math.sin(second) - Math.sin(first) * Math.cos(second) * Math.cos(lng))) + 360) % 360;
}

function stepsFor(segments: RouteSegment[], end: RouteEndpoint): RouteStep[] {
  const cardinalKo = ['북쪽', '북동쪽', '동쪽', '남동쪽', '남쪽', '남서쪽', '서쪽', '북서쪽'];
  const cardinalEn = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const entries: Array<{ index: number; at: number; kind: RouteStep['kind'] }> = [{ index: 0, at: 0, kind: 'start' }];
  let cumulative = 0, lastAt = 0;
  for (let i = 1; i < segments.length; i++) {
    cumulative += segments[i - 1].meters;
    const before = segments[i - 1], after = segments[i];
    const turn = ((bearing(after.from, after.to) - bearing(before.from, before.to) + 540) % 360) - 180;
    const meaningfulTurn = Math.abs(turn) >= 35 && after.meters >= 1 && before.meters >= 1;
    const roadsideChanged = before.roadside?.[0] !== after.roadside?.[0] || before.roadside?.[1] !== after.roadside?.[1];
    const feature = before.stairs !== after.stairs || before.crossing !== after.crossing || before.reportedSteep !== after.reportedSteep || roadsideChanged;
    const newRoad = after.name && after.name !== before.name && after.meters >= 10;
    if (feature || ((meaningfulTurn || newRoad) && cumulative - lastAt >= 5)) {
      const kind: RouteStep['kind'] = Math.abs(turn) >= 150 ? 'uturn' : meaningfulTurn ? turn > 0 ? 'right' : 'left' : 'straight';
      entries.push({ index: i, at: cumulative, kind }); lastAt = cumulative;
    }
  }
  const total = segments.reduce((sum, segment) => sum + segment.meters, 0);
  const result = entries.map((entry, i): RouteStep => {
    const segment = segments[entry.index], distance = (entries[i + 1]?.at ?? total) - entry.at;
    const rounded = Math.max(1, Math.round(distance));
    const nameKo = segment.name ? ` ${segment.name}을(를) 따라` : '', nameEn = segment.name ? ` on ${segment.name}` : '';
    const heading = Math.round(bearing(segment.from, segment.to) / 45) % 8;
    const actionKo = entry.kind === 'start' ? `${cardinalKo[heading]}으로 출발해` : entry.kind === 'left' ? '왼쪽으로 돌아' : entry.kind === 'right' ? '오른쪽으로 돌아' : entry.kind === 'uturn' ? '방향을 돌려' : '계속';
    const actionEn = entry.kind === 'start' ? `Head ${cardinalEn[heading]}` : entry.kind === 'left' ? 'Turn left' : entry.kind === 'right' ? 'Turn right' : entry.kind === 'uturn' ? 'Turn around' : 'Continue';
    const featureKo = segment.stairs ? ' 계단 구간입니다.' : segment.crossing ? ' 횡단 구간입니다. 신호와 차량을 확인하세요.' : '';
    const featureEn = segment.stairs ? ' This section has steps.' : segment.crossing ? ' Crossing ahead; check signals and traffic.' : '';
    // Side descriptions are absolute (for example, the library-side/north sidewalk).
    // They therefore stay true when the same guide is followed in reverse.
    const sideKo = segment.roadside ? ` ${segment.roadside[0]}.` : '', sideEn = segment.roadside ? ` ${segment.roadside[1]}.` : '';
    const slopeKo = segment.reportedSteep ? ' 급경사 제보 구간입니다. 경사 수치는 측정되지 않았어요.' : '';
    const slopeEn = segment.reportedSteep ? ' A steep slope has been reported here; the grade has not been measured.' : '';
    return { id: i, kind: entry.kind, point: segment.from, atMeters: entry.at, meters: distance, text: [`${actionKo}${nameKo} 약 ${rounded}m 이동하세요.${sideKo}${featureKo}${slopeKo}`, `${actionEn}${nameEn} for about ${rounded} m.${sideEn}${featureEn}${slopeEn}`] };
  });
  const near = end.kind === 'building' || end.gapMeters > 2;
  result.push({ id: result.length, kind: 'arrival', point: end.snapped, atMeters: total, meters: 0, text: near
    ? ['목적지 근처의 지도상 길에 도착합니다. 남은 진입 구간과 출입구는 현장에서 확인해 주세요.', 'Reach the mapped path near your destination. Check the final approach and entrance on site.']
    : ['선택한 지점의 지도상 길에 도착합니다.', 'Reach the mapped path at your selected point.'] });
  return result;
}

const failure = (code: RouteFailureCode, ko: string, en: string): RouteSearchResult => ({ ok: false, code, message: [ko, en] });

/** Use shared-node sourced ways only; field-traced geometry retains its separate provenance. */
export function findWalkingRoute(network: WalkingNetwork, from: RouteEndpointInput, to: RouteEndpointInput, options: RoutingOptions): RouteSearchResult {
  if (!validPoint(from.point) || !validPoint(to.point)) return failure('invalid-location', '위치 좌표를 확인할 수 없어요.', 'The location coordinates are invalid.');
  if (!withinBounds(from.point, network) || !withinBounds(to.point, network)) return failure('outside-area', '현재 길찾기는 충남대학교 대덕캠퍼스와 주변 지도 범위에서 이용할 수 있어요.', 'Routing is available within the mapped CNU Daedeok campus and nearby area.');
  const guide = options.fieldGuide ? validatedGuide(network, options.fieldGuide) : null;
  if (options.fieldGuide && !guide) return failure('field-guide-unavailable', '제보 경로의 연결 자료를 확인할 수 없어요. 경로 자료를 다시 불러온 뒤 시도해 주세요.', 'The reported route has missing connection data. Reload the route data and try again.');
  const fail = (code: RouteFailureCode, ko: string, en: string): RouteSearchResult => {
    if (guide && options.avoidSteep && network.fieldData?.observations.some(item => item.kind === 'steep')) {
      // Diagnose a slope cut by actually finding a connected route with the same
      // guide/access restrictions. Never replace it with an unrestricted vehicle-road detour.
      const alternative = findWalkingRoute(network, from, to, { ...options, avoidSteep: false });
      if (alternative.ok && alternative.route.segments.some(segment => segment.reportedSteep)) {
        return failure('reported-steep', '보내주신 경로에는 아리랑고개 급경사 제보 구간이 있어요. 급경사를 제외하면 이 경로가 이어지지 않으며, 같은 조건의 다른 보도 경로는 확인되지 않았어요.', 'The reported route includes a steep section at Arirang Pass. Excluding it breaks this route, and another sidewalk route under the same conditions has not been confirmed.');
      }
    }
    return failure(code, ko, en);
  };
  const graph = graphFor(network, options);
  if (!graph.edges.length) return options.profile === 'wheelchair' && options.verifiedOnly
    ? fail('no-tagged-route', '이 지역에는 휠체어 통행 가능 표시가 이어진 길 자료가 부족해요. 표시된 길만으로는 경로를 만들 수 없어요.', 'There is not enough connected wheelchair-tagged path data in this area to build a tagged-only route.')
    : fail('no-network', '선택한 조건으로 이용할 수 있는 지도상 길이 없어요. 조건을 바꾸거나 다른 장소를 선택해 주세요.', 'No mapped ways match these options. Change the options or select another place.');
  const first = snapEndpoint(graph, from, options), last = snapEndpoint(graph, to, options);
  if (first === 'restricted' || last === 'restricted') return fail('endpoint-restricted', '선택한 출입구는 계단·통행 제한 등으로 현재 조건에 맞는 길에 연결되지 않아요. 다른 출입구를 선택해 주세요.', 'The selected entrance connects only to ways excluded by these options, such as steps or access restrictions. Choose another entrance.');
  if (!first || first.gap > (from.kind === 'building' ? 120 : 60)) return fail('start-too-far', '출발지 근처에 연결할 수 있는 지도상 길이 없어요. 가까운 출입구나 다른 출발지를 선택해 주세요.', 'No mapped way is close enough to the starting point. Choose a nearby entrance or another starting point.');
  if (!last || last.gap > (to.kind === 'building' ? 120 : 60)) return fail('end-too-far', '도착지 근처에 연결할 수 있는 지도상 길이 없어요. 가까운 출입구나 다른 도착지를 선택해 주세요.', 'No mapped way is close enough to the destination. Choose a nearby entrance or another destination.');
  const path = search(graph, first, last);
  if (!path) return options.profile === 'wheelchair' && options.verifiedOnly
    ? fail('no-tagged-route', '휠체어 통행 가능 표시가 있는 길만으로는 두 장소가 연결되지 않아요.', 'The two places are not connected by wheelchair-tagged paths alone.')
    : fail('disconnected', '선택한 조건에서 두 장소를 잇는 길이 지도 자료에 연결되어 있지 않아요. 다른 출입구 또는 조건으로 다시 찾아 주세요.', 'The mapped ways do not connect these places under the selected options. Try another entrance or different options.');
  if (!path.length || path.reduce((sum, arc) => sum + arc.meters, 0) < 1) return failure('same-point', '두 장소가 같은 지도상 길 지점에 연결돼요. 출입구나 다른 장소를 선택해 주세요.', 'Both places connect to the same point on the mapped path. Choose entrances or different places.');
  const segments: RouteSegment[] = path.map(arc => {
    const tags = arc.edge.tags, incline = gradePercent(tags.incline);
    return { from: { lat: arc.fromPoint.lat, lng: arc.fromPoint.lng }, to: { lat: arc.toPoint.lat, lng: arc.toPoint.lng }, meters: arc.meters,
      wayId: arc.edge.wayId, name: tags.name ?? tags['name:en'] ?? '', highway: tags.highway,
      stairs: tags.highway === 'steps', crossing: tags.footway === 'crossing' || tags.highway === 'crossing' || arc.edge.a.tags.highway === 'crossing' || arc.edge.b.tags.highway === 'crossing',
      steep: arc.edge.reportedSteep || (incline !== null && Math.abs(incline) > 8), accessibility: wheelchairTagged(tags) ? 'tagged' : 'unknown',
      source: tags['cnu:source'] === 'field-report' ? 'field-report' : 'osm', roadside: arc.edge.roadside, reportedSteep: arc.edge.reportedSteep };
  });
  const endpoint = (input: RouteEndpointInput, snap: Snap): RouteEndpoint => ({ requested: input.point, snapped: snap.point, gapMeters: snap.gap, kind: input.kind });
  const start = endpoint(from, first), end = endpoint(to, last);
  const meters = segments.reduce((sum, segment) => sum + segment.meters, 0);
  const speedKmh = options.speedKmh !== undefined && Number.isFinite(options.speedKmh) ? Math.max(1, Math.min(7, options.speedKmh)) : options.profile === 'wheelchair' ? 3 : 4;
  const stats = { stairsMeters: 0, steepMeters: 0, unknownMeters: 0, taggedMeters: 0, sharedRoadMeters: 0, crossings: 0, fieldReportedMeters: 0 };
  segments.forEach((segment, i) => {
    if (segment.stairs) stats.stairsMeters += segment.meters;
    if (segment.steep) stats.steepMeters += segment.meters;
    if (segment.accessibility === 'unknown') stats.unknownMeters += segment.meters; else stats.taggedMeters += segment.meters;
    if (ordinaryRoads.has(segment.highway)) stats.sharedRoadMeters += segment.meters;
    if (segment.crossing && !segments[i - 1]?.crossing) stats.crossings++;
    if (segment.source === 'field-report') stats.fieldReportedMeters += segment.meters;
  });
  const warnings: RouteWarning[] = [];
  if (stats.unknownMeters > 0) warnings.push({ code: 'accessibility-unknown', text: ['경사·턱·길 폭 등 접근성 정보가 없는 구간이 포함돼요. 계단 회피 경로도 휠체어 통행이 확인된 경로는 아닙니다.', 'This route includes sections without slope, kerb or width information. Avoiding mapped stairs does not confirm wheelchair access.'] });
  if (from.kind === 'building' || to.kind === 'building' || start.gapMeters > 2 || end.gapMeters > 2) warnings.push({ code: 'approach-unmapped', text: ['거리는 지도에 연결된 길 구간만 계산해요. 장소에서 길까지의 미확인 진입 구간과 건물 내부 이동은 포함하지 않습니다.', 'Distance covers mapped connected ways only. Unverified approaches from places to the path and indoor travel are excluded.'] });
  if (stats.sharedRoadMeters > 0) warnings.push({ code: 'shared-road', text: ['차량이 다니는 도로 구간이 포함돼요. 보도·횡단 시설과 현장 통행 상태를 확인해 주세요.', 'The route includes roads shared with vehicles. Check sidewalks, crossings and current access on site.'] });
  if (stats.stairsMeters > 0) warnings.push({ code: 'stairs', text: ['이 경로에는 지도에 등록된 계단이 포함돼요.', 'This route includes steps recorded on the map.'] });
  if (segments.some(segment => segment.steep && !segment.reportedSteep)) warnings.push({ code: 'steep', text: ['지도에 숫자 경사도로 등록된 급경사 구간이 포함돼요.', 'This route includes steep sections recorded with numerical inclines.'] });
  if (segments.some(segment => segment.reportedSteep)) warnings.push({ code: 'reported-steep', text: ['아리랑고개 농대 쪽에 급경사가 있다는 제보가 반영돼요. 경사율·턱 높이·보도 폭을 측정한 자료는 아니며, 혼자 이동할 수 있는 길로 확인된 것은 아닙니다.', 'A reported steep slope on the Agriculture side of Arirang Pass is included. Grade, kerb height and sidewalk width have not been measured, and independent access has not been confirmed.'] });
  if (options.avoidSteep) warnings.push({ code: 'slope-coverage', text: ['급경사 회피에는 지도에 숫자로 등록된 경사와 사용자 급경사 제보를 적용해요. 경사 정보가 없는 길은 남아 있을 수 있어요.', 'Steep-slope avoidance uses numerical map inclines and user-reported steep sections. Ways without incline information may remain.'] });
  if (guide) warnings.push({ code: 'field-guide', text: ['사용자가 표시한 도로 쪽과 횡단 위치를 따르는 참고 경로예요. 같은 도로의 반대쪽이나 차도 경로로 자동 대체하지 않습니다.', 'This reference route follows the reported roadside and crossing positions. It does not automatically substitute the opposite side or a vehicle-road route.'] });
  if (stats.fieldReportedMeters > 0) warnings.push({ code: 'field-geometry', text: ['일부 선은 보내주신 지도 표시를 실제 지도 위치에 맞춘 대략적인 경로예요. 이 구간의 거리·시간도 추정값이며, 측량한 보도 경계나 출입구 좌표가 아닙니다.', 'Some geometry is approximately aligned from the supplied map annotations. Its distance and time are estimates, not surveyed sidewalk boundaries or entrance coordinates.'] });
  if (!stats.unknownMeters && options.profile === 'wheelchair') warnings.push({ code: 'tagged-not-surveyed', text: ['공개 지도의 휠체어 통행 표시를 따른 경로예요. 현재 통행 상태를 현장에서 확인한 것은 아닙니다.', 'This route follows wheelchair access tags in public map data. Current conditions have not been surveyed on site.'] });
  return { ok: true, route: { coordinates: [segments[0].from, ...segments.map(segment => segment.to)], segments, meters, minutes: Math.max(1, Math.ceil(meters / (speedKmh * 1000 / 60))), speedKmh,
    steps: stepsFor(segments, end), start, end, warnings, stats, source: network.source, retrievedAt: network.retrievedAt, profile: options.profile,
    fieldReportDate: guide || stats.fieldReportedMeters > 0 || segments.some(segment => segment.reportedSteep) ? network.fieldData?.reportedAt : undefined,
    guide: guide ? { id: guide.id, title: guide.title } : undefined } };
}

/** Nearest point along an already-computed route; caller decides how to handle GPS accuracy. */
export function progressAlongRoute(route: WalkingRoute, point: GeoPoint): RouteProgress {
  let closest = Infinity, alongMeters = 0, covered = 0, nearest = route.coordinates[0];
  for (const segment of route.segments) {
    const snap = project(point, segment.from, segment.to);
    if (snap.gap < closest) { closest = snap.gap; alongMeters = covered + snap.t * segment.meters; nearest = snap.point; }
    covered += segment.meters;
  }
  let stepIndex = 0;
  for (let i = 1; i < route.steps.length; i++) { if (route.steps[i].atMeters <= alongMeters + 3) stepIndex = i; else break; }
  return { remainingMeters: Math.max(0, route.meters - alongMeters), offRouteMeters: closest, alongMeters, stepIndex, nearest };
}

let loading: Promise<WalkingNetwork> | null = null;
/** Public data ships with the site; route requests and GPS coordinates never go to a routing API. */
export function loadWalkingNetwork(): Promise<WalkingNetwork> {
  if (!loading) loading = import('./campus-walking-network.json?raw').then(module => {
    const data = JSON.parse(module.default) as WalkingNetwork;
    if (data.version !== 1 || !Array.isArray(data.nodes) || !Array.isArray(data.ways) || !Array.isArray(data.bounds)) throw new Error('Unsupported walking-network data');
    return applyCampusFieldReports(data);
  }).catch(error => { loading = null; throw error; });
  return loading;
}
