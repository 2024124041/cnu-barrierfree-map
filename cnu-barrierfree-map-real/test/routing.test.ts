import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distanceMeters, findWalkingRoute, progressAlongRoute } from '../src/lib/walking-route';
import { campusGeodata } from '../src/lib/campus-geodata';
import { campusEntrances } from '../src/lib/campus-entrances';
import type { GeoPoint, RouteEndpointInput, RoutingOptions, WalkingNetwork } from '../src/lib/routing-types';
import './field-routing.test';
import { routeEndpoint, preferredDeparture } from '../src/lib/use-walking-route';
import { matchSpokenPlace } from '../src/lib/voice-route';
import { searchPlaces } from '../src/lib/campus';

const walk: RoutingOptions = { profile: 'walking', avoidSteep: false, verifiedOnly: false };
const wheelchair: RoutingOptions = { profile: 'wheelchair', avoidSteep: true, verifiedOnly: false };
const node = (id: number, lat: number, lng: number, tags: Record<string, string> = {}) => ({ id, lat, lng, tags });
const way = (id: number, nodes: number[], tags: Record<string, string> = {}) => ({ id, nodes, tags: { highway: 'footway', ...tags } });
const graph = (nodes: WalkingNetwork['nodes'], ways: WalkingNetwork['ways']): WalkingNetwork => ({ version: 1, bounds: [[36, 127], [36.01, 127.01]], retrievedAt: '2026-11-30T00:00:00Z', source: 'synthetic test fixture', nodes, ways });
const input = (point: GeoPoint, extra: Partial<RouteEndpointInput> = {}): RouteEndpointInput => ({ point, kind: 'point', ...extra });
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`PASS ${name}`); }

test('projection follows only part of an actual edge; source/destination gaps are excluded', () => {
  const a = node(1, 36.001, 127.001), b = node(2, 36.001, 127.009), network = graph([a, b], [way(1, [1, 2])]);
  const result = findWalkingRoute(network, input({ lat: 36.0011, lng: 127.003 }), input({ lat: 36.0011, lng: 127.007 }), walk);
  assert(result.ok);
  assert(Math.abs(result.route.meters - distanceMeters({ lat: 36.001, lng: 127.003 }, { lat: 36.001, lng: 127.007 })) < 0.1);
  assert(result.route.start.gapMeters > 10 && result.route.start.gapMeters < 12);
  assert(result.route.coordinates.every(p => Math.abs(p.lat - 36.001) < 1e-9));
  assert(result.route.warnings.some(w => w.code === 'approach-unmapped'));
});

test('nearby disconnected ways never receive an invented bridge', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.004), node(3, 36.001, 127.0041), node(4, 36.001, 127.008)];
  const result = findWalkingRoute(graph(nodes, [way(1, [1, 2]), way(2, [3, 4])]), input(nodes[0]), input(nodes[3]), walk);
  assert(!result.ok && result.code === 'disconnected');
});

test('walking can use mapped stairs; wheelchair reroutes on a connected real alternative', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003), node(3, 36.003, 127.001), node(4, 36.003, 127.003)];
  const network = graph(nodes, [way(10, [1, 2], { highway: 'steps' }), way(20, [1, 3, 4, 2])]);
  const regular = findWalkingRoute(network, input(nodes[0]), input(nodes[1]), walk);
  const seated = findWalkingRoute(network, input(nodes[0]), input(nodes[1]), wheelchair);
  assert(regular.ok && seated.ok);
  assert(regular.route.stats.stairsMeters > 0);
  assert.equal(seated.route.stats.stairsMeters, 0);
  assert(seated.route.meters > regular.route.meters * 2);
  assert(seated.route.stats.unknownMeters > 0);
  assert(seated.route.steps.some(step => step.kind === 'right' || step.kind === 'left'));
});

test('foot=no wins over general access=yes and the allowed detour is used', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003), node(3, 36.003, 127.002)];
  const result = findWalkingRoute(graph(nodes, [way(10, [1, 2], { access: 'yes', foot: 'no' }), way(20, [1, 3, 2])]), input(nodes[0]), input(nodes[1]), walk);
  assert(result.ok && result.route.segments.every(segment => segment.wayId === 20));
});

test('explicit foot permission overrides generic private access', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003)];
  const result = findWalkingRoute(graph(nodes, [way(10, [1, 2], { access: 'private', foot: 'yes' })]), input(nodes[0]), input(nodes[1]), walk);
  assert(result.ok);
});

test('private and conditional ways do not silently become public routes', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003)];
  for (const tags of [{ access: 'private' }, { foot: 'yes', 'foot:conditional': 'no @ (Mo-Fr)' }]) {
    assert(!findWalkingRoute(graph(nodes, [way(10, [1, 2], tags)]), input(nodes[0]), input(nodes[1]), walk).ok);
  }
});

test('pedestrian one-way is honored, motor-vehicle one-way does not block walking backwards', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.009)];
  const start = input({ lat: 36.001, lng: 127.007 }), end = input({ lat: 36.001, lng: 127.003 });
  const one = findWalkingRoute(graph(nodes, [way(1, [1, 2], { 'oneway:foot': 'yes' })]), start, end, walk);
  assert(!one.ok && one.code === 'disconnected');
  assert(findWalkingRoute(graph(nodes, [way(1, [1, 2], { highway: 'residential', oneway: 'yes' })]), start, end, walk).ok);
});

