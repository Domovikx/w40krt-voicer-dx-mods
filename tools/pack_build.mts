/**
 * `pack_build` — собрать ГОТОВЫЙ пак: склеенные фразы → Opus + mappings + манифест.
 *
 * Главное правило (как в старом моде, проверено по его mappings):
 *   • ОДИН файл на ФРАЗУ (`<guid>.opus`), внутри — все части, озвученные РАЗНЫМИ
 *     кастами (Абеляр + нарратор) и склеенные;
 *   • в mappings на эту фразу идёт N+1 записей: текст каждой части и вся фраза
 *     целиком, все указывают на один и тот же файл;
 *   • тексты в mappings нормализованы (`tools/text_normalize.mts`) — мод сравнивает
 *     их с нормализованным текстом из игры, иначе не найдёт;
 *   • mappings шардируются по бакету (`mappings/<Cast>.json`): один файл на 35 тыс.
 *     записей — это мегабайты JSON на каждую загрузку.
 *
 * Запуск:
 *   node tools/pack_build.mts --parts tmp/build/parts.ru.jsonl \
 *        --audio tmp/phrases/ru/final --lang ru
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";

import { AUDIO } from "../data/audio.mts";
import { isUsableKey, normalizeText } from "./text_normalize.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");

interface Part {
  readonly guid: string;
  readonly character: string;
  readonly lang: string;
  readonly index: number;
  readonly speaker: string;
  readonly text: string;
  /** Текст всей фразы одной строкой (есть только на части 0). */
  readonly phrase_text?: string;
  /** В тексте подстановка имени игрока — по тексту такую фразу не поймать. */
  readonly dynamic?: boolean;
  readonly mismatch?: boolean;
}

interface Entry {
  t: string;
  w: string;
}

function arg(argv: readonly string[], name: string, fallback?: string): string | undefined {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : fallback;
}

