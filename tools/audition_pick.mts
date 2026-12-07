/**
 * `audition_pick` — подбирает тестовые фразы для прослушивания голоса.
 *
 * Зачем: дизайн голоса проверяется на РЕАЛЬНЫХ репликах персонажа, а не на
 * «Привет, как дела». Берём 4 штуки с разными задачами:
 *   1) нейтральная — разборчивость и тембр;
 *   2) с вопросом — интонация;
 *   3) с восклицанием/эмоцией — диапазон;
 *   4) длинная — дыхание и темп.
 *
 * Отбрасываем мусор: разметку `//`, `[[…]]`, `{…}`, реплики без кириллицы,
 * слишком короткие/длинные, служебные строки.
 *
 * Запуск: node tools/audition_pick.mts > data/build/audition.json
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname ?? ".", "..");
const CORPUS = join(ROOT, "data", "build", "corpus.jsonl");
const OUT = join(ROOT, "data", "build", "audition.mts");

interface Row {
  guid: string;
  character: string;
  speaker: string;
  text: string;
}

const JUNK = /(\/\/|\[\[|\]\]|\{[a-z]|https?:|\d{4,})/i;
const CYR = /[а-яё]/gi;

function usable(text: string): boolean {
  const t = text.trim();
  if (t.length < 55 || t.length > 140) return false;
  if (JUNK.test(t)) return false;
  const letters = t.replace(/[^а-яёa-z]/gi, "").length;
  const cyr = (t.match(CYR) ?? []).length;
  if (letters < 40 || cyr / Math.max(1, letters) < 0.85) return false;
  // отсечь строки, где почти нет слов (перечисления, тире)
  const words = t.split(/\s+/).filter((w) => /[а-яё]{2,}/i.test(w)).length;
  return words >= 8;
}

function pick(rows: Row[]): string[] {
  // В файле персонажа лежат реплики и ДРУГИХ спикеров (диалог целиком).
  // Берём реплики владельца файла: самый частый не-narrator спикер.
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.speaker === "narrator") continue;
    counts.set(row.speaker, (counts.get(row.speaker) ?? 0) + 1);
  }
  const owner = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const own = owner ? rows.filter((r) => r.speaker === owner) : [];
  // У «Narrator» владелец файла — сам narrator: тогда берём его реплики.
  const narratorRows = rows.filter((r) => r.speaker === "narrator");
  const source = own.length >= 20 ? own : narratorRows.length >= 20 ? narratorRows : rows;
  const pool = source.map((r) => r.text.trim()).filter(usable);

  const question = pool.find((t) => t.includes("?"));
  const emotive = pool.find((t) => t.includes("!") && t !== question);
  const sortedByLen = [...pool].sort((a, b) => a.length - b.length);
  const neutral = sortedByLen[Math.floor(sortedByLen.length * 0.35)];
  const longest = sortedByLen[Math.floor(sortedByLen.length * 0.9)];

  const chosen: string[] = [];
  for (const candidate of [neutral, question, emotive, longest]) {
    if (candidate && !chosen.includes(candidate)) chosen.push(candidate);
  }
  // добить до 4, если чего-то не нашлось
  for (const t of sortedByLen) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(t)) chosen.push(t);
  }
  return chosen.slice(0, 4);
}

function main(): number {
  const byCharacter = new Map<string, Row[]>();
  for (const line of readFileSync(CORPUS, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as Row;
    const list = byCharacter.get(row.character) ?? [];
    list.push(row);
    byCharacter.set(row.character, list);
  }

  const result: Record<string, string[]> = {};
  for (const [character, rows] of [...byCharacter.entries()].sort()) {
    result[character] = pick(rows);
  }

  mkdirSync(join(ROOT, "data", "build"), { recursive: true });
  writeFileSync(
    OUT,
    `/**
 * Сгенерировано: node tools/audition_pick.mts. Руками не править.
 * Тестовые фразы для прослушивания голоса: нейтральная, вопрос, эмоция, длинная.
 */

export const AUDITION: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(result, null, 2)};
`,
    "utf8",
  );

  for (const [character, lines] of Object.entries(result)) {
    console.log(`${character.padEnd(24)} ${lines.length} фраз(ы)`);
  }
  console.log(`\n-> ${OUT}`);
  return 0;
}

process.exitCode = main();
