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
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { CONTRACTS } from "../data/casts/contracts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

/**
 * Касты, у которых референс уже заморожен (одобрены владельцем) —
 * на странице их НЕ показываем: иначе непонятно, что ещё ревьюить.
 */
/** Нативные рефы, которые владелец забраковал — их демо тоже не показываем. */
const REJECTED = new Set<string>(
  existsSync(join(ROOT, "data", "build", "native-regenerate.json"))
    ? (JSON.parse(readFileSync(join(ROOT, "data", "build", "native-regenerate.json"), "utf8")) as { cast: string }[]).map(
        (row) => row.cast,
      )
    : [],
);

const KNOWN = new Set(Object.keys(CONTRACTS));

const FROZEN = new Set(
  Object.entries(CONTRACTS)
    .filter(([, contract]) => Object.keys(contract.refs ?? {}).length > 0)
    .map(([id]) => id),
);

/**
 * Архетипы пулов, уже замороженные (id из `poolRefs`). Их дубли на странице
 * не нужны: слушать надо только то, что ещё ждёт решения.
 */
const FROZEN_POOL_VOICES = new Set(
  Object.values(CONTRACTS).flatMap((contract) => (contract.poolRefs ?? []).map((ref) => ref.id)),
);

/** Каст одобрен целиком: есть реф или собран пул. */
const APPROVED = new Set(
  Object.entries(CONTRACTS)
    .filter(([, c]) => Object.keys(c.refs ?? {}).length > 0 || (c.poolRefs ?? []).length > 0)
    .map(([id]) => id),
);

const TOTAL = Object.keys(CONTRACTS).length;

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

/**
 * Блок плееров с замерами.
 *
 * Если рядом с дублями лежит `final/` (после loudnorm), играем именно его:
 * иначе на странице звучит «сырьё», а замораживается обработанный файл, и выбор
 * делается не по тому звуку.
 */
function block(dir: string, title: string, prefix: string): string {
  const hasFinal = existsSync(join(dir, "final")) && wavs(join(dir, "final")).length > 0;
  const src = hasFinal ? join(dir, "final") : dir;
  const srcPrefix = hasFinal ? `${prefix}/final` : prefix;
  const files = wavs(src);
  if (files.length === 0) return "";
  const metrics = measure(src);
  const rows = files
    .map((file) => {
      const m = metrics.get(file);
      const info = m ? `F0 ${m.f0} · hf ${m.hf.toFixed(3)}` : "";
      return `<div class="row"><b>${file.replace(/\.wav$/, "")}</b><span class="meta">${info}</span>
        <audio controls preload="none" src="${srcPrefix}/${file}"></audio></div>`;
    })
    .join("");
  return `<section><h3>${title} <span class="meta">${files.length} файлов${hasFinal ? " · loudnorm" : ""}</span></h3>${rows}</section>`;
}

