# 실제 보행 연결망과 출입구 자료

## 출처와 재현

- 출처: [OpenStreetMap 공식 지도 데이터 API의 소규모 영역 추출](https://api.openstreetmap.org/api/0.6/map?bbox=127.335,36.358,127.358,36.383)
- 요청 영역: 남서 `36.358, 127.335` / 북동 `36.383, 127.358` (대덕캠퍼스와 인접 궁동)
- 내려받은 시각: `2026-11-30T06:10:19Z` (한국 시간 2026-11-30 15:10:19)
- 원본 XML 크기: 6,162,555 bytes
- 원본 SHA-256: `6e2ec11f677379d09b1f8ae7f2955ab7055d54993807ae68e40baf6651a66aaf`
- 귀속·라이선스: **© OpenStreetMap contributors**, [Open Database License 1.0](https://www.openstreetmap.org/copyright)
- 배포 데이터: `src/lib/campus-walking-network.json`
- 변환기: `scripts/build-walking-network.py` (Python 표준 라이브러리만 사용, 네트워크 호출 없음)

공식 API에는 한 번의 작은 영역 요청만 보냈다. 사이트 방문자나 경로 검색 때마다 API를 호출하지 않는다. [OSMF API 이용 정책](https://operations.osmfoundation.org/policies/api/)에 따라 반복·대규모 갱신에는 별도의 추출물 배포 서비스를 사용해야 한다. 지도 타일 사용과 경로 계산용 공개 데이터는 서로 다른 기능이다.

재현 명령 예시:

```sh
python3 scripts/build-walking-network.py \
  --input /path/to/cnu-osm-data.xml \
  --retrieved-at 2026-11-30T06:10:19Z \
  --source 'https://api.openstreetmap.org/api/0.6/map?bbox=127.335,36.358,127.358,36.383'
```

새 자료를 받았다면 실제로 받은 시각과 주소를 넣는다. 사진의 픽셀이나 건물 대표점을 이용해 보행로를 그려 넣지 않는다. 원본 XML의 OSM 노드 식별자, 노드 순서, 좌표를 유지한다. 별개 노드가 가까워 보여도 합치지 않고, 지도상 선이 교차해도 공통 노드가 없으면 연결하지 않는다. 건물 윤곽은 보행로로 변환하지 않는다. `area=yes` 도로 영역은 자료에 남지만 선형 길찾기에서 제외한다.

OSM API는 요청 영역에 걸친 길의 **전체** 노드도 반환한다. 따라서 일부 길의 좌표는 요청 사각형 밖까지 이어진다. 출발·도착 지원 영역은 위 사각형으로 제한하며, 데이터에 포함되지 않은 먼 지역을 지원한다고 표시하지 않는다.

## 데이터가 확인해 주는 것과 확인하지 못하는 것

변환 자료에는 7,614개 노드와 1,839개 highway 길 객체가 있다. 고립된 출입구·장애물 노드도 포함하므로 모든 노드가 경로에 연결된 것은 아니다. 포함된 길 객체는 보행로 844개, 서비스 도로 419개, 계단 39개 등이며, 이는 **보관한 원본 종류 수**다. 실제 이용 가능 여부는 접근 제한, 장벽, 실내·도로 종류 및 선택한 경로 조건을 추가 적용해 판단한다.

이번 스냅샷의 길 객체에는 `wheelchair=yes` 또는 다른 `wheelchair` 태그가 **하나도 없다**. 출입구 몇 곳의 `wheelchair=yes` 표시는 있지만 길 전체의 휠체어 통행 가능 여부를 증명하지는 않는다. 따라서 다음을 구별한다.

- 일반 보행: 공개 지도에 연결된 길을 따라 계산한 참고 경로.
- 계단 회피: 등록된 계단과 알려진 부적합 요소를 제외한 참고 경로. 미등록 계단·턱, 경사율, 노면 상태까지 확인했다는 의미가 아니다.
- 휠체어 통행 가능 표시된 길만: 필요한 표시가 없으면 경로를 반환하지 않는다. 이 스냅샷에서는 표시된 길이 없어 경로를 만들 수 없다.

길 객체의 숫자 경사율·smoothness·휠체어 태그가 없으며, 일부 계단에는 `incline=up/down`만 있다. 이 값을 임의의 경사율이나 완만한 경사로로 바꾸지 않는다. 390개 노드의 kerb 정보는 보존하지만 이는 모든 횡단보도 턱의 조사 완료를 뜻하지 않는다. 첨부 안내사진의 편의시설 표시는 계속 별도 출처로 취급하며 길 객체에 무조건 적용하지 않는다.

## 접근 제한과 방향 정보의 해석 근거

라우터는 원래 태그를 이용해 별도로 판단한다. 주요 공식 커뮤니티 문서:

- [foot](https://wiki.openstreetmap.org/wiki/Key:foot) / [access](https://wiki.openstreetmap.org/wiki/Key:access): 보행 통행 권한과 일반 접근 제한. 미확인 조건부 제한은 임의로 허용하지 않는다.
- [oneway:foot](https://wiki.openstreetmap.org/wiki/Key:oneway:foot): 보행 방향 제한. 자동차 일방통행 표시를 보행자에게 그대로 적용하지 않는다.
- [barrier](https://wiki.openstreetmap.org/wiki/Key:barrier): 길 위 장벽, 문, 출입구. 잠김 표시를 보존하고 길 연결만으로 통행을 허용하지 않는다.
- [wheelchair](https://wiki.openstreetmap.org/wiki/Key:wheelchair): 기여자가 기록한 접근성 표시. 현장 검증이나 공식 인증으로 표현하지 않는다.
- [kerb](https://wiki.openstreetmap.org/wiki/Key:kerb) / [incline](https://wiki.openstreetmap.org/wiki/Key:incline): 턱과 경사 정보. 누락은 없는 것으로 처리하지 않는다.

이 추출물에는 보행 전용 회전 제한 관계(`restriction:foot*`)가 없다. 변환기는 향후 그런 관계를 발견하면 갱신을 중단하므로 지원하지 않는 보행 제한을 조용히 버리지 않는다.

## 직접 확인한 건물 출입구

`src/lib/campus-entrances.ts`는 세 건물의 OSM **윤곽 노드**와 출입구 태그를 대조했다. 건물 중심 근처에 있다는 이유로 출입구를 배정하지 않았다. 건물 대표 위치 자료와 분리해서 보관한다.

| 건물 | 건물 객체 | 출입구 노드 | 원본 표시 | 연결된 길 |
| --- | --- | --- | --- | --- |
| W3 공과대학 1호관 | [relation/1370208](https://www.openstreetmap.org/relation/1370208), 윤곽 way/94501310, way/94501208 | [1097717909](https://www.openstreetmap.org/node/1097717909) | entrance=yes, wheelchair=yes | 공통 노드로 연결된 길 없음 |
| W3 | 위와 같음 | [1097718079](https://www.openstreetmap.org/node/1097718079) | entrance=yes, wheelchair=yes | 공통 노드로 연결된 길 없음 |
| W3 | 위와 같음 | [12455440041](https://www.openstreetmap.org/node/12455440041) | entrance=yes, wheelchair=yes | 공통 노드로 연결된 길 없음 |
| N1 중앙도서관 | [way/461918243](https://www.openstreetmap.org/way/461918243) | [12455447060](https://www.openstreetmap.org/node/12455447060) | entrance=yes, wheelchair=yes | 공통 노드로 연결된 길 없음 |
| E10-1 농업생명과학대학 1호관 | [way/595721368](https://www.openstreetmap.org/way/595721368) | [13947887410](https://www.openstreetmap.org/node/13947887410) | entrance=main | footway/1530374677 |
| E10-1 | 위와 같음 | [13947846783](https://www.openstreetmap.org/node/13947846783) | entrance=yes | footway/1530374663 |
| E10-1 | 위와 같음 | [13947887412](https://www.openstreetmap.org/node/13947887412) | entrance=yes | steps/1530374679 |
| E10-1 | 위와 같음 | [13947887419](https://www.openstreetmap.org/node/13947887419) | entrance=yes | footway/1530374682 |
| E10-1 | 위와 같음 | [13947887429](https://www.openstreetmap.org/node/13947887429) | entrance=yes | footway/1530374686 |
| E10-1 | 위와 같음 | [13947887448](https://www.openstreetmap.org/node/13947887448) | entrance=yes | steps/1530374695 |

W3·N1 출입구 태그의 원본 변경 시각은 2024-12-27이다. E10-1 출입구 태그의 원본 변경 시각은 2026-06-17이다. 이 시각은 OSM 수정 시각이며 현장 조사 시각으로 취급하지 않는다. E10-1의 출입구에는 휠체어 가능 여부가 기재되지 않았다. 주출입구가 계단 없는 출입구라는 뜻도 아니다.

연결되지 않은 출입구에서 가까운 길을 선택하더라도 그 사이 구간은 경로선과 거리에서 제외하고 연결 미확인으로 표시한다. W3 출입구는 가까운 길과 약 9~17 m, N1 출입구는 약 6 m 떨어져 있다(단순 좌표 간격 참고, 통행 거리 아님). 계단으로만 연결된 출입구를 휠체어 모드에서 근처의 다른 길로 옮겨 연결됐다고 표시해서는 안 된다.

### 진입로에 반드시 포함되는 계단

`connectedToSteps: true`는 출입구에 직접 연결된 계단뿐 아니라 **짧은 진입로에서 반드시 거치는 등록 계단**도 뜻한다. 출입구의 첫 번째 선이 footway여도 계단 없는 출입구라고 추론하지 않는다. E10-1의 다음 두 경우는 원본 노드 연결과 실제 경로 검사를 함께 확인했다.

- 주출입구: `node/13947887410` → `footway/1530374677` → `node/13947887411` → [계단 way/1530374676](https://www.openstreetmap.org/way/1530374676) → `node/13947887409` → 외부 길. 계단을 제외하면 주출입구가 외부 길에서 분리된다.
- 출입구 4: `node/13947887419` → `footway/1530374682` → `node/13947887421` → [계단 way/1530374683](https://www.openstreetmap.org/way/1530374683) → `node/13947887420` → 외부 길. 이 출입구도 계단을 제외하면 연결되지 않는다.

따라서 주출입구·출입구 4에는 ‘진입로 계단’, 출입구 3·6에는 ‘계단 연결’을 표시한다. 휠체어 참고 모드의 기본 출입구는 이 네 곳을 제외한 출입구 2를 먼저 선택한다. W3 출입구 1에서 E10-1 출입구 2 및 5까지는 등록 계단을 제외한 경로가 계산되는 것을 코드 검사로 확인했다. 이 검사는 공개지도 연결망과 조건 적용을 확인한 것이며 **실제 휠체어 통행 가능성이나 무장애 출입을 보증하지 않는다**. 출입구 2·5의 `wheelchair` 값도 계속 `unknown`이다.

`connected: true`는 동일한 노드 식별자를 공유한다는 뜻이며 전 경로 접근성의 보증이 아니다. 건물 내부 통로, 실제 문 개방 여부, 공사, 임시 장애물, 완만한 출입 경사로는 현장 또는 신뢰할 수 있는 추가 자료로 확인해야 한다.
