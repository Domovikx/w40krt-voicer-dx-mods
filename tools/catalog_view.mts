/**
 * `catalog_view` — собрать ЛИСТ РЕВЬЮ для языка из шаблона + корпуса.
 *
 * Лист ревью — это ВИД, а не источник истины: текст и `tts` приходят из корпуса
 * (`tmp/build/parts.<lang>.jsonl`), решения — из шаблона
 * (`data/catalog/template/<Cast>.mts`). Поэтому он пишется в `tmp/` и его можно
 * пересобирать сколько угодно — правки в нём не теряются, потому что их и не
 * должно быть: правим шаблон (решения) или языковой файл (отличия).
 *
 * Запуск: node tools/catalog_view.mts --lang ru [--cast Abelard_Werserian]
 */

import type { Speaker } from "../data/casts/speakers.mts";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

import * as prettier from "prettier";

import { CONTRACTS } from "../data/casts/contracts.mts";
import { designFromProfile } from "../data/casts/design.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  readonly guid: string;
  readonly character: string;
  readonly lang: string;
  readonly index: number;
  readonly speaker: string;
  readonly cast: string | null;
  readonly text: string;
  readonly tts?: string;
  readonly emotion?: string;
  readonly review_speaker?: string;
  /** Есть ли нативная озвучка ЯЗЫКА файла (считает Rust по Sound.json + дубляжу). */
  readonly native_audio?: boolean;
}

interface TemplatePart {
  readonly speaker: string;
  readonly en?: string;
  readonly speakerOverride?: Speaker;
  readonly emotion?: string | null;
  readonly speakerConfirmed?: boolean;
}

interface TemplatePhrase {
  readonly guid: string;
  readonly voicing?: "on" | "off";
  readonly note?: string;
  readonly en?: string;
  readonly parts: readonly TemplatePart[];
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Шаблон каста: guid → фраза. */
async function readTemplate(cast: string): Promise<Map<string, TemplatePhrase>> {
  const file = join(ROOT, "data", "catalog", "template", `${cast}.mts`);
  const out = new Map<string, TemplatePhrase>();
  if (!existsSync(file)) return out;
  const mod = (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as Record<string, unknown>;
  const sheet = Object.values(mod)[0] as { phrases?: readonly TemplatePhrase[] } | undefined;
  for (const phrase of sheet?.phrases ?? []) out.set(phrase.guid, phrase);
  return out;
}

const argv = process.argv.slice(2);
const lang = arg(argv, "--lang", "ru")!;
const onlyCast = arg(argv, "--cast");
const partsPath = arg(argv, "--parts", `tmp/build/parts.${lang}.jsonl`)!;
const outArg = arg(argv, "--out", `data/catalog/${lang}`)!;
const outRoot = join(ROOT, outArg);

// каст → guid → части
const byCast = new Map<string, Map<string, Part[]>>();
for (const line of readFileSync(join(ROOT, partsPath), "utf8").split("\n")) {
  if (!line.trim()) continue;
  const part = JSON.parse(line) as Part;
  if (part.lang !== lang) continue;
  if (onlyCast && part.character !== onlyCast) continue;
  const phrases = byCast.get(part.character) ?? new Map<string, Part[]>();
  const list = phrases.get(part.guid) ?? [];
  list.push(part);
  phrases.set(part.guid, list);
  byCast.set(part.character, phrases);
}

mkdirSync(outRoot, { recursive: true });
const js = (value: string): string => JSON.stringify(value);
const spec = relative(outRoot, join(ROOT, "schema", "catalog.types.mts")).replace(/\\/g, "/");

let total = 0;


for (const [cast, phrases] of byCast) {
  const template = await readTemplate(cast);
  const contract = CONTRACTS[cast as keyof typeof CONTRACTS];
  const design = contract ? designFromProfile(contract) : undefined;

  const out: string[] = [];
  out.push(`import type { CatalogView } from ${JSON.stringify(spec.startsWith(".") ? spec : `./${spec}`)};`);
  out.push(``);
  out.push(`/**`);
  out.push(` * ЛИСТ РЕВЬЮ (вид): ${cast} · ${lang}`);
  out.push(` *`);
  out.push(` * Сгенерирован: node tools/catalog_view.mts --lang ${lang}`);
  out.push(` * Источники: шаблон data/catalog/template/${cast}.mts (решения) +`);
  out.push(` * корпус ${partsPath} (текст).`);
  out.push(` *`);
  out.push(` * Здесь текст для синтеза этого языка: text + tts (оба обязательны).`);
  out.push(` * Решения (emotion, speakerOverride, voicing, note) — только в ШАБЛОН.`);
  out.push(` * Файл готовится пайплайном и перезаписывается: руками не правим.`);
  if (contract?.name) out.push(` * Имя:      ${contract.name}`);
  if (contract?.gender) out.push(` * Пол:      ${contract.gender}`);
  if (design) out.push(` * Роль:     ${design.en}`);
  out.push(` */`);
  out.push(`export const ${cast}: CatalogView = {`);
  out.push(`  cast: ${js(cast)},`);
  out.push(`  language: ${js(lang)},`);
  out.push(`  phrases: [`);

  for (const [guid, list] of phrases) {
    list.sort((a, b) => a.index - b.index);
    const phrase = template.get(guid);
    const partsCode: string[] = [];

    for (const part of list) {
      const t = phrase?.parts?.[part.index];
      // Спикер — общий для всех языков (атрибуция из дерева диалога): берём из
      // шаблона, а не из корпуса языка. override — тоже решение шаблона.
      const speaker = t?.speakerOverride ?? t?.speaker ?? part.speaker;
      // text — из локали языка (не правится), tts — подготовленный для модели.
      // Оба поля обязательные: даже если совпадают, пишем оба; `null` = ещё не готов.
      const prepared = part.tts ?? part.text;
      const fields = [
        `speaker: ${js(speaker)}`,
        `text: ${js(part.text)}`,
        `tts: ${prepared ? js(prepared) : "null"}`,
      ];
      // Решений здесь нет: emotion, speakerOverride, voicing, note живут в шаблоне
      // (data/catalog/template/<Cast>.mts). Здесь — текст языка и подсказки пайплайна.

      partsCode.push(`{ ${fields.join(", ")} }`);
    }

    const meta = [`guid: ${js(guid)}`];
    // Пишем ТОЛЬКО когда озвучка есть: отсутствие поля = «нативной озвучки нет».
    // Иначе в ru-файле было бы 35 716 строк `nativeAudio: false` без пользы.
    if (list.some((p) => p.native_audio)) meta.push(`nativeAudio: true`);

    out.push(`    { ${meta.join(", ")}, parts: [${partsCode.join(", ")}] },`);
    total += 1;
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

console.log(`лист ревью ${lang}: кастов ${byCast.size} · фраз ${total}`);
console.log(`-> ${outArg}`);
