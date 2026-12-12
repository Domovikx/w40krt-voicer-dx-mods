/**
 * Инварианты данных пайплайна: ловим «тихие» потери при преобразованиях.
 *
 * Преобразование идёт цепочкой: ruRU.json → corpus.jsonl → parts.ru.jsonl →
 * задания → WAV → Opus. На каждом шаге можно молча потерять слово, часть или
 * спикера. Тесты ниже проверяют именно это, а не «код работает».
 *
 * Файлы-артефакты лежат в tmp/build и в git не идут: если их нет (чистый клон),
 * тесты пропускаются.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { SPEAKER_VOICE } from "../data/casts/casts.mts";
import { LANGUAGES } from "../data/languages.mts";
import { isUsableKey, normalizeText, stripRuntimePrefix } from "./text_normalize.mts";
import { CONTRACTS } from "../data/casts/contracts.mts";

const ROOT = join(import.meta.dirname ?? ".", "..");
const PARTS = join(ROOT, "tmp", "build", "parts.ru.jsonl");
const HAS_PARTS = existsSync(PARTS);

/** Локаль игры: внешний путь, поэтому тест пропускается, если её нет. */
const LOCALE =
  process.env.W40K_LOCALE ??
  "C:/Program Files (x86)/Steam/steamapps/common/Warhammer 40,000 Rogue Trader/WH40KRT_Data/StreamingAssets/Localization";
const LOCALE_FILE = join(LOCALE, "ruRU.json");
const HAS_LOCALE = existsSync(LOCALE_FILE);

interface Part {
  guid: string;
  character: string;
  lang: string;
  index: number;
  speaker: string;
  cast: string | null;
  text: string;
  tts?: string;
  review_speaker?: string;
  /** Текст всей фразы одной строкой (только на части 0). */
  phrase_text?: string;
  /** В тексте подстановка имени игрока — по тексту фразу не поймать. */
  dynamic?: boolean;
  /** Есть ли нативная озвучка НА ЭТОМ языке (флаг считает Rust). */
  native_audio?: boolean;
}

function loadParts(): Part[] {
  return readFileSync(PARTS, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Part);
}

/** Слова текста: последовательности букв и цифр (пунктуация и кавычки — не слова). */
function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 0);
}

test("каждый спикер из parts есть в карте кастов", { skip: !HAS_PARTS }, () => {
  const unknown = new Set<string>();
  for (const part of loadParts()) {
    if (!Object.hasOwn(SPEAKER_VOICE, part.speaker)) unknown.add(part.speaker);
  }
  assert.deepEqual([...unknown], [], `спикеры без каста: ${[...unknown].join(", ")}`);
});

test("у каждой части каст совпадает с картой (или помечен на ревью)", { skip: !HAS_PARTS }, () => {
  const mismatched: string[] = [];
  for (const part of loadParts()) {
    const expected = SPEAKER_VOICE[part.speaker as keyof typeof SPEAKER_VOICE] ?? null;
    if (part.cast !== expected) mismatched.push(`${part.guid}#${part.index}: ${part.cast} ≠ ${expected}`);
  }
  assert.deepEqual(mismatched.slice(0, 5), [], `каст части разошёлся с картой: ${mismatched.length} случаев`);
});

test("tts-текст не теряет слова: меняются только кавычки, тире и пробелы", { skip: !HAS_PARTS }, () => {
  const losses: string[] = [];
  let checked = 0;
  for (const part of loadParts()) {
    if (!part.tts) continue;
    checked += 1;
    const before = words(part.text);
    const after = words(part.tts);
    if (before.length !== after.length) {
      losses.push(`${part.guid}#${part.index}: было ${before.length} слов, стало ${after.length}`);
      continue;
    }
    for (let i = 0; i < before.length; i += 1) {
      if (before[i] !== after[i]) {
        losses.push(`${part.guid}#${part.index}: слово «${before[i]}» → «${after[i]}»`);
        break;
      }
    }
  }
  assert.ok(checked > 0, "не нашлось частей с tts-текстом");
  assert.deepEqual(losses.slice(0, 5), [], `потеря слов при TTS-чистке: ${losses.length} из ${checked}`);
});

test("части идут без дыр: индексы 0..n-1 у каждой фразы", { skip: !HAS_PARTS }, () => {
  const byGuid = new Map<string, number[]>();
  for (const part of loadParts()) {
    const list = byGuid.get(part.guid) ?? [];
    list.push(part.index);
    byGuid.set(part.guid, list);
  }
  const broken: string[] = [];
  for (const [guid, indexes] of byGuid) {
    const sorted = [...indexes].sort((a, b) => a - b);
    const ok = sorted.every((value, i) => value === i);
    if (!ok) broken.push(`${guid}: ${sorted.join(",")}`);
  }
  assert.deepEqual(broken.slice(0, 5), [], `индексы частей с дырами: ${broken.length}`);
});

