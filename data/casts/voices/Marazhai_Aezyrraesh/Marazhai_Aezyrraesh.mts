import type { CastContract } from "../../cast.types.mts";

/**
 * Marazhai Aezyrraesh — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Marazhai_Aezyrraesh: CastContract = {
  name: "Marazhai Aezyrraesh",
  gender: "M",
  profile: {
    role: "Друкхари, аристократ Кабалы",
    age: {
      bucket: "centuries",
      from: 200,
      to: 500,
      describedEn: "of an ancient, ageless poise",
      basis: "друкхари, века",
    },
    origin: "Комморра",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "бархатный, жестокий",
      manner: "изысканная жестокость",
    },
    prompt: {
      roleEn: "drukhari noble",
      textured: "mid-range, dark and velvety",
      presentation: "slow and elegant, refined cruelty",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Marazhai_Aezyrraesh"],
    status: "verified",
  },
  audition: [
    "Чистое, ничем не замутненное страдание. Восхитительно. Отдай его мне, если не убьешь раньше.",
    "Вот видишь? Твоя смертоносная зверушка как раз собирает мясное ассорти для своих забавных ритуалов.",
    "Прекрасно! Лучшего я и не ждал! Слышишь, сколько гнева вызывает одно мое появление? О, эту бойню я запомню надол...",
    "Кузина, будь любезна — поблагодари беловолосую мон-кай еще пару раз. Выражение ее лица, когда она слышит похвалу от тебя... бесценно.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Marazhai_Aezyrraesh/Marazhai_Aezyrraesh_ru.wav", sr: 24000, seconds: 9.76, sha256: "fc5c7905668b7fa959023ddc448efd7687f9470a905fe753026815d4bc7b3d53" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
