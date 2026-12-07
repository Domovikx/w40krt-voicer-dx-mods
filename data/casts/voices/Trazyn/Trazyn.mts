import type { CastContract } from "../../cast.types.mts";

/**
 * Trazyn — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Trazyn: CastContract = {
  name: "Trazyn",
  gender: "M",
  profile: {
    role: "Некронский оверлорд, коллекционер",
    age: {
      bucket: "millennia",
      describedEn: "of an ancient, inhuman age",
      basis: "некрон, тысячелетия",
    },
    origin: "Некроны",
    traits: {
      pitch: "mid",
      tempo: "slow",
      timbre: "металлический, театральный",
      manner: "снисходительная ирония",
    },
    prompt: {
      roleEn: "necron overlord",
      textured: "mid-range, metallic and resonant",
      presentation: "slow and theatrical, condescending irony",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Trazyn"],
    status: "verified",
  },
  audition: [
    "Хм... я удивлен твоей сговорчивостью. Пожалуй, я предложу тебе еще одну сделку.",
    "Сломали? Отнюдь. Сбили гипергеометрическую логику лабиринта своими суетливыми выходками, не больше.",
    "Пришло время вычистить остатки неудачной экспозиции, коими являются фон Валанциусы. И я лично займусь этим — прямо сейчас.",
    "Твой трофей отныне принадлежит мне, и наши пути расходятся.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Trazyn/Trazyn_ru.wav", sr: 24000, seconds: 9.34, sha256: "bbebf773ee0ac727d6efef162fbe244cbe2f8ece2b2a6841fdbe1cee501aea33" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
