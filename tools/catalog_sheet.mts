/**
 * `catalog_sheet` — каталог озвучки: что и как будет озвучено. ОПОРНЫЙ файл.
 *
 * Два представления из ОДНОГО источника (`tmp/build/parts.<lang>.jsonl`):
 *   • `.mts` (по умолчанию) — типизированный модуль: читается глазами, проверяется
 *     `tsc`, даёт автодополнение. Правим здесь: `voicing`, `note`, `speakerOverride`.
 *   • `.yaml` (`--format yaml`) — то же дерево для быстрого просмотра/диффа.
 *
 * Правки переживают перегенерацию: перед записью читаем прошлый файл (`import`
 * для `.mts`, `parse` для `.yaml`) и переносим решения. Всё остальное (текст,
 * касты, реф, промпт) берётся из корпуса и контракта — руками не правится.
 *
 * Запуск:
 *   node tools/catalog_sheet.mts --lang ru                    # все касты, .mts
 *   node tools/catalog_sheet.mts --lang ru --cast Kibellah    # один каст
 *   node tools/catalog_sheet.mts --lang ru --format yaml      # YAML-представление
 *   node tools/catalog_sheet.mts --lang ru --cast X --tsv     # таблица в stdout
 */

import type { Speaker } from "../data/casts/speakers.mts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { pathToFileURL } from "node:url";

import { format as prettierFormat } from "prettier";
import { parse as parseYaml } from "yaml";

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
  /** Подсказка подачи из наррации (предложение пайплайна, не решение). */
  /** Пометка «атрибуция на ревью» (вид, не решение). */
  readonly review_speaker?: string;
  readonly mismatch?: boolean;
}

