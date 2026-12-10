/**
 * Эталонные кейсы нормализации — общие для трёх реализаций.
 *
 * Одно правило живёт в трёх местах: Rust (пайплайн), TS (упаковка/ревью) и C#
 * (мод в игре). Держать их согласованными «на глаз» нельзя — расхождение значит
 * «игра не нашла файл». Поэтому правила проверяются одними и теми же кейсами из
 * `data/fixtures/normalize.json`: Rust — в `cargo test`, TS — здесь.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { normalizeText } from "./text_normalize.mts";

interface Fixture {
  readonly note: string;
  readonly in: string;
  readonly out: string;
}

const FIXTURES = JSON.parse(
  readFileSync(join(import.meta.dirname ?? ".", "..", "data", "fixtures", "normalize.json"), "utf8"),
) as { cases: Fixture[] };

test("нормализация текста совпадает с эталонными кейсами", () => {
  for (const fixture of FIXTURES.cases) {
    assert.equal(normalizeText(fixture.in), fixture.out, `${fixture.note}: ${JSON.stringify(fixture.in)}`);
  }
});
