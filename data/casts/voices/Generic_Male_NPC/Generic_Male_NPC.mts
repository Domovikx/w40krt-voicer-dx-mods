import type { CastContract } from "../../cast.types.mts";

/**
 * Generic Male NPC — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Generic_Male_NPC: CastContract = {
  name: "Generic Male NPC",
  gender: "M",
  profile: {
    role: "Пул мужских NPC",
    age: {
      bucket: "thirties",
      from: 25,
      to: 45,
      describedEn: "in his thirties",
      basis: "пул массовки",
    },
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "нейтральный",
      manner: "бытовая речь",
    },
    prompt: {
      roleEn: "bystander",
      textured: "mid-range, neutral",
      presentation: "natural everyday speech",
    },
    sources: ["каталог: пул"],
    status: "pool",
  },
  audition: [
    "Насчет убийств и краж обращайтесь к стражам. Мы не занимаемся мелкими проступками.",
    "Помилуйте, Ваша Светлость, кто я такой, чтоб на что-то намекать? Просто вот... рассказываю.",
    "[Нанести последний удар] \"Ты прав. Взнуздай этого монстра, Ксавьер!\"",
    "КЭП фон Валанциус, единственный наследник Вольного Торговца Теодоры фон Валанциус, да осветит сияние Трона ее путь по ту сторону.",
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
