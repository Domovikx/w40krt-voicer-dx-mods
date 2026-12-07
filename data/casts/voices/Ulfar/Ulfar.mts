import type { CastContract } from "../../cast.types.mts";

/**
 * Ulfar — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Ulfar: CastContract = {
  name: "Ulfar",
  gender: "M",
  profile: {
    role: "Космический волк, Адептус Астартес",
    age: {
      bucket: "fifties",
      from: 45,
      to: 65,
      describedEn: "in his fifties",
      basis: "космодесантник, ветеран",
    },
    origin: "Фенрис",
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "глубокий, сдержанный",
      manner: "тяжёлая решимость",
    },
    prompt: {
      roleEn: "space marine",
      textured: "low-pitched, deep and restrained",
      presentation: "measured and heavy, grim resolve",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Ulfar"],
    status: "verified",
  },
  audition: [
    "Чутье велит промолчать. Подобные знания можно разделить лишь с тем, в ком уверен полностью.",
    "Испытание? Это доброе дело. Не только, чтобы себя закалить, но и чтобы понять, что за племя у кровавой весталки.",
    "Прежде, чем их грязные лапы коснутся священной брони с Фенриса, в этом теле не останется и капли крови!",
    "Я прикончил многих ксеносов и попировал их плотью. Мои пленители веселились, глядя на это, а я собирал информацию и готовил побег.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Ulfar/Ulfar_ru.wav", sr: 24000, seconds: 9.82, sha256: "022d695815ff200b7b01b34198dd10714368612586f5b60b1329a155bdf3a13c" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
