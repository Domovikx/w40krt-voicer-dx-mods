/**
 * `audio_encode` — пост-обработка и упаковка в Opus по контракту `data/audio.mts`.
 *
 * Шаги на каждый WAV:
 *   loudnorm (−16 LUFS / TP −1.5 / LRA 11)  →  Opus 24 кбит/с, 48 кГц, mono
 *   → атомарная запись `.part` → rename (как в TSSR: битый файл не появится).
 *
 * Запуск:
 *   node tools/audio_encode.mts --in <папка> [--out <папка>] [--keep-wav]
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { AUDIO, LOUDNORM_FILTER } from "../data/audio.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

function main(argv: readonly string[]): number {
  const arg = (name: string, fallback?: string): string | undefined => {
    const index = argv.indexOf(name);
    return index !== -1 ? argv[index + 1] : fallback;
  };
  const input = arg("--in");
  if (!input) {
    console.error("использование: node tools/audio_encode.mts --in <папка> [--out <папка>] [--keep-wav]");
    return 2;
  }
  const inDir = join(ROOT, input);
  if (!existsSync(inDir)) {
    console.error(`нет папки ${inDir}`);
    return 2;
  }
  const outDir = join(ROOT, arg("--out", input) as string);
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(inDir).filter((f) => f.endsWith(".wav"));
  let ok = 0;
  let bytesIn = 0;
  let bytesOut = 0;
  for (const file of files) {
    const src = join(inDir, file);
    const dst = join(outDir, file.replace(/\.wav$/, ".opus"));
    const part = `${dst}.part`;
    try {
      execFileSync(
        "ffmpeg",
        [
          "-y", "-loglevel", "error",
          "-i", src,
          "-af", LOUDNORM_FILTER,
          "-c:a", AUDIO.opus.codec,
          "-b:a", `${AUDIO.opus.bitrateKbps}k`,
          "-ar", String(AUDIO.opus.sampleRate),
          "-ac", String(AUDIO.opus.channels),
          "-f", "opus",
          part,
        ],
        { stdio: "pipe" },
      );
      renameSync(part, dst);
      bytesIn += statSync(src).size;
      bytesOut += statSync(dst).size;
      ok += 1;
      console.log(`ok ${file} → ${dst.split(/[\\/]/).pop()}`);
    } catch (error) {
      rmSync(part, { force: true });
      console.error(`fail ${file}: ${String(error).slice(0, 120)}`);
    }
  }

  const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(2)} МБ`;
  console.log(
    `\n${ok}/${files.length} · WAV ${mb(bytesIn)} → Opus ${mb(bytesOut)}` +
      (bytesOut > 0 ? ` (×${(bytesIn / bytesOut).toFixed(1)} меньше)` : ""),
  );
  console.log(`контракт: ${AUDIO.opus.bitrateKbps} кбит/с, ${AUDIO.opus.sampleRate} Гц, ${AUDIO.opus.channels} канал`);
  return ok === files.length ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
