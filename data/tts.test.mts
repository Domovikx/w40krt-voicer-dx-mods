/**
 * Стражи TTS-контракта (`data/tts.mts` — источник истины).
 *
 * Проверяем ровно то, что может разъехаться с официальной документацией модели:
 *   • описание голоса каждого озвучиваемого каста проходит валидацию контракта;
 *   • payload собирается в формате `(описание)текст` — как в README VoxCPM2;
 *   • эмоция дополняет описание, а не заменяет его;
 *   • валидатор реально ловит цифры, скобки, кириллицу, длину, запрещённые слова.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { CONTRACTS } from "./casts/contracts.mts";
import { designFromProfile } from "./casts/design.mts";
import {
  DESCRIPTION_LIMIT,
  TTS_ENGINE,
  composeTtsPayload,
  descriptionWithEmotion,
  validateDescription,
} from "./tts.mts";

test("описание каждого озвучиваемого каста соответствует TTS-контракту", () => {
  let checked = 0;
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const voiced = Object.keys(contract.refs ?? {}).length > 0 || (contract.poolRefs ?? []).length > 0;
    if (!voiced) continue;
    checked += 1;
    const problems = validateDescription(designFromProfile(contract).en);
    assert.deepEqual(problems, [], `${id}: описание нарушает контракт — ${problems.join("; ")}`);
  }
  assert.ok(checked >= 20, `проверено кастов: ${checked}`);
});

test("payload собирается как (описание)текст", () => {
  const payload = composeTtsPayload({ description: "a man, dry voice", text: "Привет." });
  assert.ok(payload.startsWith("(a man, dry voice)"), payload);
  assert.ok(payload.endsWith("Привет."), payload);
  assert.equal(payload.indexOf(")"), payload.lastIndexOf(")"), "внутри описания не должно быть скобок");
});

test("эмоция дополняет описание, а не заменяет его", () => {
  const role = "a man, dry voice";
  assert.equal(descriptionWithEmotion(role, null), role);
  assert.equal(descriptionWithEmotion(role, "quiet and level"), `${role}, quiet and level`);
  assert.equal(descriptionWithEmotion(`${role}.`, ""), role, "точка в конце снимается");
  // роль обязательна: даже с эмоцией она остаётся в описании
  const withEmotion = composeTtsPayload({ description: role, text: "Текст", emotion: "angry" });
  assert.ok(withEmotion.includes(role), "роль потеряна при добавлении эмоции");
});

test("валидатор ловит нарушения контракта", () => {
  assert.ok(validateDescription("a man in his 50s").length > 0, "цифры");
  assert.ok(validateDescription("(a man)").length > 0, "скобки");
  assert.ok(validateDescription("a man\nwith line break").length > 0, "перевод строки");
  assert.ok(validateDescription("мужчина, сухой голос").length > 0, "кириллица");
  assert.ok(validateDescription("a raspy voice").length > 0, "запрещённое слово");
  assert.ok(validateDescription("a".repeat(DESCRIPTION_LIMIT + 1)).length > 0, "длина");
  assert.deepEqual(validateDescription("a man, dry and calm, measured delivery"), []);
});

test("факты движка зафиксированы и не меняются молча", () => {
  // Если модель обновят и числа изменятся — этот тест заставит осознанно их пересмотреть.
  assert.equal(TTS_ENGINE.outputRate, 48_000);
  assert.equal(TTS_ENGINE.maxSequenceTokens, 8_192);
  assert.equal(TTS_ENGINE.referenceRateAccepted, 16_000);
  assert.ok(TTS_ENGINE.recommendedTakes.max >= 3);
});
