import type { CastContract } from "../../cast.types.mts";

/**
 * Theodora von Valancius — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Theodora_von_Valancius: CastContract = {
  name: "Theodora von Valancius",
  gender: "F",
  profile: {
    role: "Лорд-капитан дома фон Валанциус",
    age: {
      bucket: "sixties",
      from: 60,
      to: 70,
      describedEn: "in her sixties",
      basis: "вики: лорд-капитан, годы правления",
    },
    origin: "Дом фон Валанциус",
    traits: {
      pitch: "low",
      tempo: "slow",
      timbre: "властный, усталый",
      manner: "абсолютная власть",
    },
    prompt: {
      roleEn: "rogue trader lord captain",
      textured: "low-pitched, dry and commanding",
      presentation: "slow and weary, absolute authority",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Theodora_von_Valancius"],
    status: "verified",
    // Референс — оригинальная актриса из игры (решение владельца 2026-12-07):
    // наш сгенерированный голос оказался «не та Теодора», игровой точнее по характеру.
  },
  audition: [
    "Прямолинейно. Мне нравится. Но тебе придется подождать. Прежде я хочу, чтобы ты уяснил себе кое-что.",
    "Очевидно, что сей еретик пляшет под твою дудку. Его слово против моего? Ты проиграл, не успев обнажить меч, Хейнрикс.",
    "Довольно, Абеляр! Подобная болтовня развлекает меня — Идира охотно пересказывает мне все, что нашептывают ее невидимые советники.",
    "Перекладываешь свои методы из старой жизни в новую плоскость?",
  ],
  refs: {
    ru: { path: "data/casts/voices/Theodora_von_Valancius/Theodora_von_Valancius_ru.wav", sr: 24000, seconds: 9.5, sha256: "e430d6f7f8eb2ed41fb4f36171c02f382537bdd33b6d7dd47c3f2b44ba3f5bab" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