test("каст части существует в контрактах (иначе задание не собрать)", { skip: !HAS_PARTS }, () => {
  const missing = new Set<string>();
  for (const part of loadParts()) {
    if (part.cast && !Object.hasOwn(CONTRACTS, part.cast)) missing.add(part.cast);
  }
  assert.deepEqual([...missing], [], `касты без контракта: ${[...missing].join(", ")}`);
});

/**
 * Главный инвариант пайплайна: текст не теряет слов при разборе.
 *
 * Ловит класс дефекта, найденный 2026-12-09: `{mf|Его|Ее}` — это ПРОИЗНОСИМЫЕ слова
 * внутри разметки, а разбор вырезал группу целиком и получалось «Светлость … наследни».
 * Сравниваем последовательность слов «эталон локали → наши части», а не символы:
 * пунктуация и кавычки меняются законно, слова — нет.
 */
test("слова не теряются: части воспроизводят текст локали", { skip: !HAS_PARTS || !HAS_LOCALE }, () => {
  const locale = JSON.parse(readFileSync(LOCALE_FILE, "utf8")) as { strings: Record<string, { Text?: string }> };
  const byGuid = new Map<string, Part[]>();
  for (const part of loadParts()) {
    const list = byGuid.get(part.guid) ?? [];
    list.push(part);
    byGuid.set(part.guid, list);
  }

  const broken: string[] = [];
  for (const [guid, parts] of byGuid) {
    const raw = locale.strings[guid]?.Text;
    if (!raw) continue;
    const expected = words(normalizeText(raw));
    // Части уже очищены — берём их слова как есть. Повторная нормализация здесь
    // вредна: у частей сняты внешние кавычки, и префикс-правило (лимит 60 символов)
    // срабатывает иначе, чем на целой строке.
    const actual = words([...parts].sort((a, b) => a.index - b.index).map((p) => p.text).join(" "));
    // Ключ может быть короче частей: мод снимает префикс спикера, и у фраз вида
    // «Абеляр бурчит: "…"» в ключе остаётся только реплика. Но каждое слово ключа
    // обязано найтись в частях в том же порядке — иначе разбор потерял текст.
    let cursor = 0;
    for (const word of expected) {
      while (cursor < actual.length && actual[cursor] !== word) cursor += 1;
      if (cursor >= actual.length) {
        broken.push(`${guid}: слово «${word}» не найдено в частях`);
        break;
      }
      cursor += 1;
    }
  }
  assert.deepEqual(broken.slice(0, 5), [], `потеря слов при разборе: ${broken.length} фраз`);
});

/**
 * Ключ целой фразы — из ЦЕЛОЙ строки локали, а не склейкой очищенных частей.
 *
 * Ловит класс дефекта из аудита 2026-12-09: `clean` снимает внешние кавычки с
 * КАЖДОЙ части, а игра показывает строку целиком, поэтому при склейке части
 * терялись внутренние кавычки и ключ не совпадал (~30 % фраз).
 */
test("ключ целой фразы = нормализация целой строки локали", { skip: !HAS_PARTS || !HAS_LOCALE }, () => {
  const locale = JSON.parse(readFileSync(LOCALE_FILE, "utf8")) as { strings: Record<string, { Text?: string }> };
  const byGuid = new Map<string, Part[]>();
  for (const part of loadParts()) {
    const list = byGuid.get(part.guid) ?? [];
    list.push(part);
    byGuid.set(part.guid, list);
  }

  const missing: string[] = [];
  const mismatched: string[] = [];
  for (const [guid, parts] of byGuid) {
    const raw = locale.strings[guid]?.Text;
    if (!raw) continue;
    const phraseText = parts.find((p) => p.phrase_text)?.phrase_text;
    if (!phraseText) {
      missing.push(guid);
      continue;
    }
    // Наш ключ обязан совпадать с нормализацией ЦЕЛОЙ строки.
    if (normalizeText(phraseText) !== normalizeText(raw)) mismatched.push(guid);
  }
  assert.deepEqual(missing.slice(0, 5), [], `фраз без phrase_text: ${missing.length}`);
  // Известный остаток: фразы из нескольких сегментов («… "реплика" Имя: "реплика"»),
  // где префикс-правило мода попадает на внутренний сегмент, а наш ключ — на первый.
  // Их единицы; регресс (склейка частей) дал бы тысячи, поэтому порог, а не список.
  assert.ok(
    mismatched.length <= 10,
    `ключ расходится с целой строкой: ${mismatched.length} (порог 10) — ${mismatched.slice(0, 5).join(", ")}`,
  );
});

/**
 * Префикс спикера снимается только в формате «Имя: "реплика"».
 *
 * Фикстуры — реальные строки из лога мода (`trigger_debug.log`): широкое правило
 * `^[^:]+:` резало голову любой фразе с двоеточием (аудит 2026-12-09: 1 367 фраз).
 */
