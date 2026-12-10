/**
 * Каталог реплик — то, что сегодня лежит в `data/catalog/*.yaml`.
 *
 * YAML остаётся РЕДАКТОРСКИМ форматом (человек правит руками, diff читаемый),
 * но в коде ходит только эта модель. Потребитель обязан прогнать
 * `assertCharacterFile()` на границе разбора.
 */

import type { Speaker } from "../data/casts/speakers.mts";
import type { CharacterId, Guid, SpeakerName, VoiceLanguage } from "./common.types.mts";
import { invariant } from "./common.types.mts";
import type { PoolVoiceRef, TtsEngine, TtsParams, VoiceRef } from "./cast.types.mts";

/**
 * Часть реплики: фраза может состоять из нескольких частей — речь персонажа
 * плюс narrator-вставка `{n}...{/n}`.
 */
// ─────────────────────────────────────────────────────────────────────────────

/** Часть фразы: кто говорит и что именно. Решения — override и эмоция. */
export interface CatalogPart {
  /**
   * Спикер из корпуса (данные, не решение).
   * Тип — `Speaker` из сгенерированного `data/casts/speakers.mts`: опечатка или
   * новый спикер, которого нет в корпусе, ловятся компилятором.
   */
  readonly speaker: string;
  /** Текст, который видит игрок (вид из корпуса, перезаписывается). */
  readonly text: string;
  /** Текст для модели, если отличается от отображаемого (вид: считает Rust). */
  readonly tts?: string;
  /** РЕШЕНИЕ: озвучить эту часть другим голосом (только существующий спикер). */
  readonly speakerOverride?: Speaker;
  /**
   * РЕШЕНИЕ (опционально): уточнение подачи. Роль каста есть ВСЕГДА и живёт в
   * контракте; эмоция лишь дополняет её для конкретной части. Пусто — значит
   * модель получает только роль (правило: без описания не генерим).
   *
   * Пишется ВСЕГДА: либо строка, либо `null`. Молчаливое отсутствие поля не
   * отличить от «забыли заполнить», а ревью должно видеть пустоту явно.
   */
  readonly emotion?: string | null;
  /**
   * ВИД: EN-текст этой части из шаблона — контекст для ревью и эмоций.
   * В шаблоне он лежит на фразе (`en`), здесь раскладывается по частям, когда
   * число частей по языкам совпало; иначе контекст остаётся на фразе.
   */
  readonly en?: string;
  /**
   * ВИД: пометка «атрибуция на ревью». Ставится, когда массовка стоит ПЕРЕД
   * наррацией рядом с именным персонажем: «Generic Male NPC → narrator → Cassia».
   * Такое может быть валидно (NPC обращается к персонажу) или быть багом —
   * правило само не правит, решает человек.
   */
  readonly reviewSpeaker?: string;
  /**
   * РЕШЕНИЕ: «массовка подтверждена» — аудит посмотрел и решил, что это правда
   * безымянный NPC. Снимает пометку `reviewSpeaker`, чтобы её не перепроверяли.
   */
  readonly speakerConfirmed?: boolean;
}

/** Фраза каталога: ключ и решения по ней. */
export interface CatalogPhrase {
  readonly guid: string;
  /** ВИД: EN-текст целой фразы — контекст для ревью (из шаблона). */
  readonly en?: string;
  /** РЕШЕНИЕ: озвучивать фразу или нет. */
  readonly voicing: "on" | "off";
  /** РЕШЕНИЕ: комментарий ревьюера. */
  readonly note?: string;
  readonly parts: readonly CatalogPart[];
}

/** Каталог одного каста на одном языке. */
export interface CatalogSheet {
  readonly cast: string;
  readonly language: VoiceLanguage;
  readonly phrases: readonly CatalogPhrase[];
}

// ─────────────────────────────────────────────────────────────────────────────
// ШАБЛОН (pot) и языковые отличия
//
// Структура и решения одинаковы для всех языков, а текст приходит из локали игры.
// Поэтому решения живут ОДИН раз — в шаблоне, а языковой файл хранит только то,
// что для этого языка отличается. EN-текст в шаблоне — контекст для ревью:
// сабагент (в т.ч. локальная модель) читает его рядом с решением и сразу ставит
// эмоцию, не уходя в другой файл.
// ─────────────────────────────────────────────────────────────────────────────

