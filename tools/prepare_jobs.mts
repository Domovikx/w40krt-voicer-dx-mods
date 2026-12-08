/**
 * `prepare_jobs` — собирает ГОТОВЫЕ задания для генерации: промпт + текст + параметры.
 *
 * Это тот шаг, после которого не нужно ничего придумывать руками: каждый каст
 * получает N заданий на кастинг (общие фразы для A/B + свои реплики из каталога).
 *
 * Запуск: node tools/prepare_jobs.mts
 * Выход:  data/build/tts-jobs.mts (типы/чтение) + tts-jobs.json (мост в Python-шим)
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { CONTRACTS } from "../data/casts/contracts.mts";
import { designFromProfile, refForGuid } from "../data/casts/design.mts";
import { AUDITION_LINES } from "../data/casts/audition.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const OUT = join(ROOT, "data", "build", "tts-jobs.mts");

interface Job {
  readonly id: string;
  readonly cast: string;
  readonly kind: "audition-shared" | "audition-own";
  readonly text: string;
  /** Готовый промпт: вставляется префиксом в скобках. */
  readonly prompt: string;
  readonly engine: string;
  readonly cfg: number;
  readonly steps: number;
  readonly outPath: string;
  /** Референс, который клонируется (для пула — выбранный по хешу задания). */
  readonly refPath?: string;
  /** Чистка референса денойзером — только если каст это явно разрешил. */
  readonly denoise: boolean;
}

function main(): number {
  const jobs: Job[] = [];
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const design = designFromProfile(contract);
    const params = design.params;
    const refFor = (jobId: string) => refForGuid(contract, jobId);
    const refPath = (jobId: string): string | undefined => refFor(jobId)?.path;
    // Приоритет: флаг конкретного голоса пула → флаг каста.
    const denoiseFor = (jobId: string): boolean => refFor(jobId)?.denoise ?? contract.denoise === true;

    for (const line of AUDITION_LINES) {
      jobs.push({
        id: `${id}__shared__${line.id}`,
        cast: id,
        kind: "audition-shared",
        text: line.text,
        prompt: design.en,
        engine: contract.engine,
        cfg: params.cfg,
        steps: params.steps,
        outPath: `tmp/casting/${id}/shared__${line.id}.wav`,
        ...(refPath(`${id}__shared__${line.id}`) ? { refPath: refPath(`${id}__shared__${line.id}`)! } : {}),
        denoise: denoiseFor(`${id}__shared__${line.id}`),
      });
    }

    contract.audition.forEach((text, index) => {
      jobs.push({
        id: `${id}__own__${index + 1}`,
        cast: id,
        kind: "audition-own",
        text,
        prompt: design.en,
        engine: contract.engine,
        cfg: params.cfg,
        steps: params.steps,
        outPath: `tmp/casting/${id}/own__${index + 1}.wav`,
        ...(refPath(`${id}__own__${index + 1}`) ? { refPath: refPath(`${id}__own__${index + 1}`)! } : {}),
        denoise: denoiseFor(`${id}__own__${index + 1}`),
      });
    });
  }

  mkdirSync(join(ROOT, "data", "build"), { recursive: true });
  writeFileSync(
    OUT,
    `/**
 * Сгенерировано: node tools/prepare_jobs.mts. Руками не править.
 * Готовые задания на кастинг голосов: промпт + текст + параметры.
 */

export interface CastingJob {
  readonly id: string;
  readonly cast: string;
  readonly kind: "audition-shared" | "audition-own";
  readonly text: string;
  readonly prompt: string;
  readonly engine: string;
  readonly cfg: number;
  readonly steps: number;
  readonly outPath: string;
  /** Референс, который клонируется (для пула — выбранный по хешу задания). */
  readonly refPath?: string;
  /** Чистка референса денойзером — только если каст это явно разрешил. */
  readonly denoise: boolean;
}

export const JOBS: readonly CastingJob[] = ${JSON.stringify(jobs, null, 2)};
`,
    "utf8",
  );

  // JSON-мост для Python-шима (единственное место, где JSON оправдан:
  // передача данных в процесс инференса). Артефакт, в git не идёт.
  writeFileSync(join(ROOT, "data", "build", "tts-jobs.json"), JSON.stringify(jobs, null, 1), "utf8");

  const byCast = new Map<string, number>();
  for (const job of jobs) byCast.set(job.cast, (byCast.get(job.cast) ?? 0) + 1);
  for (const [cast, count] of [...byCast.entries()].sort()) {
    console.log(`${cast.padEnd(24)} ${count} заданий`);
  }
  console.log(`\nвсего: ${jobs.length} заданий, кастов: ${byCast.size}`);
  console.log(`-> ${OUT}`);
  return 0;
}

process.exitCode = main();