function main(): number {
  const chunks: string[] = [];

  // 1. Нативные референсы + роль
  const nativeRoot = join(LISTEN, "native");
  const nativeCasts = dirs(nativeRoot).filter((d) => wavs(join(nativeRoot, d)).length > 0 && KNOWN.has(d) && !FROZEN.has(d) && !REJECTED.has(d));
  if (nativeCasts.length > 0) {
    const inner = nativeCasts
      .map((cast) => block(join(nativeRoot, cast), `${cast.replace(/_/g, " ")}`, `native/${cast}`))
      .join("\n");
    chunks.push(`<h2>Нативные референсы + роль (по 6 дублей)</h2>${inner}`);
  }

  // 1а. Альтернативные попытки для спорных кастов (alt/)
  const altRoot = join(LISTEN, "alt");
  const altCasts = dirs(altRoot).filter((d) => dirs(join(altRoot, d)).length > 0 && KNOWN.has(d) && !FROZEN.has(d));
  if (altCasts.length > 0) {
    const inner = altCasts
      .map((cast) => {
        const variants = dirs(join(altRoot, cast)).filter((v) => wavs(join(altRoot, cast, v)).length > 0);
        return variants
          .map((variant) => block(join(altRoot, cast, variant), `${cast.replace(/_/g, " ")} · ${variant}`, `alt/${cast}/${variant}`))
          .join("");
      })
      .join("");
    chunks.push(`<h2>Альтернативные попытки — спорные касты</h2>${inner}`);
  }

  // Паскаль: решение принято и записано в контракт (`refs` + `denoise`, альтернатива
  // в `refsAlt`) — на странице его больше не показываем. Файлы сравнения остаются
  // в `tmp/listen/pasqal/` для истории.

  // 1г. Архетипы массовки (npc_m_young и т.п.)
  const npcRoot = join(LISTEN, "npc");
  const npcVariants = dirs(npcRoot).filter(
    (d) => wavs(join(npcRoot, d)).length > 0 && !FROZEN_POOL_VOICES.has(d),
  );
  if (npcVariants.length > 0) {
    const inner = npcVariants
      .map((variant) => block(join(npcRoot, variant), variant, `npc/${variant}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Архетипы массовки — дубли на выбор</h2>${inner}`);
  }

  // 1д. Кандидаты в референсы, добытые из игры (правило 8–15 с)
  const refsRoot = join(LISTEN, "refs");
  const refTargets = dirs(refsRoot).filter((d) => wavs(join(refsRoot, d)).length > 0);
  if (refTargets.length > 0) {
    const titles: Record<string, string> = {
      Kibellah: "Kibellah — кандидаты 8–15 с (из банка DX_Ask_Kibellah)",
      Jae: "Jae Heydari — кандидаты 8–15 с (из банка DX_Ask_Jae)",
    };
    const inner = refTargets
      .map((target) => block(join(refsRoot, target), titles[target] ?? target, `refs/${target}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Референсы из игры — кандидаты на замену</h2>${inner}`);
  }

  // 1ж. Языковой тест: одна фраза на всех локалях игры
  const i18nRoot = join(LISTEN, "i18n");
  const i18nCasts = dirs(i18nRoot).filter((d) => wavs(join(i18nRoot, d)).length > 0);
  if (i18nCasts.length > 0) {
    const inner = i18nCasts
      .map((cast) => block(join(i18nRoot, cast), `${cast} — языковой тест`, `i18n/${cast}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Языковой тест (архитектура i18n)</h2>${inner}`);
  }

  // 1е. Демо каста на его референсе (реальные реплики)
  const demoRoot = join(LISTEN, "demo");
  const demoCasts = dirs(demoRoot).filter((d) => wavs(join(demoRoot, d)).length > 0);
  if (demoCasts.length > 0) {
    const inner = demoCasts
      .map((cast) => block(join(demoRoot, cast), `${cast.replace(/_/g, " ")} — демо на референсе`, `demo/${cast}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Демо на собственных референсах</h2>${inner}`);
  }

  // 1б. Пулы NPC на нативных рефах (несколько голосов на пул)
  const poolsRoot = join(LISTEN, "pools");
  const poolCasts = dirs(poolsRoot).filter((d) => wavs(join(poolsRoot, d)).length > 0 && KNOWN.has(d) && !APPROVED.has(d));
  if (poolCasts.length > 0) {
    const inner = poolCasts
      .map((cast) => block(join(poolsRoot, cast), `${cast.replace(/_/g, " ")}`, `pools/${cast}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Пулы NPC — нативные рефы + роль</h2>${inner}`);
  }

  // 1в. Сгенерированные голоса (кому нативный реф не подошёл)
  const designRoot = join(LISTEN, "design");
  const designCasts = dirs(designRoot).filter((d) => wavs(join(designRoot, d)).length > 0 && KNOWN.has(d) && !FROZEN.has(d) && !existsSync(join(LISTEN, "alt", d)));
  if (designCasts.length > 0) {
    const inner = designCasts
      .map((cast) => block(join(designRoot, cast), `${cast.replace(/_/g, " ")}`, `design/${cast}`))
      .join(String.fromCharCode(10));
    chunks.push(`<h2>Генерация по описанию — 6 дублей</h2>${inner}`);
  }

  // 2. Одобренные касты на наших референсах (реальные реплики)
  for (const [cast, variants] of [
    ["Abelard_Werserian", ["role", "mild", "combined", "abelard_ours"]],
    ["Theodora_von_Valancius", ["native_role", "native", "role", "theodora_ours"]],
  ] as const) {
    const inner = variants
      .map((variant) => block(join(LISTEN, cast, variant), variant, `${cast}/${variant}`))
      .join("");
    if (inner && !APPROVED.has(cast)) chunks.push(`<h2>${cast.replace(/_/g, " ")} — проверка реплик</h2>${inner}`);
  }

  if (chunks.length === 0) {
    console.log(`нечего слушать: все ${TOTAL} кастов одобрены`);
    writeFileSync(
      OUT,
      `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Прослушивание — всё одобрено</title>
<h1>Всё одобрено: ${TOTAL} кастов</h1>
<p>Слушать нечего — решения по всем голосам записаны в контракты.</p>
</html>`,
      "utf8",
    );
    return 0;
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
<h1>На ревью · одобрено ${APPROVED.size} из ${TOTAL} кастов</h1>
<p class="meta">Показано только то, что ждёт решения. Мастер 48 кГц + loudnorm −16 LUFS.</p>
${chunks.join("\n")}
</html>`;

  writeFileSync(OUT, html, "utf8");
  console.log(`страница: ${OUT}`);
  console.log(`секций h3: ${(html.match(/<h3>/g) ?? []).length}, плееров: ${(html.match(/<audio/g) ?? []).length}`);
  return 0;
}

process.exitCode = main();