/** Часть фразы в шаблоне: спикер, EN-контекст и решения. */
export interface TemplatePart {
  /** Спикер из корпуса (данные, не решение). */
  readonly speaker: Speaker;
  /** Текст БАЗОВОГО языка (EN) — источник pot, как `msgid` в gettext. */
  readonly en?: string;
  /** РЕШЕНИЕ: озвучить другим голосом (только существующий спикер). */
  readonly speakerOverride?: Speaker;
  /** РЕШЕНИЕ: уточнение подачи (роль каста есть всегда). */
  readonly emotion?: string | null;
  /** РЕШЕНИЕ: массовка подтверждена аудитом — пометку не показываем. */
  readonly speakerConfirmed?: boolean;
  /**
   * ВИД: «атрибуция на ревью». Считается из последовательности спикеров, а она
   * одинакова во всех языках — поэтому флаг живёт в шаблоне, не в языке.
   */
  readonly reviewSpeaker?: string;
}

/** Фраза шаблона. */
export interface TemplatePhrase {
  readonly guid: string;
  readonly voicing: "on" | "off";
  readonly note?: string;
  readonly parts: readonly TemplatePart[];
}

/** Шаблон одного каста (pot): общее для всех языков. */
export interface CatalogTemplate {
  readonly cast: string;
  readonly phrases: readonly TemplatePhrase[];
}

/** Отличие по части: только то, что НЕ как в шаблоне. */
export interface LanguagePartOverride {
  readonly index: number;
  readonly speakerOverride?: Speaker;
  readonly emotion?: string;
}

/** Отличие по фразе: только то, что НЕ как в шаблоне. */
export interface LanguagePhraseOverride {
  readonly guid: string;
  readonly voicing?: "on" | "off";
  readonly note?: string;
  readonly parts?: readonly LanguagePartOverride[];
}

/** Языковые отличия от шаблона (обычно пусто). */
export interface CatalogLanguageSheet {
  readonly cast: string;
  readonly language: VoiceLanguage;
  readonly phrases: readonly LanguagePhraseOverride[];
}

// ─────────────────────────────────────────────────────────────────────────────
// ЯЗЫКОВОЙ ФАЙЛ-ВИД (`data/catalog/<lang>/<Cast>.mts`)
//
// Здесь НЕТ решений: emotion, speakerOverride, voicing и note живут в шаблоне.
// Этот файл показывает, что именно уйдёт в синтез на этом языке, и подсказки
// пайплайна (`reviewSpeaker`). Перезаписывается генератором.
// ─────────────────────────────────────────────────────────────────────────────

/** Часть в языковом файле: текст для синтеза. Решений здесь нет. */
export interface ViewPart {
  /**
   * Кто говорит (из шаблона).
   *
   * Здесь `string`, а не `Speaker`, осознанно: литеральный union на 51 тыс.
   * частей × два языковых вида валит `tsc` (`RangeError: Map maximum size
   * exceeded`, проверено 2026-12-10). Гарантии живут в других местах:
   *  • шаблон (единственный файл, который правит человек) типизирован `Speaker`;
   *  • `SPEAKER_VOICE: Record<Speaker, Voice>` — без `null`, у каждого спикера
   *    есть голос (компилятор не даст выпасть);
   *  • `tools/catalog_speakers.mts --check` падает на неизвестном спикере в любом
   *    каталоге.
   */
  readonly speaker: string;
  /**
   * ОБЯЗАТЕЛЬНО: текст, который видит игрок (из локали этого языка).
   * Берётся автоматически и НЕ правится руками — иначе разъедется с игрой.
   */
  readonly text: string;
  /**
   * ОБЯЗАТЕЛЬНО: текст, подготовленный для модели (очищенный из `text`).
   * Может совпадать с `text` — это нормально, поле всё равно пишется.
   * `null` — ещё не подготовлен (готовит пайплайн, не человек).
   */
  readonly tts: string | null;
}

/** Фраза в языковом файле-виде. */
export interface ViewPhrase {
  readonly guid: string;
  /**
   * Есть ли у фразы нативная озвучка НА ЭТОМ ЯЗЫКЕ (по языку самого файла).
   *
   * В `ru`-файле это «есть ли русская дорожка», в `en`-файле — «есть ли
   * английская». Событие в `Sound.json` значит «звук есть», но звук принадлежит
   * языку единственного дубляжа (сейчас `en`): поэтому в `ru` флаг `false` даже
   * при наличии события — английская дорожка не отменяет синтез. Когда у языка
   * появится свой дубляж, флаг сам станет `true`.
   */
  readonly nativeAudio?: boolean;
  readonly parts: readonly ViewPart[];
}

/** Языковой файл-вид: текст языка и подсказки, без решений. */
export interface CatalogView {
  readonly cast: string;
  readonly language: VoiceLanguage;
  readonly phrases: readonly ViewPhrase[];
}
