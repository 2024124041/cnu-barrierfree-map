/** Geographic routing types. Coordinates are WGS84, never guide-photo pixels. */
export type GeoPoint = { lat: number; lng: number };
export type OsmTags = Record<string, string>;
export type WalkingNetwork = {
  version: number;
  retrievedAt: string;
  source: string;
  bounds: [[number, number], [number, number]];
  nodes: Array<GeoPoint & { id: number; tags: OsmTags }>;
  ways: Array<{ id: number; nodes: number[]; tags: OsmTags }>;
};
export type EndpointKind = 'building' | 'entrance' | 'location' | 'point';
export type RouteEndpointInput = { point: GeoPoint; kind: EndpointKind; label?: string; nodeId?: number };
export type RoutingOptions = {
  profile: 'walking' | 'wheelchair';
  avoidSteep: boolean;
  /** Require an explicit wheelchair=yes/designated tag on every mapped segment. */
  verifiedOnly: boolean;
  /** Estimate only; terrain, stops and the user's pace are not measured. */
  speedKmh?: number;
};
export type RouteEndpoint = {
  requested: GeoPoint;
  snapped: GeoPoint;
  gapMeters: number;
  kind: EndpointKind;
};
export type RouteSegment = {
  from: GeoPoint;
  to: GeoPoint;
  meters: number;
  wayId: number;
  name: string;
  highway: string;
  stairs: boolean;
  crossing: boolean;
  steep: boolean;
  accessibility: 'tagged' | 'unknown';
};
export type RouteStep = {
  id: number;
  kind: 'start' | 'straight' | 'left' | 'right' | 'uturn' | 'arrival';
  point: GeoPoint;
  atMeters: number;
  /** Distance from this instruction to the following instruction, along mapped ways. */
  meters: number;
  text: [string, string];
};
export type RouteWarning = { code: string; text: [string, string] };
export type WalkingRoute = {
  coordinates: GeoPoint[];
  segments: RouteSegment[];
  meters: number;
  minutes: number;
  speedKmh: number;
  steps: RouteStep[];
  start: RouteEndpoint;
  end: RouteEndpoint;
  warnings: RouteWarning[];
  stats: {
    stairsMeters: number;
    steepMeters: number;
    unknownMeters: number;
    taggedMeters: number;
    sharedRoadMeters: number;
    crossings: number;
  };
  source: string;
  retrievedAt: string;
  profile: RoutingOptions['profile'];
};
export type RouteFailureCode = 'invalid-location' | 'outside-area' | 'start-too-far' | 'end-too-far' | 'endpoint-restricted' | 'no-network' | 'no-tagged-route' | 'disconnected' | 'same-point';
export type RouteSearchResult = { ok: true; route: WalkingRoute } | {
  ok: false;
  code: RouteFailureCode;
  message: [string, string];
};
export type RouteProgress = {
  remainingMeters: number;
  offRouteMeters: number;
  alongMeters: number;
  stepIndex: number;
  nearest: GeoPoint;
};
