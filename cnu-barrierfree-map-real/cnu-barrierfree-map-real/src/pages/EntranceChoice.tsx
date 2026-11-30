import { campusEntrances } from '../lib/campus-entrances';
import type { Language } from '../lib/campus';
import { text } from './PlaceDirectory';

export default function EntranceChoice({ id, value, onChange, lang, role }: {
  id?: string; value: string; onChange: (value: string) => void;
  lang: Language; role: 'from' | 'to';
}) {
  const choices = id ? campusEntrances[id] ?? [] : [];
  const t = (...pair: readonly [string, string]) => text(lang, ...pair);
  if (!choices.length) return null;
  const chosen = choices.find(entrance => entrance.id === value);
  return <div className="entrance-choice">
    <label>
      <span>{role === 'from' ? t('출발 지점', 'Start point') : t('도착 지점', 'End point')}</span>
      <select name={`${role}-entrance`} value={value} onChange={event => onChange(event.target.value)}>
        <option value="">{t('건물 주변 보행로', 'Mapped path near the building')}</option>
        {choices.map(entrance => <option key={entrance.id} value={entrance.id}>
          {t(...entrance.label)}{entrance.wheelchair === 'yes' ? t(' · 휠체어 접근 표시', ' · wheelchair tag') : entrance.connectedToSteps ? t(' · 연결 계단 있음', ' · connects to stairs') : ''}
        </option>)}
      </select>
    </label>
    {chosen && <p>
      {chosen.wheelchair === 'yes'
        ? t('공개지도에 휠체어 접근 가능으로 표시된 출입구예요. 현재 상태는 확인이 필요해요.', 'This entrance is tagged wheelchair accessible on the public map. Its current condition needs checking.')
        : t('출입구 위치는 공개지도에 있지만 경사로와 턱 정보는 미확인이에요.', 'The entrance is mapped, but ramps and thresholds are unverified.')}
      {!chosen.connected && ` ${t('보행로와 출입구 사이 연결은 등록되지 않았어요.', 'The connection between the path and this entrance is not mapped.')}`}
      <a href={chosen.source} target="_blank" rel="noreferrer">{t('출입구 출처', 'Entrance source')}</a>
    </p>}
  </div>;
}
