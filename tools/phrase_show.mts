/**
 * `phrase_show` — показать фразу так, как она есть в данных: части, спикеры,
 * касты, тексты по языкам. Ничего не генерирует, только читает.
 *
 * Зачем: глазами корпус (51 тыс. строк JSONL) не читают — читают конкретную фразу.
 *
 * Запуск:
 *   node tools/phrase_show.mts --guid 0c67e4e7-… [--langs ru,en,de]
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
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

/** Текст локали → куски: наррация в {n}...{/n}, остальное — реплики. */
function splitMarkup(text: string): string[] {
  const out: string[] = [];
  const re = /\{n\}([\s\S]*?)\{\/n\}/g;
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(pos, m.index).trim();
    if (before) out.push(before);
    const inner = (m[1] ?? "").trim();
    if (inner) out.push(inner);
    pos = m.index + m[0].length;
  }
  const tail = text.slice(pos).trim();
  if (tail) out.push(tail);
  return out.map((t) =>
    t
      .replace(/\{g\|[^}]*\}/g, "")
      .replace(/\{\/?[a-z_]+[^}]*\}/g, " ")
      .replace(/\{mf\|([^|]*)\|([^}]*)\}/g, "$1")
      .replace(/\s+/g, " ")
      .replace(/^[«"“]+|[»"”]+$/g, "")
      .trim(),
  );
}

function main(): number {
  const argv = process.argv.slice(2);
  const idx = argv.indexOf("--guid");
  const guid = idx !== -1 ? argv[idx + 1] : undefined;
  const langsIdx = argv.indexOf("--langs");
  const langs = (langsIdx !== -1 ? argv[langsIdx + 1]! : "ru,en").split(",").map((s) => s.trim());
  if (!guid) {
    console.error("использование: node tools/phrase_show.mts --guid <guid> [--langs ru,en]");
    return 2;
  }

  const rows: Row[] = [];
  for (const line of readFileSync(join(ROOT, "data", "build", "corpus.jsonl"), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as Row;
    if (row.guid === guid) rows.push(row);
  }
  if (rows.length === 0) {
    console.error(`фраза ${guid} не найдена в корпусе`);
    return 1;
  }

  console.log(`GUID:   ${guid}`);
  console.log(`бакет:  ${rows[0]!.character}`);
  console.log(`частей: ${rows.length}\n`);

  console.log("ЧАСТИ (источник истины — корпус):");
  rows.forEach((row, i) => {
    const cast = (SPEAKER_VOICE as Record<string, string | null>)[row.speaker] ?? null;
    console.log(`  ${i}) ${row.speaker.padEnd(20)} → ${String(cast).padEnd(22)} | ${row.text}`);
  });

  for (const lang of langs) {
    const file = LOCALES[lang];
    if (!file) continue;
    const locale = JSON.parse(readFileSync(join(GAME_LOCALES, file), "utf8")).strings as Record<
      string,
      { Text: string }
    >;
    const raw = locale[guid]?.Text;
    if (!raw) {
      console.log(`\n[${lang}] текста нет`);
      continue;
    }
    const chunks = splitMarkup(raw);
    console.log(`\n[${lang}] разметка даёт частей: ${chunks.length}${chunks.length === rows.length ? " ✓" : " ✗ (не сходится)"}`);
    chunks.forEach((chunk, i) => {
      const speaker = rows[i]?.speaker ?? "?";
      console.log(`  ${i}) ${speaker.padEnd(20)} | ${chunk}`);
    });
  }
  return 0;
}

process.exitCode = main();
