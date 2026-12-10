import type { CastContract } from "../../cast.types.mts";

/**
 * Edelthrad — контракт голоса.
 *
 * Реф — ОРИГИНАЛЬНЫЙ английский голос из игры (9.54 с, транскрипт:
 * «The criminal underworld of Calyxis? Lady Theodora, I must say your taste in
 * company is rather exotic…»). Заморожен 2026-12-10 из нарезки старого проекта
 * (`refs/samples_en_cosy/Edelthrad.wav`), потому что своего рефа у каста не было:
 * карта `SPEAKER_VOICE` тотальная, и спикер без голоса означал бы 50 реплик
 * пролога, которые молча никогда не озвучатся.
 */
export const Edelthrad: CastContract = {
  name: "Edelthrad",
  gender: "M",
  profile: {
    role: "Молодой аристократ дома фон Валанциус (пролог), кузен Лорд-капитана",
    age: {
      bucket: "twenties",
      from: 20,
      to: 30,
      describedEn: "in his early twenties",
      basis: "роль в прологе + манера реплик",
    },
    origin: "Просперо, аристократическая семья (Мир-улей)",
    traits: {
      pitch: "mid",
      tempo: "brisk",
      timbre: "юношеский, горячий",
      manner: "гордость и обида, говорит на эмоциях",
    },
    prompt: {
      roleEn: "young nobleman",
      textured: "mid-range, youthful and proud",
      presentation: "hot-headed, wounded pride",
    },
    sources: [
      "игра: 50 реплик в прологе",
      "https://roguetrader.wh40k.wiki/wiki/Edelthrad_von_Valancius (403 — недоступна)",
    ],
    status: "verified",
  },
  audition: [
    "Предатель... В минуту, когда нужны были все силы для решительного удара, ты остался в стороне!",
    "Ты здесь, Кэп... но где же Лорд-капитан?",
    "Подмога? Боюсь, уже поздно, чтобы переломить ход событий. Но, если у тебя достанет чести, мы можем...",
    "Я еще стою на ногах. И моих сил хватит на еще одно сражение.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Edelthrad/Edelthrad_ru.wav", sr: 24000, seconds: 9.54, sha256: "3f405642fe25ac3fde9f9c207d2058b911d5107f3d309ccabcdb36c56e92b3d2" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
