//! Каталог: YAML -> merge, dedup, text_clean, export mappings
//!
//! Заглушка этапа 0: крейт объявлен, чтобы дерево и CI собирались.
//! Реализация — по плану `docs/MIGRATION_RUST_FIRST.md`.

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "catalog";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Каталог: YAML -> merge, dedup, text_clean, export mappings";
