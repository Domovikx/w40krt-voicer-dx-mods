import type { CastContract } from "../../cast.types.mts";

/**
 * Cassia Orsellio — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Cassia_Orsellio: CastContract = {
  name: "Cassia Orsellio",
  gender: "F",
  profile: {
    role: "Навигатор флагмана, наследница дома Орселлио (Navis Nobilite)",
    age: {
      bucket: "twenties",
      from: 20,
      to: 25,
      describedEn: "in her early twenties",
      basis: "вики: молодая наследница дома Орселлио",
    },
    origin: "Дом Орселлио",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "мягкий, чуть отстранённый",
      manner: "любопытная отстранённость",
    },
    prompt: {
      roleEn: "navigator of a noble house",
      textured: "mid-range, soft and slightly distant",
      presentation: "slow and curious, as if listening to something behind the words",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Cassia_Orsellio"],
    status: "verified",
  },
  audition: [
    "Этот запах, эти крики... Вам стоило пресечь сие варварство, Лорд-капитан. Не потакать ему.",
    "Вы будете честны, как подобает наследнице фон Валанциус, или мне взглянуть на вашу суть... более пристально?",
    "Все эти годы Дом Орселлио строил свое величие на лжи и предательстве... Не только собственного рода, но и Империума!",
    "Вольный Торговец, двусмысленные намеки в адрес Леди-Навигатора не делают вам чести. Впредь будьте любезны избегать подобных речей.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Cassia_Orsellio/Cassia_Orsellio_ru.wav", sr: 24000, seconds: 9.92, sha256: "74bcfec27d87b41f312eaada05161103c31ef702c198b87a0922d57fae861765" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
