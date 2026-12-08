import type { CastContract } from "../../cast.types.mts";

/**
 * Narrator_F — женский вариант рассказчика: генерится отдельно от мужского,
 * чтобы сравнить и решить, чей голос лучше ложится на нарратив.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Narrator_F: CastContract = {
  name: "Narrator (F)",
  gender: "F",
  profile: {
    role: "Рассказчик игры — женский вариант",
    age: {
      bucket: "forties",
      from: 40,
      to: 50,
      describedEn: "in her forties",
      basis: "манера рассказчика",
    },
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "тёплый, повествовательный (женский)",
      manner: "спокойный рассказ",
    },
    prompt: {
      roleEn: "narrator",
      textured: "mid-range, warm and even",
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
  refs: {
    ru: { path: "data/casts/voices/Narrator_F/Narrator_F_ru.wav", sr: 48000, seconds: 5.76, sha256: "0febbab957569f8037677cfba29797ff05838bc2489e12652bc5ce242726430b" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
