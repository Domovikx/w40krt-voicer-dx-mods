import type { CastContract } from "../../cast.types.mts";

/**
 * Kibellah — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Kibellah: CastContract = {
  name: "Kibellah",
  gender: "F",
  profile: {
    role: "Ассасин культа смерти Bloodspun Web",
    age: {
      bucket: "twenties",
      from: 19,
      to: 24,
      describedEn: "in her early twenties",
      basis: "вики: молодая ассасин культа",
    },
    origin: "Культ Bloodspun Web",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "тихий, ровный",
      manner: "спокойная одержимость",
    },
    prompt: {
      roleEn: "death-cult assassin",
      textured: "mid-range, quiet and level",
      presentation: "slow and calm, unsettling devotion",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Kibellah"],
    status: "verified",
  },
  audition: [
    "Нет, важно. Важно то, что я, тень твоя и твой клинок, оказалась бессильна перед угрозой.",
    "Смотри же, Домин'КЭП. В кровавых узорах пролитой крови... что видят твои прозревшие глаза?",
    "Выходит, что так, Домин'КЭП! Не буду и впредь смущать твоих подданных.",
    "Не тебе, Амик'Соломон, рассуждать о боли. Своей ты позволил поглотить себя и стать гневом. Моя же боль всегда — точило для духа.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Kibellah/Kibellah_ru.wav", sr: 24000, seconds: 4.26, sha256: "aa42d9884193f4ebbe4caee4e1075fbf1dff34337d27cadc0f38eb6903a301cb" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
