/**
 * Стражи реестра языков.
 *
 * Порядок языков влияет на очерёдность озвучки, лендинг и инсталлятор —
 * поэтому проверяем не только «ключи на месте», но и корректность самих
 * приоритетов: это должна быть перестановка 1..N без дыр и повторов.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { LANGUAGES, UI_ORDER, VOICE_ORDER, languageByGameFile } from "./languages.mts";
import { GAME_LANG_TO_VOICE, VOICE_LANG_TO_GAME } from "../schema/common.types.mts";

const all = Object.values(LANGUAGES);

test("языков ровно 8 — как локалей в игре", () => {
  assert.equal(all.length, 8);
});

test("voicePriority — перестановка 1..8 без дыр и повторов", () => {
  const sorted = all.map((l) => l.voicePriority).sort((a, b) => a - b);
  assert.deepEqual(sorted, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("uiPriority — перестановка 1..8 без дыр и повторов", () => {
  const sorted = all.map((l) => l.uiPriority).sort((a, b) => a - b);
  assert.deepEqual(sorted, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("VOICE_ORDER и UI_ORDER согласованы с приоритетами", () => {
  assert.deepEqual(VOICE_ORDER, [...all].sort((a, b) => a.voicePriority - b.voicePriority).map((l) => l.code));
  assert.deepEqual(UI_ORDER, [...all].sort((a, b) => a.uiPriority - b.uiPriority).map((l) => l.code));
});

test("первый в озвучке — русский (он уже сделан на 77 %)", () => {
  assert.equal(VOICE_ORDER[0], "ru");
});

test("английский — последний в озвучке (у него есть официальный дубль)", () => {
  assert.equal(VOICE_ORDER.at(-1), "en");
  assert.equal(LANGUAGES.en.hasOfficialDub, true);
  assert.equal(all.filter((l) => l.hasOfficialDub).length, 1, "официальный дубль должен быть только у en");
});

test("первый в интерфейсе — английский (39 % Steam)", () => {
  assert.equal(UI_ORDER[0], "en");
});

test("файл игры и код языка согласованы в обе стороны", () => {
  for (const lang of all) {
    assert.equal(GAME_LANG_TO_VOICE[lang.game as keyof typeof GAME_LANG_TO_VOICE], lang.code);
    assert.equal(VOICE_LANG_TO_GAME[lang.code], lang.game);
    assert.equal(languageByGameFile(lang.game)?.code, lang.code);
  }
});

test("доли Steam положительные и английский — самый крупный", () => {
  for (const lang of all) assert.ok(lang.steamShare > 0, `${lang.code}: доля должна быть > 0`);
  const max = [...all].sort((a, b) => b.steamShare - a.steamShare)[0];
  assert.equal(max?.code, "en");
});