test('locked gates and raised kerbs affect route connectivity', () => {
  const base = [node(1, 36.001, 127.001), node(2, 36.001, 127.003), node(3, 36.001, 127.005), node(4, 36.001, 127.007), node(5, 36.001, 127.009)];
  const locked = base.map(n => n.id === 3 ? { ...n, tags: { barrier: 'gate', locked: 'yes' } } : n);
  assert(!findWalkingRoute(graph(locked, [way(1, [1, 2, 3, 4, 5])]), input(base[0]), input(base[4]), walk).ok);
  const kerbed = base.map(n => n.id === 3 ? { ...n, tags: { barrier: 'kerb', kerb: 'raised' } } : n);
  assert(!findWalkingRoute(graph(kerbed, [way(1, [1, 2, 3, 4, 5])]), input(base[0]), input(base[4]), wheelchair).ok);
  assert(findWalkingRoute(graph(kerbed, [way(1, [1, 2, 3, 4, 5])]), input(base[0]), input(base[4]), walk).ok);
  for (const kerb of ['lowered', 'flush']) {
    const lowered = base.map(n => n.id === 3 ? { ...n, tags: { barrier: 'kerb', kerb } } : n);
    assert(findWalkingRoute(graph(lowered, [way(1, [1, 2, 3, 4, 5])]), input(base[0]), input(base[4]), wheelchair).ok);
  }
});

test('an entrance connected only to steps never snaps to a parallel accessible path', () => {
  const nodes = [node(1, 36.001, 127.001, { entrance: 'yes' }), node(2, 36.001, 127.003), node(3, 36.00101, 127.001), node(4, 36.00101, 127.003)];
  const network = graph(nodes, [way(1, [1, 2], { highway: 'steps' }), way(2, [3, 4])]);
  const result = findWalkingRoute(network, input(nodes[0], { kind: 'entrance', nodeId: 1 }), input(nodes[3]), wheelchair);
  assert(!result.ok && result.code === 'endpoint-restricted');
});

test('isolated entrance restrictions are preserved instead of snapping around them', () => {
  const nodes = [node(1, 36.001, 127.001, { entrance: 'yes', wheelchair: 'no' }), node(2, 36.00101, 127.001), node(3, 36.00101, 127.003)];
  const network = graph(nodes, [way(2, [2, 3])]);
  const result = findWalkingRoute(network, input(nodes[0], { kind: 'entrance', nodeId: 1 }), input(nodes[2]), wheelchair);
  assert(!result.ok && result.code === 'endpoint-restricted');
});

test('wheelchair routes exclude stepping stones and water crossings', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003)];
  for (const tags of [{ ford: 'stepping_stones' }, { surface: 'stepping_stones' }, { ford: 'yes' }]) {
    const network = graph(nodes, [way(1, [1, 2], tags)]);
    assert(!findWalkingRoute(network, input(nodes[0]), input(nodes[1]), wheelchair).ok);
  }
});

test('a static route does not assume a moving walkway is operating or reversible', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003)];
  const network = graph(nodes, [way(1, [1, 2], { highway: 'steps', conveying: 'forward' })]);
  assert(!findWalkingRoute(network, input(nodes[1]), input(nodes[0]), walk).ok);
});

test('strict wheelchair mode does not treat missing tags as accessible', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003), node(3, 36.001, 127.005)];
  const network = graph(nodes, [way(1, [1, 2]), way(2, [2, 3], { wheelchair: 'yes' })]);
  const result = findWalkingRoute(network, input(nodes[0]), input(nodes[2]), { ...wheelchair, verifiedOnly: true });
  assert(!result.ok);
  const tagged = findWalkingRoute(graph(nodes, [way(1, [1, 2, 3], { wheelchair: 'yes' })]), input(nodes[0]), input(nodes[2]), { ...wheelchair, verifiedOnly: true });
  assert(tagged.ok && tagged.route.stats.unknownMeters === 0 && tagged.route.stats.taggedMeters > 0);
  assert(tagged.route.warnings.some(w => w.code === 'tagged-not-surveyed'));
});

test('steep-slope avoidance excludes known grade only and cannot certify unknown grade', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003), node(3, 36.003, 127.002)];
  const network = graph(nodes, [way(10, [1, 2], { incline: '12%' }), way(20, [1, 3, 2])]);
  const route = findWalkingRoute(network, input(nodes[0]), input(nodes[1]), { ...walk, avoidSteep: true });
  assert(route.ok && route.route.segments.every(segment => segment.wayId === 20));
  assert(route.route.warnings.some(w => w.code === 'slope-coverage'));
});

