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
    ru: { path: "data/casts/voices/Theodora_von_Valancius/Theodora_von_Valancius_ru.wav", sr: 48000, seconds: 16, sha256: "562a2210ec984986603286b1781505589d07e6b9c11662f3791f5079ac09340b" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
