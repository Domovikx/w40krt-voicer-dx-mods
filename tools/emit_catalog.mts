/**
 * `emit_catalog` — мост «каталог решений → Rust».
 *
 * Проблема, которую решает (найдена 2026-12-09): человек правит решения в
 * `data/catalog/<lang>/<Cast>.mts` (`speakerOverride`, `emotion`, `voicing`), но
 * синтез читал только `tmp/build/parts.<lang>.jsonl` — правки в каталоге ни на что
 * не влияли. Порядок работы «сначала каталог, потом озвучка» без этого моста не
 * работает: озвучивалось бы то, что решил пайплайн, а не человек.
 *
 * Rust не читает `.mts` (правило проекта: типы и решения — в TS). Здесь решения
 * выгружаются плоским JSONL:
 *
 *   { "guid": "…", "voicing": "on|off", "note": "…",
 *     "parts": [{ "index": 0, "speakerOverride": "…", "emotion": "…" }, …] }
 *
 * Только решения: ни текста, ни `tts`, ни подсказок пайплайна. Текст Rust берёт из
 * `parts.<lang>.jsonl` (первоисточник), подсказки — оттуда же.
 *
 * Запуск: node tools/emit_catalog.mts [--lang ru] [--out tmp/build/catalog.ru.jsonl]
 */

import type { Speaker } from "../data/casts/speakers.mts";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface CatalogPart {
  readonly speakerOverride?: Speaker;
  readonly emotion?: string | null;
}

interface CatalogPhrase {
  readonly guid?: string;
  readonly voicing?: string;
  readonly note?: string;
  readonly parts?: readonly CatalogPart[];
}

interface Decision {
  guid: string;
  voicing: string;
  note?: string;
  parts: { index: number; speakerOverride?: Speaker; emotion?: string }[];
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

const argv = process.argv.slice(2);
const lang = arg(argv, "--lang", "ru")!;
const outArg = arg(argv, "--out", `tmp/build/catalog.${lang}.jsonl`)!;
// `--root` нужен тестам: они собирают каталог во временной папке, а не в репе.
const root = arg(argv, "--root", ROOT)!;
const out = isAbsolute(outArg) ? outArg : join(root, outArg);
// Решения живут в ШАБЛОНЕ (data/catalog/template), а не в языковом файле:
// языковой файл — вид с текстом, дублировать в него решения нельзя (DRY).
const templateDir = join(root, "data", "catalog", "template");
const dir = existsSync(templateDir) && readdirSync(templateDir).some((f) => f.endsWith(".mts"))
  ? templateDir
  : join(root, "data", "catalog", lang);

if (!existsSync(dir)) {
  console.error(`нет каталога: ${dir}`);
  process.exit(1);
}

const files = readdirSync(dir)
  .filter((name) => name.endsWith(".mts"))
  .sort();

const decisions: Decision[] = [];
let withOverride = 0;
let withEmotion = 0;
let off = 0;

for (const file of files) {
  // Каталог — модуль `.mts`; берём первый экспорт (имя = имя каста).
  const mod = (await import(`${pathToFileURL(join(dir, file)).href}?v=${Date.now()}`)) as Record<string, unknown>;
  const sheet = Object.values(mod)[0] as { phrases?: readonly CatalogPhrase[] } | undefined;
  for (const phrase of sheet?.phrases ?? []) {
    if (!phrase?.guid) continue;
    const parts: Decision["parts"] = [];
    (phrase.parts ?? []).forEach((part, index) => {
      const entry: Decision["parts"][number] = { index };
      if (part?.speakerOverride) {
        entry.speakerOverride = part.speakerOverride;
        withOverride += 1;
      }
      const emotion = (part?.emotion ?? "").trim();
      if (emotion) {
        entry.emotion = emotion;
        withEmotion += 1;
      }
      if (entry.speakerOverride || entry.emotion) parts.push(entry);
    });
    const voicing = phrase.voicing ?? "on";
    if (voicing !== "on") off += 1;
    decisions.push({
      guid: phrase.guid,
      voicing,
      ...(phrase.note ? { note: phrase.note } : {}),
      parts,
    });
  }
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${decisions.map((d) => JSON.stringify(d)).join("\n")}\n`);

console.log(
  `каталог ${lang}: фраз ${decisions.length} · замен спикера ${withOverride} · эмоций ${withEmotion} · voicing off ${off}`,
);
console.log(`-> ${outArg}`);
