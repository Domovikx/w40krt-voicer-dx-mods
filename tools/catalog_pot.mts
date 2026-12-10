/**
 * `catalog_pot` — собрать ШАБЛОН каталога (pot) из корпуса и текущих решений.
 *
 * Зачем: структура и решения (`speaker`, `speakerOverride`, `emotion`, `voicing`,
 * `note`) одинаковы для всех языков, а текст приходит из локали игры. Держать
 * 8 копий — это 8 × 24 МБ и гарантированный разъезд. Шаблон хранит общее ОДИН раз,
 * языковой файл — только отличия (`CatalogLanguageSheet`, обычно пусто).
 *
 * EN-текст кладётся в шаблон как контекст для ревью: сабагент (в т.ч. локальная
 * модель) видит реплику и рядом ставит эмоцию/спикера, не уходя в другой файл.
 *
 * Запуск:
 *   node tools/catalog_pot.mts --lang ru --out data/catalog/template
 *   node tools/catalog_pot.mts --lang ru --locale "D:/.../Localization" --context-lang en
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

import * as prettier from "prettier";

import type { Speaker } from "../data/casts/speakers.mts";

import { normalizeText } from "./text_normalize.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  readonly guid: string;
  readonly text: string;
  readonly character: string;
  readonly lang: string;
  readonly index: number;
  readonly speaker: string;
  /** ВИД: пометка «атрибуция на ревью» (считается из спикеров, не из текста). */
  readonly review_speaker?: string;
}

/** Решения из текущего каталога языка (старый формат `CatalogSheet`). */
interface Decision {
  voicing?: string;
  note?: string;
  parts: { speakerOverride?: Speaker; emotion?: string | null; speakerConfirmed?: boolean }[];
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** guid → решения, прочитанные из `data/catalog/<lang>/*.mts`. */
async function readDecisions(dir: string): Promise<Map<string, Decision>> {
  const out = new Map<string, Decision>();
  if (!existsSync(dir)) return out;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".mts"))) {
    const path = join(dir, file);
    const mod = (await import(`${pathToFileURL(path).href}?v=${Date.now()}`)) as Record<string, unknown>;
    const sheet = Object.values(mod)[0] as
      | { phrases?: { guid?: string; voicing?: string; note?: string; parts?: Decision["parts"] }[] }
      | undefined;
    for (const phrase of sheet?.phrases ?? []) {
      if (!phrase?.guid) continue;
      out.set(phrase.guid, {
        ...(phrase.voicing ? { voicing: phrase.voicing } : {}),
        ...(phrase.note ? { note: phrase.note } : {}),
        parts: phrase.parts ?? [],
      });
    }
  }
  return out;
}

/**
 * `--verdicts <file>` — применить решения аудита атрибуции прямо в шаблон.
 *
 * Вердикты (`fix_to` / `keep_pool` / `unsure`) приходят от ревьюера: часть
 * помечена массовкой, но говорит именной персонаж. Решение должно попасть в
 * ШАБЛОН (иначе потеряется при перегенерации), поэтому применяем здесь, а не
 * только в мосте `emit_catalog`.
 */
function readVerdicts(path: string): {
  overrides: Map<string, Record<number, string>>;
  confirmed: Map<string, Set<number>>;
} {
  const overrides = new Map<string, Record<number, string>>();
  const confirmed = new Map<string, Set<number>>();
  const file = join(ROOT, path);
  if (!existsSync(file)) return { overrides, confirmed };
  const list = JSON.parse(readFileSync(file, "utf8")) as {
    guid: string;
    part: number;
    verdict: string;
    speaker?: string | null;
  }[];
  for (const v of list) {
    if (v.verdict === "keep_pool") {
      const set = confirmed.get(v.guid) ?? new Set<number>();
      set.add(v.part);
      confirmed.set(v.guid, set);
      continue;
    }
    if (v.verdict === "reject" || v.verdict === "unsure" || !v.speaker) continue;
    const map = overrides.get(v.guid) ?? {};
    map[v.part] = v.speaker;
    overrides.set(v.guid, map);
  }
  return { overrides, confirmed };
}

const argv = process.argv.slice(2);
const lang = arg(argv, "--lang", "ru")!;
const partsPath = arg(argv, "--parts", `tmp/build/parts.${lang}.jsonl`)!;
const outArg = arg(argv, "--out", "data/catalog/template")!;
const outRoot = join(ROOT, outArg);

// ── структура из корпуса: каст → guid → части ───────────────────────────────
const byCast = new Map<string, Map<string, Part[]>>();
for (const line of readFileSync(join(ROOT, partsPath), "utf8").split("\n")) {
  if (!line.trim()) continue;
  const part = JSON.parse(line) as Part;
  if (part.lang !== lang) continue;
  const phrases = byCast.get(part.character) ?? new Map<string, Part[]>();
  const list = phrases.get(part.guid) ?? [];
  list.push(part);
  phrases.set(part.guid, list);
  byCast.set(part.character, phrases);
}

