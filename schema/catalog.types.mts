/**
 * Каталог реплик — то, что сегодня лежит в `data/catalog/*.yaml`.
 *
 * YAML остаётся РЕДАКТОРСКИМ форматом (человек правит руками, diff читаемый),
 * но в коде ходит только эта модель. Потребитель обязан прогнать
 * `assertCharacterFile()` на границе разбора.
 */

import type { CharacterId, Guid, SpeakerName } from "./common.types.mts";
import { invariant } from "./common.types.mts";

/**
 * Часть реплики: фраза может состоять из нескольких частей — речь персонажа
 * плюс narrator-вставка `{n}...{/n}`.
 */
export interface Part {
  /** Кто произносит эту часть (после атрибуции или ручного оверрайда). */
  readonly speaker: SpeakerName;
  /** Исходный текст из игры, с разметкой W40KRT. */
  readonly textOriginal: string;
  /** Текст, готовый к TTS (без разметки и служебных блоков). */
  readonly textClean: string;
  /** Ручное переопределение спикера — только человек, не скрипты. */
  readonly speakerOverride?: SpeakerName;
}

/** Флаги ревью: их ставят сабагенты и человек. */
export interface ReviewFlags {
  readonly reviewGender?: "REVIEW";
  readonly reviewNote?: string;
  /** Перегенерировать аудио этой фразы. */
  readonly needRegen?: boolean;
}

/** Одна фраза = один GUID = один аудиофайл (инвариант проекта). */
export interface Phrase extends ReviewFlags {
  readonly guid: Guid;
  readonly parts: readonly Part[];
  readonly skipVoicing?: boolean;
}

/** Файл каталога одного персонажа (`data/catalog/<CharacterId>.yaml`). */
export interface CharacterFile {
  readonly name: string;
  readonly gender?: "male" | "female" | "unknown";
  readonly role?: string;
  readonly soundKeys?: readonly string[];
  /** Уровень файла: фразы не озвучиваются (например, ответы игрока). */
  readonly skipVoicing?: boolean;
  readonly phrases: readonly Phrase[];
}

/** Ссылка на файл каталога с проверенным идентификатором. */
export interface CharacterFileRef {
  readonly character: CharacterId;
  /** Имя файла без пути: `<CharacterId>.yaml`. */
  readonly file: string;
}

/** Минимальная проверка структуры файла каталога после разбора YAML. */
export function assertCharacterFile(value: unknown): asserts value is CharacterFile {
  invariant(typeof value === "object" && value !== null, "каталог: ожидался объект");
  const file = value as Partial<CharacterFile>;
  invariant(typeof file.name === "string" && file.name.length > 0, "каталог: нет name");
  invariant(Array.isArray(file.phrases), "каталог: phrases должен быть массивом");
  for (const [index, phrase] of file.phrases.entries()) {
    invariant(
      typeof phrase === "object" && phrase !== null && Array.isArray((phrase as Phrase).parts),
      `каталог: фраза #${index} без parts`,
    );
    const parts = (phrase as Phrase).parts;
    invariant(parts.length > 0, `каталог: фраза #${index} с пустым parts`);
    for (const part of parts) {
      invariant(part.textClean.trim().length > 0, `каталог: фраза #${index} с пустым textClean`);
    }
  }
}
