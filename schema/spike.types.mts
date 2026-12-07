/**
 * Спайк выбора голоса: прогон модели по набору описаний.
 *
 * Раньше это были `report.json` из Python-скриптов. Теперь в коде ходит
 * типизированный модуль `.mts`; JSON — только мост на входе
 * (`tools/emit_mts.mts`), после которого файл живёт как данные с проверкой
 * компилятором.
 */

import type { AudioMetrics } from "./audio.types.mts";
import type { Bytes, Hertz, Seconds } from "./common.types.mts";
import type { TtsEngine } from "./cast.types.mts";

/** Один вариант: описание + настройки + что получилось. */
export interface SpikeCase {
  /** Короткое имя варианта: `04_officer`. */
  readonly case: string;
  /** Описание голоса; `null` — генерация без описания. */
  readonly control: string | null;
  readonly cfg: number;
  readonly steps: number;
  readonly genSeconds: Seconds;
  readonly audioSeconds: Seconds;
  readonly sr: Hertz;
  readonly bytes: Bytes;
  readonly file?: string;
  readonly metrics?: AudioMetrics;
}

/** Прогон целиком: движок, железо, время загрузки, кейсы. */
export interface SpikeRun {
  readonly engine: TtsEngine;
  readonly device: string;
  readonly dtype?: string;
  readonly loadSeconds?: Seconds;
  /** Текст, который синтезировали (один на весь прогон). */
  readonly text?: string;
  readonly cases: readonly SpikeCase[];
}
