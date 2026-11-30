import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findWalkingRoute } from '../src/lib/walking-route';
import { applyCampusFieldReports } from '../src/lib/campus-field-reports';
import type { FieldGuide, GeoPoint, RouteEndpointInput, RoutingOptions, WalkingNetwork } from '../src/lib/routing-types';

const walk: RoutingOptions = { profile: 'walking', avoidSteep: false, verifiedOnly: false };
const seated: RoutingOptions = { profile: 'wheelchair', avoidSteep: false, verifiedOnly: false };
const node = (id: number, lat: number, lng: number, tags: Record<string, string> = {}) => ({ id, lat, lng, tags });
const way = (id: number, nodes: number[], tags: Record<string, string> = {}) => ({ id, nodes, tags: { highway: 'footway', ...tags } });
const endpoint = (point: GeoPoint & { id?: number }): RouteEndpointInput => ({ point, kind: 'point', nodeId: point.id });
const key = (wayId: number, a: number, b: number) => `${wayId}:${Math.min(a, b)}:${Math.max(a, b)}`;
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`PASS field: ${name}`); }

function fixture(): WalkingNetwork {
  return {
    version: 1, bounds: [[36, 127], [36.01, 127.01]], retrievedAt: '2026-11-30', source: 'synthetic fixture',
    nodes: [node(1, 36.001, 127.001), node(2, 36.001, 127.002), node(3, 36.001, 127.003), node(4, 36.001, 127.004), node(5, 36.002, 127.0025)],
    ways: [way(10, [1, 2, 3, 4]), way(20, [2, 5, 3])],
    fieldData: {
      reportedAt: '2026-11-30', sourceLabel: ['시험 제보', 'Test report'], observations: [],
      guides: [{ id: 'guide', title: ['제보 경로', 'Reported route'], fromPlace: 'A', toPlace: 'B', edges: [
        { wayId: 10, from: 1, to: 2, side: ['도로 북쪽 보도', 'North-side sidewalk'] },
        { wayId: 10, from: 2, to: 3, side: ['도로 북쪽 보도', 'North-side sidewalk'] },
        { wayId: 10, from: 3, to: 4, side: ['도로 북쪽 보도', 'North-side sidewalk'] },
      ] }],
    },
  };
}

test('a missing or nonadjacent guide fails closed instead of using an unrestricted path', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  const missing = findWalkingRoute(network, endpoint(a), endpoint(b), { ...walk, fieldGuide: 'missing' });
  assert(!missing.ok && missing.code === 'field-guide-unavailable');
  const malformed = fixture();
  malformed.fieldData!.guides[0].edges.push({ wayId: 10, from: 1, to: 4 });
  const result = findWalkingRoute(malformed, endpoint(a), endpoint(b), { ...walk, fieldGuide: 'guide' });
  assert(!result.ok && result.code === 'field-guide-unavailable');
});

test('no-sidewalk and blocked reports exclude exact edges for both walking and wheelchair profiles', () => {
  for (const kind of ['no-sidewalk', 'blocked'] as const) {
    const network = fixture(), [a, prefixEnd, suffixStart, b] = network.nodes;
    // Reverse endpoint order verifies the observation is not accidentally one-way.
    network.fieldData!.observations.push({ wayId: 10, from: 3, to: 2, kind, note: ['제보', 'Report'] });
    for (const profile of [walk, seated]) {
      const detour = findWalkingRoute(network, endpoint(a), endpoint(b), profile);
      assert(detour.ok && detour.route.segments.some(segment => segment.wayId === 20));
      assert(findWalkingRoute(network, endpoint(a), endpoint(prefixEnd), profile).ok);
      assert(findWalkingRoute(network, endpoint(suffixStart), endpoint(b), profile).ok);
      const constrained = findWalkingRoute(network, endpoint(a), endpoint(b), { ...profile, fieldGuide: 'guide' });
      assert(!constrained.ok && constrained.code === 'disconnected');
    }
  }
});

