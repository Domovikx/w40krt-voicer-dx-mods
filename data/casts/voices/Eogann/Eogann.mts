import type { CastContract } from "../../cast.types.mts";

/**
 * Eogann — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Eogann: CastContract = {
  name: "Eogann",
  gender: "M",
  profile: {
    role: "Генетор-экстремис, техножрец-спутник (в игре — Eogunn Februs), неотделим от серво-черепа Нунциуса",
    age: {
      bucket: "thirties",
      from: 30,
      to: 40,
      describedEn: "in his thirties",
      basis: "роль генетора + манера реплик",
    },
    origin: "Мир-кузница (Forge World)",
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "сухой, механический",
      manner: "научный азарт и педантизм",
    },
    prompt: {
      roleEn: "tech-priest",
      textured: "mid-range, dry and mechanical",
      presentation: "measured and intense, scientific fascination",
    },
    sources: ["https://roguetrader.wh40k.wiki/wiki/Eogunn"],
    status: "verified",
  },
  audition: [
    "Селезенка... укрыта в левом подреберье, позади желудка. Органическая. Правое легкое...",
    "Нунциус... снова? Нет, сацеллум закрыт. Я нужен здесь и сейчас, не там...",
    "Нунциус, вопрос продуктивного слияния аугментики с живой плотью носителя — это краеугольный камень всех моих начинаний!",
    "Я изреку ересь, но найду искупление в том, что эта ересь заставит врага поступить иррационально и тем самым ослабит его. Это... приемлемо.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Eogann/Eogann_ru.wav", sr: 24000, seconds: 9.52, sha256: "23c92c110fe65a9d6df0b9c1995694a469677ca39ac8e0e0f200781a87b49c85" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
