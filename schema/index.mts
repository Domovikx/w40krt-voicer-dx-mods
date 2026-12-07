/**
 * Точка входа схемы: всё, что описывает данные проекта, — здесь.
 *
 * Импортировать в коде только отсюда (`from "../schema/index.mts"`), чтобы не
 * расползались «почти одинаковые» типы. Стиль — как в TSSR (`casts/`).
 */

export * from "./common.types.mts";
export * from "./catalog.types.mts";
export * from "./cast.types.mts";
export * from "./audio.types.mts";
export * from "./tts.types.mts";
export * from "./spike.types.mts";
export * from "./status.types.mts";
