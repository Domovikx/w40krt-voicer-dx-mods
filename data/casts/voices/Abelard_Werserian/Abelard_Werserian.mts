import type { CastContract } from "../../cast.types.mts";

/**
 * Abelard Werserian — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Abelard_Werserian: CastContract = {
  name: "Abelard Werserian",
  gender: "M",
  profile: {
    role: "Сенешаль дома фон Валанциус, бывший офицер Navis Imperialis",
    age: {
      bucket: "fifties",
      from: 52,
      to: 62,
      describedEn: "in his late fifties",
      basis: "вики: «solar decades of service», роль сенешаля",
    },
    origin: "Коронус, Империум",
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "сухой, командный",
      manner: "сдержанная власть",
    },
    prompt: {
      roleEn: "seneschal of a noble house",
      textured: "low-pitched with a dry, military timbre",
      presentation: "measured and composed, restrained authority",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Abelard_Werserian"],
    status: "verified",
  },
  audition: [
    "Ты не лжешь. Зато лжет кое-кто иной, готовая ради своих целей уничтожить и тебя, и весь твой род.",
    "Ты хочешь этого, душа моя?... Оставить все это... позади... убраться подальше... отойти от дел...",
    "Лорд-капитан, вы пришли в себя! И даже лекарства не понадобились. Вот удача-то!",
    "Вы определенно настоящая, госпожа Кибелла, а не двойник гемункула. Уж я бы понял, если бы телохранительницу Лорд-капитана подменили.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Abelard_Werserian/Abelard_Werserian_ru.wav", sr: 24000, seconds: 9.92, sha256: "b58b39554fef9fabaee39f46361936a02d995bf8ab297255dc0967e63568f717" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
