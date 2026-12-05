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
          {t(...entrance.label)}{entrance.wheelchair === 'yes' ? t(' · 휠체어 접근 표시', ' · wheelchair tag') : entrance.connectedToSteps ? t(' · 연결 계단 있음', ' · connects to stairs') : entrance.fieldReport?.avoidForWheelchair ? t(' · 휠체어 이용 비권장', ' · not suggested for wheelchair use') : ''}
        </option>)}
      </select>
    </label>
    {chosen && <p><a href={chosen.source} target={chosen.source.startsWith('https://') ? '_blank' : undefined} rel="noreferrer">{t('위치 자료', 'Location source')}</a></p>}
  </div>;
}
