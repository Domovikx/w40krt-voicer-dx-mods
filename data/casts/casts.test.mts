/**
 * Стражи контрактов каста (как `casts/gender.test.mts` в TSSR).
 *
 * Проверяем не «код работает», а «данные не разъехались»:
 *  1. каждый файл в voices/ имеет контракт и наоборот;
 *  2. реестр VOICES и CONTRACTS совпадают по ключам;
 *  3. каждый спикер каталога имеет запись в карте (не undefined);
 *  4. каждое значение карты существует в реестре (или явный null);
 *  5. у каждого контракта есть непустые designEn/designRu и валидные параметры.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { CONTRACTS } from "./contracts.mts";
import { SPEAKERS } from "./speakers.mts";
import { SPEAKER_VOICE } from "./casts.mts";
import { VOICES } from "./voices.mts";
import { SPEAKER_GENDER } from "./genders.mts";
import { FORBIDDEN_IN_PROMPT, designFromProfile, refForGuid } from "./design.mts";
import { WIKI } from "../wiki/index.mts";

const voiceIds = Object.keys(VOICES).sort();
const contractIds = Object.keys(CONTRACTS).sort();

test("реестр VOICES и карта CONTRACTS совпадают по ключам", () => {
  assert.deepEqual(contractIds, voiceIds, "ключи реестра и контрактов разъехались");
});

test("у каждого спикера каталога есть запись в карте (включая null)", () => {
  for (const speaker of SPEAKERS) {
    assert.ok(
      Object.hasOwn(SPEAKER_VOICE, speaker),
      `спикер «${speaker}» не покрыт data/casts/casts.mts`,
    );
  }
});

test("в карте нет ключей, которых нет в каталоге", () => {
  for (const speaker of Object.keys(SPEAKER_VOICE)) {
    assert.ok(
      (SPEAKERS as readonly string[]).includes(speaker),
      `ключ «${speaker}» есть в карте, но не встречается в каталоге`,
    );
  }
});

test("каждое значение карты существует в реестре голосов", () => {
  for (const [speaker, voice] of Object.entries(SPEAKER_VOICE)) {
    if (voice === null) continue;
    assert.ok(voice in VOICES, `«${speaker}» ссылается на несуществующий голос «${voice}»`);
  }
});

test("у каждого контракта есть профиль и параметры", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    assert.ok(contract.name.length > 0, `${id}: пустое name`);
    assert.ok(contract.profile.role.length >= 5, `${id}: не заполнена роль`);
    const age = contract.profile.age;
    assert.ok(age, `${id}: нет age`);
    assert.ok(
      ["teens", "twenties", "thirties", "forties", "fifties", "sixties", "centuries", "millennia", "ageless"].includes(age.bucket),
      `${id}: неизвестный возрастной бакет «${age.bucket}»`,
    );
    assert.ok(age.describedEn.length >= 5, `${id}: пустое описание возраста`);
    assert.ok(age.basis.length >= 5, `${id}: не сказано, на чём основан возраст`);
    if (age.bucket !== "ageless" && age.bucket !== "millennia") {
      assert.ok(typeof age.from === "number" && typeof age.to === "number", `${id}: нет диапазона from/to`);
      assert.ok(age.from <= age.to, `${id}: from > to`);
      assert.ok(age.from >= 15, `${id}: возраст меньше 15`);
      if (age.bucket === "centuries") assert.ok(age.from >= 100, `${id}: centuries, но from < 100`);
      else assert.ok(age.to <= 100, `${id}: ${age.bucket}, но to > 100`);
    }
    assert.ok(contract.profile.sources.length > 0, `${id}: не указан источник`);
    assert.ok(["verified", "draft", "pool"].includes(contract.profile.status), `${id}: статус профиля`);
    assert.ok(contract.params.cfg >= 1 && contract.params.cfg <= 3, `${id}: cfg вне диапазона`);
    assert.ok(contract.params.steps >= 4 && contract.params.steps <= 30, `${id}: steps вне диапазона`);
    assert.ok(["M", "F", "?"].includes(contract.gender), `${id}: неизвестный пол`);
    assert.ok(["voxcpm2", "qwen3-tts"].includes(contract.engine), `${id}: неизвестный движок`);
  }
});

test("описание голоса собирается из профиля и не содержит «грязных» слов", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const design = designFromProfile(contract);
    assert.ok(design.en.length >= 20, `${id}: слишком короткое описание`);
    assert.ok(design.ru.length >= 20, `${id}: слишком короткое описание (ru)`);
    const lower = design.en.toLowerCase();
    for (const bad of FORBIDDEN_IN_PROMPT) {
      assert.ok(!lower.includes(bad), `${id}: в промпте запрещённое слово «${bad}»`);
    }
    assert.ok(lower.includes("clear articulation"), `${id}: потерян «чистый» хвост промпта`);
  }
});

test("verified-профиль ссылается на источник: страницу вики или реплики игры", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    if (contract.profile.status !== "verified") continue;
    const joined = contract.profile.sources.join(" ");
    const page = WIKI[id];
    const byWiki = Boolean(page?.source.url && joined.includes(page.source.url));
    const byGame = /игра:\s*\d+\s*реплик/i.test(joined);
    assert.ok(byWiki || byGame, `${id}: sources не подтверждают профиль (ни вики, ни игровых реплик)`);
  }
});

test("у каждого каста есть карточка с готовыми данными для синтеза", () => {
  for (const id of Object.keys(CONTRACTS)) {
    const page = WIKI[id];
    assert.ok(page, `${id}: нет карточки в data/wiki — запусти node tools/wiki_fetch.mts`);
    const voice = page.voice;
    assert.ok(voice, `${id}: в карточке нет блока voice`);
    assert.ok(voice.role.length >= 5, `${id}: пустая роль в карточке`);
    assert.ok(voice.traits.pitch && voice.traits.tempo, `${id}: нет черт голоса в карточке`);
    assert.ok(voice.sources.length > 0, `${id}: нет источников`);
    assert.ok(page.source.kind === "wiki" || page.source.kind === "game", `${id}: неизвестный вид источника`);
  }
});

test("если вики-страницы нет — это написано в карточке", () => {
  for (const [id, page] of Object.entries(WIKI)) {
    if (!page || page.source.kind !== "game") continue;
    assert.ok(/страницы нет/i.test(page.source.note ?? "") || /реплики/i.test(page.source.note ?? ""),
      `${id}: источник «игра», но в note не сказано почему`);
  }
});

test("у каждого каста 3–5 тестовых фраз для прослушивания", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    assert.ok(Array.isArray(contract.audition), `${id}: нет audition`);
    assert.ok(contract.audition.length >= 3 && contract.audition.length <= 5,
      `${id}: фраз ${contract.audition.length}, нужно 3–5`);
    for (const line of contract.audition) {
      assert.ok(line.trim().length >= 20, `${id}: слишком короткая тестовая фраза`);
    }
  }
});

test("рассказчик есть в двух вариантах: мужской и женский", () => {
  assert.ok("Narrator" in CONTRACTS, "нет Narrator (M)");
  assert.ok("Narrator_F" in CONTRACTS, "нет Narrator_F (женский вариант)");
  assert.equal(CONTRACTS.Narrator.gender, "M");
  assert.ok(CONTRACTS.Narrator_F, "Narrator_F не скомпилировался как контракт");
});

test("у пулов массовки несколько голосов и стабильное распределение", () => {
  const pools = ["Generic_Male_NPC", "Generic_Female_NPC"];
  for (const id of pools) {
    const contract = CONTRACTS[id as keyof typeof CONTRACTS];
    const refs = contract.poolRefs ?? [];
    assert.ok(refs.length >= 2, `${id}: нужно ≥2 голоса, найдено ${refs.length}`);
    // один и тот же GUID всегда даёт один и тот же голос
    const guid = "0123456789abcdef0123456789abcdef";
    const a = refForGuid(contract, guid)?.path;
    const b = refForGuid(contract, guid)?.path;
    assert.equal(a, b, `${id}: голос для GUID нестабилен`);
    // разные GUID попадают на разные голоса
    const voices = new Set(
      Array.from({ length: 40 }, (_, i) => refForGuid(contract, `guid-${i}`)?.path),
    );
    assert.ok(voices.size >= 2, `${id}: распределение схлопнулось в один голос`);
  }
});

test("незакрытых дыр нет: draft-профилей ноль", () => {
  const drafts = Object.entries(CONTRACTS)
    .filter(([, c]) => c.profile.status === "draft")
    .map(([id]) => id);
  assert.deepEqual(drafts, [], `остались без источника: ${drafts.join(", ")}`);
});

test("pool — массовка и рассказчик: персонажа нет по определению", () => {
  const pools = Object.entries(CONTRACTS)
    .filter(([, c]) => c.profile.status === "pool")
    .map(([id]) => id)
    .sort();
  assert.deepEqual(pools, [
    "Generic_Female_NPC",
    "Generic_Male_NPC",
    "Manipulus",
    "Narrator",
    "Narrator_F",
    "Psyker_NPC",
    "Seneschal_NPC",
  ]);
});

test("пол контракта совпадает с genders.mts (источник: config/voices.yaml)", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const known = SPEAKER_GENDER[contract.name];
    assert.ok(known, `${id}: для «${contract.name}» нет пола в genders.mts — добавь в config/voices.yaml`);
    assert.equal(contract.gender, known, `${id} («${contract.name}»): пол ${contract.gender}, а должен ${known}`);
  }
});

test("если реф указан — есть путь, длительность и язык", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    for (const [lang, ref] of Object.entries(contract.refs ?? {})) {
      if (!ref) continue;
      assert.ok(ref.path.endsWith(".wav"), `${id}/${lang}: реф не .wav`);
      assert.ok(ref.seconds > 0, `${id}/${lang}: нулевая длительность рефа`);
      assert.ok(ref.sr > 0, `${id}/${lang}: нулевая частота рефа`);
    }
  }
});
