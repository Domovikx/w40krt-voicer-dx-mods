/**
 * Задания синтеза и результаты — контракт между Rust (очередь, ретраи, резюм)
 * и Python-шимом (torch). Шим ничего не решает: получил задание — вернул PCM.
 */

import type { Guid, Hertz, RelPath, Seconds } from "./common.types.mts";
import type { TtsEngine, TtsParams, VoiceRef } from "./cast.types.mts";

export type TtsJobKind = "design" | "clone" | "synthesize";

/** Одно задание. `id` детерминирован (guid + номер части) — это ключ резюма. */
export interface TtsJob {
  readonly id: string;
  readonly kind: TtsJobKind;
  readonly engine: TtsEngine;
  readonly guid?: Guid;
  readonly text: string;
  /** Для clone/synthesize — замороженный референс. */
  readonly voiceRef?: VoiceRef;
  /** Для design — описание голоса (EN). */
  readonly design?: string;
  readonly params: TtsParams;
  readonly outPath: RelPath;
}

export type TtsStatus = "queued" | "running" | "done" | "failed" | "skipped";

export interface TtsResult {
  readonly jobId: string;
  readonly status: TtsStatus;
  readonly engine: TtsEngine;
  readonly outPath?: RelPath;
  readonly sr?: Hertz;
  readonly audioSeconds?: Seconds;
  /** Время генерации; RTF = genSeconds / audioSeconds. */
  readonly genSeconds: Seconds;
  readonly rtf?: number;
  readonly attempts: number;
  readonly error?: string;
}
