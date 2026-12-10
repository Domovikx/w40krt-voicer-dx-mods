/**
 * Стражи каталога озвучки (`.mts` — опорный формат).
 *
 * Проверяем то, что реально нужно синтезу и ревью:
 *   • в каталоге нет дублей контракта (роль, реф, параметры) — DRY;
 *   • структура полная: фразы, части, у части speaker и text;
 *   • решения (voicing/note/speakerOverride/emotion) переживают перегенерацию;
 *   • `tts` — чистый текст для модели (без кавычек и тире-пауз);
 *   • число фраз совпадает с корпусом.
 */

import type { Speaker } from "../data/casts/speakers.mts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const ROOT = join(import.meta.dirname ?? ".", "..");
const PARTS = join(ROOT, "tmp", "build", "parts.ru.jsonl");
const HAS_PARTS = existsSync(PARTS);

interface Part {
  speaker?: string;
  text?: string;
  tts?: string;
  speakerOverride?: Speaker;
  emotion?: string;
}
interface Phrase {
  guid?: string;
  voicing?: string;
  note?: string;
  parts?: Part[];
}
interface Sheet {
  cast?: string;
  language?: string;
  phrases?: Phrase[];
}

let counter = 0;

function generate(outDir: string, extra: string[] = []): string {
  execFileSync(
    "node",
    ["tools/catalog_sheet.mts", "--lang", "ru", "--cast", "Kibellah", "--out", outDir, "--format", "mts", ...extra],
    { cwd: ROOT, stdio: "pipe" },
  );
  return join(outDir, "Kibellah.mts");
}

async function load(file: string): Promise<Sheet> {
  counter += 1;
  const mod = (await import(`${pathToFileURL(file).href}?v=${counter}`)) as Record<string, unknown>;
  return Object.values(mod)[0] as Sheet;
}

test("каталог .mts: только решения, без дублей контракта", { skip: !HAS_PARTS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    const sheet = await load(generate(dir, ["--limit", "5"]));
    // DRY: роль, реф, параметры, движок живут в контракте — в каталоге их быть не должно.
    assert.deepEqual(Object.keys(sheet).sort(), ["cast", "language", "phrases"]);
    assert.equal(sheet.cast, "Kibellah");
    assert.equal(sheet.phrases?.length, 5, "фраз должно быть 5 (--limit 5)");
    for (const phrase of sheet.phrases ?? []) {
      assert.match(phrase.guid ?? "", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      assert.ok(phrase.voicing === "on" || phrase.voicing === "off", "voicing — отдельное поле");
      assert.ok((phrase.parts?.length ?? 0) > 0, "у фразы есть части");
      for (const part of phrase.parts ?? []) {
        assert.ok(part.speaker, "у части есть speaker");
        assert.ok(part.text, "у части есть text");
        const unknown = Object.keys(part).filter(
          // emotionSuggested — вид (подсказка из наррации), а не решение; остальные — решения/вид.
          (k) =>
            ![
              "speaker",
              "text",
              "tts",
              "speakerOverride",
              "emotion",
              "reviewSpeaker",
              "speakerConfirmed",
              "en",
            ].includes(k),
        );
        assert.deepEqual(unknown, [], `у части лишние поля: ${unknown.join(", ")}`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("каталог .mts: решения (voicing/note/override/emotion) переживают перегенерацию", { skip: !HAS_PARTS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    const file = generate(dir, ["--limit", "5"]);
    const text = readFileSync(file, "utf8");
    const edited = text
      .replace('voicing: "on"', 'voicing: "off", note: "проверка"')
      .replace('speaker: "Kibellah"', 'speaker: "Kibellah", speakerOverride: "Narrator"')
      // эмоция пишется всегда (null) — правим значение, а не добавляем второе поле
      .replace("emotion: null", 'emotion: "quiet and level"');
    writeFileSync(file, edited, "utf8");

    generate(dir, ["--limit", "5"]); // перегенерация поверх правок
    const first = (await load(file)).phrases?.[0];

    assert.equal(first?.voicing, "off", "voicing: off сохранён");
    assert.equal(first?.note, "проверка", "note сохранён");
    assert.ok(first?.parts?.some((p) => p.speakerOverride === "Narrator"), "speakerOverride сохранён");
    assert.ok(first?.parts?.some((p) => p.emotion === "quiet and level"), "emotion сохранён");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("каталог .mts: tts — чистый текст для модели", { skip: !HAS_PARTS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    const sheet = await load(generate(dir));
    let checked = 0;
    for (const phrase of sheet.phrases ?? []) {
      for (const part of phrase.parts ?? []) {
        if (!part.tts) continue;
        checked += 1;
        assert.ok(!/["«»„“”]/.test(part.tts), `кавычки в tts: ${part.tts.slice(0, 60)}`);
        assert.ok(!part.tts.includes(" — "), `длинное тире в tts: ${part.tts.slice(0, 60)}`);
        assert.notEqual(part.tts, part.text, "tts не должен дублировать text");
      }
    }
    assert.ok(checked > 0, "ожидались части, где tts отличается от text");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("каталог .mts: число фраз совпадает с корпусом", { skip: !HAS_PARTS }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    const sheet = await load(generate(dir));
    const guids = new Set<string>();
    for (const line of readFileSync(PARTS, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const part = JSON.parse(line) as { guid: string; character: string; lang: string };
      if (part.character === "Kibellah" && part.lang === "ru") guids.add(part.guid);
    }
    assert.equal(sheet.phrases?.length, guids.size, "каждая фраза каста попала в каталог");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


