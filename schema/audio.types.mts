/**
 * Аудио-артефакты и их измерения.
 *
 * `AudioProbe` — факты о файле. `AudioMetrics` — качество в числах; именно эти
 * метрики показали 2026-12-07, что «орк» у VoxCPM2 — это шипение (hfRatio
 * 0.234), а не низкий тон (F0 174 Гц против 185 у «десантника»).
 */

import type { Bytes, Hertz, RelPath, Seconds, Sha256 } from "./common.types.mts";

export type AudioCodec = "pcm_s16le" | "opus" | "vorbis";

export interface AudioProbe {
  readonly path: RelPath;
  readonly codec: AudioCodec;
  readonly sr: Hertz;
  readonly channels: 1 | 2;
  readonly seconds: Seconds;
  readonly bytes: Bytes;
  readonly sha256?: Sha256;
}

export interface AudioMetrics {
  /** Медиана основного тона; приблизительно (автокорреляция + защита от октавы). */
  readonly f0Hz: Hertz;
  /** Спектральный центроид — «яркость». */
  readonly centroidHz: Hertz;
  /** Плоскость спектра: 0 — тон/гармоники, 1 — шум. */
  readonly flatness: number;
  /** Доля энергии выше 6 кГц — главный признак «шипения/хрипа». */
  readonly hfRatio: number;
  /** Доля сэмплов у полной шкалы, % (клиппинг). */
  readonly clipPct: number;
  readonly rms: number;
}

/** Файл + метрики: то, что печатает анализатор. */
export interface AudioAnalysis {
  readonly file: string;
  readonly sr: Hertz;
  readonly seconds: Seconds;
  readonly metrics: AudioMetrics;
}
