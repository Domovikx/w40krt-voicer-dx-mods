import type { CastContract } from "../../cast.types.mts";

/**
 * Kunrad Voigtvir — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Kunrad_Voigtvir: CastContract = {
  name: "Kunrad Voigtvir",
  gender: "M",
  profile: {
    role: "Мастер шёпотов дома фон Валанциус (падший)",
    age: {
      bucket: "forties",
      from: 40,
      to: 50,
      describedEn: "in his forties",
      basis: "роль мастера шёпотов",
    },
    origin: "Дом фон Валанциус",
    traits: {
      pitch: "low",
      tempo: "measured",
      timbre: "гладкий, вкрадчивый",
      manner: "вежливое превосходство",
    },
    prompt: {
      roleEn: "noble and spymaster",
      textured: "low-pitched, smooth and polished",
      presentation: "measured and courteous, veiled contempt",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Kunrad_Voigtvir"],
    status: "verified",
  },
  audition: [
    "Хм... Я могу поразмыслить об этом. После того, как ты сделаешь то, что мне от тебя нужно.",
    "Готовы к прогулке до Восемнадцатой переходной? Путь неблизкий, а у вас даже нет подходящего снаряжения...",
    "Мое глубочайшее почтение, герцог. Имперское дворянство — давно провидение не приводило на борт этого судна столь высоких гостей!",
    "Разумеется. Леди Теодора была бы чрезвычайно расстроена, потеряй она одного из своих драгоценных наследников... но это уже неважно.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Kunrad_Voigtvir/Kunrad_Voigtvir_ru.wav", sr: 24000, seconds: 9.9, sha256: "5d035b2608b79a7b06008431b48584cbc91aa7b920bf344341ae1a1bbb0eda78" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
