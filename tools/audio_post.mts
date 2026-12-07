/**
 * `audio_post` — пост-обработка как в TSSR (единый стандарт уровня).
 *
 * Зачем: VoxCPM2 отдаёт 48 кГц. Верхний спектр (12–24 кГц) в наушниках звучит
 * как «подшипливание», которого нет в референсе. В TSSR этого нет, потому что
 * выходной контракт — **24 кГц + loudnorm**. Повторяем ровно его:
 *
 *   loudnorm I=-16 / TP -1.5 / LRA 11  →  PCM16 (частота по флагу)
 *
 * ЧАСТОТА. Мастер — **48 кГц** (нативный выход VoxCPM2 и максимум Opus:
 * выше 48 кГц не бывает ни у модели, ни у кодека). `--sr 24000` оставлен
 * для совместимости с контрактом TSSR и для мелких демок; по умолчанию
 * НЕ ресемплим — качество первично, а 24 кГц всегда можно получить позже.
 *
 * Уровень — из TSSR `voice_presets.mts` (AUDIO.loudness): единственный
 * источник истины по громкости, дублировать не нужно.
 *
 * Запуск: node tools/audio_post.mts --in <папка> [--out <папка>] [--sr 48000]
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { AUDIO, LOUDNORM_FILTER } from "../data/audio.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

/** Фильтр и частота берутся из контракта `data/audio.mts` (не дублируются). */
const LOUDNORM = LOUDNORM_FILTER;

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
  const output = arg("--out", join(input, "final")) as string;
  const sr = Number(arg("--sr", String(AUDIO.sampleRate)));
  const inDir = join(ROOT, input);
  if (!existsSync(inDir)) {
    console.error(`нет папки ${inDir}`);
    return 2;
  }
  const outDir = join(ROOT, output);
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(inDir).filter((f) => f.endsWith(".wav"));
  let ok = 0;
  for (const file of files) {
    const src = join(inDir, file);
    const dst = join(outDir, file);
    try {
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", src, "-af", LOUDNORM, "-ar", String(sr), "-ac", "1", "-c:a", "pcm_s16le", dst],
        { stdio: "pipe" },
      );
      ok += 1;
      console.log(`ok ${file}`);
    } catch (error) {
      console.error(`fail ${file}: ${String(error).slice(0, 120)}`);
    }
  }
  console.log(`\nобработано ${ok}/${files.length} → ${outDir} (${sr} Гц, loudnorm -16 LUFS)`);
  return ok === files.length ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
