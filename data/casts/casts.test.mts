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
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

test("denoise включается осознанно: только при наличии референса", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    if (contract.denoise !== true) continue;
    const hasRef = Object.keys(contract.refs ?? {}).length > 0 || (contract.poolRefs ?? []).length > 0;
    assert.ok(hasRef, `${id}: denoise включён, но референса нет — чистить нечего`);
  }
});

/** Заголовок WAV: частота и длительность без декодирования. */
function probeWav(path: string): { sr: number; seconds: number } {
  const buf = readFileSync(path);
  let offset = 12;
  let sr = 0;
  let channels = 1;
  let bits = 16;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      channels = buf.readUInt16LE(body + 2);
      sr = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    }
    if (id === "data") {
      const byteRate = sr * channels * (bits / 8);
      return { sr, seconds: Math.min(size, buf.length - body) / byteRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`не WAV: ${path}`);
}

const REPO_ROOT = join(import.meta.dirname ?? ".", "..", "..");

test("реф в контракте совпадает с файлом на диске (sha256, частота, длительность)", () => {
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const checks = [
      ...Object.entries(contract.refs ?? {}).flatMap(([lang, ref]) => (ref ? [{ what: `refs.${lang}`, ref }] : [])),
      ...(contract.poolRefs ?? []).map((ref) => ({ what: `pool.${ref.id}`, ref })),
    ];
    for (const { what, ref } of checks) {
      const abs = join(REPO_ROOT, ref.path);
      assert.ok(existsSync(abs), `${id} ${what}: файла нет — ${ref.path}`);
      if (ref.sha256) {
        const actual = createHash("sha256").update(readFileSync(abs)).digest("hex");
        assert.equal(actual, ref.sha256, `${id} ${what}: sha256 не совпадает — файл подменили после заморозки`);
      }
      const probed = probeWav(abs);
      assert.equal(probed.sr, ref.sr, `${id} ${what}: в контракте ${ref.sr} Гц, в файле ${probed.sr} Гц`);
      assert.ok(
        Math.abs(probed.seconds - ref.seconds) <= 0.15,
        `${id} ${what}: в контракте ${ref.seconds} с, в файле ${probed.seconds.toFixed(2)} с`,
      );
    }
  }
});

/**
 * Правило длины референса: 8–15 с — за него модель слышит достаточно голоса,
 * чтобы клон не «плавал». Короче 5 с клонировать нельзя вовсе (Кибелла была
 * 4,26 с — на такой реф голос разваливался).
 */
const REF_SECONDS = { min: 8, max: 15 } as const;

/**
 * Рефы, выбранные ДО правила: не разрешение, а зафиксированный долг.
 * Если такой реф уже в диапазоне — запись устарела, её надо убрать (тест упадёт).
 */
const REF_SECONDS_EXCEPTIONS: Record<string, string> = {
  "data/casts/voices/Pasqal_Haneumann/Pasqal_Haneumann_ru.wav": "6,56 с; одобрено владельцем 2026-12-08 (3 демо на каст)",
  "data/casts/voices/Pasqal_Haneumann/Pasqal_Haneumann_ru_npc_elder.wav": "6,08 с; альтернатива, не используется в генерации",
  "data/casts/voices/Narrator_F/Narrator_F_ru.wav": "5,76 с; одобрено владельцем 2026-12-08 (3 демо на каст)",
  "data/casts/voices/Psyker_NPC/Psyker_NPC_ru.wav": "5,28 с; одобрено владельцем 2026-12-08 (3 демо на каст)",
  "data/casts/voices/Seneschal_NPC/Seneschal_NPC_ru.wav": "5,28 с; одобрено владельцем 2026-12-08 (3 демо на каст)",
  "data/casts/voices/Generic_Female_NPC/pool/npc_f_mature_ru.wav": "5,44 с; пул одобрен 2026-12-08 (по демо на голос)",
  "data/casts/voices/Generic_Female_NPC/pool/npc_f_young_ru.wav": "4,8 с; пул одобрен 2026-12-08 (по демо на голос)",
  "data/casts/voices/Generic_Male_NPC/pool/npc_m_young_ru.wav": "5,6 с; пул одобрен 2026-12-08 (по демо на голос)",
  "data/casts/voices/Generic_Male_NPC/pool/npc_m_mature_ru.wav": "5,28 с; пул одобрен 2026-12-08 (по демо на голос)",
  "data/casts/voices/Generic_Male_NPC/pool/npc_m_elder_ru.wav": "5,92 с; пул одобрен 2026-12-08 (по демо на голос)",
};

test("длина референса 8–15 с (кроме явно учтённого долга)", () => {
  const violations: string[] = [];
  const seen = new Set<string>();
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const checks = [
      ...Object.entries(contract.refs ?? {}).flatMap(([lang, ref]) => (ref ? [{ what: `refs.${lang}`, ref }] : [])),
      ...Object.entries(contract.refsAlt ?? {}).flatMap(([lang, ref]) => (ref ? [{ what: `refsAlt.${lang}`, ref }] : [])),
      ...(contract.poolRefs ?? []).map((ref) => ({ what: `pool.${ref.id}`, ref })),
    ];
    for (const { what, ref } of checks) {
      const seconds = probeWav(join(REPO_ROOT, ref.path)).seconds;
      if (seconds >= REF_SECONDS.min && seconds <= REF_SECONDS.max) continue;
      if (Object.hasOwn(REF_SECONDS_EXCEPTIONS, ref.path)) {
        seen.add(ref.path);
        continue;
      }
      violations.push(`${id} ${what}: ${seconds.toFixed(2)} с — ${ref.path}`);
    }
  }
  assert.deepEqual(violations, [], "рефы вне правила 8–15 с (или добавь их в исключения с причиной)");
  const stale = Object.keys(REF_SECONDS_EXCEPTIONS).filter((path) => !seen.has(path));
  assert.deepEqual(stale, [], "исключения устарели — эти рефы уже в диапазоне, убери их из списка");
});

test("у озвучиваемого каста роль обязательна", () => {
  // Правило: без роли не генерим (чистый клон даёт «построе прочтение»).
  // Роль — единственное обязательное описание; эмоция опциональна и живёт в каталоге.
  for (const [id, contract] of Object.entries(CONTRACTS)) {
    const voiced = Object.keys(contract.refs ?? {}).length > 0 || (contract.poolRefs ?? []).length > 0;
    if (!voiced) continue;
    const design = designFromProfile(contract);
    assert.ok(design.en.length >= 40, `${id}: роль слишком короткая — без роли не генерим`);
  }
});
