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
  // Пул: несколько голосов на один каст (27 тыс. реплик одним голосом звучат одинаково).
  poolStrategy: "guid-hash",
  poolRefs: [
    { id: "npc_f_mature", path: "data/casts/voices/Generic_Female_NPC/pool/npc_f_mature_ru.wav", sr: 48000, seconds: 5.44, sha256: "21a62ddf4b20b56fa5fe59dad1013ee3e74844b97a2f0fd436ee081f4c71ea7b" },
    { id: "npc_f_young", path: "data/casts/voices/Generic_Female_NPC/pool/npc_f_young_ru.wav", sr: 48000, seconds: 4.8, sha256: "bfa453259b825af2a7ebb9ac253d4b75dfc87d30a68d38b2feec692fa265514e" },
    { id: "npc_f_elder", path: "data/casts/voices/Generic_Female_NPC/pool/npc_f_elder_ru.wav", sr: 48000, seconds: 10.72, sha256: "3ac6e2e9ab3d02cb393d156bc98288d0a7eb764b8e49739882d72c445a2d8c14", denoise: true },
  ],
  engine: "voxcpm2",
  params: { cfg: 2.0, steps: 10 },
};