test("префикс спикера: снимается только «Имя: \"реплика\"»", () => {
  const cases: [string, string, string][] = [
    ["Кунрад Войгтвир: \"Одна из трофейных фон Валанциус\".", "\"Одна из трофейных фон Валанциус\".", "барк с префиксом"],
    ["Слуга: \"Это еще что такое?\"", "\"Это еще что такое?\"", "короткое имя"],
    [
      "Некоторые люди имеют предрасположенность к приступам: потеря сознания, потеря ориентации.",
      "Некоторые люди имеют предрасположенность к приступам: потеря сознания, потеря ориентации.",
      "наррация с двоеточием — не трогаем",
    ],
    ["Доступно: (null)", "Доступно: (null)", "интерфейс — не трогаем"],
  ];
  for (const [input, expected, note] of cases) {
    assert.equal(stripRuntimePrefix(input), expected, note);
  }
});

/** Ключи-мусор: пунктуация без букв совпала бы с любой точкой на экране. */
test("ключ поиска отбрасывает пунктуацию без букв", () => {
  for (const bad of [".", "?", "\"\".", "—", "!..", "Я..."]) assert.equal(isUsableKey(bad), false, `должен отбраковаться: ${bad}`);
  for (const good of ["Нет.", "Да, господин.", "Лорд-капитан."]) assert.equal(isUsableKey(good), true, `должен остаться: ${good}`);
});

/**
 * Нативная озвучка помечается только у языка, у которого есть дубляж.
 *
 * Ловит класс ошибки, которую поймали 2026-12-10: событие в `Sound.json` есть
 * (значит звук есть), но звук английский — и `nativeAudio: true` в русском
 * каталоге был бы враньём: синтез для ru такой флаг не отменяет.
 */
test("нативная озвучка — только у языков с дубляжом", { skip: !HAS_PARTS }, () => {
  const problems: string[] = [];
  for (const lang of Object.keys(LANGUAGES) as (keyof typeof LANGUAGES)[]) {
    const file = join(ROOT, "tmp", "build", `parts.${lang}.jsonl`);
    if (!existsSync(file)) continue;
    const dubbed = LANGUAGES[lang].hasOfficialDub;
    let marked = 0;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const part = JSON.parse(line) as Part;
      if (part.lang !== lang) continue;
      if (part.native_audio) marked += 1;
    }
    if (!dubbed && marked > 0) {
      problems.push(`${lang}: ${marked} частей с native_audio, а дубляжа у языка нет`);
    }
    if (dubbed && marked === 0) {
      problems.push(`${lang}: дубляж есть, но ни одна часть не помечена`);
    }
  }
  assert.deepEqual(problems, [], "нативная озвучка разошлась с data/languages.mts");
});

/**
 * Пак: mappings ведут на существующие файлы, ключи не дублируются и не мусорные.
 *
 * Ловит класс ошибок, найденный 2026-12-12: `w` был путём от корня пака, а мод
 * склеивает его с папкой языка (`Localization/<lang>/`) — файл «не находился».
 * Проверяем ровно контракт: `w` — путь ОТНОСИТЕЛЬНО папки языка.
 */
test("пак: mappings указывают на существующие файлы, ключи уникальны", () => {
  const packDir = join(ROOT, "pack", "ru");
  const mapsDir = join(packDir, "Localization", "ru", "mappings");
  const hasPack = existsSync(mapsDir);
  if (!hasPack) return; // пак не собран — тест пропускается

  const problems: string[] = [];
  let entries = 0;
  let crossShard = 0;
  // Дубли ВНУТРИ шарда — баг (мод возьмёт случайный из двух). Дубли МЕЖДУ шардами
  // допустимы: одинаковый текст у двух фраз — мод возьмёт файл по алфавиту, текст
  // тот же, звучание подходит. Их считаем отдельно.
  const globalKeys = new Set<string>();

  for (const name of readdirSync(mapsDir).filter((f) => f.endsWith(".json"))) {
    const seen = new Set<string>();
    const doc = JSON.parse(readFileSync(join(mapsDir, name), "utf8")) as { entries?: { t?: string; w?: string }[] };
    for (const entry of doc.entries ?? []) {
      entries += 1;
      const text = entry.t ?? "";
      const wav = entry.w ?? "";
      if (!text || !wav) { problems.push(`${name}: пустая запись`); continue; }
      if (seen.has(text)) problems.push(`${name}: дубль ключа «${text.slice(0, 40)}»`);
      seen.add(text);
      if (globalKeys.has(text)) crossShard += 1;
      globalKeys.add(text);
      if (!isUsableKey(text)) problems.push(`${name}: мусорный ключ «${text}»`);
      // w — относительно папки языка, а не от корня пака/мода.
      if (wav.startsWith("Localization/") || wav.startsWith("Localization\\")) {
        problems.push(`${name}: w начинается с Localization/ — мод не найдёт файл`);
      }
      if (!existsSync(join(mapsDir, "..", wav))) problems.push(`${name}: нет файла ${wav}`);
    }
  }

  assert.ok(entries > 0, "mappings пусты");
  if (crossShard > 0) console.log(`  (ключей, повторяющихся между шардами: ${crossShard} — допустимо)`);
  assert.deepEqual(problems.slice(0, 5), [], `проблемы пака: ${problems.length} из ${entries}`);
});
