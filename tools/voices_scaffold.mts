/**
 * `voices_scaffold` — каркас контрактов голосов из каталога.
 *
 * Один персонаж = одна папка `data/casts/voices/<CharacterId>/<CharacterId>.mts`
 * (как в TSSR: `casts/voices/{Имя}/{Имя}.mts`). Скрипт создаёт только
 * ОТСУТСТВУЮЩИЕ файлы: существующие не трогает — правки человека священны.
 *
 * Запуск: node tools/voices_scaffold.mts
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

import { SPEAKER_GENDER } from "../data/casts/genders.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CATALOG = join(ROOT, "data", "catalog");
const VOICES = join(ROOT, "data", "casts", "voices");

interface CatalogHead {
  name?: string;
  gender?: string;
  role?: string;
  skipVoicing?: boolean;
}


function contract(id: string, head: CatalogHead): string {
  // Пол берём из genders.mts (источник — config/voices.yaml), НЕ из каталога:
  // в каталоге реплик поля gender нет, и дефолт «M» уже один раз всех
  // переврал (Теодора, Кассия, Идира… стали мужчинами, 2026-12-07).
  const displayForGender = head.name ?? id.replace(/_/g, " ");
  const gender: "M" | "F" | "?" = SPEAKER_GENDER[displayForGender] ?? "?";

  const displayName = head.name ?? id.replace(/_/g, " ");
  return `import type { CastContract } from "../../cast.types.mts";

/**
 * ${displayName} — контракт голоса.
 *
 * Профиль заполняется по вики/игре: \`node tools/wiki_fetch.mts\` кладёт
 * выжимку в data/build/wiki/, оттуда берутся роль и возрастная полоса.
 * Описание голоса НЕ пишется строкой — оно выводится из профиля
 * (data/casts/design.mts). Рабочая точка: cfg 2.0, 10 шагов.
 */
export const ${id}: CastContract = {
  name: ${JSON.stringify(displayName)},
  gender: "${gender}",
  profile: {
    role: "TODO: роль персонажа",
    ageBand: "adult",
    traits: { pitch: "mid", tempo: "measured", timbre: "ровный", manner: "нейтральная" },
    sources: ["TODO: вики или игра"],
    status: "draft",
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
`;
}

function main(): number {
  mkdirSync(VOICES, { recursive: true });
  let created = 0;
  for (const file of readdirSync(CATALOG).filter((f) => f.endsWith(".yaml")).sort()) {
    if (file === "index.yaml") continue;
    const id = file.replace(/\.yaml$/, "");
    if (!/^[A-Z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/.test(id)) continue;
    const dir = join(VOICES, id);
    const target = join(dir, `${id}.mts`);
    if (existsSync(target)) continue;
    const head = (parseYaml(readFileSync(join(CATALOG, file), "utf8")) ?? {}) as CatalogHead;
    mkdirSync(dir, { recursive: true });
    writeFileSync(target, contract(id, head), "utf8");
    created += 1;
  }
  console.log(`создано контрактов: ${created}`);
  return 0;
}

process.exitCode = main();