interface Kept {
  voicing?: string;
  note?: string;
  /** Решения по частям: голос и подача (по индексу части). */
  overrides?: Record<number, string>;
  emotions?: Record<number, string>;
  /** Индексы частей, где массовка подтверждена аудитом (пометку не показываем). */
  confirmed?: number[];
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

/** YAML-скаляр в кавычках. */
function q(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Правки из прошлого `.mts`-каталога (если он уже был). */
async function readKeptMts(file: string): Promise<Map<string, Kept>> {
  const kept = new Map<string, Kept>();
  if (!existsSync(file)) return kept;
  try {
    const mod = (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as Record<string, unknown>;
    const sheet = Object.values(mod)[0] as
      | {
          phrases?: {
            guid?: string;
            voicing?: string;
            note?: string;
            parts?: { speakerOverride?: Speaker; emotion?: string; speakerConfirmed?: boolean }[];
          }[];
        }
      | undefined;
    for (const phrase of sheet?.phrases ?? []) {
      if (!phrase?.guid) continue;
      const entry: Kept = {};
      if (phrase.voicing) entry.voicing = phrase.voicing;
      if (phrase.note) entry.note = phrase.note;
      const overrides: Record<number, string> = {};
      const emotions: Record<number, string> = {};
      const confirmed: number[] = [];
      (phrase.parts ?? []).forEach((part, i) => {
        if (part?.speakerOverride) overrides[i] = part.speakerOverride;
        if (part?.emotion) emotions[i] = part.emotion;
        if (part?.speakerConfirmed) confirmed.push(i);
      });
      if (Object.keys(overrides).length > 0) entry.overrides = overrides;
      if (Object.keys(emotions).length > 0) entry.emotions = emotions;
      if (confirmed.length > 0) entry.confirmed = confirmed;
      kept.set(phrase.guid, entry);
    }
  } catch {
    // Битый файл не блокирует ревью: собираем заново.
  }
  return kept;
}

/** Правки из прошлого `.yaml`-каталога. */
function readKeptYaml(file: string): Map<string, Kept> {
  const kept = new Map<string, Kept>();
  if (!existsSync(file)) return kept;
  try {
    const doc = parseYaml(readFileSync(file, "utf8")) as
      | {
          phrases?: {
            guid?: string;
            voicing?: string;
            note?: string;
            parts?: { speaker_override?: Speaker; emotion?: string; speaker_confirmed?: boolean }[];
          }[];
        }
      | null;
    for (const phrase of doc?.phrases ?? []) {
      if (!phrase?.guid) continue;
      const entry: Kept = {};
      if (phrase.voicing) entry.voicing = phrase.voicing;
      if (phrase.note) entry.note = phrase.note;
      const overrides: Record<number, string> = {};
      const emotions: Record<number, string> = {};
      const confirmed: number[] = [];
      (phrase.parts ?? []).forEach((part, i) => {
        if (part?.speaker_override) overrides[i] = part.speaker_override;
        if (part?.emotion) emotions[i] = part.emotion;
        if (part?.speaker_confirmed) confirmed.push(i);
      });
      if (Object.keys(overrides).length > 0) entry.overrides = overrides;
      if (Object.keys(emotions).length > 0) entry.emotions = emotions;
      if (confirmed.length > 0) entry.confirmed = confirmed;
      kept.set(phrase.guid, entry);
    }
  } catch {
    /* см. выше */
  }
  return kept;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const lang = arg(argv, "--lang", "ru")!;
  const partsPath = arg(argv, "--parts", `tmp/build/parts.${lang}.jsonl`)!;
  const onlyCast = arg(argv, "--cast");
  const limit = Number(arg(argv, "--limit", "0"));
  const tsv = argv.includes("--tsv");
  const format = arg(argv, "--format", "mts")!;
  if (format !== "mts" && format !== "yaml") {
    console.error(`неизвестный формат: ${format} (mts|yaml)`);
    return 2;
  }
  /**
   * `--verdicts <file>` — применить решения аудита атрибуции.
   *
   * Аудит (`dxv lint speakers` + ревьюер) выдаёт список кейсов: часть помечена
   * массовкой, но говорит именной персонаж. Здесь мы записываем эти решения как
   * `speakerOverride` — то есть в ОПОРНЫЙ файл, а не во временный отчёт, чтобы
   * они пережили перегенерацию.
   *
   * Формат: [{ "guid": "…", "part": 2, "verdict": "confirm|other|reject",
   *            "speaker": "Yrliet Lanaeviss" }, …]
   */
  const verdictsPath = arg(argv, "--verdicts");
  const overridesByGuid = new Map<string, Record<number, string>>();
  /**
   * Подтверждённая массовка: аудит посмотрел и сказал «это правда безымянный NPC».
   * Такая часть больше не висит в каталоге с пометкой `reviewSpeaker` — иначе
   * человек каждый раз перепроверяет одно и то же.
   */
  const confirmedByGuid = new Map<string, Set<number>>();
  if (verdictsPath) {
    const list = JSON.parse(readFileSync(join(ROOT, verdictsPath), "utf8")) as {
      guid: string;
      part: number;
      verdict: string;
      speaker?: string | null;
    }[];
    for (const v of list) {
      if (v.verdict === "keep_pool") {
        const set = confirmedByGuid.get(v.guid) ?? new Set<number>();
        set.add(v.part);
        confirmedByGuid.set(v.guid, set);
        continue;
      }
      // fix_to / confirm / other — меняем спикера; reject / unsure — оставляем как есть.
      if (v.verdict === "reject" || v.verdict === "unsure") continue;
      if (!v.speaker) continue;
      const map = overridesByGuid.get(v.guid) ?? {};
      map[v.part] = v.speaker;
      overridesByGuid.set(v.guid, map);
    }
    console.log(
      `вердиктов: замен спикера ${overridesByGuid.size} фраз · подтверждённой массовки ${confirmedByGuid.size} фраз`,
    );
  }

  // LEGACY: решения теперь в шаблоне (`catalog_pot`), вид языка — `catalog_view`.
  // По умолчанию пишем в tmp, чтобы случайный запуск не затёр рабочие файлы.
  const outArg = arg(argv, "--out", `tmp/catalog_sheet_legacy/${lang}`)!;
  const outRoot = isAbsolute(outArg) ? outArg : join(ROOT, outArg);

  const byBucket = new Map<string, Part[]>();
  for (const line of readFileSync(join(ROOT, partsPath), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const part = JSON.parse(line) as Part;
    if (part.lang !== lang) continue;
    if (onlyCast && part.character !== onlyCast) continue;
    const list = byBucket.get(part.character) ?? [];
    list.push(part);
    byBucket.set(part.character, list);
  }

  mkdirSync(outRoot, { recursive: true });
  if (tsv) console.log("guid\tpart\tspeaker\tcast\tvoicing\ttext");
  let totalPhrases = 0;
  let keptEdits = 0;

  for (const [bucket, parts] of byBucket) {
    const contract = CONTRACTS[bucket as keyof typeof CONTRACTS];
    const design = contract ? designFromProfile(contract) : undefined;
    const ref = contract?.refs?.[lang as "ru"];
    const pool = contract?.poolRefs ?? [];

    const byGuid = new Map<string, Part[]>();
    for (const part of parts) {
      const list = byGuid.get(part.guid) ?? [];
      list.push(part);
      byGuid.set(part.guid, list);
    }

    const kept = await readKeptMts(join(outRoot, `${bucket}.mts`));
    if (kept.size === 0) {
      for (const [guid, value] of readKeptYaml(join(outRoot, `${bucket}.yaml`))) kept.set(guid, value);
    }

    const expected = Math.min(limit || byGuid.size, byGuid.size);
    totalPhrases += expected;
    const js = (value: string): string => JSON.stringify(value);

    // ── .mts: ОПОРНЫЙ формат ────────────────────────────────────────────────
    // Храним ТОЛЬКО решения и вид для чтения. Голос (роль, реф, параметры) не
    // дублируем — он в контракте; в шапке печатаем комментариями, чтобы при
    // чтении было видно, каким голосом фраза будет озвучена.
    if (format === "mts" && !tsv) {
      const spec = (target: string): string => {
        const rel = relative(outRoot, target).replace(/\\/g, "/");
        return rel.startsWith(".") ? rel : `./${rel}`;
      };
      const js = (value: string): string => JSON.stringify(value);
      const out: string[] = [];
      out.push(`import type { CatalogSheet } from ${JSON.stringify(spec(join(ROOT, "schema", "catalog.types.mts")))};`);
      out.push(``);
      out.push(`/**`);
      out.push(` * Каталог озвучки: ${bucket} · ${lang}`);
      out.push(` *`);
      out.push(` * Правим только решения: voicing, note, speakerOverride, emotion.`);
      out.push(` * Текст, спикер и tts — вид из корпуса, перезапишутся при сборке.`);
      out.push(` * Голос берётся из контракта каста, здесь не хранится (DRY).`);
      out.push(` *`);
      out.push(` * Сгенерировано: node tools/catalog_sheet.mts --lang ${lang} --format mts`);
      if (contract?.name) out.push(` * Имя:      ${contract.name}`);
      if (contract?.gender) out.push(` * Пол:      ${contract.gender}`);
      if (contract?.engine) out.push(` * Движок:   ${contract.engine}`);
      if (design) out.push(` * Параметры: cfg ${design.params.cfg}, шагов ${design.params.steps}`);
      if (contract?.denoise === true) out.push(` * Denoise:  да (чистка референса)`);
      if (ref) out.push(` * Реф:      ${ref.path} (${ref.seconds} с)`);
      for (const voice of pool) out.push(` * Пул:      ${voice.id} — ${voice.path}`);
      if (design) out.push(` * Роль:     ${design.en}`);
      out.push(` */`);
      out.push(`export const ${bucket}: CatalogSheet = {`);
      out.push(`  cast: ${js(bucket)},`);
      out.push(`  language: ${js(lang)},`);
      out.push(`  phrases: [`);

      let emitted = 0;
      for (const [guid, list] of byGuid) {
        if (limit && emitted >= limit) break;
        emitted += 1;
        list.sort((a, b) => a.index - b.index);
        let keep = kept.get(guid);
      const applied = overridesByGuid.get(guid);
      if (applied) {
        keep ??= {};
        keep.overrides = { ...(keep.overrides ?? {}), ...applied };
      }
      const confirmed = confirmedByGuid.get(guid);
      if (confirmed) {
        keep ??= {};
        keep.confirmed = [...new Set([...(keep.confirmed ?? []), ...confirmed])];
      }
        if (keep && (keep.voicing === "off" || keep.note || keep.overrides || keep.emotions)) keptEdits += 1;
        const partsCode = list.map((part, i) => {
          const fields = [`speaker: ${js(part.speaker)}`, `text: ${js(part.text)}`];
          if (part.tts) fields.push(`tts: ${js(part.tts)}`);
          if (keep?.overrides?.[i]) fields.push(`speakerOverride: ${js(keep.overrides[i]!)}`);
          // Решение пишем всегда: значение или явный null (видно, что не забыли).
          const decided = keep?.emotions?.[i];
          fields.push(`emotion: ${decided ? js(decided) : "null"}`);
          if (part.review_speaker && !keep?.confirmed?.includes(i)) {
            fields.push(`reviewSpeaker: ${js(part.review_speaker)}`);
          }
          if (keep?.confirmed?.includes(i)) fields.push(`speakerConfirmed: true`);
          return `{ ${fields.join(", ")} }`;
        });
        const meta = [`guid: ${js(guid)}`, `voicing: ${js(keep?.voicing ?? "on")}`];
        if (keep?.note) meta.push(`note: ${js(keep.note)}`);
        out.push(`    { ${meta.join(", ")}, parts: [${partsCode.join(", ")}] },`);
      }
      out.push(`  ],`);
      out.push(`};`);
      out.push(``);

      const formatted = await prettierFormat(out.join("\n"), { parser: "typescript", printWidth: 120 });
      writeFileSync(join(outRoot, `${bucket}.mts`), formatted, "utf8");
      console.log(`${bucket.padEnd(26)} фраз ${String(emitted).padStart(5)} → data/catalog/${lang}/${bucket}.mts`);
      continue;
    }

    // ── .yaml (просмотр/дифф), те же данные ─────────────────────────────────
    // Контрактных полей здесь тоже нет — только решения и вид для чтения.
    const lines: string[] = [];
    lines.push(`# КАТАЛОГ ОЗВУЧКИ: ${bucket} · язык ${lang}`);
    lines.push(`#`);
    lines.push(`# Это рабочий каталог, а не демо: читаем и правим здесь.`);
    lines.push(`# Переживают перегенерацию только:`);
    lines.push(`#   voicing: on|off          — озвучивать фразу или нет`);
    lines.push(`#   note: "…"                — комментарий`);
    lines.push(`#   speaker_override: Имя    — в части: озвучить другим голосом`);
    lines.push(`# Остальное (текст, каст, промпт, реф) перезапишется из корпуса и контракта.`);
    lines.push(`#`);
    lines.push(`# Сгенерировано: node tools/catalog_sheet.mts --lang ${lang}`);
    lines.push(`cast: ${bucket}`);
    lines.push(`language: ${lang}`);
    lines.push(`phrases:`);

    let count = 0;
    for (const [guid, list] of byGuid) {
      if (limit && count >= limit) break;
      count += 1;
      list.sort((a, b) => a.index - b.index);
      let keep = kept.get(guid);
      const applied = overridesByGuid.get(guid);
      if (applied) {
        keep ??= {};
        keep.overrides = { ...(keep.overrides ?? {}), ...applied };
      }
      const confirmed = confirmedByGuid.get(guid);
      if (confirmed) {
        keep ??= {};
        keep.confirmed = [...new Set([...(keep.confirmed ?? []), ...confirmed])];
      }
      if (keep && (keep.voicing === "off" || keep.note || keep.overrides)) keptEdits += 1;
      if (tsv) {
        list.forEach((part, i) => {
          console.log(
            [guid, i + 1, part.speaker, part.cast ?? "", keep?.voicing ?? "on", part.text.replace(/\t/g, " ")].join("\t"),
          );
        });
        continue;
      }
      lines.push(`  - guid: ${guid}`, `    voicing: ${keep?.voicing ?? "on"}`);
      if (list.some((p) => p.mismatch)) lines.push(`    review: "разметка не сошлась с корпусом"`);
      if (keep?.note) lines.push(`    note: ${q(keep.note)}`);
      lines.push(`    parts:`);
      list.forEach((part, i) => {
        const override = keep?.overrides?.[i] ? `, speaker_override: ${q(keep.overrides[i]!)}` : "";
        const emotion = keep?.emotions?.[i] ? `, emotion: ${q(keep.emotions[i]!)}` : "";
        const tts = part.tts ? `, tts: ${q(part.tts)}` : "";
        lines.push(
          `      - {speaker: ${q(part.speaker)}${override}, text: ${q(part.text)}${tts}${emotion}}`,
        );
      });
    }

    if (!tsv) {
      const text = `${lines.join("\n")}\n`;
      writeFileSync(join(outRoot, `${bucket}.yaml`), text, "utf8");
      // Самопроверка: файл обязан читаться и держать структуру.
      interface SheetDoc {
        phrases?: { guid?: string; parts?: unknown[] }[];
      }
      let parsed: SheetDoc | null = null;
      try {
        parsed = parseYaml(text) as SheetDoc;
      } catch (error) {
        throw new Error(`каталог ${bucket}: YAML не парсится — ${(error as Error).message}`);
      }
      const phrases = parsed?.phrases ?? [];
      const broken = phrases.filter((p) => !p?.guid || !Array.isArray(p.parts) || p.parts.length === 0);
      if (phrases.length !== Math.min(count, byGuid.size) || broken.length > 0) {
        throw new Error(`каталог ${bucket}: фраз ${phrases.length}, битых ${broken.length}`);
      }
      console.log(`${bucket.padEnd(26)} фраз ${String(count).padStart(5)} → data/catalog/${lang}/${bucket}.yaml`);
    }
  }

  console.log(`\nязык ${lang}: кастов ${byBucket.size}, фраз ${totalPhrases}, сохранено правок ${keptEdits}`);
  return 0;
}

process.exitCode = await main();
