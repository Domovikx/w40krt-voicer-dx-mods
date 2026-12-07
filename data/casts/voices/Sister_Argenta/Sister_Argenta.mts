import type { CastContract } from "../../cast.types.mts";

/**
 * Sister Argenta — контракт голоса.
 *
 * Описание голоса НЕ хранится строкой: оно выводится из `profile`
 * (`data/casts/design.mts`), чтобы описание и параметры не разъезжались.
 * Рабочая точка по замерам 2026-12-07: cfg 2.0, 10 шагов.
 */
export const Sister_Argenta: CastContract = {
  name: "Sister Argenta",
  gender: "F",
  profile: {
    role: "Сестра битвы, Адепта Сороритас",
    age: {
      bucket: "twenties",
      from: 20,
      to: 26,
      describedEn: "in her mid-twenties",
      basis: "вики: молодая сестра битвы",
    },
    origin: "Схола Прогениум",
    traits: {
      pitch: "mid",
      tempo: "brisk",
      timbre: "звонкий, твёрдый",
      manner: "пламенная убеждённость",
    },
    prompt: {
      roleEn: "sister of battle",
      textured: "mid-range, bright and firm",
      presentation: "brisk and fervent conviction",
    },
    sources: ["https://warhammer40k.fandom.com/wiki/Argenta"],
    status: "verified",
  },
  audition: [
    "Однажды мы достигнем Салис Прайм и встанем перед вратами корабля святой... я знаю. Я верю.",
    "Как смеешь ты меня в чем-то упрекать?! Речь о пособничестве Хаосу! Человека, который себя им запятнал, ничем не оправдать!",
    "И мне пришлось самой отвратить тебя от чудовищной ереси, Вольный Торговец! Иначе бы...",
    "Лишь достойные, лишь те, кого примет святая, могут войти в эти врата. Недостойные будут отвергнуты. Я... я готова принять вердикт.",
  ],
  refs: {
    ru: { path: "data/casts/voices/Sister_Argenta/Sister_Argenta_ru.wav", sr: 24000, seconds: 9.96, sha256: "83f60f5af86868f8deb5fb30cfd26522cc404050cc9f91899498f9597acfcbbf" },
  },
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
