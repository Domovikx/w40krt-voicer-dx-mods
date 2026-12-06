//! Аудио: Opus encode/decode, trim, concat, loudnorm, аудит корпуса
//!
//! Заглушка этапа 0: крейт объявлен, чтобы дерево и CI собирались.
//! Реализация — по плану `docs/MIGRATION_RUST_FIRST.md`.

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "audio";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Аудио: Opus encode/decode, trim, concat, loudnorm, аудит корпуса";
