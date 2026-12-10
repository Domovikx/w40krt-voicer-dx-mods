/**
 * Тесты моста каталога: `data/catalog/<lang>/*.mts` → `tmp/build/catalog.<lang>.jsonl`.
 *
 * Зачем: мост — единственное место, через которое решения человека (`voicing`,
 * `speakerOverride`, `emotion`) попадают в синтез. Если он потеряет поле или
 * потащит в Rust текст, ошибка будет тихой: озвучка пройдёт, но не по решениям.
 *
 * Тесты работают на временном каталоге (не на настоящем `data/catalog`), чтобы не
 * зависеть от его объёма.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname ?? ".", "..");

/** Временный каталог: один каст, три фразы — по решению на каждое поле. */
function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "catalog-bridge-"));
  mkdirSync(join(dir, "data", "catalog", "ru"), { recursive: true });
  writeFileSync(
    join(dir, "data", "catalog", "ru", "Test_Cast.mts"),
    `export const test_cast = {
  cast: "Test_Cast",
  phrases: [
    {
      guid: "g-plain",
      voicing: "on",
      parts: [{ speaker: "Test Cast", text: "Просто реплика.", emotion: null }],
    },
    {
      guid: "g-decided",
      voicing: "on",
      note: "голос поправлен руками",
      parts: [
        { speaker: "Generic Male NPC", text: "Дозволь мне, элантах…", emotion: null, speakerOverride: "Yrliet Lanaeviss" },
        { speaker: "narrator", text: "Голос дрожит.", emotion: "voice trembling" },
      ],
    },
    {
      guid: "g-off",
      voicing: "off",
      note: "не озвучиваем",
      parts: [{ speaker: "Test Cast", text: "Вырезано.", emotion: null }],
    },
  ],
};
`,
  );
  return dir;
}

function emit(dir: string): Record<string, unknown>[] {
  const out = join(dir, "catalog.jsonl");
  execFileSync(
    process.execPath,
    [join(ROOT, "tools", "emit_catalog.mts"), "--lang", "ru", "--out", out, "--root", dir],
    { stdio: "pipe" },
  );
  return readFileSync(out, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

test("мост каталога: все фразы, только решения, без текста", () => {
  const dir = fixture();
  try {
    const rows = emit(dir);
    assert.equal(rows.length, 3, "в мост должны попасть все фразы каталога");

    const decided = rows.find((r) => r.guid === "g-decided")!;
    assert.equal(decided.voicing, "on");
    assert.equal(decided.note, "голос поправлен руками");
    assert.deepEqual(decided.parts, [
      { index: 0, speakerOverride: "Yrliet Lanaeviss" },
      { index: 1, emotion: "voice trembling" },
    ]);

    const off = rows.find((r) => r.guid === "g-off")!;
    assert.equal(off.voicing, "off", "voicing off обязан доехать до Rust");

    // Ни текста, ни tts в мосте: иначе каталог станет вторым источником текста.
    for (const row of rows) {
      const flat = JSON.stringify(row);
      assert.ok(!flat.includes("Дозволь мне"), `в мосте не должно быть текста: ${flat}`);
      assert.ok(!flat.includes("tts"), "tts — вид пайплайна, не решение");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("мост каталога: пустой каталог не падает и даёт пустой файл", () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-bridge-empty-"));
  try {
    mkdirSync(join(dir, "data", "catalog", "ru"), { recursive: true });
    const rows = emit(dir);
    assert.deepEqual(rows, []);
    assert.ok(existsSync(join(dir, "catalog.jsonl")), "файл должен быть создан даже пустым");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("мост каталога: решения берутся из ШАБЛОНА, а не из языкового вида", () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-bridge-template-"));
  try {
    mkdirSync(join(dir, "data", "catalog", "template"), { recursive: true });
    mkdirSync(join(dir, "data", "catalog", "ru"), { recursive: true });
    writeFileSync(
      join(dir, "data", "catalog", "template", "Test_Cast.mts"),
      `export const Test_Cast = {
  cast: "Test_Cast",
  phrases: [
    { guid: "g-1", voicing: "on", parts: [{ speaker: "Test Cast", emotion: "dry and wry", speakerOverride: "Yrliet Lanaeviss" }] },
    { guid: "g-2", voicing: "off", parts: [{ speaker: "Test Cast", emotion: null }] },
  ],
};
`,
    );
    // Языковой файл — вид: решений в нём нет (ни emotion, ни override).
    writeFileSync(
      join(dir, "data", "catalog", "ru", "Test_Cast.mts"),
      `export const Test_Cast = {
  cast: "Test_Cast",
  language: "ru",
  phrases: [{ guid: "g-1", parts: [{ speaker: "Yrliet Lanaeviss", text: "Реплика." }] }],
};
`,
    );

    const rows = emit(dir);
    const decided = rows.find((r) => r.guid === "g-1")!;
    assert.equal(decided.voicing, "on");
    assert.deepEqual(decided.parts, [{ index: 0, speakerOverride: "Yrliet Lanaeviss", emotion: "dry and wry" }]);
    assert.equal(rows.find((r) => r.guid === "g-2")!.voicing, "off", "voicing off обязан доехать");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
