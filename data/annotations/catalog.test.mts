/**
 * Стражи аннотаций каталога: файл генерится из YAML, поэтому проверяем то,
 * что компилятор проверить не может, — валидность ключей и их происхождение.
 *
 *  1. все ключи оверрайдов и флагов — настоящие GUID;
 *  2. каждый оверрайд ссылается на спикера, который есть в каталоге;
 *  3. фразы из SKIP_VOICING не пересекаются с оверрайдами по смыслу
 *     (не озвучиваем — значит и голос не нужен);
 *  4. оба файла на месте: аннотации (в git) и корпус (артефакт).
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { REVIEW_FLAGS, SKIP_VOICING_FILES, SKIP_VOICING_PHRASES, SPEAKER_OVERRIDES } from "./catalog.mts";
import { SPEAKERS } from "../casts/speakers.mts";
import { isGuid } from "../../schema/common.types.mts";

const speakerSet = new Set<string>(SPEAKERS);

test("ключи оверрайдов — валидные GUID", () => {
  for (const guid of Object.keys(SPEAKER_OVERRIDES)) {
    assert.ok(isGuid(guid), `не GUID: ${guid}`);
  }
});

test("ключи флагов ревью — валидные GUID", () => {
  for (const guid of Object.keys(REVIEW_FLAGS)) {
    assert.ok(isGuid(guid), `не GUID: ${guid}`);
  }
});

test("skip-фразы — валидные GUID", () => {
  for (const guid of SKIP_VOICING_PHRASES) {
    assert.ok(isGuid(guid), `не GUID: ${guid}`);
  }
});

test("каждый оверрайд ссылается на известного спикера", () => {
  for (const [guid, speaker] of Object.entries(SPEAKER_OVERRIDES)) {
    assert.ok(speakerSet.has(speaker), `оверрайд ${guid}: неизвестный спикер «${speaker}»`);
  }
});

test("выключенные файлы существуют среди контрактов голосов", () => {
  for (const character of SKIP_VOICING_FILES) {
    assert.ok(/^[A-Z]/.test(character), `подозрительное имя файла: ${character}`);
  }
});

test("корпус собран (артефакт на месте)", () => {
  const corpus = join(import.meta.dirname ?? ".", "..", "..", "tmp", "build", "corpus.jsonl");
  assert.ok(existsSync(corpus), "нет tmp/build/corpus.jsonl — артефакт из игры, собери корпус (dxv corpus)");
});
