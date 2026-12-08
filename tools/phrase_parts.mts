/**
 * `phrase_parts` — разложить фразу на ЧАСТИ для любого языка.
 *
 * Зачем: в каталоге фраза состоит из частей (`parts`), и у каждой свой спикер —
 * реплика персонажа, наррация, снова персонаж. На русском части уже размечены
 * (наш корпус), а в других локалях текст приходит «одним куском». Границы частей
 * есть в разметке: `{n}...{/n}` — это наррация.
 *
 * Проверено 2026-12-08 на всём корпусе: число частей по разметке совпадает с
 * корпусом в 99,0–100 % фраз по языкам (ru 100 %, fr 99,0 %, ja 99,5 %).
 *
 * Запуск:
 *   node tools/phrase_parts.mts --lang en [--guid <guid>] [--limit 5] [--out parts.en.jsonl]
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CORPUS = join(ROOT, "data", "build", "corpus.jsonl");
const LOCALES: Readonly<Record<string, string>> = {
  ru: "ruRU.json",
  en: "enGB.json",
  de: "deDE.json",
  fr: "frFR.json",
  es: "esES.json",
  ja: "jaJP.json",
  zh: "zhCN.json",
  tr: "trTR.json",
};
const GAME_LOCALES = join(
  "C:/Program Files (x86)/Steam/steamapps/common/Warhammer 40,000 Rogue Trader",
  "WH40KRT_Data/StreamingAssets/Localization",
);

interface Row {
  guid: string;
  character: string;
  speaker: string;
  text: string;
}
export interface TextPart {
  readonly guid: string;
  /** Бакет: папка каталога, где живёт фраза (в паке — папка файла). */
  readonly character: string;
  readonly lang: string;
  readonly index: number;
  readonly speaker: string;
  readonly cast: string | null;
  readonly text: string;
  /** Разметка не сошлась с корпусом — часть требует глаза, а не прогона. */
  readonly mismatch?: boolean;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** Текст локали → куски по разметке: наррация в {n}...{/n}, остальное — реплики. */
function splitMarkup(text: string): { kind: "speaker" | "narrator"; text: string }[] {
  const out: { kind: "speaker" | "narrator"; text: string }[] = [];
  const re = /\{n\}([\s\S]*?)\{\/n\}/g;
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(pos, m.index).trim();
    if (before) out.push({ kind: "speaker", text: before });
    const inner = (m[1] ?? "").trim();
    if (inner) out.push({ kind: "narrator", text: inner });
    pos = m.index + m[0].length;
  }
  const tail = text.slice(pos).trim();
  if (tail) out.push({ kind: "speaker", text: tail });
  return out;
}

/** Мягкая чистка: внешние кавычки и склейка пробелов (разметку уже снял splitMarkup). */
function clean(text: string): string {
  return text
    .replace(/\{g\|[^}]*\}/g, "")
    .replace(/\{\/?[a-z_]+[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    // Кавычки по краям части: после разреза по {n} они остаются «висячими»
    // ("Лорд-капитан..." + "...характера".) — иначе конец реплики не совпадёт с
    // тем, что показывает игра, и mappings не сработает.
    .replace(/^[\s«"“„]+/, "")
    .replace(/[\s»"”]+\s*\.?\s*$/, "")
    .trim();
}

function main(): number {
  const argv = process.argv.slice(2);
  const lang = arg(argv, "--lang", "ru")!;
  const only = arg(argv, "--guid");
  const limit = Number(arg(argv, "--limit", "0"));
  const out = join(ROOT, arg(argv, "--out", `data/build/parts.${lang}.jsonl`)!);

  const localeFile = LOCALES[lang];
  if (!localeFile) {
    console.error(`нет локали «${lang}», доступны: ${Object.keys(LOCALES).join(", ")}`);
    return 2;
  }
  const locale = JSON.parse(readFileSync(join(GAME_LOCALES, localeFile), "utf8")).strings as Record<
    string,
    { Text: string }
  >;

  // Корпус: guid → части (спикеры). Источник истины по ролям.
  const byGuid = new Map<string, Row[]>();
  for (const line of readFileSync(CORPUS, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as Row;
    if (only && row.guid !== only) continue;
    const list = byGuid.get(row.guid) ?? [];
    list.push(row);
    byGuid.set(row.guid, list);
  }

  const parts: TextPart[] = [];
  let mismatch = 0;
  let missing = 0;

  for (const [guid, rows] of byGuid) {
    const raw = locale[guid]?.Text;
    if (!raw) {
      missing += 1;
      continue;
    }
    const chunks = splitMarkup(raw);
    if (chunks.length !== rows.length) {
      mismatch += 1;
      // Разметка не сошлась: не выдумываем — помечаем и отдаём целиком первому спикеру.
      const first = rows[0]!;
      parts.push({
        guid,
        character: rows[0]!.character,
        lang,
        index: 0,
        speaker: first.speaker,
        cast: (SPEAKER_VOICE as Record<string, string | null>)[first.speaker] ?? null,
        text: clean(raw),
        mismatch: true,
      });
      continue;
    }
    chunks.forEach((chunk, i) => {
      const row = rows[i]!;
      // Спикера берём из корпуса по позиции: разметка говорит «наррация/реплика»,
      // а кто именно — уже решено в каталоге.
      parts.push({
        guid,
        character: row.character,
        lang,
        index: i,
        speaker: row.speaker,
        cast: (SPEAKER_VOICE as Record<string, string | null>)[row.speaker] ?? null,
        text: clean(chunk.text),
      });
    });
    if (limit && parts.length >= limit) break;
  }

  writeFileSync(out, `${parts.map((p) => JSON.stringify(p)).join("\n")}\n`, "utf8");
  console.log(`язык ${lang}: частей ${parts.length} · фраз ${new Set(parts.map((p) => p.guid)).size}`);
  console.log(`  разметка не сошлась: ${mismatch} фраз · нет текста в локали: ${missing}`);
  console.log(`-> ${out}`);
  return 0;
}

process.exitCode = main();
