/**
 * Real WGS84 positions derived from named OpenStreetMap building footprints.
 * Attribution: © OpenStreetMap contributors (ODbL).
 * Identity matching, geometry method, missing places and sources:
 * docs/geodata-sources.md
 * These are label points inside building footprints, NOT accessible entrances.
 * Missing coordinates are deliberately omitted; never fall back to photo pixels.
 */
export type GeoPosition = {
  lat: number;
  lng: number;
  source: string;
  kind: 'building' | 'entrance' | 'landmark';
  nodeId?: number;
};

export const geodataRetrievedAt = '2026-11-20T05:09:31Z';

// Bounding box of the named CNU university area, OSM way/62102265.
// The center is the midpoint of these bounds, not a destination/entrance.
export const campusCenter: [number, number] = [36.3699738, 127.3478840];
export const campusBounds: [[number, number], [number, number]] = [
  [36.3619689, 127.3390439],
  [36.3779787, 127.3567241],
];

export const campusGeodata: Record<string, GeoPosition> = {
  // Approximate gate approaches matched to mapped sidewalks, not surveyed gate positions.
  gate: { lat: 36.3626752, lng: 127.3447261, nodeId: 11900382269, source: 'https://www.openstreetmap.org/node/11900382269', kind: 'landmark' },
  west: { lat: 36.3699948, lng: 127.3417378, nodeId: 13951409098, source: 'https://www.openstreetmap.org/node/13951409098', kind: 'landmark' },
  east: { lat: 36.3673882, lng: 127.3519926, nodeId: 13946852106, source: 'https://www.openstreetmap.org/node/13946852106', kind: 'landmark' },
  // 산학연교육연구관 — OSM: 산학연교육연구관
  'W1': { lat: 36.3658908, lng: 127.3446920, source: 'https://www.openstreetmap.org/way/1283477638', kind: 'building' },
  // 공과대학 5호관 — OSM: 공과대학 5호관
  'W2': { lat: 36.3665089, lng: 127.3444151, source: 'https://www.openstreetmap.org/way/461918242', kind: 'building' },
  // 공과대학 1호관 — OSM: 공과대학1호관
  'W3': { lat: 36.3676204, lng: 127.3442749, source: 'https://www.openstreetmap.org/relation/1370208', kind: 'building' },
  // 자연과학대학 2호관 — OSM: 자연과학대학 2호관
  'W4': { lat: 36.3699636, lng: 127.3439223, source: 'https://www.openstreetmap.org/way/653525584', kind: 'building' },
  // 자연과학대학 1호관 — OSM: 자연과학대학 1호관
  'W5': { lat: 36.3694302, lng: 127.3436518, source: 'https://www.openstreetmap.org/way/653525326', kind: 'building' },
  // 약학대학 — OSM: 약학대학
  'W6': { lat: 36.3689698, lng: 127.3433942, source: 'https://www.openstreetmap.org/way/664846495', kind: 'building' },
  // 인문대학 — OSM: 인문대학
  'W7': { lat: 36.3683073, lng: 127.3417498, source: 'https://www.openstreetmap.org/way/461918245', kind: 'building' },
  // 한누리회관 — OSM: 한누리회관
  'W8-1': { lat: 36.3675234, lng: 127.3426419, source: 'https://www.openstreetmap.org/way/461918247', kind: 'building' },
  // 제1후생관 — OSM: 제1학생회관
  'W8-2': { lat: 36.3678711, lng: 127.3431738, source: 'https://www.openstreetmap.org/way/461918246', kind: 'building' },
  // 공동실험실습관 — OSM: 공동실험실습관
  'W9': { lat: 36.3687479, lng: 127.3410768, source: 'https://www.openstreetmap.org/way/819518089', kind: 'building' },
  // 백마교양교육관 — OSM: 백마교양교육관
  'W10': { lat: 36.3679043, lng: 127.3404372, source: 'https://www.openstreetmap.org/way/469076970', kind: 'building' },
  // 자연과학대학 기초 1호관 — OSM: 자연과학대학 3호관
  'W11-1': { lat: 36.3662494, lng: 127.3403061, source: 'https://www.openstreetmap.org/way/469059480', kind: 'building' },
  // 자연과학대학 기초 2호관 — OSM: 자연과학대학 4호관
  'W11-2': { lat: 36.3668729, lng: 127.3401282, source: 'https://www.openstreetmap.org/way/469075270', kind: 'building' },
  // 사회과학대학 — OSM: 사회과학대학
  'W12-1': { lat: 36.3664027, lng: 127.3422587, source: 'https://www.openstreetmap.org/way/469078473', kind: 'building' },
  // 사회과학대학 강의동 — OSM: 사회과학대학 강의동
  'W12-2': { lat: 36.3667185, lng: 127.3422367, source: 'https://www.openstreetmap.org/way/469078036', kind: 'building' },
  // 노천극장 — OSM: 노천극장
  'W14': { lat: 36.3653315, lng: 127.3421182, source: 'https://www.openstreetmap.org/way/461918248', kind: 'landmark' },
  // 사범대학 — OSM: 충남대학교 사범대학
  'W15': { lat: 36.3685955, lng: 127.3404102, source: 'https://www.openstreetmap.org/way/819519086', kind: 'building' },
  // 국제교류과 — OSM: 충남대 언어교육원
  'E1-1': { lat: 36.3624421, lng: 127.3458631, source: 'https://www.openstreetmap.org/way/471329903', kind: 'building' },
  // 정심화 국제문화회관 — OSM: 정심화국제문화회관
  'E1-2': { lat: 36.3629848, lng: 127.3461506, source: 'https://www.openstreetmap.org/way/1283477626', kind: 'building' },
  // 자연사박물관 — OSM: 자연사박물관
  'E1-3': { lat: 36.3635400, lng: 127.3455565, source: 'https://www.openstreetmap.org/way/480654896', kind: 'building' },
  // 공과대학 2호관 — OSM: 공과대학 2호관
  'E2': { lat: 36.3643646, lng: 127.3456026, source: 'https://www.openstreetmap.org/relation/17982068', kind: 'building' },
  // 공과대학 3호관 — OSM: 공과대학 3호관
  'E3': { lat: 36.3652476, lng: 127.3464202, source: 'https://www.openstreetmap.org/way/468619599', kind: 'building' },
  // 공과대학 4호관 — OSM: 공과대학 4호관
  'E4': { lat: 36.3652478, lng: 127.3477359, source: 'https://www.openstreetmap.org/way/1283477630', kind: 'building' },
  // 인재개발원 (제2후생관) — OSM: 제2학생회관
  'E5': { lat: 36.3659709, lng: 127.3457991, source: 'https://www.openstreetmap.org/way/468620537', kind: 'building' },
  // 경상대학 — OSM: 경상대학
  'E6': { lat: 36.3673892, lng: 127.3461233, source: 'https://www.openstreetmap.org/way/94501295', kind: 'building' },
  // 대학본부 — OSM: 충남대학교 본부
  'E7': { lat: 36.3688480, lng: 127.3468936, source: 'https://www.openstreetmap.org/way/471329913', kind: 'building' },
  // 농업생명공학관 — OSM: 농업생명공학관
  'E8': { lat: 36.3686630, lng: 127.3493074, source: 'https://www.openstreetmap.org/way/745522190', kind: 'building' },
  // 상록회관 — OSM: 충남대학교 상록회관 (E9)
  'E9': { lat: 36.3685716, lng: 127.3503594, source: 'https://www.openstreetmap.org/way/595721373', kind: 'building' },
  // 농업생명과학대학 1호관 — OSM: 충남대학교 농업생명과학대학 1호관 (E10-1)
  'E10-1': { lat: 36.3694397, lng: 127.3526177, source: 'https://www.openstreetmap.org/way/595721368', kind: 'building' },
  // 직장어린이집 — OSM: 충남대학교 어린이집
  'E13': { lat: 36.3680710, lng: 127.3504719, source: 'https://www.openstreetmap.org/way/1311702979', kind: 'building' },
  // 중앙도서관 — OSM: 충남대학교 중앙도서관 (N1)
  'N1': { lat: 36.3702195, lng: 127.3460231, source: 'https://www.openstreetmap.org/way/461918243', kind: 'building' },
  // 정보화본부 — OSM: 충남대학교 정보통신원 (N2)
  'N2': { lat: 36.3707620, lng: 127.3477826, source: 'https://www.openstreetmap.org/way/595714135', kind: 'building' },
  // 학군단 — OSM: 충남대학교 학군단 (N3)
  'N3': { lat: 36.3723111, lng: 127.3471759, source: 'https://www.openstreetmap.org/way/471329912', kind: 'building' },
  // 골프학습장 — OSM: 충남대학교 골프학습장 (N4)
  'N4': { lat: 36.3716215, lng: 127.3486550, source: 'https://www.openstreetmap.org/way/595714131', kind: 'building' },
  // 학생생활관 — OSM: 충남대학교 학생생활관 3동 (N5-1)
  'N5-1': { lat: 36.3745212, lng: 127.3470418, source: 'https://www.openstreetmap.org/way/471329907', kind: 'building' },
  // 이인구인재관 (고시원) — OSM: 청룡관 (N5-2)
  'N5-2': { lat: 36.3756034, lng: 127.3473361, source: 'https://www.openstreetmap.org/way/471329905', kind: 'building' },
  // 제3후생관 — OSM: 충남대학교 제3학생회관 (N7)
  'N7': { lat: 36.3714709, lng: 127.3448086, source: 'https://www.openstreetmap.org/way/595309475', kind: 'building' },
  // 박물관 — OSM: 충남대학교 박물관 (N8)
  'N8': { lat: 36.3711357, lng: 127.3453825, source: 'https://www.openstreetmap.org/way/461918244', kind: 'building' },
  // 예술대학 미술관 — OSM: 충남대학교 예술대학 미술관 (N9-1)
  'N9-1': { lat: 36.3711287, lng: 127.3436911, source: 'https://www.openstreetmap.org/way/595714139', kind: 'building' },
  // 예술대학 디자인관 — OSM: 충남대학교 예술대학 디자인관 (N9-2)
  'N9-2': { lat: 36.3717304, lng: 127.3434253, source: 'https://www.openstreetmap.org/way/595714144', kind: 'building' },
  // 예술대학 음악 1호관 — OSM: 충남대학교 예술대학 음악1호관 (N10-1)
  'N10-1': { lat: 36.3731190, lng: 127.3440447, source: 'https://www.openstreetmap.org/way/595714151', kind: 'building' },
  // 예술대학 음악 2호관 — OSM: 충남대학교 예술대학 음악2호관 (N10-2)
  'N10-2': { lat: 36.3738845, lng: 127.3442405, source: 'https://www.openstreetmap.org/way/595714155', kind: 'building' },
  // 생명시스템과학대학 — OSM: N11 생명시스템과학대학
  'N11': { lat: 36.3760365, lng: 127.3437748, source: 'https://www.openstreetmap.org/way/471329305', kind: 'building' },
  // 법과대학·법학전문대학원 — OSM: 충남대학교 법학전문대학원 (N12)
  'N12': { lat: 36.3768450, lng: 127.3449730, source: 'https://www.openstreetmap.org/way/585935651', kind: 'building' },
  // 수의과대학 — OSM: N13-1 수의과대학
  'N13-1': { lat: 36.3769362, lng: 127.3436867, source: 'https://www.openstreetmap.org/way/745522218', kind: 'building' },
  // 동물병원 — OSM: N13-2 충남대학교 동물병원
  'N13-2': { lat: 36.3772128, lng: 127.3429805, source: 'https://www.openstreetmap.org/way/745522219', kind: 'building' },
  // 생활과학대학 — OSM: N14 생활과학대학
  'N14': { lat: 36.3763439, lng: 127.3432570, source: 'https://www.openstreetmap.org/way/471329304', kind: 'building' },
  // 실내체육관 — OSM: 충남대학교 실내체육관 (N15)
  'N15': { lat: 36.3715704, lng: 127.3416821, source: 'https://www.openstreetmap.org/way/595714147', kind: 'building' },
};
