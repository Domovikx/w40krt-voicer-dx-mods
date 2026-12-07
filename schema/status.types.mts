/**
 * Прогресс корпуса — единственный источник цифр «сколько сделано».
 *
 * Правило проекта: ни README, ни доки не содержат чисел, написанных руками.
 * Числа печатает `dxv status`, структура — здесь.
 */

import type { CharacterId, IsoDateTime } from "./common.types.mts";

export interface CharacterProgress {
  readonly character: CharacterId;
  /** Сколько фраз в каталоге (план). */
  readonly planned: number;
  /** Сколько аудиофайлов реально есть. */
  readonly done: number;
}

export interface StatusReport {
  readonly generatedAt: IsoDateTime;
  readonly engine: string;
  readonly language: string;
  readonly totals: {
    readonly planned: number;
    readonly done: number;
    /** `done / planned`, доля 0..1. */
    readonly ratio: number;
    readonly bytes: number;
    readonly audioHours: number;
  };
  readonly byCharacter: readonly CharacterProgress[];
}
