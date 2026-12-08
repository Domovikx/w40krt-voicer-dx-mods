import type { CastContract } from "../../cast.types.mts";

/**
 * Psyker (NPC) — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Psyker_NPC: CastContract = {
  name: "Psyker (NPC)",
  gender: "M",
  profile: {
    role: "Пул псайкеров",
    age: {
      bucket: "thirties",
      from: 25,
      to: 40,
      describedEn: "in his thirties",
      basis: "пул псайкеров",
    },
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "нервный",
      manner: "настороженная речь",
    },
    prompt: {
      roleEn: "psyker",
      textured: "mid-range, tense",
      presentation: "wary and nervous",
    },
    sources: ["каталог: пул"],
    status: "pool",
  },
  audition: [
    "После того нашего разговора я пыталась послушать, что толкуют про нее... за дверью...",
    "Иногда даже думаю — может, я половину голосов сама себе придумываю? Ну, когда скучновато становится. Не живых же слушать.",
    "Читать нити судьбы — не твоя участь, раб трупа на троне! Ступай в объятья рока, ибо так предначертано Архитектором Судеб!",
    "Простите, Лорд-капитан, шепотки мои как-то совсем распоясались — ни рожна не разобрать. Попробую их приструнить как-нибудь, а пока...",
  ],
  refs: {
    ru: { path: "data/casts/voices/Psyker_NPC/Psyker_NPC_ru.wav", sr: 48000, seconds: 5.28, sha256: "5c51cf7f3fe5f4e47362f0457a8a25f0e5a22ac49ebdbe3dea49cdf9c1fc4e82" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
