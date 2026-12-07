import type { CastContract } from "../../cast.types.mts";

/**
 * Idira Tlass — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Idira_Tlass: CastContract = {
  name: "Idira Tlass",
  gender: "F",
  profile: {
    role: "Несанкционированный псайкер на службе династии",
    age: {
      bucket: "thirties",
      from: 28,
      to: 36,
      describedEn: "in her thirties",
      basis: "манера реплик, роль псайкера-изгоя",
    },
    origin: "Низы улья",
    traits: {
      pitch: "mid",
      tempo: "brisk",
      timbre: "дрожащий, нервный",
      manner: "лихорадочная прямота",
    },
    prompt: {
      roleEn: "unsanctioned psyker",
      textured: "mid-range, bright and frayed",
      presentation: "brisk and nervous, raw honesty",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Idira_Tlass"],
    status: "verified",
  },
  audition: [
    "Ай-яй-яй! Вот еще мне своих дружков не хватало — так теперь и эта в голову лезет! Остановите ее!",
    "Рыжая, куда ты? Куда ты идешь? Там же нет тропы, тебе только кажется, кажется...",
    "Ну уж нет, ксенос! Эта штука... этот пси-удушитель спасет мне жизнь! Ты... ты просто слабак и не можешь с ним совладать!",
    "Ух, зараза! Вроде и жарко тут как в котельной, и несет смазкой и сваркой, да только чую я и другие запахи... гниет как будто что-то...",
  ],
  refs: {
    ru: { path: "data/casts/voices/Idira_Tlass/Idira_Tlass_ru.wav", sr: 24000, seconds: 9.8, sha256: "8bd006019501b3ca5e9db8540022f9f8e5bd33c4d62ab89d9c3482f345bd2b59" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
