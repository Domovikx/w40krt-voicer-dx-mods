/**
 * `catalog_extract` — разбор текущего каталога на ДВЕ части.
 *
 * Проблема, которую решаем: `data/catalog/*.yaml` (33 МБ) смешивает
 *   1) данные игры — текст реплик, который мы не придумываем, а получаем
 *      из `ruRU.json` и `blueprints-pack.bbp`;
 *   2) наши решения — кто говорит, что не озвучивать, что перегенерировать
 *      (сейчас 2 934 `speaker_override`).
 *
 * Разные сущности → разные форматы и разные правила хранения:
 *   • решения → `.mts` в git (маленькие, типизированные, диффы читаемые);
 *   • текст → `tmp/build/corpus.jsonl` (артефакт сборки, в git НЕ идёт).
 *
 * Запуск: node tools/catalog_extract.mts [--check]
 */

import type { Speaker } from "../data/casts/speakers.mts";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CATALOG = join(ROOT, "data", "catalog");
const ANN_DIR = join(ROOT, "data", "annotations");
const BUILD_DIR = join(ROOT, "tmp", "build");
const ANN_FILE = join(ANN_DIR, "catalog.mts");
const CORPUS_FILE = join(BUILD_DIR, "corpus.jsonl");

interface YamlPart {
  speaker?: string;
  speaker_override?: Speaker;
  text_clean?: string;
}
interface YamlPhrase {
  guid?: string;
  parts?: YamlPart[];
  skip_voicing?: boolean;
  review_gender?: "REVIEW";
  review_note?: string;
  need_regen?: boolean;
}
interface YamlFile {
  name?: string;
  skip_voicing?: boolean;
  phrases?: YamlPhrase[];
}

interface CorpusRow {
  guid: string;
  character: string;
  speaker: string;
  text: string;
}

interface Annotations {
  overrides: Map<string, string>;
  skipPhrases: Set<string>;
  skipFiles: Set<string>;
  review: Map<string, { reviewGender?: "REVIEW"; reviewNote?: string; needRegen?: boolean }>;
}

function readCatalog(): { rows: CorpusRow[]; ann: Annotations } {
  // Каталог YAML удалён 2026-12-09 (его заменил `data/catalog/<lang>/*.mts`).
  // Корпус теперь собирает `dxv corpus` из локалей игры; этот инструмент оставлен
  // только как история. Если каталога нет — говорим прямо, а не пишем пустоту.
  if (!existsSync(CATALOG) || readdirSync(CATALOG).filter((f) => f.endsWith(".yaml")).length === 0) {
    console.error("data/catalog/*.yaml отсутствует: каталог переехал в .mts, корпус собирает dxv corpus (Rust).");
    console.error("инструмент выведен из работы — см. docs/ARCHITECTURE_AUDIT.md");
    process.exit(2);
  }
  const rows: CorpusRow[] = [];
  const ann: Annotations = {
    overrides: new Map(),
    skipPhrases: new Set(),
    skipFiles: new Set(),
    review: new Map(),
  };

  for (const file of readdirSync(CATALOG).filter((f) => f.endsWith(".yaml")).sort()) {
    if (file === "index.yaml") continue;
    const character = file.replace(/\.yaml$/, "");
    const parsed = (parseYaml(readFileSync(join(CATALOG, file), "utf8")) ?? {}) as YamlFile;
    if (parsed.skip_voicing) ann.skipFiles.add(character);

    for (const phrase of parsed.phrases ?? []) {
      const guid = phrase.guid?.trim();
      if (!guid) continue;
      if (phrase.skip_voicing) ann.skipPhrases.add(guid);

      const flags: { reviewGender?: "REVIEW"; reviewNote?: string; needRegen?: boolean } = {};
      if (phrase.review_gender) flags.reviewGender = phrase.review_gender;
      if (phrase.review_note) flags.reviewNote = phrase.review_note;
      if (phrase.need_regen) flags.needRegen = true;
      if (Object.keys(flags).length > 0) ann.review.set(guid, flags);

      for (const part of phrase.parts ?? []) {
        const override = part.speaker_override?.trim();
        if (override) ann.overrides.set(guid, override);
        rows.push({
          guid,
          character,
          speaker: (override ?? part.speaker ?? "").trim(),
          text: (part.text_clean ?? "").trim(),
        });
      }
    }
  }
  return { rows, ann };
}

