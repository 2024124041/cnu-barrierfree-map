import { campusGeodata } from './campus-geodata';
import { normalize, places, searchPlaces } from './campus';

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function getRecognition(): Recognition | null {
  const browser = window as Window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  return Constructor ? new Constructor() : null;
}

export function matchSpokenPlace(spoken: string): string | undefined {
  const query = spoken.trim().replace(/^(출발지|도착지|목적지)\s*[:：]?\s+/, '').replace(/(이요|요|입니다)[.!\s]*$/, '');
  const key = normalize(query);
  if (!key) return;
  if (['농대','농대1호관','농업생명과학대학일호관','농업생명과학대학1호관입구'].includes(key)) return 'E10-1';
  if (['교양관','교양관입구','백마교양관'].includes(key)) return 'W10';
  const candidates = searchPlaces(query).filter(id => campusGeodata[id]);
  const exact = candidates.filter(id => {
    const place = places[id];
    return [place.name, place.en, place.code, place.aliases].some(value => value && normalize(value) === key);
  });
  return exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : undefined;
}
