//! `dxv` — единый CLI пайплайна DomovikX Voice (Warhammer 40,000: Rogue Trader).
//!
//! Контракт команд зафиксирован планом `docs/MIGRATION_RUST_FIRST.md` (§8).
//! На этапе 0 команды объявлены, но отвечают «не реализовано» — так видно
//! целевой интерфейс и не приходится придумывать его задним числом.
//!
//! Команда и описание берутся из самого крейта (`COMMAND`/`ABOUT`), а не
//! дублируются здесь строкой — иначе описание разъедется с реализацией.

mod status;

use std::process::ExitCode;

/// (команда, описание, крейт) — порядок задаёт порядок в `--help`.
const CRATES: &[(&str, &str, &str)] = &[
    (dxv_corpus::COMMAND, dxv_corpus::ABOUT, "dxv-corpus"),
    (dxv_catalog::COMMAND, dxv_catalog::ABOUT, "dxv-catalog"),
    (dxv_audio::COMMAND, dxv_audio::ABOUT, "dxv-audio"),
    (dxv_lint::COMMAND, dxv_lint::ABOUT, "dxv-lint"),
    (dxv_tts::COMMAND, dxv_tts::ABOUT, "dxv-tts"),
    (dxv_release::COMMAND, dxv_release::ABOUT, "dxv-release"),
];

fn usage() -> ExitCode {
    println!(
        "dxv {} — DomovikX Voice pipeline",
        env!("CARGO_PKG_VERSION")
    );
    println!("\nкоманды:");
    for (command, about, krate) in CRATES {
        println!("  {command:<8} {krate:<12} {about}");
    }
    println!("  {:<8} {:<12} {}", "status", "dxv-cli", status::ABOUT);
    println!("\nфлаги: --help, --version");
    ExitCode::SUCCESS
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        None | Some("--help" | "-h" | "help") => usage(),
        Some("--version" | "-V") => {
            println!("dxv {}", env!("CARGO_PKG_VERSION"));
            ExitCode::SUCCESS
        }
        Some("lint") => match dxv_lint::run(&args[1..]) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("dxv lint: {e}");
                ExitCode::from(1)
            }
        },
        Some("audio") => match dxv_audio::run(&args[1..]) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("dxv audio: {e}");
                ExitCode::from(1)
            }
        },
        Some("status") => match status::run(&args[1..]) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("dxv status: {e}");
                ExitCode::from(1)
            }
        },
        Some("corpus") => match dxv_corpus::run(&args[1..]) {
            Ok(()) => ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("dxv corpus: {e}");
                ExitCode::from(1)
            }
        },
        Some(cmd) if CRATES.iter().any(|(command, _, _)| *command == cmd) => {
            eprintln!("dxv {cmd}: не реализовано (этап 0 — только каркас)");
            eprintln!("план: docs/MIGRATION_RUST_FIRST.md §8");
            ExitCode::from(2)
        }
        Some(other) => {
            eprintln!("неизвестная команда: {other}");
            usage()
        }
    }
}
