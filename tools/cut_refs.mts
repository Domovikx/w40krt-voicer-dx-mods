/**
 * `cut_refs` — нарезает длинный реф на несколько кандидатов по естественным паузам.
 *
 * Зачем: из одного длинного файла (16 с) можно получить несколько референсов
 * разной длины и содержания — владелец слушает клоны и выбирает лучший.
 *
 * Запуск: node tools/cut_refs.mts --in <wav> --out <папка> [--min 4] [--max 8] [--limit 12]
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Silence {
  start: number;
  end: number;
}

function duration(file: string): number {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { encoding: "utf8" },
  );
  return Number(out.trim());
}

/** Паузы через ffmpeg silencedetect (−35 дБ, ≥0.25 с). */
function silences(file: string): Silence[] {
  const result = execFileSync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=noise=-35dB:d=0.25", "-f", "null", "-"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const text = String(result);
  const starts = [...text.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...text.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((start, i) => ({ start, end: ends[i] ?? start }));
}

function main(argv: readonly string[]): number {
  const arg = (name: string, fallback?: string): string | undefined => {
    const index = argv.indexOf(name);
    return index !== -1 ? argv[index + 1] : fallback;
  };
  const input = arg("--in");
  const outDir = arg("--out");
  if (!input || !outDir) {
    console.error("использование: node tools/cut_refs.mts --in <wav> --out <папка>");
    return 2;
  }
  const src = join(ROOT, input);
  if (!existsSync(src)) {
    console.error(`нет файла ${src}`);
    return 2;
  }
  const minLen = Number(arg("--min", "4"));
  const maxLen = Number(arg("--max", "8"));
  const limit = Number(arg("--limit", "12"));

  const total = duration(src);
  // границы «речи» = участки между паузами
  const sil = silences(src);
  const speech: [number, number][] = [];
  let cursor = 0;
  for (const s of sil) {
    if (s.start - cursor > 0.3) speech.push([cursor, s.start]);
    cursor = s.end;
  }
  if (total - cursor > 0.3) speech.push([cursor, total]);

  // склеиваем соседние фрагменты до длины в диапазоне [minLen, maxLen]
  const cuts: { start: number; end: number }[] = [];
  let bucketStart: number | null = null;
  let bucketEnd = 0;
  for (const [s, e] of speech) {
    if (bucketStart === null) bucketStart = s;
    bucketEnd = e;
    const len = bucketEnd - bucketStart;
    if (len >= minLen) {
      cuts.push({ start: bucketStart, end: Math.min(bucketEnd, bucketStart + maxLen) });
      bucketStart = null;
    }
  }
  if (bucketStart !== null && bucketEnd - bucketStart >= 2.5) cuts.push({ start: bucketStart, end: bucketEnd });

  const target = join(ROOT, outDir);
  mkdirSync(target, { recursive: true });
  const chosen = cuts.slice(0, limit);
  chosen.forEach((cut, index) => {
    const name = `cut${String(index + 1).padStart(2, "0")}.wav`;
    execFileSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-i", src, "-ss", String(cut.start), "-to", String(cut.end), "-ac", "1", "-c:a", "pcm_s16le", join(target, name)],
      { stdio: "pipe" },
    );
  });

  writeFileSync(
    join(target, "cuts.json"),
    JSON.stringify(chosen.map((c, i) => ({ file: `cut${String(i + 1).padStart(2, "0")}.wav`, start: c.start, end: c.end, seconds: Number((c.end - c.start).toFixed(2)) })), null, 1),
    "utf8",
  );

  console.log(`источник: ${input} (${total.toFixed(1)} с)`);
  console.log(`нарезано: ${chosen.length} → ${outDir}`);
  chosen.forEach((c, i) => console.log(`  cut${String(i + 1).padStart(2, "0")}  ${c.start.toFixed(2)}–${c.end.toFixed(2)} с  (${(c.end - c.start).toFixed(1)} с)`));
  return 0;
}

process.exitCode = main(process.argv.slice(2));
