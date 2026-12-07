/**
 * `casting_report` — сводка прогона кастинга и локальная страница для прослушивания.
 *
 * Зачем: 192 файла в 24 папках руками не сравнить. Страница собирает по касту
 * плееры (общие фразы и свои реплики) + замеры, чтобы слушать и видеть числа
 * одновременно.
 *
 * Запуск: node tools/casting_report.mts
 * Выход:  tmp/casting/index.html + таблица в консоль
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { JOBS } from "../data/build/tts-jobs.mts";
import { MEASURED } from "../data/build/voice-measure.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CASTING = join(ROOT, "tmp", "casting");
const LOG = join(ROOT, "tmp", "casting.log");
const OUT = join(CASTING, "index.html");

interface LogRow {
  id?: string;
  status?: string;
  gen?: number;
  audio?: number;
  rtf?: number;
  stage?: string;
}

function readLog(): Map<string, LogRow> {
  const map = new Map<string, LogRow>();
  if (!existsSync(LOG)) return map;
  for (const line of readFileSync(LOG, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const row = JSON.parse(trimmed) as LogRow;
      if (row.id) map.set(row.id, row);
    } catch {
      // строки прогресс-бара и прочий шум — пропускаем
    }
  }
  return map;
}

const KIND_LABEL: Record<string, string> = {
  "audition-shared": "общая",
  "audition-own": "своя",
};

const LINE_LABEL: Record<string, string> = {
  neutral: "нейтральная",
  question: "вопрос",
  emotion: "эмоция",
  long: "длинная",
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

function main(): number {
  const log = readLog();
  const byCast = new Map<string, typeof JOBS>();
  for (const job of JOBS) {
    const list = [...(byCast.get(job.cast) ?? [])];
    list.push(job);
    byCast.set(job.cast, list as typeof JOBS);
  }

  const casts = [...byCast.keys()].sort();
  const rows: string[] = [];
  const totalGen = [...log.values()].reduce((sum, r) => sum + (r.gen ?? 0), 0);
  const totalAudio = [...log.values()].reduce((sum, r) => sum + (r.audio ?? 0), 0);

  const tableRows: string[] = [];
  const sections: string[] = [];

  for (const cast of casts) {
    const jobs = byCast.get(cast) ?? [];
    const measured = MEASURED[cast];
    const f0 = measured?.f0Hz ?? 0;
    const hf = measured?.hfRatio ?? 0;
    const flag = hf > 0.14 ? "⚠" : "";
    tableRows.push(
      `<tr><td><a href="#${cast}">${cast}</a></td><td>${f0} Гц</td><td>${hf.toFixed(3)} ${flag}</td><td>${jobs.length}</td></tr>`,
    );

    const players = jobs
      .filter((job) => existsSync(join(ROOT, job.outPath)))
      .map((job) => {
        const label =
          job.kind === "audition-shared"
            ? `общая — ${LINE_LABEL[job.id.split("__").at(-1) ?? ""] ?? ""}`
            : `своя ${job.id.split("__").at(-1) ?? ""}`;
        const meta = log.get(job.id);
        const timing = meta?.gen ? `${meta.gen.toFixed(1)} с / ${meta.audio?.toFixed(1)} с` : "";
        return `<div class="item"><div class="label">${KIND_LABEL[job.kind] ?? ""} · ${escapeHtml(label)}
          <span class="meta">${timing}</span></div>
          <audio controls preload="none" src="${escapeHtml(relative(CASTING, join(ROOT, job.outPath)))}"></audio>
          <div class="text">${escapeHtml(job.text)}</div></div>`;
      })
      .join("\n");

    sections.push(
      `<section id="${cast}"><h2>${cast} <span class="metrics">F0 ${f0} Гц · hf ${hf.toFixed(3)}${flag}</span></h2>
       <div class="prompt">${escapeHtml(jobs[0]?.prompt ?? "")}</div>${players}</section>`,
    );
  }

  const html = `<!doctype html>
<html lang="ru"><meta charset="utf-8"><title>Кастинг голосов — ${casts.length} кастов</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 24px auto; max-width: 1100px; background:#15161a; color:#e8e8ea; }
  h1 { font-size: 22px; } h2 { font-size: 18px; margin-top: 32px; border-bottom: 1px solid #333; padding-bottom: 6px; }
  .metrics { font-size: 13px; color: #9aa; font-weight: normal; margin-left: 8px; }
  .prompt { font-size: 12px; color: #8b93a1; margin: 6px 0 12px; font-family: ui-monospace, monospace; }
  .item { display: grid; grid-template-columns: 260px 1fr; gap: 12px; align-items: center; padding: 6px 0; border-bottom: 1px solid #23252b; }
  .label { font-size: 13px; } .meta { color: #777f8c; margin-left: 6px; }
  audio { width: 100%; }
  .text { grid-column: 2; font-size: 12px; color: #9aa; }
  table { border-collapse: collapse; margin: 16px 0; } td, th { padding: 4px 12px; border-bottom: 1px solid #23252b; text-align: left; }
  a { color: #7fb6ff; text-decoration: none; }
  .warn { color: #ffb27f; }
</style>
<h1>Кастинг голосов — ${casts.length} кастов, ${JOBS.length} файлов</h1>
<p>Прогон: ${Math.round(totalGen)} с генерации на ${Math.round(totalAudio)} с аудио (RTF ≈ ${(totalGen / Math.max(1, totalAudio)).toFixed(2)}).<br>
Слушать сверху вниз: сначала <b>общие</b> фразы (один текст у всех — сравнимы), потом <b>свои</b>.</p>
<table><tr><th>каст</th><th>F0</th><th>hf (&gt;6 кГц)</th><th>файлов</th></tr>${tableRows.join("")}</table>
<p class="warn">⚠ — hf выше 0.14: голос шумноват, кандидат на другой вариант дизайна.</p>
${sections.join("\n")}
</html>`;

  writeFileSync(OUT, html, "utf8");
  console.log(`страница: ${OUT}`);
  console.log(`кастов: ${casts.length}, файлов: ${JOBS.length}`);
  const noisy = Object.entries(MEASURED)
    .filter(([cast, m]) => casts.includes(cast) && (m.hfRatio ?? 0) > 0.14)
    .map(([cast]) => cast);
  console.log(`шумноватые (hf > 0.14): ${noisy.length ? noisy.join(", ") : "нет"}`);
  return 0;
}

process.exitCode = main();
