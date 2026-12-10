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
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { AUDIO, LOUDNORM_FILTER } from "../data/audio.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

/** Integrated loudness (EBU R128) и пиковая громкость — для режима `gain`. */
function measureLufs(file: string): number | null {
  const result = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const match = [...String(result.stderr ?? "").matchAll(/I:\s+(-?\d+\.\d)\s+LUFS/g)].pop();
  return match ? Number(match[1]) : null;
}

function measurePeakDb(file: string): number | null {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
  });
  const match = /max_volume:\s*(-?\d+\.?\d*)\s*dB/.exec(String(result.stderr ?? ""));
  return match ? Number(match[1]) : null;
}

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
    console.error("использование: node tools/audio_post.mts --in <папка> [--out <папка>] [--sr 48000] [--mode loudnorm|gain]");
    return 2;
  }
  const inDir = join(ROOT, input);
  if (!existsSync(inDir)) {
    console.error(`нет папки ${inDir}`);
    return 2;
  }
  const outDir = join(ROOT, arg("--out", input) as string);
  const sr = Number(arg("--sr", String(AUDIO.sampleRate)));
  /**
   * `--mode gain` — выравнивание СТАТИЧЕСКИМ усилением по замеру LUFS.
   *
   * Зачем: loudnorm на коротких частях (0.9–3 с) промахивается — у него окно
   * усреднения больше файла. А части реплик у нас короткие (наррация 0.9 с).
   * Режим `gain`: мерим integrated LUFS → считаем дельту до −16 → применяем
   * усиление с лимитером по пику. Даёт одинаковую громкость независимо от длины.
   */
  const mode = arg("--mode", "loudnorm") as "loudnorm" | "gain";
  /**
   * `--enhance treble` — подъём верха + де-эссер (вариант D, выбран владельцем
   * на слух 2026-12-09). Эксайтеры (aexciter) отклонены: звучат «стеклянно».
   *
   * Применяется ДО нормализации: EQ меняет громкость, поэтому замер должен
   * делаться по уже обработанному файлу. Иначе loudnorm считает по сырью.
   */
  const enhance = arg("--enhance", "none");
  const ENHANCE_FILTER =
    enhance === "treble" ? "treble=g=6:f=3000:width_type=o:width=2,deesser=i=0.3" : null;
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(inDir).filter((f) => f.endsWith(".wav"));
  /**
   * Общая цель для режима `gain`: минимальный достижимый уровень по всем файлам.
   * Так все части получают ОДИНАКОВУЮ громкость без клиппинга; мастер потом
   * поднимает фразу до −16 LUFS одной операцией.
   */
  let gainTarget: number = AUDIO.loudness.i;
  if (mode === "gain") {
    const achievable: number[] = [];
    for (const file of files) {
      const lufs = measureLufs(join(inDir, file));
      const peak = measurePeakDb(join(inDir, file));
      if (lufs === null) continue;
      const headroom = peak === null ? 0 : AUDIO.loudness.tp - peak;
      achievable.push(Math.min(AUDIO.loudness.i, lufs + Math.max(0, headroom)));
    }
    if (achievable.length > 0) gainTarget = Math.min(...achievable);
    console.log(`цель выравнивания частей: ${gainTarget.toFixed(1)} LUFS`);
  }
  let twoPass = 0;
  let onePass = 0;
  let failed = 0;

  for (const file of files) {
    const src = join(inDir, file);
    const dst = join(outDir, file);

    // EQ-шаг: меняет спектр и громкость → нормализуем уже после него.
    let workSrc = src;
    if (ENHANCE_FILTER) {
      workSrc = `${dst}.eq.wav`;
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", src, "-af", ENHANCE_FILTER, "-ar", String(sr), "-ac", "1", "-c:a", "pcm_s16le", workSrc],
        { stdio: "pipe" },
      );
    }

    if (mode === "gain") {
      // Режим выравнивания: цель — ОДИНАКОВАЯ громкость частей, а не обязательно −16.
      // Пиковые части до −16 не дотягивают без клиппинга, поэтому берём общий
      // достижимый уровень (минимум по файлам) и выравниваем всё на него.
      const lufs = measureLufs(workSrc);
      const peak = measurePeakDb(workSrc);
      if (lufs === null) {
        failed += 1;
        console.error(`fail ${file}: не удалось измерить LUFS`);
        continue;
      }
      const delta = gainTarget - lufs;
      try {
        execFileSync(
          "ffmpeg",
          [
            "-y", "-loglevel", "error", "-i", workSrc,
            "-af", `volume=${delta.toFixed(2)}dB,alimiter=limit=${(10 ** (AUDIO.loudness.tp / 20)).toFixed(4)}`,
            "-ar", String(sr), "-ac", "1", "-c:a", "pcm_s16le", dst,
          ],
          { stdio: "pipe" },
        );
        twoPass += 1;
      } catch (error) {
        failed += 1;
        console.error(`fail ${file}: ${String(error).slice(0, 120)}`);
      }
      continue;
    }

    const m = measure(workSrc);
    const filter = m
      ? `${LOUDNORM_FILTER}:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:measured_thresh=${m.thresh}:offset=${m.offset}:linear=true`
      : LOUDNORM_FILTER;
    try {
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", workSrc, "-af", filter, "-ar", String(sr), "-ac", "1", "-c:a", "pcm_s16le", dst],
        { stdio: "pipe" },
      );
      if (m) twoPass += 1;
      else onePass += 1;
    } catch (error) {
      failed += 1;
      console.error(`fail ${file}: ${String(error).slice(0, 120)}`);
    }
    if (ENHANCE_FILTER && workSrc !== src) rmSync(workSrc, { force: true });
  }

  console.log(
    `обработано ${twoPass + onePass}/${files.length} → ${outDir} (${sr} Гц, −16 LUFS)\n` +
      (mode === "gain" ? `режим gain: выровнено ${twoPass}` : `двухпроходный loudnorm: ${twoPass}, однопроходный (замер не удался): ${onePass}`) +
      `, ошибок: ${failed}`,
  );
  return failed === 0 ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
