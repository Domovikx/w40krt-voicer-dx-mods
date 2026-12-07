/**
 * `listen_page` — ОДНА страница со всем, что нужно слушать.
 *
 * Зачем: отдельных html на каждый эксперимент стало два десятка, в них легко
 * запутаться. Этот инструмент собирает единый `tmp/listen/all.html`:
 *   • нативные референсы + роль (по 6 дублей на каст);
 *   • одобренные касты на наших референсах (по 5 реальных реплик);
 *   • всё остальное, что нашлось в tmp/listen/<каст>/<вариант>/.
 *
 * Запуск: node tools/listen_page.mts
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const LISTEN = join(ROOT, "tmp", "listen");
const OUT = join(LISTEN, "all.html");

interface Row {
  file: string;
  f0: number;
  hf: number;
}

function measure(dir: string): Map<string, Row> {
  try {
    const out = execFileSync(
      "node",
      ["tools/voice_measure.mts", "--dir", dir.replace(/\\/g, "/"), "--flat"],
      { encoding: "utf8", cwd: ROOT },
    );
    const map = new Map<string, Row>();
    for (const line of out.split("\n")) {
      const m = /^(\S+\.wav)\s+f0=(\d+)\s+hf=([\d.]+)/.exec(line.trim());
      if (m?.[1]) map.set(m[1], { file: m[1], f0: Number(m[2]), hf: Number(m[3]) });
    }
    return map;
  } catch {
    return new Map();
  }
}

const dirs = (path: string): string[] =>
  existsSync(path) ? readdirSync(path).filter((d) => statSync(join(path, d)).isDirectory()).sort() : [];

const wavs = (path: string): string[] =>
  existsSync(path) ? readdirSync(path).filter((f) => f.endsWith(".wav")).sort() : [];

/** Блок плееров с замерами. */
function block(dir: string, title: string, prefix: string): string {
  const files = wavs(dir);
  if (files.length === 0) return "";
  const metrics = measure(dir);
  const rows = files
    .map((file) => {
      const m = metrics.get(file);
      const info = m ? `F0 ${m.f0} · hf ${m.hf.toFixed(3)}` : "";
      return `<div class="row"><b>${file.replace(/\.wav$/, "")}</b><span class="meta">${info}</span>
        <audio controls preload="none" src="${prefix}/${file}"></audio></div>`;
    })
    .join("");
  return `<section><h3>${title} <span class="meta">${files.length} файлов</span></h3>${rows}</section>`;
}

function main(): number {
  const chunks: string[] = [];

  // 1. Нативные референсы + роль
  const nativeRoot = join(LISTEN, "native");
  const nativeCasts = dirs(nativeRoot).filter((d) => wavs(join(nativeRoot, d)).length > 0);
  if (nativeCasts.length > 0) {
    const inner = nativeCasts
      .map((cast) => block(join(nativeRoot, cast), `${cast.replace(/_/g, " ")}`, `native/${cast}`))
      .join("\n");
    chunks.push(`<h2>Нативные референсы + роль (по 6 дублей)</h2>${inner}`);
  }

  // 2. Одобренные касты на наших референсах (реальные реплики)
  for (const [cast, variants] of [
    ["Abelard_Werserian", ["role", "mild", "combined", "abelard_ours"]],
    ["Theodora_von_Valancius", ["native_role", "native", "role", "theodora_ours"]],
  ] as const) {
    const inner = variants
      .map((variant) => block(join(LISTEN, cast, variant), variant, `${cast}/${variant}`))
      .join("");
    if (inner) chunks.push(`<h2>${cast.replace(/_/g, " ")} — проверка реплик</h2>${inner}`);
  }

  if (chunks.length === 0) {
    console.error("нечего показывать: в tmp/listen нет файлов");
    return 1;
  }

  const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Прослушивание — всё в одном</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:24px auto;max-width:1150px;background:#15161a;color:#e8e8ea}
h1{font-size:21px}h2{font-size:18px;margin-top:34px;border-bottom:2px solid #444;padding-bottom:6px}
h3{font-size:14px;margin-top:22px;color:#c9cdd4}
.meta{font-size:12px;color:#8b93a1;font-weight:normal}
.row{display:grid;grid-template-columns:110px 170px 1fr;gap:10px;align-items:center;padding:3px 0}
audio{width:100%}
</style>
<h1>Прослушивание — всё в одном файле</h1>
<p class="meta">Сгенерировано: node tools/listen_page.mts. Мастер 48 кГц + loudnorm −16 LUFS.</p>
${chunks.join("\n")}
</html>`;

  writeFileSync(OUT, html, "utf8");
  console.log(`страница: ${OUT}`);
  console.log(`секций h3: ${(html.match(/<h3>/g) ?? []).length}, плееров: ${(html.match(/<audio/g) ?? []).length}`);
  return 0;
}

process.exitCode = main();
