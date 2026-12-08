import type { CastContract } from "../../cast.types.mts";

/**
 * Seneschal (NPC) — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Seneschal_NPC: CastContract = {
  name: "Seneschal (NPC)",
  gender: "M",
  profile: {
    role: "Пул сенешалей/офицеров",
    age: {
      bucket: "forties",
      from: 35,
      to: 55,
      describedEn: "in his forties",
      basis: "пул офицеров",
    },
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "сухой",
      manner: "служебная речь",
    },
    prompt: {
      roleEn: "officer",
      textured: "low-pitched, dry",
      presentation: "measured and formal",
    },
    sources: ["каталог: пул"],
    status: "pool",
  },
  audition: [
    "Этот голос... Я где-то его слышал? Да нет, не может быть. Простите, Лорд-капитан, показалось.",
    "Лорд-капитан, все, чем он может с вами поделиться — длинный список зараз. Не желаете ли надеть респиратор?",
    "Собственных детей — да в полон ереси... своими руками потомков своих топит в скверне!",
    "Это тема для официального брифинга, а не обычной беседы, но я попробую ответить кратко — и, если позволите, своими словами.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Seneschal_NPC/Seneschal_NPC_ru.wav", sr: 48000, seconds: 5.28, sha256: "3c29b211dd7a2e304470dbe15af4eec0b3b5f84aaed4a63dc0992e09dae1c5f2" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
