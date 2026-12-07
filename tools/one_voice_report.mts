/**
 * `one_voice_report` — страница для прослушивания вариантов ОДНОГО голоса.
 *
 * Каждый вариант — своя формулировка промпта. На странице видно: текст промпта,
 * обе фразы плеерами, время генерации. Слушаем и выбираем один вариант —
 * он станет промптом каста.
 *
 * Запуск: node tools/one_voice_report.mts [--cast Abelard_Werserian]
 * Выход:  tmp/one-voice/index.html
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const VARIANTS = join(ROOT, "data", "build", "tts-variants.json");
const LOG = join(ROOT, "tmp", "one-voice.log");
const OUT_DIR = join(ROOT, "tmp", "one-voice");
const OUT = join(OUT_DIR, "index.html");

interface Job {
  id: string;
  cast: string;
  text: string;
  prompt: string;
  label: string;
  outPath: string;
}

interface LogRow {
  id?: string;
  status?: string;
  gen?: number;
  audio?: number;
  rtf?: number;
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

function main(): number {
  if (!existsSync(VARIANTS)) {
    console.error("нет data/build/tts-variants.json — запусти prepare_variants");
    return 2;
  }
  const jobs = JSON.parse(readFileSync(VARIANTS, "utf8")) as Job[];
  const log = new Map<string, LogRow>();
  if (existsSync(LOG)) {
    for (const line of readFileSync(LOG, "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      try {
        const row = JSON.parse(trimmed) as LogRow;
        if (row.id) log.set(row.id, row);
      } catch {
        // шум прогресс-бара
      }
    }
  }

  const byVariant = new Map<string, Job[]>();
  for (const job of jobs) {
    const key = job.id.split("__")[1] ?? "unknown";
    byVariant.set(key, [...(byVariant.get(key) ?? []), job]);
  }

  const sections = [...byVariant.entries()]
    .map(([variantId, variantJobs]) => {
      const first = variantJobs[0];
      const items = variantJobs
        .map((job) => {
          const file = join(ROOT, job.outPath);
          if (!existsSync(file)) return "";
          const meta = log.get(job.id);
          const timing = meta?.gen ? `${meta.gen.toFixed(1)} с / ${meta.audio?.toFixed(1)} с` : "";
          return `<div class="item">
            <div class="label">${escapeHtml(job.text.slice(0, 62))}… <span class="meta">${timing}</span></div>
            <audio controls preload="none" src="${escapeHtml(relative(OUT_DIR, file))}"></audio>
          </div>`;
        })
        .join("\n");
      return `<section>
        <h2>${variantId} <span class="tag">${escapeHtml(first?.label ?? "")}</span></h2>
        <div class="prompt">${escapeHtml(first?.prompt ?? "")}</div>
        ${items}
      </section>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="ru"><meta charset="utf-8"><title>Один голос — варианты промпта</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 24px auto; max-width: 980px; background:#15161a; color:#e8e8ea; }
  h1 { font-size: 21px; } h2 { font-size: 16px; margin-top: 28px; border-bottom: 1px solid #333; padding-bottom: 6px; }
  .tag { font-size: 12px; color: #9aa; font-weight: normal; }
  .prompt { font: 12px ui-monospace, monospace; color: #8b93a1; margin: 6px 0 10px; }
  .item { display: grid; grid-template-columns: 1fr 380px; gap: 12px; align-items: center; padding: 4px 0; }
  .label { font-size: 13px; } .meta { color: #777f8c; margin-left: 6px; }
  audio { width: 100%; }
</style>
<h1>Один голос: варианты промпта</h1>
<p>Выбери вариант, который звучит лучше всего.</p>
${sections}
</html>`;

  writeFileSync(OUT, html, "utf8");
  console.log(`страница: ${OUT}`);
  console.log(`вариантов: ${byVariant.size}, файлов: ${jobs.length}`);
  return 0;
}

process.exitCode = main();
