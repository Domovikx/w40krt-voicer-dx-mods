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
    ru: { path: "data/casts/voices/Kibellah/Kibellah_ru.wav", sr: 48000, seconds: 9.9, sha256: "137340cda01d3c6cbaf28a48a48a42150dafdf8de02d8d126f3c72dfd7d62a7f" },
  },
  // Выбор владельца 2026-12-08: A/B «с/без» — с denoise звучит лучше.
  denoise: true,
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
