import { Check, Clock3, Footprints, LocateFixed, MapPin, RotateCcw, Volume2 } from 'lucide-react';
import type { Language } from '../lib/campus';
import type { RouteProgress, WalkingRoute } from '../lib/routing-types';
import { text } from './PlaceDirectory';

export function formatDistance(meters: number, lang: Language): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters))}${lang === 'ko' ? 'm' : ' m'}`;
  return `${(meters / 1000).toFixed(2)}${lang === 'ko' ? 'km' : ' km'}`;
}

function fieldGeometryDescription(route: WalkingRoute, lang: Language): string {
  return text(lang,
    `지도 표시를 옮긴 약 ${formatDistance(route.stats.fieldReportedMeters, lang)} 구간이 포함돼요. 측량한 좌표가 아닌 대략적인 선이므로 거리·시간도 추정값이에요.`,
    `Includes about ${formatDistance(route.stats.fieldReportedMeters, lang)} traced from the supplied map. This geometry is approximate, not surveyed; distance and time are estimates.`);
}

export function routeSpeech(route: WalkingRoute, lang: Language): string {
  const t = (...pair: readonly [string, string]) => text(lang, ...pair);
  const hasFieldGeometry = route.stats.fieldReportedMeters > 0;
  return [
    ...(route.guide ? [t(...route.guide.title)] : []),
    hasFieldGeometry
      ? t(`지도와 제보를 반영한 경로 약 ${formatDistance(route.meters, lang)}, 예상 ${route.minutes}분입니다.`,
        `Route based on mapped paths and field reports: about ${formatDistance(route.meters, lang)}, approximately ${route.minutes} minutes.`)
      : t(`지도에 등록된 길 ${formatDistance(route.meters, lang)}, 예상 ${route.minutes}분입니다.`,
        `Mapped route: ${formatDistance(route.meters, lang)}, approximately ${route.minutes} minutes.`),
    ...(hasFieldGeometry ? [fieldGeometryDescription(route, lang)] : []),
    ...(route.fieldReportDate ? [t(`사용자 지도 제보 ${route.fieldReportDate.slice(0, 10)} 기준입니다.`, `User map report dated ${route.fieldReportDate.slice(0, 10)}.`)] : []),
    ...route.warnings.filter(warning => !hasFieldGeometry || warning.code !== 'field-geometry').map(warning => t(...warning.text)),
    ...route.steps.map(step => t(...step.text)),
    t('건물 내부와 출입구까지의 미등록 구간은 안내에 포함되지 않습니다.',
      'Indoor travel and unmapped connections to entrances are not included.'),
  ].join(' ');
}

export default function RouteDetails({ route, lang, selectedStep, selectStep, speak, progress,
  navigationActive, onNavigation, currentStart, accuracy, reroute }: {
  route: WalkingRoute; lang: Language; selectedStep: number | null;
  selectStep: (index: number) => void; speak: (message: string) => void;
  progress: RouteProgress | null; navigationActive: boolean; onNavigation: () => void;
  currentStart: boolean; accuracy: number | null; reroute: () => void;
}) {
  const t = (...pair: readonly [string, string]) => text(lang, ...pair);
  const offRoute = !!progress && progress.offRouteMeters > Math.max(30, (accuracy ?? 0) * 1.5);
  const arrival = !!progress && !offRoute && progress.remainingMeters <= 15 && (accuracy ?? 100) <= 30;
  const hasFieldGeometry = route.stats.fieldReportedMeters > 0;
  // Geometry and approach information are presented beside their numbers below.
  const qualityWarnings = route.warnings.filter(warning => warning.code !== 'approach-unmapped' &&
    !(hasFieldGeometry && warning.code === 'field-geometry') && !(route.guide && warning.code === 'field-guide'));
  return <>
    {route.guide && <div className="reported-guide-heading"><strong>{t(...route.guide.title)}</strong><span>{t('제보한 도로 쪽과 횡단 위치를 따르는 참고 경로', 'Reference route following the reported roadside and crossing locations')}</span></div>}
    <div className="walking-metrics">
      <div><Footprints size={18} aria-hidden="true"/><strong>{hasFieldGeometry ? t(`약 ${formatDistance(route.meters, lang)}`, `About ${formatDistance(route.meters, lang)}`) : formatDistance(route.meters, lang)}</strong><span>{hasFieldGeometry ? t('지도·제보 경로 기준', 'Along mapped and reported paths') : t('등록된 길 기준', 'Along mapped paths')}</span></div>
      <div><Clock3 size={18} aria-hidden="true"/><strong>{t(`약 ${route.minutes}분`, `About ${route.minutes} min`)}</strong><span>{t(`시속 ${route.speedKmh}km 기준`, `At ${route.speedKmh} km/h`)}</span></div>
    </div>
    <p className="estimate-note">{t('신호 대기·휴식·건물 내부 이동은 제외한 예상값이에요.', 'Estimates exclude crossing waits, stops and indoor travel.')}</p>
    <div className="route-quality">
      <strong>{route.profile === 'wheelchair' ? t('계단 회피 참고 경로', 'Stair-avoiding reference route') : t('일반 보행 참고 경로', 'Walking reference route')}</strong>
      <p>{t(`접근성 미확인 ${formatDistance(route.stats.unknownMeters, lang)} · 등록된 계단 ${formatDistance(route.stats.stairsMeters, lang)}`,
        `Accessibility unknown: ${formatDistance(route.stats.unknownMeters, lang)} · Mapped stairs: ${formatDistance(route.stats.stairsMeters, lang)}`)}</p>
      {hasFieldGeometry && <p className="field-distance-note">{fieldGeometryDescription(route, lang)}</p>}
      {qualityWarnings.length > 0 && <ul>{qualityWarnings.map(warning => <li key={warning.code}>{t(...warning.text)}</li>)}</ul>}
    </div>
    <div className="endpoint-gaps">
      <p><MapPin size={15} aria-hidden="true"/><span>{t(`출발 지점과 등록된 길 사이: 약 ${Math.round(route.start.gapMeters)}m`,
        `Start point to the mapped path: about ${Math.round(route.start.gapMeters)} m`)}</span></p>
      <p><MapPin size={15} aria-hidden="true"/><span>{t(`등록된 길과 도착 지점 사이: 약 ${Math.round(route.end.gapMeters)}m`,
        `Mapped path to the end point: about ${Math.round(route.end.gapMeters)} m`)}</span></p>
      <small>{t('이 차이는 직선상 간격이며 이동 경로가 아닙니다. 경로선·거리·시간에 포함하지 않았어요. 출입구까지 연결되는 길과 경사로는 현장에서 확인해 주세요.',
        'These are straight-line gaps, not walking directions. They are excluded from the line, distance and time. Check the final connection and ramp at the entrance.')}</small>
    </div>
    {currentStart && <section className="walking-progress" aria-label={t('현재 위치로 이동 안내', 'Guidance from your location')}>
      <button type="button" className="secondary-button" onClick={onNavigation}><LocateFixed size={16}/>{navigationActive ? t('이동 안내 종료', 'Stop live guidance') : t('이동 안내 시작', 'Start live guidance')}</button>
      {navigationActive && <>
        <p role="status">{!progress ? t('정확한 위치 갱신을 기다리고 있어요. GPS가 오래되었거나 위치 오차가 크면 진행 상황을 표시하지 않아요.', 'Waiting for an accurate location update. Progress is hidden when GPS is stale or inaccurate.') : offRoute
          ? t('현재 위치가 경로에서 떨어져 있어요. 위치 정확도를 확인하고 다시 길찾기를 눌러 주세요.', 'Your location is away from the route. Check GPS accuracy, then find a new route.')
          : arrival ? t('지도상 도착 지점 근처입니다. 건물 출입구를 확인해 주세요.', 'You are near the mapped end point. Check the building entrance.')
          : t(`등록된 경로 약 ${formatDistance(progress.remainingMeters, lang)} 남음`, `About ${formatDistance(progress.remainingMeters, lang)} left on the mapped route`)}</p>
        {accuracy !== null && <small>{t(`GPS 정확도 약 ${Math.round(accuracy)}m`, `GPS accuracy: about ${Math.round(accuracy)} m`)}</small>}
        <button type="button" className="text-action" onClick={reroute}><RotateCcw size={15}/>{t('현재 위치에서 다시 길찾기', 'Find a route from here')}</button>
      </>}
    </section>}
    <section className="route-instructions" aria-label={t('단계별 길안내', 'Step-by-step directions')}>
      <div className="instructions-heading"><h3>{t('단계별 길안내', 'Step-by-step directions')}</h3><span>{t('누르면 지도에서 보기', 'Tap to view on map')}</span></div>
      <ol>{route.steps.map((step, index) => <li key={step.id} className={selectedStep === index ? 'current-step' : undefined}>
        <button type="button" className="step-location" aria-current={selectedStep === index ? 'step' : undefined} onClick={() => selectStep(index)}>
          <span className="step-number" aria-hidden="true">{step.kind === 'arrival' ? <Check size={16}/> : index + 1}</span>
          <span>{t(...step.text)}{step.kind !== 'arrival' && <small>{formatDistance(step.meters, lang)}</small>}</span>
        </button>
        <button type="button" className="step-audio" aria-label={t(`${index + 1}단계 음성 듣기`, `Listen to step ${index + 1}`)} onClick={() => speak(t(...step.text))}><Volume2 size={17}/></button>
      </li>)}</ol>
    </section>
    <p className="routing-source"><span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · {t(`보행로 자료 ${route.retrievedAt.slice(0, 10)}`, `Path data: ${route.retrievedAt.slice(0, 10)}`)}</span>{route.fieldReportDate && <span>{t(`사용자 제공 지도 표시 · ${route.fieldReportDate.slice(0, 10)}`, `User-provided map annotations · ${route.fieldReportDate.slice(0, 10)}`)}</span>}</p>
  </>;
}
