import type { CastContract } from "../../cast.types.mts";

/**
 * Heinrix van Calox — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Heinrix_van_Calox: CastContract = {
  name: "Heinrix van Calox",
  gender: "M",
  profile: {
    role: "Интеррогатор Инквизиции при династии",
    age: {
      bucket: "forties",
      from: 38,
      to: 46,
      describedEn: "in his forties",
      basis: "роль интеррогатора, зрелый",
    },
    origin: "Инквизиция",
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "жёсткий, бесстрастный",
      manner: "холодная точность",
    },
    prompt: {
      roleEn: "interrogator of the Inquisition",
      textured: "low-pitched, hard and controlled",
      presentation: "cold precision, clipped and unwavering",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Heinrix_van_Calox"],
    status: "verified",
  },
  audition: [
    "Проклятье... это вокс-литургия, искаженная колдовством варпа. Не прислушивайтесь слишком сильно.",
    "В наших общих интересах сделать так, чтобы Вольный Торговец случайно не сгинул в недрах собственного судна. Не так ли, сенешаль?",
    "Я знаю! Знаю. Нет необходимости указывать мне... и вообще же, сестра, следите лучше за округой, а не за мной.",
    "Вы весьма прозорливы, КЭП. Подобные вещи, попав в руки смертных, нередко делают их своими рабами. Я рад, что вы избежали этой участи.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Heinrix_van_Calox/Heinrix_van_Calox_ru.wav", sr: 24000, seconds: 9.88, sha256: "f48bb45e3ce5ca2808090f2cd27a6809749ede275cb707f02cdc81969d0225c8" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
