/**
 * Языки проекта — единый источник истины для порядка языков.
 *
 * Проверено 2026-12-07 по установленной игре (см. docs/I18N.md):
 *  • ровно 8 локалей текста + служебная `dev`;
 *  • в каждой 77 691 строки, наборы GUID идентичны;
 *  • код игры (`Code.dll`, 14,2 МБ) знает ровно эти 8 кодов — других нет;
 *  • официальная озвучка одна, английская.
 *
 * ЗАЧЕМ ЭТОТ ФАЙЛ. Порядок языков нужен сразу трём потребителям:
 *   1) озвучка (что генерим первым),
 *   2) лендинг (какие языки страницы делаем),
 *   3) инсталлятор (какие языки интерфейса и какие паки предлагаем).
 * Держать порядок в трёх местах — гарантированный разъезд, поэтому здесь он
 * один, а остальные читают.
 *
 * Источник долей Steam — Steam Hardware Survey, октябрь 2026
 * (тот же стандарт, что `config/language-priority.json` в TSSR).
 */

import type { VoiceLanguage } from "../schema/common.types.mts";

export interface LanguageInfo {
  /** Имя файла локализации игры: `ruRU`. */
  readonly game: string;
  /** Код языка озвучки: `ru`. */
  readonly code: VoiceLanguage;
  readonly nameEn: string;
  readonly nameRu: string;
  /** Доля языка в Steam, % (окт. 2026). */
  readonly steamShare: number;
  /** Есть ли у игры официальный дубляж на этом языке. */
  readonly hasOfficialDub: boolean;
  /**
   * Приоритет ОЗВУЧКИ (1 — первый). Учитывает не только рынок, но и «у языка
   * ещё нет озвучки вовсе»: русский уже сделан на 77 %, английский — последний,
   * потому что у него есть официальный дубль.
   */
  readonly voicePriority: number;
  /** Приоритет языка ИНТЕРФЕЙСА (лендинг, инсталлятор) — по рынку Steam. */
  readonly uiPriority: number;
}

export const LANGUAGES: Readonly<Record<VoiceLanguage, LanguageInfo>> = {
  ru: {
    game: "ruRU",
    code: "ru",
    nameEn: "Russian",
    nameRu: "Русский",
    steamShare: 10.14,
    hasOfficialDub: false,
    voicePriority: 1,
    uiPriority: 3,
  },
  zh: {
    game: "zhCN",
    code: "zh",
    nameEn: "Chinese (Simplified)",
    nameRu: "Китайский (упрощённый)",
    steamShare: 23.28,
    hasOfficialDub: false,
    voicePriority: 2,
    uiPriority: 2,
  },
  es: {
    game: "esES",
    code: "es",
    nameEn: "Spanish",
    nameRu: "Испанский",
    steamShare: 5.72,
    hasOfficialDub: false,
    voicePriority: 3,
    uiPriority: 4,
  },
  de: {
    game: "deDE",
    code: "de",
    nameEn: "German",
    nameRu: "Немецкий",
    steamShare: 2.89,
    hasOfficialDub: false,
    voicePriority: 4,
    uiPriority: 5,
  },
  fr: {
    game: "frFR",
    code: "fr",
    nameEn: "French",
    nameRu: "Французский",
    steamShare: 2.41,
    hasOfficialDub: false,
    voicePriority: 5,
    uiPriority: 6,
  },
  ja: {
    game: "jaJP",
    code: "ja",
    nameEn: "Japanese",
    nameRu: "Японский",
    steamShare: 2.47,
    hasOfficialDub: false,
    voicePriority: 6,
    uiPriority: 7,
  },
  tr: {
    game: "trTR",
    code: "tr",
    nameEn: "Turkish",
    nameRu: "Турецкий",
    steamShare: 1.5,
    hasOfficialDub: false,
    voicePriority: 7,
    uiPriority: 8,
  },
  en: {
    game: "enGB",
    code: "en",
    nameEn: "English",
    nameRu: "Английский",
    steamShare: 39.04,
    hasOfficialDub: true,
    voicePriority: 8,
    uiPriority: 1,
  },
};

/** Языки озвучки по порядку работ (1 → 8). */
export const VOICE_ORDER: readonly VoiceLanguage[] = (
  Object.values(LANGUAGES).sort((a, b) => a.voicePriority - b.voicePriority)
).map((l) => l.code);

/** Языки интерфейса (лендинг, инсталлятор) по убыванию рынка. */
export const UI_ORDER: readonly VoiceLanguage[] = (
  Object.values(LANGUAGES).sort((a, b) => a.uiPriority - b.uiPriority)
).map((l) => l.code);

/** Язык по имени файла игры (`ruRU` → `ru`). */
export function languageByGameFile(game: string): LanguageInfo | undefined {
  return Object.values(LANGUAGES).find((l) => l.game === game);
}