test('a reported steep section is excluded without a fabricated numerical grade or opposite-side substitution', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  network.fieldData!.observations.push({ wayId: 10, from: 2, to: 3, kind: 'steep', note: ['급경사 제보 · 수치 미측정', 'Steep report; grade unmeasured'] });
  const avoiding = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, avoidSteep: true, fieldGuide: 'guide' });
  assert(!avoiding.ok && avoiding.code === 'reported-steep');
  const accepting = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, fieldGuide: 'guide' });
  assert(accepting.ok);
  assert(accepting.route.segments.every(segment => segment.wayId === 10));
  assert.equal(accepting.route.segments.filter(segment => segment.reportedSteep).length, 1);
  assert(accepting.route.stats.steepMeters > 0);
  assert(accepting.route.steps.some(step => step.text[0].includes('수치는 측정되지')));
  assert(accepting.route.warnings.some(warning => warning.code === 'reported-steep'));
  assert.equal(network.ways[0].tags.incline, undefined);
});

test('steepness is not blamed when allowing slopes still leaves a blocked guide', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  network.fieldData!.observations.push(
    { wayId: 10, from: 1, to: 2, kind: 'steep', note: ['급경사', 'Steep'] },
    { wayId: 10, from: 2, to: 3, kind: 'blocked', note: ['막힘', 'Blocked'] },
  );
  const result = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, avoidSteep: true, fieldGuide: 'guide' });
  assert(!result.ok && result.code !== 'reported-steep');
});

test('guide caches retain distinct edge whitelists, and reversed directions retain absolute roadside labels', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  const alternate: FieldGuide = { id: 'alternate', title: ['다른 쪽', 'Other side'], fromPlace: 'A', toPlace: 'B', edges: [
    { wayId: 10, from: 1, to: 2, side: ['도로 남쪽 보도', 'South-side sidewalk'] },
    { wayId: 20, from: 2, to: 5, side: ['도로 남쪽 보도', 'South-side sidewalk'] },
    { wayId: 20, from: 5, to: 3, side: ['도로 남쪽 보도', 'South-side sidewalk'] },
    { wayId: 10, from: 3, to: 4, side: ['도로 남쪽 보도', 'South-side sidewalk'] },
  ] };
  network.fieldData!.guides.push(alternate);
  const forward = findWalkingRoute(network, endpoint(a), endpoint(b), { ...walk, fieldGuide: 'guide' });
  const reverse = findWalkingRoute(network, endpoint(b), endpoint(a), { ...walk, fieldGuide: 'guide' });
  const other = findWalkingRoute(network, endpoint(a), endpoint(b), { ...walk, fieldGuide: 'alternate' });
  assert(forward.ok && reverse.ok && other.ok);
  assert.equal(forward.route.meters, reverse.route.meters);
  assert(forward.route.segments.every(segment => segment.wayId === 10 && segment.roadside?.[0] === '도로 북쪽 보도'));
  assert(reverse.route.segments.every(segment => segment.roadside?.[0] === '도로 북쪽 보도'));
  assert(reverse.route.steps[0].text[0].includes('서쪽으로 출발'));
  assert(reverse.route.steps[0].text[0].includes('도로 북쪽 보도'));
  assert(other.route.segments.some(segment => segment.wayId === 20));
  assert(other.route.segments.every(segment => segment.roadside?.[0] === '도로 남쪽 보도'));
});

test('field-traced geometry is counted and disclosed without becoming wheelchair-certified', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  network.ways[0].tags['cnu:source'] = 'field-report';
  const result = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, fieldGuide: 'guide' });
  assert(result.ok && result.route.stats.fieldReportedMeters > 0);
  assert.equal(result.route.stats.fieldReportedMeters, result.route.meters);
  assert.equal(result.route.stats.taggedMeters, 0);
  assert(result.route.warnings.some(warning => warning.code === 'field-geometry'));
  assert.equal(result.route.fieldReportDate, '2026-11-30');
  const strict = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, verifiedOnly: true, fieldGuide: 'guide' });
  assert(!strict.ok && strict.code === 'no-tagged-route');
});

test('reported wheelchair exclusion on a known entrance cannot be bypassed by snapping', () => {
  const network = fixture(), [a, , , b] = network.nodes;
  a.tags = { entrance: 'yes', 'cnu:wheelchair': 'no' };
  const result = findWalkingRoute(network, { point: a, kind: 'entrance', nodeId: a.id }, endpoint(b), seated);
  assert(!result.ok && result.code === 'endpoint-restricted');
  assert(findWalkingRoute(network, { point: a, kind: 'entrance', nodeId: a.id }, endpoint(b), walk).ok);
});

