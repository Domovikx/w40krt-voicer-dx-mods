import type { CastContract } from "../../cast.types.mts";

/**
 * Yrliet Lanaeviss — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Yrliet_Lanaeviss: CastContract = {
  name: "Yrliet Lanaeviss",
  gender: "F",
  profile: {
    role: "Аэльдари-рейнджер",
    age: {
      bucket: "twenties",
      from: 20,
      to: 30,
      describedEn: "in her twenties",
      basis: "аэльдари, молодая по меркам вида",
    },
    origin: "Крафтворлд",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "чистый, надменный",
      manner: "скорбная надменность",
    },
    prompt: {
      roleEn: "aeldari ranger",
      textured: "mid-range, clear and cool",
      presentation: "slow and proud, sorrowful detachment",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Yrliet_Lanaevyss"],
    status: "verified",
  },
  audition: [
    "Впервые видела я рейд Темных так близко... Удивительно, что твой мир сумел пережить его, элантах.",
    "Эти мон-кай и правда тратят свою короткую жизнь на копошение в мусоре? Почему бы не избрать другой Путь? Обрясть иного себя?",
    "Чувства к элантах мешают тебе править корабль сквозь Ша'эиль. Соберись, трехокая! Твоя слабость может стоить нам жизней... и не только их.",
    "Если ты так беспокоишься о моем мире, элантах, почему не отправился искать ответы со мной? Быть может, тогда Эклендиль остался бы жив.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Yrliet_Lanaeviss/Yrliet_Lanaeviss_ru.wav", sr: 24000, seconds: 9.94, sha256: "2fd18b793314a3ae30988a3a01841363f48dc8d0ad241b4a9b19ce829187ab44" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
