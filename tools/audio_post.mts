/**
 * `audio_post` — приведение уровня и частоты к контракту `data/audio.mts`.
 *
 * ДВУХПРОХОДНЫЙ loudnorm (как в TSSR, `voicekit/audio.mts`):
 *   1) замер: measured_I / measured_TP / measured_LRA / measured_thresh / offset;
 *   2) применение с этими значениями и `linear=true` — громкость выравнивается,
 *      а динамика не сжимается.
 *
 * Почему не однопроходный: на коротких репликах (5–10 с) он промахивается —
 * в A/B слышно, что один каст громче другого. Двухпроходный даёт ±0.3 LU.
 *
 * Запуск: node tools/audio_post.mts --in <папка> [--out <папка>] [--sr 48000]
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { AUDIO, LOUDNORM_FILTER } from "../data/audio.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Measurement {
  i: string;
  tp: string;
  lra: string;
  thresh: string;
  offset: string;
}

/**
 * Первый проход: измеряем громкость файла.
 * ffmpeg печатает JSON loudnorm в STDERR (не в stdout) — поэтому spawnSync.
 */
function measure(file: string): Measurement | null {
  const result = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", `${LOUDNORM_FILTER}:print_format=json`, "-f", "null", "-"],
    { encoding: "utf8" },
  );
  return parseJson(`${result.stdout ?? ""}
${result.stderr ?? ""}`);
}

function parseJson(text: string): Measurement | null {
  const match = /\{[\s\S]*"input_i"[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    const data = JSON.parse(match[0]) as {
      input_i: string;
      input_tp: string;
      input_lra: string;
      input_thresh: string;
      target_offset: string;
    };
    return { i: data.input_i, tp: data.input_tp, lra: data.input_lra, thresh: data.input_thresh, offset: data.target_offset };
  } catch {
    return null;
  }
}

function main(argv: readonly string[]): number {
  const arg = (name: string, fallback?: string): string | undefined => {
    const index = argv.indexOf(name);
    return index !== -1 ? argv[index + 1] : fallback;
  };
  const input = arg("--in");
  if (!input) {
    console.error("использование: node tools/audio_post.mts --in <папка> [--out <папка>] [--sr 48000]");
    return 2;
  }
  const inDir = join(ROOT, input);
  if (!existsSync(inDir)) {
    console.error(`нет папки ${inDir}`);
    return 2;
  }
  const outDir = join(ROOT, arg("--out", input) as string);
  const sr = Number(arg("--sr", String(AUDIO.sampleRate)));
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(inDir).filter((f) => f.endsWith(".wav"));
  let twoPass = 0;
  let onePass = 0;
  let failed = 0;

  for (const file of files) {
    const src = join(inDir, file);
    const dst = join(outDir, file);
    const m = measure(src);
    const filter = m
      ? `${LOUDNORM_FILTER}:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:measured_thresh=${m.thresh}:offset=${m.offset}:linear=true`
      : LOUDNORM_FILTER;
    try {
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", src, "-af", filter, "-ar", String(sr), "-ac", "1", "-c:a", "pcm_s16le", dst],
        { stdio: "pipe" },
      );
      if (m) twoPass += 1;
      else onePass += 1;
    } catch (error) {
      failed += 1;
      console.error(`fail ${file}: ${String(error).slice(0, 120)}`);
    }
  }

  console.log(
    `обработано ${twoPass + onePass}/${files.length} → ${outDir} (${sr} Гц, −16 LUFS)\n` +
      `двухпроходный loudnorm: ${twoPass}, однопроходный (замер не удался): ${onePass}, ошибок: ${failed}`,
  );
  return failed === 0 ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
