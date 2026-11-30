/** Geographic routing types. Coordinates are WGS84, never guide-photo pixels. */
export type GeoPoint = { lat: number; lng: number };
export type OsmTags = Record<string, string>;
/** An exact edge of a sourced way; direction is used for ordering, not access. */
export type FieldEdgeRef = { wayId: number; from: number; to: number };
export type FieldObservation = FieldEdgeRef & {
  kind: 'no-sidewalk' | 'steep' | 'blocked';
  note: [string, string];
};
export type FieldGuide = {
  id: string;
  title: [string, string];
  fromPlace: string;
  toPlace: string;
  edges: Array<FieldEdgeRef & { side?: [string, string] }>;
};
export type FieldMapNote = {
  id: string;
  kind: 'ramp' | 'crossing' | 'steep' | 'no-sidewalk' | 'blocked' | 'approach';
  point: GeoPoint;
  /** Optional approximate annotated corridor, always separate from a route. */
  coordinates?: GeoPoint[];
  label: [string, string];
  detail: [string, string];
};
export type NetworkFieldData = {
  reportedAt: string;
  sourceLabel: [string, string];
  observations: FieldObservation[];
  guides: FieldGuide[];
};
export type WalkingNetwork = {
  version: number;
  retrievedAt: string;
  source: string;
  bounds: [[number, number], [number, number]];
  nodes: Array<GeoPoint & { id: number; tags: OsmTags }>;
  ways: Array<{ id: number; nodes: number[]; tags: OsmTags }>;
  /** Local user reports; the underlying OSM snapshot is kept unchanged. */
  fieldData?: NetworkFieldData;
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
  /** Follow only the documented sides/crossings of this reported route. */
  fieldGuide?: string;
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
  /** Geometry traced from the user's map is approximate, not an OSM survey. */
  source?: 'osm' | 'field-report';
  roadside?: [string, string];
  reportedSteep?: boolean;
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
    fieldReportedMeters: number;
  };
  source: string;
  retrievedAt: string;
  profile: RoutingOptions['profile'];
  fieldReportDate?: string;
  guide?: { id: string; title: [string, string] };
};
export type RouteFailureCode = 'invalid-location' | 'outside-area' | 'start-too-far' | 'end-too-far' | 'endpoint-restricted' | 'no-network' | 'no-tagged-route' | 'disconnected' | 'same-point' | 'reported-steep' | 'field-guide-unavailable';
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