// ── БАЗОВЫЙ язык (EN): его текст — источник pot, как `msgid` в gettext ───────
//
// Базовый язык проекта — английский: игра написана на нём, у него единственный
// официальный дубляж, остальные локали — переводы. Поэтому EN-текст живёт в
// шаблоне (это «оригинал»), а языковые файлы несут свои тексты.
const baseLang = arg(argv, "--base-lang", "en")!;
const basePartsPath = arg(argv, "--base-parts", `tmp/build/parts.${baseLang}.jsonl`)!;
const baseText = new Map<string, Map<number, string>>();
if (existsSync(join(ROOT, basePartsPath))) {
  for (const line of readFileSync(join(ROOT, basePartsPath), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const part = JSON.parse(line) as Part;
    if (part.lang !== baseLang) continue;
    const parts = baseText.get(part.guid) ?? new Map<number, string>();
    parts.set(part.index, part.text);
    baseText.set(part.guid, parts);
  }
} else {
  console.log(`базовый язык ${baseLang}: файла нет (${basePartsPath}), шаблон без контекста`);
}

// ── решения человека: шаблон, а на первом прогоне — старый каталог языка ─────
const templateDir = join(ROOT, "data", "catalog", "template");
const decisions =
  existsSync(templateDir) && readdirSync(templateDir).some((f) => f.endsWith(".mts"))
    ? await readDecisions(templateDir)
    : await readDecisions(join(ROOT, "data", "catalog", lang));

const verdictsPath = arg(argv, "--verdicts");
const { overrides: verdictOverrides, confirmed: verdictConfirmed } = verdictsPath
  ? readVerdicts(verdictsPath)
  : { overrides: new Map<string, Record<number, string>>(), confirmed: new Map<string, Set<number>>() };

mkdirSync(outRoot, { recursive: true });
const js = (value: string): string => JSON.stringify(value);
const spec = relative(outRoot, join(ROOT, "schema", "catalog.types.mts")).replace(/\\/g, "/");

let totalPhrases = 0;
let totalParts = 0;
let withOverride = 0;
let withEmotion = 0;
let withEn = 0;

for (const [cast, phrases] of byCast) {
  const out: string[] = [];
  out.push(`import type { CatalogTemplate } from ${JSON.stringify(spec.startsWith(".") ? spec : `./${spec}`)};`);
  out.push(``);
  out.push(`/**`);
  out.push(` * Шаблон каталога (pot): ${cast}`);
  out.push(` *`);
  out.push(` * Здесь ОБЩЕЕ для всех языков: спикеры, решения (voicing, note,`);
  out.push(` * speakerOverride, emotion, reviewSpeaker) и текст БАЗОВОГО языка (${baseLang}) —`);
  out.push(` * он же источник pot. Тексты остальных языков — в data/catalog/<lang>/`);
  out.push(` * Отличия конкретного языка — в data/catalog/<lang>/${cast}.mts.`);
  out.push(` *`);
  out.push(` * Сгенерировано: node tools/catalog_pot.mts --lang ${lang}`);
  out.push(` */`);
  out.push(`export const ${cast}: CatalogTemplate = {`);
  out.push(`  cast: ${js(cast)},`);
  out.push(`  phrases: [`);

  for (const [guid, list] of phrases) {
    list.sort((a, b) => a.index - b.index);
    const decision = decisions.get(guid);
    const partsCode: string[] = [];
    let decided = false;

    for (const part of list) {
      const d = decision?.parts?.[part.index];
      const verdictSpeaker = verdictOverrides.get(guid)?.[part.index];
      const isConfirmed = verdictConfirmed.get(guid)?.has(part.index) ?? false;
      const fields = [`speaker: ${js(part.speaker)}`];
      const en = baseText.get(guid)?.get(part.index);
      if (en) {
        fields.push(`en: ${js(en)}`);
        withEn += 1;
      }
      const override = verdictSpeaker ?? d?.speakerOverride;
      if (override) {
        fields.push(`speakerOverride: ${js(override)}`);
        withOverride += 1;
        decided = true;
      }
      if (d?.speakerConfirmed || isConfirmed) fields.push(`speakerConfirmed: true`);
      // Пометка «на ревью» — не про язык: она про спикеров, а они одинаковы.
      // Поэтому живёт в шаблоне, а не в языковом виде.
      if (part.review_speaker && !d?.speakerConfirmed) {
        fields.push(`reviewSpeaker: ${js(part.review_speaker)}`);
      }
      if (d?.emotion) {
        fields.push(`emotion: ${js(d.emotion)}`);
        withEmotion += 1;
        decided = true;
      } else {
        fields.push(`emotion: null`);
      }
      partsCode.push(`{ ${fields.join(", ")} }`);
      totalParts += 1;
    }

    const meta = [`guid: ${js(guid)}`, `voicing: ${js(decision?.voicing ?? "on")}`];
    if (decision?.note) meta.push(`note: ${js(decision.note)}`);
    // EN-контекст: целая строка. Если решений по фразе нет — всё равно печатаем,
    // иначе ревью нечего читать (это и есть смысл шаблона).
    out.push(`    { ${meta.join(", ")}, parts: [${partsCode.join(", ")}] },`);
    totalPhrases += 1;
    void decided;
  }

  out.push(`  ],`);
  out.push(`};`);
  out.push(``);
  const file = join(outRoot, `${cast}.mts`);
  // Автоформатирование: без него каждая фраза — одна длинная строка, ревью неудобно.
  const formatted = await prettier.format(out.join("\n"), {
    parser: "typescript",
    printWidth: 100,
  });
  writeFileSync(file, formatted, "utf8");
}

console.log(
  `шаблон ${lang}: кастов ${byCast.size} · фраз ${totalPhrases} · частей ${totalParts} · ` +
    `override ${withOverride} · эмоций ${withEmotion} · с ${baseLang}-текстом ${withEn}`,
);
console.log(`-> ${outArg}`);