/** `Record<Guid, SpeakerName>` как обычный объект — так вывод стабилен и диффабелен. */
function renderAnnotations(ann: Annotations): string {
  const overrides = [...ann.overrides.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([guid, speaker]) => `  ${JSON.stringify(guid)}: ${JSON.stringify(speaker)},`)
    .join("\n");

  const skipPhrases = [...ann.skipPhrases].sort().map((g) => `  ${JSON.stringify(g)},`).join("\n");
  const skipFiles = [...ann.skipFiles].sort().map((c) => `  ${JSON.stringify(c)},`).join("\n") ||
    "  // (нет файлов, выключенных целиком)";

  const review = [...ann.review.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([guid, flags]) => {
      const parts = Object.entries(flags)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join(", ");
      return `  ${JSON.stringify(guid)}: { ${parts} },`;
    })
    .join("\n") || "  // (нет флагов ревью)";

  return `/**
 * Сгенерировано: node tools/catalog_extract.mts
 * Источник: data/catalog/*.yaml (старый формат). Руками не править —
 * этот файл ЗАМЕНЯЕТ каталог как источник наших решений.
 *
 * Здесь только НАШИ решения, не текст игры:
 *   SPEAKER_OVERRIDES — кто говорит, когда атрибуция ошибается;
 *   SKIP_VOICING      — что не озвучивать (фразы и файлы целиком);
 *   REVIEW_FLAGS      — отметки ревью (пол, причина, перегенерация).
 *
 * Текст реплик живёт отдельно: tmp/build/corpus.jsonl (артефакт сборки,
 * генерируется из игры, в git не попадает).
 */

import type { SpeakerName } from "../../schema/common.types.mts";

/** Ручные переопределения спикера: GUID -> кто говорит на самом деле. */
/**
 * Ключи — GUID, но типизированы как string: бренд Guid в ключах объекта
 * несовместим с литералами (TS2353). Валидность ключей стережёт тест
 * data/annotations/catalog.test.mts.
 */
export const SPEAKER_OVERRIDES: Readonly<Record<string, SpeakerName>> = {
${overrides}
};

/** Фразы, которые не озвучиваются (ответы игрока и подобное). */
export const SKIP_VOICING_PHRASES: readonly string[] = [
${skipPhrases}
];

/** Файлы каталога, выключенные целиком. */
export const SKIP_VOICING_FILES: readonly string[] = [
${skipFiles}
];

export interface ReviewFlags {
  readonly reviewGender?: "REVIEW";
  readonly reviewNote?: string;
  readonly needRegen?: boolean;
}

/** Отметки ревью: GUID -> флаги. */
export const REVIEW_FLAGS: Readonly<Record<string, ReviewFlags>> = {
${review}
};
`;
}

function main(): number {
  mkdirSync(ANN_DIR, { recursive: true });
  mkdirSync(BUILD_DIR, { recursive: true });
  const { rows, ann } = readCatalog();

  const jsonl = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
  writeFileSync(CORPUS_FILE, jsonl, "utf8");
  writeFileSync(ANN_FILE, renderAnnotations(ann), "utf8");

  const mb = (s: string): string => `${(Buffer.byteLength(s) / 1e6).toFixed(2)} МБ`;
  console.log(`аннотации: ${ANN_FILE} — ${mb(renderAnnotations(ann))}`);
  console.log(`корпус:    ${CORPUS_FILE} — ${mb(jsonl)} (${rows.length} частей)`);
  if (existsSync(ANN_FILE)) console.log("каталог разложен; YAML пока не удалён — это отдельный шаг");
  return 0;
}

process.exitCode = main();
