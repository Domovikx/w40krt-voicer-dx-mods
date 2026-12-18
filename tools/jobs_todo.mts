/**
 * `jobs_todo` — из полного списка заданий оставить только те, которых ещё нет на диске.
 *
 * Зачем: воркер умеет `--limit N`, но лимит режет СПИСОК ДО пропуска готовых файлов —
 * при возобновлении первые N позиций могут быть уже сделанными, и ночной прогон
 * потратит окно впустую. Здесь сначала фильтруем реально недостающие, потом режем лимит.
 *
 * Запуск:
 *   node tools/jobs_todo.mts --jobs tmp/build/jobs_ru_all.json --out tmp/build/todo.json [--limit 1200]
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Job {
  readonly id: string;
  readonly outPath: string;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

const argv = process.argv.slice(2);
const jobsPath = arg(argv, "--jobs");
if (!jobsPath) {
  console.error("использование: node tools/jobs_todo.mts --jobs <jobs.json> [--out <todo.json>] [--limit N]");
  process.exit(2);
}
const outPath = arg(argv, "--out", "tmp/build/todo.json")!;
const limit = Number(arg(argv, "--limit", "0"));

const jobs = JSON.parse(readFileSync(join(ROOT, jobsPath), "utf8")) as Job[];
const missing = jobs.filter((job) => !existsSync(join(ROOT, job.outPath)));
const todo = limit > 0 ? missing.slice(0, limit) : missing;

writeFileSync(join(ROOT, outPath), `${JSON.stringify(todo, null, 1)}\n`, "utf8");
console.log(
  `заданий ${jobs.length} · готово ${jobs.length - missing.length} · осталось ${missing.length} · в очередь ${todo.length} → ${outPath}`,
);
