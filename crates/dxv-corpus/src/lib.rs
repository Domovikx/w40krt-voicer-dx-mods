//! Разбор игры: ruRU.json, Sound.json, blueprints-pack.bbp -> карта корпуса
//!
//! Заглушка этапа 0: крейт объявлен, чтобы дерево и CI собирались.
//! Реализация — по плану `docs/MIGRATION_RUST_FIRST.md`.

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "corpus";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Разбор игры: ruRU.json, Sound.json, blueprints-pack.bbp -> карта корпуса";