test('out-of-area and far-away GPS starts return actionable failure', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.003)];
  const network = graph(nodes, [way(10, [1, 2])]);
  const outside = findWalkingRoute(network, input({ lat: 37, lng: 127 }, { kind: 'location' }), input(nodes[1]), walk);
  const far = findWalkingRoute(network, input({ lat: 36.009, lng: 127.001 }, { kind: 'location' }), input(nodes[1]), walk);
  assert(!outside.ok && outside.code === 'outside-area');
  assert(!far.ok && far.code === 'start-too-far');
});

test('live progress uses route geometry and reports lateral deviation independently', () => {
  const nodes = [node(1, 36.001, 127.001), node(2, 36.001, 127.009)];
  const result = findWalkingRoute(graph(nodes, [way(1, [1, 2])]), input(nodes[0]), input(nodes[1]), walk);
  assert(result.ok);
  const progress = progressAlongRoute(result.route, { lat: 36.0011, lng: 127.005 });
  assert(Math.abs(progress.remainingMeters - result.route.meters / 2) < 0.1);
  assert(progress.offRouteMeters > 10 && progress.offRouteMeters < 12);
  assert.equal(progress.stepIndex, 0);
  assert.equal(progressAlongRoute(result.route, nodes[1]).stepIndex, result.route.steps.length - 1);
});

const network = JSON.parse(readFileSync('src/lib/campus-walking-network.json', 'utf8')) as WalkingNetwork;
for (const [a, b] of [['W3', 'E10-1'], ['W3', 'N1'], ['E10-1', 'N1']]) {
  for (const options of [walk, wheelchair]) {
    test(`actual OSM route ${a}–${b}, ${options.profile}`, () => {
      const result = findWalkingRoute(network, input(campusGeodata[a], { kind: 'building' }), input(campusGeodata[b], { kind: 'building' }), options);
      assert(result.ok, !result.ok ? result.message[1] : '');
      assert(result.route.meters > 100 && result.route.meters < 4000);
      assert.equal(result.route.coordinates.length, result.route.segments.length + 1);
      assert(Math.abs(result.route.steps.reduce((sum, step) => sum + step.meters, 0) - result.route.meters) < 0.1);
      if (options.profile === 'wheelchair') assert.equal(result.route.stats.stairsMeters, 0);
      console.log(`  ${Math.round(result.route.meters)}m, ${result.route.minutes}min, ${result.route.steps.length} instructions, gaps ${Math.round(result.route.start.gapMeters)}/${Math.round(result.route.end.gapMeters)}m`);
    });
  }
}

test('actual entrance W3–E10-1 routes use snapped mapped ways without claiming approach links', () => {
  const start = campusEntrances.W3[0], end = campusEntrances['E10-1'][1];
  const result = findWalkingRoute(network, input(start, { kind: 'entrance', nodeId: start.nodeId }), input(end, { kind: 'entrance', nodeId: end.nodeId }), wheelchair);
  assert(result.ok, !result.ok ? result.message[1] : '');
  assert(result.route.start.gapMeters > 2);
  assert(result.route.end.gapMeters < 1);
  assert(result.route.warnings.some(w => w.code === 'approach-unmapped'));
});

test('actual E10-1 main entrance remains disconnected under wheelchair exclusions', () => {
  const start = campusEntrances.W3[0], end = campusEntrances['E10-1'][0];
  const result = findWalkingRoute(network, input(start, { kind: 'entrance', nodeId: start.nodeId }), input(end, { kind: 'entrance', nodeId: end.nodeId }), wheelchair);
  assert(!result.ok && result.code === 'disconnected');
});

test('actual strict tagged-only wheelchair route fails honestly when all ways lack tags', () => {
  const result = findWalkingRoute(network, input(campusGeodata.W3, { kind: 'building' }), input(campusGeodata['E10-1'], { kind: 'building' }), { ...wheelchair, verifiedOnly: true });
  assert(!result.ok && result.code === 'no-tagged-route');
});

console.log(`${passed} routing tests passed.`);

for (const id of ['gate', 'west', 'east']) {
  test(`${id}: mapped gate approach supports both endpoint directions and profiles`, () => {
    const gate = routeEndpoint(id, '')!;
    const hall = routeEndpoint('E10-1', preferredDeparture('E10-1', true))!;
    assert(gate.nodeId);
    for (const profile of ['walking','wheelchair'] as const) for (const [a,b] of [[gate,hall],[hall,gate]]) {
      const result = findWalkingRoute(network, a, b, { ...walk, profile });
      assert(result.ok, `${id} ${profile}: ${!result.ok && result.code}`);
    }
  });
}

test('voice place matching and excluded places', () => {
  assert.equal(matchSpokenPlace('정문'), 'gate');
  assert.equal(matchSpokenPlace('서문'), 'west');
  assert.equal(matchSpokenPlace('동문'), 'east');
  assert.equal(matchSpokenPlace('유성온천역'), undefined);
  assert(!searchPlaces('').some(id => id === 'station' || id === 'town'));
});

test('reported ramp/approach defaults remain unchanged', () => {
  for (const [id, nodeId] of [['E10-1', 13947846783], ['W10', 12455425570]] as const) {
    for (const wheelchair of [false, true]) assert.equal(routeEndpoint(id, preferredDeparture(id, wheelchair))?.nodeId, nodeId);
  }
});
