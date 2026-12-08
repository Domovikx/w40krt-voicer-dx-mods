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
  // Пул: несколько голосов на один каст (27 тыс. реплик одним голосом звучат одинаково).
  poolStrategy: "guid-hash",
  poolRefs: [
    { id: "npc_m_young", path: "data/casts/voices/Generic_Male_NPC/pool/npc_m_young_ru.wav", sr: 48000, seconds: 5.6, sha256: "7d02dd5e63312bb8e22121d555ba0b95d0de4beec18be0e9e987bdc3cf251493" },
    { id: "npc_m_mature", path: "data/casts/voices/Generic_Male_NPC/pool/npc_m_mature_ru.wav", sr: 48000, seconds: 5.28, sha256: "b293a826ce26853603664d42c0ae6e2df95fbafe4617b3c371095614d9df9e36" },
    { id: "npc_m_elder", path: "data/casts/voices/Generic_Male_NPC/pool/npc_m_elder_ru.wav", sr: 48000, seconds: 5.92, sha256: "091c579b5dbb06f6142647360a18147f6727b36e0d1164303e717b42f20a9796" },
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