function main(): number {
  const argv = process.argv.slice(2);
  const partsPath = arg(argv, "--parts");
  const audioDir = arg(argv, "--audio");
  const lang = arg(argv, "--lang", "ru")!;
  if (!partsPath || !audioDir) {
    console.error("использование: node tools/pack_build.mts --parts <parts.jsonl> --audio <dir с <guid>.wav> [--lang ru]");
    return 2;
  }

  const outRoot = join(ROOT, "pack", lang);

  // guid → части (порядок по index), бакет берём из первой части
  const byGuid = new Map<string, Part[]>();
  for (const line of readFileSync(partsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const part = JSON.parse(line) as Part;
    if (part.lang !== lang) continue;
    const list = byGuid.get(part.guid) ?? [];
    list.push(part);
    byGuid.set(part.guid, list);
  }

  const shards = new Map<string, Entry[]>();
  const incomplete: string[] = [];
  let encoded = 0;
  let bytes = 0;

  for (const [guid, parts] of byGuid) {
    parts.sort((a, b) => a.index - b.index);
    const bucket = parts[0]!.character;
    const src = join(ROOT, audioDir, `${guid}.wav`);
    if (!existsSync(src)) {
      incomplete.push(guid);
      continue;
    }

    // Раскладка ровно как у мода: <mod>/Localization/<lang>/<bucket>/<guid>.opus.
    // Раньше бакет лежал сразу под Localization/ — установщик копировал в
    // Localization/<lang>/ и получался лишний уровень.
    // Путь файла в паке (он же в манифесте).
    const rel = `Localization/${lang}/${bucket}/${guid}.opus`;
    // Путь для mappings — ОТНОСИТЕЛЬНО папки языка: мод склеивает
    // localizationDir + w, а localizationDir уже = <mod>/Localization/<lang>/.
    const wavKey = `${bucket}/${guid}.opus`;
    const dst = join(outRoot, rel);
    mkdirSync(dirname(dst), { recursive: true });

    // Атомарная запись: ffmpeg пишет .part, потом rename — битый файл в пак не попадёт.
    const tmp = `${dst}.part`;
    execFileSync(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-i", src,
        "-ac", String(AUDIO.channels),
        "-ar", String(AUDIO.opus.sampleRate),
        "-c:a", AUDIO.opus.codec,
        "-b:a", `${AUDIO.opus.bitrateKbps}k`,
        "-f", "opus",
        tmp,
      ],
      { stdio: "pipe" },
    );
    rmSync(dst, { force: true });
    renameSync(tmp, dst);
    encoded += 1;
    bytes += statSync(dst).size;

    // Записи: каждая часть + вся фраза, все на один файл (как в старом моде).
    const entries = shards.get(bucket) ?? [];
    const seen = new Set(entries.map((e) => e.t));
    // У фраз с подстановкой имени игрока ключи не эмитим вовсе: в игре там имя,
    // выбранное игроком, а у нас заглушка «Кэп»/«Пет» — совпасть не может.
    const dynamic = parts.some((p) => p.dynamic);
    const texts = dynamic ? [] : parts.map((p) => normalizeText(p.text, lang)).filter(isUsableKey);
    for (const t of texts) {
      if (seen.has(t)) continue;
      seen.add(t);
      entries.push({ t, w: wavKey });
    }

    // Ключ целой фразы — из ЦЕЛОЙ строки локали (`phrase_text`), а не склейкой
    // частей: `clean` снимает внешние кавычки с каждой части, а игра показывает
    // строку целиком, и мод снимает кавычки только если они обрамляют всю строку.
    // Склейка теряла кавычки внутри фразы → ключ не совпадал (аудит 2026-12-09).
    const wholeRaw = parts[0]?.phrase_text;
    const whole = wholeRaw
      ? normalizeText(wholeRaw, lang)
      : normalizeText(parts.map((p) => p.text).join(" "), lang);
    if (!dynamic && isUsableKey(whole) && !seen.has(whole)) entries.push({ t: whole, w: wavKey });
    shards.set(bucket, entries);
  }

  // mappings: шард на бакет, формат мода {"entries":[{"t","w"}]}
  const mapsDir = join(outRoot, "Localization", lang, "mappings");
  mkdirSync(mapsDir, { recursive: true });
  const hashes: Record<string, string> = {};
  let entriesTotal = 0;
  for (const [bucket, entries] of shards) {
    // Пустой шард не пишем: у бакета, где все фразы динамические (например
    // «Леди Теодора, {name}…»), ключей нет — файл с нулём записей только шумит
    // в манифесте и в паке.
    if (entries.length === 0) {
      // И старый файл убираем: иначе от прошлой сборки остаётся пустой шард.
      rmSync(join(mapsDir, `${bucket}.json`), { force: true });
      continue;
    }
    entries.sort((a, b) => a.w.localeCompare(b.w) || a.t.localeCompare(b.t));
    const file = join(mapsDir, `${bucket}.json`);
    writeFileSync(file, `${JSON.stringify({ version: 1, entries }, null, 1)}\n`, "utf8");
    hashes[`Localization/${lang}/mappings/${bucket}.json`] = `sha256:${createHash("sha256").update(readFileSync(file)).digest("hex")}`;
    entriesTotal += entries.length;
  }

  // Чистим хвосты прошлой сборки, включая СТАРУЮ раскладку (бакеты лежали прямо
  // под Localization/, а mappings — в корне пака). Иначе после смены раскладки
  // в паке остаются две копии аудио.
  const locRoot = join(outRoot, "Localization");
  if (existsSync(locRoot)) {
    for (const entry of readdirSync(locRoot)) {
      if (entry !== lang) rmSync(join(locRoot, entry), { recursive: true, force: true });
    }
  }
  rmSync(join(outRoot, "mappings"), { recursive: true, force: true });

  // Чистим хвосты прошлой сборки: аудио без фразы и mappings без бакета.
  let removed = 0;
  const keepAudio = new Set([...byGuid.keys()].filter((g) => existsSync(join(ROOT, audioDir, `${g}.wav`))));
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (name.endsWith(".opus") && !keepAudio.has(basename(name, ".opus"))) {
        rmSync(path, { force: true });
        removed += 1;
      }
    }
  };
  walk(join(outRoot, "Localization"));
  for (const name of existsSync(mapsDir) ? readdirSync(mapsDir) : []) {
    if (!name.endsWith(".json")) continue;
    if (!shards.has(basename(name, ".json"))) {
      rmSync(join(mapsDir, name), { force: true });
      removed += 1;
    }
  }

  const manifest = {
    pack: `w40krt-voice-${lang}`,
    version: "0.1.0",
    lang,
    built: new Date().toISOString(),
    engine: "voxcpm2",
    phrases: keepAudio.size,
    mappingEntries: entriesTotal,
    bytes,
    audio: `Localization/${lang}/`,
    mappings: `Localization/${lang}/mappings/`,
    incomplete: incomplete.length,
    hashes,
  };
  writeFileSync(join(outRoot, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`, "utf8");
  writeFileSync(
    join(outRoot, "INSTALL.md"),
    `# Установка пака ${lang}\n\n` +
      `1. Скопировать папку \`pack/${lang}/Localization/${lang}\` в папку мода так, чтобы вышло\n` +
      `   \`<мод>/Localization/${lang}/\` (внутри — \`<Cast>/*.opus\` и \`mappings/*.json\`).\n` +
      `2. В настройках мода в UMM выбрать язык \`${lang}\`.\n\n` +
      `Фраз: ${keepAudio.size}, записей в mappings: ${entriesTotal}, ` +
      `размер: ${(bytes / 1024 / 1024).toFixed(1)} МБ.\n` +
      `Одна фраза = один файл; внутри — все её части разными голосами.\n`,
    "utf8",
  );

  console.log(`пак ${lang}: ${relative(ROOT, outRoot)}`);
  console.log(`  фраз (файлов): ${encoded} · ${(bytes / 1024 / 1024).toFixed(2)} МБ`);
  const shardFiles = [...shards.values()].filter((entries) => entries.length > 0).length;
  console.log(`  записей mappings: ${entriesTotal} в ${shardFiles} файлах`);
  if (removed > 0) console.log(`  удалено лишних: ${removed}`);
  if (incomplete.length > 0) console.log(`  неполных фраз (нет аудио): ${incomplete.length}`);
  return encoded === 0 ? 1 : 0;
}

process.exitCode = main();
