/**
 * `loudness_check` — измеряет громкость (EBU R128, как у loudnorm) и ловит перекосы.
 *
 * Зачем: 2026-12-09 поймали баг «нарратор орёт, Абеляр шепчет». Причина была не в
 * отсутствии нормализации, а в ПОРЯДКЕ: loudnorm применяли к склеенной фразе.
 * Фраза выходила −16 LUFS, но внутри разница 4,5 LU — на слух как другой человек.
 *
 * Правило: loudnorm на КАЖДУЮ часть ДО склейки; после склейки — только проверка.
 * Этот инструмент и есть проверка.
 *
 * Запуск:
 *   node tools/loudness_check.mts --dir listen/ru/00795ced [--tolerance 3]
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
/** Целевой уровень мастера (−16 LUFS, `data/audio.mts`). */
const TARGET_LUFS = -16;

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Integrated loudness по EBU R128. ffmpeg пишет отчёт в stderr — читаем его. */
function lufs(file: string): number | null {
  const result = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const text = `${result.stderr ?? ""}`;
  const match = [...text.matchAll(/I:\s+(-?\d+\.\d)\s+LUFS/g)].pop();
  return match ? Number(match[1]) : null;
}

/**
 * Все аудиофайлы под папкой, РЕКУРСИВНО: в паке раскладка
 * `Localization/<бакет>/<guid>.opus`, и обход в один уровень находил пусто
 * (найдено на прогоне 2026-12-10: «в pack/ru/Localization нет аудио»).
 */
function collect(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collect(path));
    } else if (/\.(wav|opus|mp3)$/i.test(entry.name)) {
      out.push(path);
    }
  }
  return out.sort();
}

function main(): number {
  const argv = process.argv.slice(2);
  const dir = arg(argv, "--dir");
  const tolerance = Number(arg(argv, "--tolerance", "3"));
  if (!dir) {
    console.error("использование: node tools/loudness_check.mts --dir <папка> [--tolerance 3]");
    return 2;
  }

  const files = collect(join(ROOT, dir));
  if (files.length === 0) {
    console.error(`в ${dir} нет аудио`);
    return 2;
  }

  console.log(`${"файл".padEnd(44)}${"LUFS".padStart(7)}  отклонение`);
  const values: number[] = [];
  for (const file of files) {
    const value = lufs(file);
    const name = file.replace(ROOT, "").replace(/^[\\/]/, "").replace(/\\/g, "/");
    if (value === null) {
      console.log(`${name.slice(-43).padEnd(44)}${"—".padStart(7)}  не измерено`);
      continue;
    }
    values.push(value);
    const delta = value - TARGET_LUFS;
    console.log(
      `${name.slice(-43).padEnd(44)}${value.toFixed(1).padStart(7)}  ${delta >= 0 ? "+" : ""}${delta.toFixed(1)} LU`,
    );
  }

  if (values.length > 1) {
    const spread = Math.max(...values) - Math.min(...values);
    console.log(`\nразброс: ${spread.toFixed(1)} LU · порог ${tolerance}`);
    if (spread > tolerance) {
      console.log("⚠ части выровнены неодинаково — нормируй КАЖДУЮ часть до склейки");
      return 1;
    }
    console.log("✅ разброс в норме");
  }
  return 0;
}

process.exitCode = main();
