/**
 * Типы кэша вики — рядом с данными, которые они описывают (`./wiki.types.mts`).
 *
 * В `schema/` живут только типы, нужные нескольким слоям сразу (каталог, голоса,
 * аудио, задания). Страница вики — данные одного каталога, поэтому её контракт
 * здесь: импорт короткий (`./wiki.types.mts`), границы видно глазами.
 */

/**
 * Источник страницы: URL + примечание (лицензия, оговорки).
 * URL хранится ОДИН раз — здесь; в заголовке модуля его нет (было дублирование).
 */

import type { AgeProfile } from "../../schema/cast.types.mts";

export interface WikiSource {
  /** Откуда данные: вики-страница или игра (реплики/энциклопедия). */
  readonly kind: "wiki" | "game";
  /** URL есть только у вики-источника. */
  readonly url?: string;
  /** Примечание: лицензия, «страницы нет, источник — реплики каталога» и т.п. */
  readonly note?: string;
}

/**
 * Измерения аудиофайлов — инструмент QA, а НЕ данные карточки и НЕ вход движка.
 * Считается по той озвучке, которую мы сгенерировали (после прогона), и живёт
 * в data/build/voice-measure.mts.
 */
export interface VoiceMeasurement {
  readonly files: number;
  readonly totalFiles: number;
  readonly seconds: number;
  /** Медианный основной тон, Гц — «якорь» высоты голоса. */
  readonly f0Hz: number;
  readonly f0Range: readonly [number, number];
  /** Спектральный центроид, Гц — «яркость». */
  readonly centroidHz: number;
  /** Доля энергии выше 6 кГц — шумность/«шипение». */
  readonly hfRatio: number;
  readonly rms: number;
  /** Темп речи: символов текста в секунду (по всему корпусу персонажа). */
  readonly charsPerSecond: number;
  readonly corpusParts: number;
}

/** Готовый промпт: три слоя (вход движка) + склейки для копирования. */
export interface VoicePrompt {
  readonly basic: string;
  readonly textured: string;
  readonly presentation: string;
  /** Готовая строка для API (английский — язык движка). */
  readonly en: string;
  /** Перевод для ревью человеком. */
  readonly ru: string;
}

/** Что нужно движку, чтобы сделать голос: готовый промпт + оракул + факты. */
export interface VoiceDossier {
  readonly role: string;
  /** Возраст: бакет + оценка + как это звучит в промпте. */
  readonly age: AgeProfile;
  readonly origin?: string;
  readonly traits: {
    readonly pitch: string;
    readonly tempo: string;
    readonly timbre: string;
    readonly manner: string;
  };
  /** ВХОД генератора: готовый промпт (три слоя + склейка). */
  readonly prompt?: VoicePrompt;
  readonly sources: readonly string[];
  readonly status: string;
}

export interface WikiInfoRow {
  readonly label: string;
  readonly value: string;
}

export interface WikiPage {
  /** Имя каста, к которому относится страница (`Abelard_Werserian`). */
  readonly id: string;
  /** Заголовок страницы вики. */
  readonly title: string;
  readonly source: WikiSource;
  /** Сколько слов во вводном тексте (мера полноты). */
  readonly words: number;
  /** Инфобокс, если он есть на странице. */
  readonly infobox: readonly WikiInfoRow[];
  /** Вводный текст (первый раздел), обрезан по лимиту. */
  readonly lead: string;
  /** Готовые данные для синтеза: роль, возраст, черты + измерения. */
  readonly voice?: VoiceDossier;
  readonly fetchedAt: string;
}

/** Реестр: имя каста → страница (или null, если страницы нет). */
export type WikiRegistry = Readonly<Record<string, WikiPage | null>>;
