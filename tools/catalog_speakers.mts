/**
 * `catalog_speakers` — кодоген списка спикеров из каталога.
 *
 * Зачем: `casts.mts` (карта «спикер → голос») должен проверяться компилятором.
 * Чтобы `Record<Speaker, Voice | null>` ловил выпавшего спикера, тип `Speaker`
 * обязан приходить из данных, а не из головы. Поэтому:
 *
 *   tmp/build/corpus.jsonl  →  data/casts/speakers.mts  →  tsc проверяет casts.mts
 *
 * Источник — КОРПУС, а не каталог: каталог теперь производный (и может быть собран
 * не для всех кастов), а список спикеров обязан быть полным. Корпус — артефакт
 * сборки; если его нет (CI без игры), `--check` не падает, а пропускает проверку.
 *
 * Запуск: node tools/catalog_speakers.mts
 * Проверка в CI: `--check` (падает, если файл устарел — как «не забудь npm run potgen»).
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CORPUS = join(ROOT, "tmp", "build", "corpus.jsonl");
const OUT = join(ROOT, "data", "casts", "speakers.mts");

interface SpeakerStat {
  phrases: number;
  characters: Set<string>;
}

function collect(): Map<string, SpeakerStat> {
  const stats = new Map<string, SpeakerStat>();
  for (const line of readFileSync(CORPUS, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as { character?: string; speaker?: string };
    const speaker = (row.speaker ?? "").trim();
    if (!speaker) continue;
    const stat = stats.get(speaker) ?? { phrases: 0, characters: new Set<string>() };
    stat.phrases += 1;
    if (row.character) stat.characters.add(row.character);
    stats.set(speaker, stat);
  }
  return stats;
}

function render(stats: Map<string, SpeakerStat>): string {
  const rows = [...stats.entries()].sort((a, b) => b[1].phrases - a[1].phrases || a[0].localeCompare(b[0]));
  const list = rows.map(([name]) => `  ${JSON.stringify(name)},`).join("\n");
  const counts = rows.map(([name, stat]) => `  ${JSON.stringify(name)}: ${stat.phrases},`).join("\n");
  return `/**
 * Сгенерировано: node tools/catalog_speakers.mts
 * Источник: tmp/build/corpus.jsonl (поле speaker). Руками не править.
 *
 * Спикеров: ${rows.length}. Фраз всего: ${rows.reduce((sum, [, s]) => sum + s.phrases, 0)}.
 */

/** Каждый спикер, который реально встречается в каталоге. */
export const SPEAKERS = [
${list}
] as const;

export type Speaker = (typeof SPEAKERS)[number];

/** Сколько частей реплик приходится на спикера (для отчётов и приоритетов). */
export const SPEAKER_PARTS: Readonly<Record<Speaker, number>> = {
${counts}
};
`;
}

/**
 * Проверка сгенерированных каталогов: спикер и override обязаны быть из `SPEAKERS`,
 * а озвучиваемый спикер — иметь голос в `SPEAKER_VOICE`.
 *
 * Почему не типом. Литеральный union `Speaker` (27 имён) в схеме на 51 тыс. частей
 * × 3 каталога валит `tsc`: `RangeError: Map maximum size exceeded` (проверено
 * 2026-12-10). Поэтому union живёт там, где объём мал (генератор `SPEAKERS`,
 * карта `Record<Speaker, Voice | null>`, `speakerOverride` — 51 значение), а
 * массовые `speaker` в каталогах проверяются этим проходом.
 */
function checkCatalogs(known: ReadonlySet<string>): { unknown: string[]; voiceless: Map<string, number> } {
  const unknown = new Set<string>();
  const voiceless = new Map<string, number>();
  const scanDir = (dir: string): void => {
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".mts"));
    } catch {
      return;
    }
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      for (const match of text.matchAll(/speaker(?:Override)?:\s*"([^"]+)"/g)) {
        const speaker = match[1]!;
        if (!known.has(speaker)) {
          unknown.add(speaker);
          continue;
        }
        if (SPEAKER_VOICE[speaker as keyof typeof SPEAKER_VOICE] === null) {
          voiceless.set(speaker, (voiceless.get(speaker) ?? 0) + 1);
        }
      }
    }
  };
  scanDir(join(ROOT, "data", "catalog", "template"));
  for (const lang of readdirSync(join(ROOT, "data", "catalog"), { withFileTypes: true })) {
    if (lang.isDirectory() && lang.name !== "template") {
      scanDir(join(ROOT, "data", "catalog", lang.name));
    }
  }
  return { unknown: [...unknown], voiceless };
}

function main(argv: string[]): number {
  const content = render(collect());
  if (argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(OUT, "utf8");
    } catch {
      console.error(`нет файла ${OUT} — запусти node tools/catalog_speakers.mts`);
      return 1;
    }
    if (current !== content) {
      console.error("data/casts/speakers.mts устарел — перегенерируй (node tools/catalog_speakers.mts)");
      return 1;
    }

    const { unknown, voiceless } = checkCatalogs(new Set(collect().keys()));
    if (unknown.length > 0) {
      console.error(`в каталогах неизвестные спикеры (нет в SPEAKERS): ${unknown.join(", ")}`);
      return 1;
    }
    if (voiceless.size > 0) {
      const list = [...voiceless.entries()].map(([name, n]) => `${name} (${n} частей)`).join(", ");
      console.warn(`ВНИМАНИЕ: спикеры без голоса в SPEAKER_VOICE: ${list}`);
      // --strict превращает предупреждение в ошибку (включаем, когда решение принято).
      if (argv.includes("--strict")) return 1;
    }
    console.log("speakers.mts актуален; каталоги: спикеры известны");
    return 0;
  }
  writeFileSync(OUT, content, "utf8");
  console.log(`${OUT} обновлён`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
