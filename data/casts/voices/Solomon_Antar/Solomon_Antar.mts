import type { CastContract } from "../../cast.types.mts";

/**
 * Solomon Antar — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Solomon_Antar: CastContract = {
  name: "Solomon Antar",
  gender: "M",
  profile: {
    role: "Проктор Адептус Арбитес, следователь (говорит о себе: «я, проктор Соломон Антар»)",
    age: {
      bucket: "thirties",
      from: 30,
      to: 40,
      describedEn: "in his thirties",
      basis: "роль проктора, опытный следователь",
    },
    origin: "Адептус Арбитес",
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "сухой, служебный",
      manner: "служебная прямота и допрос",
    },
    prompt: {
      roleEn: "arbites proctor",
      textured: "low-pitched, dry and official",
      presentation: "measured and direct, interrogating",
    },
    sources: [
      "игра: 701 реплика каталога (анализ 2026-12-07)",
      "вики: страницы нет — проверено на warhammer40k.fandom.com и roguetrader.wh40k.wiki",
    ],
    status: "verified",
  },
  audition: [
    "Хотите повторить подвиг? Не могу поручиться, что Глейто и в этот раз будет сидеть смирно.",
    "Кто открыл ваши камеры? Кто?! Отвечайте, или ваша смерть будет...",
    "Да этот драный день когда-нибудь закончится?! Мой пес, единственный, кому я мог доверить свою жизнь — и он...",
    "Не стоит их жалеть — они стали орудием в руках врага. Ксеносы хотели пошатнуть наш боевой дух и, судя по вашим словам, добились цели.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Solomon_Antar/Solomon_Antar_ru.wav", sr: 24000, seconds: 9.88, sha256: "1958b25d778c760e792d2cea6b41bf9f32d2305f073dd04038f78d60d82d0dc1" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
