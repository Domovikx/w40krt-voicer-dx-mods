import type { CastContract } from "../../cast.types.mts";

/**
 * Jae Heydari — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Jae_Heydari: CastContract = {
  name: "Jae Heydari",
  gender: "F",
  profile: {
    role: "Контрабандистка, торговка, союзница династии",
    age: {
      bucket: "thirties",
      from: 28,
      to: 38,
      describedEn: "in her thirties",
      basis: "роль контрабандистки, опытная",
    },
    origin: "Коронус",
    traits: {
      pitch: "mid",
      tempo: "brisk",
      timbre: "хрипловатый, живой",
      manner: "насмешливая уверенность",
    },
    prompt: {
      roleEn: "smuggler",
      textured: "mid-range, warm and sly",
      presentation: "brisk and amused, streetwise confidence",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Jae_Hedari"],
    status: "verified",
  },
  audition: [
    "Эоганн, теперь, когда увидел меня настоящую, поди больше не пожелаешь вести со мной заумные беседы?",
    "Знаете, о чем мои думы? О том, как уютно в родной каюте с обогревом. С чем-то горячим в бокале. И под чьим-то теплым боком...",
    "Надеюсь, мы найдем время для дегустации местных напитков. Я слышала самые восторженные рассказы о винокурнях Януса!",
    "Знаю я нескольких особ, готовых выложить немало тронов за груду этого мертвого металлолома... И еще парочку сговорчивых Эксплораторов.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Jae_Heydari/Jae_Heydari_ru.wav", sr: 48000, seconds: 11.37, sha256: "6952d58b8cc6f0921df883f2f01eaf85839060e61315b1af545d14c28022ca0b" },
  },
  // Выбор владельца 2026-12-08: A/B «с/без» — с denoise звучит лучше.
  denoise: true,
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
