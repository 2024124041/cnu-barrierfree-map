/**
 * Entrances explicitly mapped ON each building's OSM outline, not inferred from
 * proximity to its centroid. Source snapshot: 2026-11-30, © OSM contributors.
 * `wheelchair: yes` is the contributor's tag, not an on-site certification.
 * `connected` means the entrance shares a node with a mapped highway; a false
 * value must never be converted into an invented entrance-to-road route.
 * Provenance and individual path memberships: docs/walking-network-sources.md.
 */
export type CampusEntrance = {
  id: string;
  nodeId: number;
  label: [string, string];
  lat: number;
  lng: number;
  wheelchair: 'yes' | 'no' | 'unknown';
  source: string;
  connected: boolean;
  /** The mapped immediate approach requires stairs, even if its first edge is a footway. */
  connectedToSteps?: boolean;
  main?: boolean;
  fieldReport?: {
    date: string;
    note: [string, string];
    recommended?: boolean;
    avoidForWheelchair?: boolean;
  };
};

export const entrancesRetrievedAt = '2026-11-30T06:10:19Z';

export const campusEntrances: Record<string, CampusEntrance[]> = {
  // relation/1370208 outer way/94501208 and inner way/94501310.
  W3: [
    { id: 'osm-node-1097717909', nodeId: 1097717909, label: ['공개지도 출입구 1', 'Mapped entrance 1'],
      lat: 36.3672819, lng: 127.3441219, wheelchair: 'yes', connected: false,
      source: 'https://www.openstreetmap.org/node/1097717909' },
    { id: 'osm-node-1097718079', nodeId: 1097718079, label: ['공개지도 출입구 2', 'Mapped entrance 2'],
      lat: 36.3671570, lng: 127.3449022, wheelchair: 'yes', connected: false,
      source: 'https://www.openstreetmap.org/node/1097718079' },
    { id: 'osm-node-12455440041', nodeId: 12455440041, label: ['공개지도 출입구 3', 'Mapped entrance 3'],
      lat: 36.3675786, lng: 127.3450971, wheelchair: 'yes', connected: false,
      source: 'https://www.openstreetmap.org/node/12455440041' },
  ],
  // way/461918243.
  N1: [
    { id: 'osm-node-12455447060', nodeId: 12455447060, label: ['공개지도 출입구 1', 'Mapped entrance 1'],
      lat: 36.3699470, lng: 127.3459950, wheelchair: 'yes', connected: false,
      source: 'https://www.openstreetmap.org/node/12455447060' },
  ],
  // way/595721368; main entrance first. No wheelchair tag on these nodes.
  'E10-1': [
    { id: 'osm-node-13947887410', nodeId: 13947887410, label: ['공개지도 주출입구 · 진입로 계단', 'Mapped main entrance · steps on approach'],
      lat: 36.3692820, lng: 127.3519523, wheelchair: 'unknown', connected: true,
      main: true, connectedToSteps: true, source: 'https://www.openstreetmap.org/node/13947887410' },
    { id: 'osm-node-13947846783', nodeId: 13947846783, label: ['안뜰 경사로 입구 · 제보 ⑤', 'Courtyard ramp · reported entrance ⑤'],
      lat: 36.3692873, lng: 127.3524569, wheelchair: 'unknown', connected: true,
      fieldReport: { date: '2026-11-30', recommended: true, note: ['지도 표시로 경사로 위치를 제보받은 입구예요. 사진의 ⑤이며, 기존 공개지도 목록의 2번과 같은 위치입니다. 경사도·턱·폭은 측정하지 않았어요.', 'The reported courtyard ramp is ⑤ on the supplied map and entrance 2 in the previous list. Slope, thresholds and width have not been measured.'] },
      source: 'https://www.openstreetmap.org/node/13947846783' },
    { id: 'osm-node-13947887412', nodeId: 13947887412, label: ['공개지도 출입구 3 · 계단 연결', 'Mapped entrance 3 · steps'],
      lat: 36.3696675, lng: 127.3519826, wheelchair: 'unknown', connected: true,
      connectedToSteps: true, source: 'https://www.openstreetmap.org/node/13947887412' },
    { id: 'osm-node-13947887419', nodeId: 13947887419, label: ['공개지도 출입구 4 · 진입로 계단', 'Mapped entrance 4 · steps on approach'],
      lat: 36.3691206, lng: 127.3523627, wheelchair: 'unknown', connected: true,
      connectedToSteps: true, source: 'https://www.openstreetmap.org/node/13947887419' },
    { id: 'osm-node-13947887429', nodeId: 13947887429, label: ['공개지도 출입구 5', 'Mapped entrance 5'],
      lat: 36.3692210, lng: 127.3525801, wheelchair: 'unknown', connected: true,
      fieldReport: { date: '2026-11-30', avoidForWheelchair: true, note: ['제보 사진에서 X③으로 표시된 동쪽 입구예요. 경사로가 있는 사진 ⑤와 다른 위치이며, 휠체어 경로에서는 선택하지 않습니다.', 'This east entrance is marked X③ in the supplied map, not the reported ramp ⑤. It is excluded from wheelchair routes.'] },
      source: 'https://www.openstreetmap.org/node/13947887429' },
    { id: 'osm-node-13947887448', nodeId: 13947887448, label: ['공개지도 출입구 6 · 계단 연결', 'Mapped entrance 6 · steps'],
      lat: 36.3697967, lng: 127.3529177, wheelchair: 'unknown', connected: true,
      connectedToSteps: true, source: 'https://www.openstreetmap.org/node/13947887448' },
  ],
  W10: [
    { id: 'osm-node-12455425570', nodeId: 12455425570,
      label: ['동쪽 접근 출입구 · 평생교육원 쪽', 'East approach · Lifelong Education side'],
      lat: 36.3679183, lng: 127.3410425, wheelchair: 'yes', connected: false,
      source: 'https://www.openstreetmap.org/node/12455425570',
      fieldReport: { date: '2026-11-30', recommended: true, note: ['빨간 선의 도착 방향에 맞춘 평생교육원 쪽 출입구입니다. 공개지도에 휠체어 통행 표시가 있으나, 제보 경로 끝에서 문까지의 미확인 간격은 경로선과 거리에 넣지 않았어요.', 'This mapped entrance is on the Lifelong Education wing at the reported east approach. OSM marks wheelchair access; any unverified gap from the traced path to the door is excluded from the line and distance.'] },
    },
  ],
};
