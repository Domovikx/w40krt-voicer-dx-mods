/**
 * `genders` — кодоген пола голоса из `config/voices.yaml`.
 *
 * Зачем: пол персонажа — это ДАННЫЕ, а не догадка. Раскладка голосов уже
 * содержит `gender: male|female` для каждого имени (`characters: [...]`),
 * и это единственный источник истины (его же использует gender-review).
 *
 * История: 2026-12-07 скаффолд контрактов поставил всем «M», потому что
 * в каталоге реплик поля `gender` НЕТ, а скрипт молча подставил дефолт.
 * Теодора, Кассия, Идира, Джаэ, Кибелла, Арджента и Йрлиет оказались
 * «мужчинами». Теперь пол берётся отсюда, а тест `casts.test.mts` не даст
 * контракту разойтись с этим файлом.
 *
 * Запуск: node tools/genders.mts [--check]
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = join(import.meta.dirname ?? ".", "..");
const SRC = join(ROOT, "config", "voices.yaml");
const OUT = join(ROOT, "data", "casts", "genders.mts");

interface VoicesYaml {
  references?: Record<string, { gender?: string; characters?: string[] }>;
}

/**
 * Касты, которых нет в `config/voices.yaml` (там только ОРИГИНАЛЬНЫЕ голоса
 * игры). Пример: женский вариант рассказчика — это наш дизайн, не актёр.
 */
const DESIGNED_CASTS: Readonly<Record<string, "M" | "F">> = {
  "Narrator (F)": "F",
  // Пул контрабандистов говорит от женского лица: «я умею быть благодарной», «уверена»
  Smuggler: "F",
};

function collect(): Map<string, "M" | "F"> {
  const yaml = (parseYaml(readFileSync(SRC, "utf8")) ?? {}) as VoicesYaml;
  const map = new Map<string, "M" | "F">();
  for (const [name, gender] of Object.entries(DESIGNED_CASTS)) map.set(name, gender);
  for (const [groupId, entry] of Object.entries(yaml.references ?? {})) {
    const gender = entry.gender === "female" ? "F" : entry.gender === "male" ? "M" : undefined;
    if (!gender) continue;
    for (const name of entry.characters ?? []) {
      const known = map.get(name);
      if (known && known !== gender) {
        throw new Error(`конфликт пола для «${name}»: ${known} против ${gender} (группа ${groupId})`);
      }
      map.set(name, gender);
    }
  }
  return map;
}

function render(map: Map<string, "M" | "F">): string {
  const rows = [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, gender]) => `  ${JSON.stringify(name)}: "${gender}",`)
    .join("\n");
  return `/**
 * Сгенерировано: node tools/genders.mts
 * Источник: config/voices.yaml (поле gender + characters). Руками не править.
 *
 * Пол ГОЛОСА, а не грамматика реплики. Используется скаффолдом контрактов,
 * gender-review и стражем каста.
 */

export type SpeakerGender = "M" | "F";

export const SPEAKER_GENDER: Readonly<Record<string, SpeakerGender>> = {
${rows}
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
      console.error(`нет ${OUT} — запусти node tools/genders.mts`);
      return 1;
    }
    if (current !== content) {
      console.error("data/casts/genders.mts устарел — перегенерируй (node tools/genders.mts)");
      return 1;
    }
    console.log("genders.mts актуален");
    return 0;
  }
  writeFileSync(OUT, content, "utf8");
  console.log(`${OUT} обновлён (${collect().size} имён)`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
