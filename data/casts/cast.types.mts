/**
 * Контракт каста для импортов в стиле TSSR (`casts/cast.types.mts`).
 *
 * Единственное определение типа — `schema/cast.types.mts` (DRY): здесь только
 * ре-экспорт, чтобы записи `voices/<Id>/<Id>.mts` читались привычно
 * (`import type { CastContract } from "../../cast.types.mts"`).
 */

export type { CastContract, TtsEngine, TtsParams, VoiceRef, VoiceFx } from "../../schema/cast.types.mts";
