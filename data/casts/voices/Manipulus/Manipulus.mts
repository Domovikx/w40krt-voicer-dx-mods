import type { CastContract } from "../../cast.types.mts";

/**
 * Manipulus — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Manipulus: CastContract = {
  name: "Manipulus",
  gender: "M",
  profile: {
    role: "Техножрец (архетип Manipulus) — пул техножрецов, не именной персонаж",
    age: {
      bucket: "ageless",
      describedEn: "of no human age",
      basis: "техножрец: возраст не читается",
    },
    origin: "Адептус Механикус",
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "плоский, синтетический",
      manner: "машинная отстранённость",
    },
    prompt: {
      roleEn: "tech-priest",
      textured: "mid-range, flat and synthetic",
      presentation: "measured, machine detachment",
    },
    sources: ["https://roguetrader.wh40k.wiki/wiki/Manipulus"],
    status: "pool",
  },
  audition: [
    "Все остальные коммуникационные потребности успешно закрывает мой дражайший коллега.",
    "Нунциус, в мои аудиальные алгоритмы вкралась ошибка, или я слышу храп?",
    "Поразительно! Образцы органики в воде столь разнообразны, что по ним можно, фигурально выражаясь, понять, чем живет весь Футфол.",
    "Нет, Нунциус, я не пытался ничего скрыть от Вольного Торговца. Лишь думал, что дрязги техножрецов ему будут не слишком интересны.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Manipulus/Manipulus_ru.wav", sr: 24000, seconds: 9.9, sha256: "9cb852385e0acd5fdd9a1899df9863eadc27a6f550e6dbe161178ef6c63f9e97" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
