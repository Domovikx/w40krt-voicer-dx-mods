import type { CastContract } from "../../cast.types.mts";

/**
 * Narrator — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Narrator: CastContract = {
  name: "Narrator",
  gender: "M",
  profile: {
    role: "Рассказчик игры",
    age: {
      bucket: "forties",
      from: 40,
      to: 50,
      describedEn: "in his forties",
      basis: "манера рассказчика",
    },
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "тёплый, повествовательный",
      manner: "спокойный рассказ",
    },
    prompt: {
      roleEn: "narrator",
      textured: "low-pitched, warm and even",
      presentation: "measured storytelling, unhurried",
    },
    sources: ["игра: narrator-части каталога"],
    status: "pool",
  },
  audition: [
    "Пролитая кровь становится последней каплей. Толпа взрывается воем. Они больше не слышат меня — они во власти врага.",
    "Шаги? Идут двое. Ко мне. Знакомая поступь. Слуги Домин.",
    "Поздно. Толпа слишком разъярена, чтобы бояться крови. Она жаждет крови, и раненные мной экстатически вопят, прославляя страдание.",
    "Нить дрожит. Паутина натянута. Я ступаю беззвучно. Да начнется великая охота.",
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
