import type { CastContract } from "../../cast.types.mts";

/**
 * Generic Female NPC — женский пул массовки.
 *
 * Обнаружено 2026-12-07 стражем каста: 1 248 фраз отмечены оверрайдом
 * «Generic Female NPC», но такого каста не было (в каталоге они висели на
 * мужских голосах). Это отдельный голос-пул, как и Generic_Male_NPC.
 */
export const Generic_Female_NPC: CastContract = {
  name: "Generic Female NPC",
  gender: "F",
  profile: {
    role: "Пул женских NPC",
    age: {
      bucket: "thirties",
      from: 23,
      to: 43,
      describedEn: "in her thirties",
      basis: "пул массовки",
    },
    traits: {
      pitch: "mid",
      tempo: "measured",
      timbre: "нейтральный",
      manner: "бытовая речь",
    },
    prompt: {
      roleEn: "bystander",
      textured: "mid-range, neutral",
      presentation: "natural everyday speech",
    },
    sources: ["каталог: пул"],
    status: "pool",
  },
  audition: [
    "Пролитая кровь становится последней каплей. Толпа взрывается воем. Они больше не слышат меня — они во власти врага.",
    "Шаги? Идут двое. Ко мне. Знакомая поступь. Слуги Домин.",
    "Поздно. Толпа слишком разъярена, чтобы бояться крови. Она жаждет крови, и раненные мной экстатически вопят, прославляя страдание.",
    "Нить дрожит. Паутина натянута. Я ступаю беззвучно. Да начнется великая охота.",
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
