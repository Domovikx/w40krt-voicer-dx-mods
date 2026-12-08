/**
 * Сборка описания голоса из `profile` — единственное место, где текст промпта
 * превращается в строку для модели.
 *
 * Почему так, а не строкой в контракте:
 *  • параметры голоса и его описание не могут разъехаться (DRY);
 *  • стиль промпта меняется в одном месте, когда мы узнаём новое из замеров;
 *  • для ревью всегда есть русский вариант тех же данных.
 *
 * Замеры 2026-12-07 (VoxCPM2, одна фраза, три описания):
 *  • «composed, precise diction» → hf-шум 0.070 (чисто);
 *  • «warm low-pitched, unhurried» → 0.247 (шипит), «guttural, roaring» → 0.234.
 *  Поэтому здесь НЕТ слов gravelly / raspy / guttural / roaring: они дают «грязь»,
 *  а низкий тон мы получаем параметром pitch, а не просьбой к модели.
 */

import type { CastContract, TtsParams, VoiceTraits } from "../../schema/cast.types.mts";

const PITCH_EN: Readonly<Record<VoiceTraits["pitch"], string>> = {
  low: "low-pitched",
  mid: "mid-range",
  high: "higher-pitched",
};

const TEMPO_EN: Readonly<Record<VoiceTraits["tempo"], string>> = {
  slow: "slow pace",
  measured: "measured pace",
  brisk: "brisk pace",
};

const PITCH_RU: Readonly<Record<VoiceTraits["pitch"], string>> = {
  low: "низкий",
  mid: "средний",
  high: "повышенный",
};

const TEMPO_RU: Readonly<Record<VoiceTraits["tempo"], string>> = {
  slow: "медленный темп",
  measured: "размеренный темп",
  brisk: "быстрый темп",
};

/** Хвост промпта: именно он в замерах держал «чистоту». */
const CLEAN_TAIL_EN = "clear articulation, natural delivery";

export interface Design {
  /** То, что уходит в модель (префиксом в скобках) — три слоя + чистый хвост. */
  readonly en: string;
  /** То же по-русски — для ревью человеком. */
  readonly ru: string;
  /** Слои по отдельности: удобно править и сравнивать. */
  readonly layers: { readonly basic: string; readonly textured: string; readonly presentation: string };
  /** Параметры генерации, зафиксированные для персонажа. */
  readonly params: TtsParams;
}

const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Собрать промпт из трёх слоёв (официальная схема VoxCPM2).
 *
 * ВАЖНО: измерения (F0, центроид, hfRatio, темп) в промпт НЕ попадают —
 * движок принимает только текст. Числа живут в `oracle` карточки и служат
 * проверкой результата (docs/PROMPT_GUIDE.md).
 */
/** Кто: «a man in his forties», «an ancient being», «a woman in her sixties». */
function identityPhrase(contract: CastContract): string {
  const { age, gender } = contract.profile ? { age: contract.profile.age, gender: contract.gender } : { age: null, gender: "M" };
  if (!age) return gender === "F" ? "a woman" : "a man";
  const noun = age.bucket === "ageless" || age.bucket === "millennia" || age.bucket === "centuries"
    ? "being"
    : gender === "F" ? "woman" : "man";
  const article = /^[aeiou]/i.test(noun) ? "an" : "a";
  return `${article} ${noun} ${age.describedEn}`.replace(/\s+/g, " ");
}

export function designFromProfile(contract: CastContract): Design {
  const { roleEn, textured, presentation } = contract.profile.prompt;
  const basic = `${identityPhrase(contract)}, ${roleEn}`;
  const en = `${capitalize(basic)}, ${textured}, ${presentation}, ${CLEAN_TAIL_EN}.`;
  const ruTraits = contract.profile.traits;
  const ru =
    `${contract.profile.role}. ` +
    `Высота: ${PITCH_RU[ruTraits.pitch] ?? "средняя"}, темп: ${TEMPO_RU[ruTraits.tempo] ?? "размеренный"}, ` +
    `тембр: ${ruTraits.timbre}, манера: ${ruTraits.manner}.`;
  return { en, ru, layers: { basic, textured, presentation }, params: contract.params };
}

/**
 * Слова, которые мы НЕ пускаем в промпт: проверено замерами, что они дают
 * шипение и «грязь» вместо нужного тембра.
 */
export const FORBIDDEN_IN_PROMPT: readonly string[] = [
  "gravelly",
  "raspy",
  "guttural",
  "roaring",
  "growl",
  "distorted",
  "harsh",
  "whispery",
];


/**
 * Какой референс брать для конкретной реплики.
 *
 * Обычный каст — единственный `refs[lang]`. Пул массовки — один из `poolRefs`,
 * выбранный СТАБИЛЬНО по хешу GUID: одна и та же реплика всегда получает один
 * и тот же голос (иначе при каждом прогоне голос «прыгает»).
 */
export function refForGuid(
  contract: CastContract,
  guid: string,
  lang: string = "ru",
): { path: string; sr: number; seconds: number; denoise?: boolean } | undefined {
  if (contract.poolRefs && contract.poolRefs.length > 0) {
    let hash = 0;
    for (let i = 0; i < guid.length; i += 1) {
      hash = (hash * 31 + guid.charCodeAt(i)) >>> 0;
    }
    const ref = contract.poolRefs[hash % contract.poolRefs.length];
    return ref ? { path: ref.path, sr: ref.sr, seconds: ref.seconds, ...(ref.denoise === undefined ? {} : { denoise: ref.denoise }) } : undefined;
  }
  const single = contract.refs?.[lang as "ru"];
  return single ? { path: single.path, sr: single.sr, seconds: single.seconds } : undefined;
}
