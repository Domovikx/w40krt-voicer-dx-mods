import type { CastContract } from "../../cast.types.mts";

/**
 * Smuggler — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Smuggler: CastContract = {
  name: "Smuggler",
  gender: "M",
  profile: {
    role: "Пул контрабандистов",
    age: {
      bucket: "thirties",
      from: 25,
      to: 45,
      describedEn: "in his thirties",
      basis: "пул контрабандистов",
    },
    traits: {
      pitch: "mid",
      tempo: "brisk",
      timbre: "хрипловатый",
      manner: "развязная речь",
    },
    prompt: {
      roleEn: "smuggler",
      textured: "mid-range, rough-edged",
      presentation: "brisk and casual",
    },
    sources: ["каталог: пул"],
    status: "pool",
  },
  audition: [
    "Но если чувства в вашей душе обратились в пожар, что сжигает изнутри...",
    "Не буду лгать, что это полностью безопасно, но... Может, ты бы хотел отправиться туда со мной?",
    "Пвоклятье! А я натеялафь, фто пофледним, фто он уфидит, стане моя рафпитая рофа...",
    "Когда-то я считала, что только милость Великого должна отпечатываться на образе Вольного Торговца... неужели оно того стоит, шерин?",
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
