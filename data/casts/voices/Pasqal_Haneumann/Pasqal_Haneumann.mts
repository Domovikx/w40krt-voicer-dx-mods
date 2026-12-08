import type { CastContract } from "../../cast.types.mts";

/**
 * Pasqal Haneumann — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Pasqal_Haneumann: CastContract = {
  name: "Pasqal Haneumann",
  gender: "M",
  profile: {
    role: "Техножрец Адептус Механикус",
    age: {
      bucket: "forties",
      from: 40,
      to: 50,
      describedEn: "in his forties",
      basis: "роль техножреца, зрелый",
    },
    origin: "Адептус Механикус",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "сухой, технический",
      manner: "педантичная точность",
    },
    prompt: {
      roleEn: "tech-priest",
      textured: "mid-range, dry and technical",
      presentation: "slow and pedantic, precise",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Pasqal_Haneumann"],
    status: "verified",
  },
  audition: [
    "Благодарю тебя, Омниссия, что даруешь мне возможность воплотиться инфохищником, что следует за Знанием!",
    "Субъект не опознан. Это — не благословенный Амарнат. Незнакомец, я запрашиваю твое имя. Откуда тебе известен девиз моего наставника?",
    "Моя мощь — залог моих полномочий. Признай их или пожалеешь, ретивый дух!",
    "Информация о том, что гимн восстановления контактной цепи является паролем для проникновения в укрытие электрожрецов, занесена в архив.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Pasqal_Haneumann/Pasqal_Haneumann_ru.wav", sr: 48000, seconds: 6.56, sha256: "62501681f51697e974e6b082f36290dedb5e8b70c56750d10ea6f111e241747c" },
  },
  refsAlt: {
    ru: { path: "data/casts/voices/Pasqal_Haneumann/Pasqal_Haneumann_ru_npc_elder.wav", sr: 48000, seconds: 6.08, sha256: "ad66bb31579ea4aabdaa9cd2a1fe8528e84b69e687869cb75ddde6f909e21fed" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
  // Выбор владельца 2026-12-08: «с denoise» — тембр темнее и ближе.
  denoise: true,
};