test('applying the actual reports preserves the OSM source and retains every guide edge', () => {
  const original = readFileSync('src/lib/campus-walking-network.json', 'utf8');
  const raw = JSON.parse(original) as WalkingNetwork, before = JSON.stringify(raw);
  const updated = applyCampusFieldReports(raw);
  assert.equal(JSON.stringify(raw), before);
  assert.equal(raw.fieldData, undefined);
  assert(updated.fieldData?.guides.length);
  const existing = new Set(updated.ways.flatMap(item => item.nodes.slice(1).map((id, i) => key(item.id, item.nodes[i], id))));
  for (const guide of updated.fieldData!.guides) {
    assert(guide.edges.length > 0);
    for (const edge of guide.edges) assert(existing.has(key(edge.wayId, edge.from, edge.to)), `Missing ${key(edge.wayId, edge.from, edge.to)}`);
  }
  const originalEntrance = raw.nodes.find(item => item.id === 13947846783)!;
  assert.equal(originalEntrance.tags.wheelchair, undefined);
  const updatedEntrance = updated.nodes.find(item => item.id === 13947846783)!;
  assert.equal(updatedEntrance.tags.wheelchair, undefined, 'A reported ramp is not a certified wheelchair tag');
});

test('E10-1 ramp to W10 follows the actual guide in both directions and exposes the steep-slope choice', () => {
  const raw = JSON.parse(readFileSync('src/lib/campus-walking-network.json', 'utf8')) as WalkingNetwork;
  const network = applyCampusFieldReports(raw), guide = network.fieldData!.guides.find(item => item.id === 'e10-w10')!;
  assert(guide && guide.fromPlace === 'E10-1' && guide.toPlace === 'W10');
  assert.equal(guide.edges[0].from, 13947846783, 'Handwritten entrance 5 is OSM node13947846783, not old app entrance 5');
  const a = network.nodes.find(item => item.id === guide.edges[0].from)!;
  const b = network.nodes.find(item => item.id === guide.edges.at(-1)!.to)!;
  const allowed = new Set(guide.edges.map(edge => key(edge.wayId, edge.from, edge.to)));
  const forward = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, fieldGuide: 'e10-w10' });
  const reverse = findWalkingRoute(network, endpoint(b), endpoint(a), { ...seated, fieldGuide: 'e10-w10' });
  assert(forward.ok && reverse.ok, JSON.stringify({ forward, reverse }));
  assert(Math.abs(forward.route.meters - reverse.route.meters) < 0.01);
  assert.equal(forward.route.stats.stairsMeters, 0);
  assert.equal(reverse.route.stats.stairsMeters, 0);
  assert.equal(forward.route.start.gapMeters, 0);
  assert.equal(forward.route.end.gapMeters, 0);
  assert(forward.route.stats.fieldReportedMeters > 0);
  assert(forward.route.segments.some(segment => segment.reportedSteep));
  const nodesByCoordinate = new Map(network.nodes.map(item => [`${item.lat},${item.lng}`, item.id]));
  for (const segment of forward.route.segments) {
    const from = nodesByCoordinate.get(`${segment.from.lat},${segment.from.lng}`)!;
    const to = nodesByCoordinate.get(`${segment.to.lat},${segment.to.lng}`)!;
    assert(allowed.has(key(segment.wayId, from, to)), `Unreported detour ${segment.wayId}`);
  }
  assert(forward.route.steps.some(step => step.text[0].includes('도로 북쪽')));
  assert(reverse.route.steps.some(step => step.text[0].includes('도로 북쪽')));
  const avoid = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, avoidSteep: true, fieldGuide: 'e10-w10' });
  assert(!avoid.ok && avoid.code === 'reported-steep');
  const strict = findWalkingRoute(network, endpoint(a), endpoint(b), { ...seated, verifiedOnly: true, fieldGuide: 'e10-w10' });
  assert(!strict.ok && strict.code === 'no-tagged-route');
  console.log(`  E10-1–W10: ${Math.round(forward.route.meters)} m, ${forward.route.minutes} min at ${forward.route.speedKmh} km/h, ${forward.route.steps.length} instructions; ${Math.round(forward.route.stats.fieldReportedMeters)} m traced geometry, ${Math.round(forward.route.stats.steepMeters)} m reported steep section`);
});

console.log(`Field routing checks passed: ${passed}`);
