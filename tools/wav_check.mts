/**
 * `wav_check` — найти (и при `--fix` удалить) битые WAV в папке частей.
 *
 * Зачем: воркер пишет WAV не атомарно. Если ночное окно закрывается таймаутом посреди
 * записи (или процесс убит), остаётся обрезанный файл — а следующий запуск его пропускает
 * («файл уже есть»). Тогда в пак может уехать тишина/обрезок.
 *
 * Проверка: RIFF/WAVE, есть fmt (PCM16) и data, и файл не короче, чем заявлено в data.
 *
 * Запуск:
 *   node tools/wav_check.mts --dir tmp/work/parts/ru [--fix]
 */

import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Пустая строка — файл валиден, иначе причина. */
function problem(path: string): string {
  const size = statSync(path).size;
  if (size < 44) return `слишком мал (${size} Б)`;
  const buf = readFileSync(path);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return "не RIFF/WAVE";
  }
  let offset = 12;
  let dataSize = -1;
  let pcm = false;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      pcm = buf.readUInt16LE(body) === 1 && buf.readUInt16LE(body + 14) === 16;
    }
    if (id === "data") {
      dataSize = chunkSize;
      if (body + dataSize > buf.length) return `data обрезан (${buf.length - body} из ${dataSize} Б)`;
      break;
    }
    offset = body + chunkSize + (chunkSize % 2);
  }
  if (dataSize < 0) return "нет чанка data";
  if (dataSize === 0) return "data пуст";
  if (!pcm) return "не PCM16";
  return "";
}

const argv = process.argv.slice(2);
const dirArg = arg(argv, "--dir");
if (!dirArg) {
  console.error("использование: node tools/wav_check.mts --dir <папка> [--fix]");
  process.exit(2);
}
const dir = join(ROOT, dirArg);
const fix = argv.includes("--fix");

if (!existsSync(dir)) {
  console.log(`wav_check: нет папки ${dirArg} — проверять нечего`);
  process.exit(0);
}

let checked = 0;
let broken = 0;
const examples: string[] = [];
for (const name of readdirSync(dir)) {
  if (!name.endsWith(".wav")) continue;
  checked += 1;
  const path = join(dir, name);
  const why = problem(path);
  if (!why) continue;
  broken += 1;
  if (examples.length < 5) examples.push(`${name}: ${why}`);
  if (fix) rmSync(path, { force: true });
}
console.log(
  `wav_check ${dirArg}: проверено ${checked} · битых ${broken}${fix ? " (удалены)" : ""}` +
    (examples.length ? `\n  ${examples.join("\n  ")}` : ""),
);
