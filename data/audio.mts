/**
 * Аудио-контракт проекта (единственный источник истины).
 *
 * Зафиксировано владельцем 2026-12-07:
 *   • мастер — 48 кГц / 16 бит PCM (нативный выход VoxCPM2, потолок и модели,
 *     и Opus: выше 48 кГц не бывает ни там, ни там);
 *   • для мода — Opus 24 кбит/с, mono, 48 кГц: на слух владелец разницы
 *     с WAV не слышит, а корпус выходит 1,5 ГБ вместо 48,5 ГБ;
 *   • уровень — loudnorm −16 LUFS / TP −1.5 / LRA 11 (стандарт TSSR:
 *     `voice_presets.mts` AUDIO.loudness — взято оттуда, не выдумано).
 *
 * Референсы для клонирования модель всё равно приводит к 16 кГц
 * (`audio_vae_config.sample_rate = 16000`), поэтому «hi-res» для рефа
 * смысла не имеет — важна чистота записи, а не частота.
 */

export const AUDIO = {
  /** Мастер: нативный выход модели. */
  sampleRate: 48000,
  bitsPerSample: 16,
  channels: 1,
  /** Единый стандарт уровня (TSSR). */
  loudness: { i: -16, tp: -1.5, lra: 11 },
  /** Доставка в игру. */
  opus: {
    codec: "libopus",
    bitrateKbps: 24,
    sampleRate: 48000,
    channels: 1,
    vbr: true,
  },
} as const;

/** Готовая строка фильтра для ffmpeg. */
export const LOUDNORM_FILTER = `loudnorm=I=${AUDIO.loudness.i}:TP=${AUDIO.loudness.tp}:LRA=${AUDIO.loudness.lra}`;
