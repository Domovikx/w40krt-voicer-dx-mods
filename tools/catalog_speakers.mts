/**
 * `catalog_speakers` — кодоген списка спикеров из каталога.
 *
 * Зачем: `casts.mts` (карта «спикер → голос») должен проверяться компилятором.
 * Чтобы `Record<Speaker, Voice | null>` ловил выпавшего спикера, тип `Speaker`
 * обязан приходить из данных, а не из головы. Поэтому:
 *
 *   data/catalog/*.yaml  →  data/casts/speakers.mts  →  tsc проверяет casts.mts
 *
 * Запуск: node tools/catalog_speakers.mts
 * Проверка в CI: `--check` (падает, если файл устарел — как «не забудь npm run potgen»).
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CATALOG = join(ROOT, "data", "catalog");
const OUT = join(ROOT, "data", "casts", "speakers.mts");

interface SpeakerStat {
  phrases: number;
  characters: Set<string>;
}

function collect(): Map<string, SpeakerStat> {
  const stats = new Map<string, SpeakerStat>();
  for (const file of readdirSync(CATALOG).filter((f) => f.endsWith(".yaml")).sort()) {
    if (file === "index.yaml") continue;
    const parsed = parseYaml(readFileSync(join(CATALOG, file), "utf8")) as {
      phrases?: { parts?: { speaker?: string; speaker_override?: string }[] }[];
    } | null;
    const character = file.replace(/\.yaml$/, "");
    for (const phrase of parsed?.phrases ?? []) {
      for (const part of phrase.parts ?? []) {
        // Спикер — это и базовая атрибуция, и ручной оверрайд: оба дают
        // реального говорящего, которому нужен голос (иначе карта каста
        // упадёт на «неизвестном спикере» — так и нашли Generic Female NPC).
        for (const raw of [part.speaker, part.speaker_override]) {
          const speaker = (raw ?? "").trim();
          if (!speaker) continue;
          const stat = stats.get(speaker) ?? { phrases: 0, characters: new Set<string>() };
          stat.phrases += 1;
          stat.characters.add(character);
          stats.set(speaker, stat);
        }
      }
    }
  }
  return stats;
}

function render(stats: Map<string, SpeakerStat>): string {
  const rows = [...stats.entries()].sort((a, b) => b[1].phrases - a[1].phrases || a[0].localeCompare(b[0]));
  const list = rows.map(([name]) => `  ${JSON.stringify(name)},`).join("\n");
  const counts = rows.map(([name, stat]) => `  ${JSON.stringify(name)}: ${stat.phrases},`).join("\n");
  return `/**
 * Сгенерировано: node tools/catalog_speakers.mts
 * Источник: data/catalog/*.yaml (поле parts[].speaker). Руками не править.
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
    console.log("speakers.mts актуален");
    return 0;
  }
  writeFileSync(OUT, content, "utf8");
  console.log(`${OUT} обновлён`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
