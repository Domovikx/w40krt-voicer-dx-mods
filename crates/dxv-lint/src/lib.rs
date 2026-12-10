//! `dxv lint` — инварианты данных: дубли GUID, покрытие, подозрительная атрибуция.
//!
//! Первое правило, которое здесь живёт, найдено на реальном дефекте (2026-12-09):
//! в фразе `016a7e79` три части — Ирлиэт, нарратор и «Generic Male NPC», хотя
//! весь текст принадлежит Ирлиэт («Дозволь мне, элантах…»). Атрибуция части после
//! наррации была ошибочно отдана массовке, и клон озвучил бы эльдарскую реплику
//! голосом толпы.
//!
//! Правило: если часть помечена как массовка (`Generic … NPC`), но в той же фразе
//! рядом (в пределах двух частей) говорит именной персонаж — это подозрительно:
//! реплика после `{n}…{/n}` обычно продолжает того же говорящего.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "lint";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Инварианты данных: дубли GUID, покрытие, дрейф схемы";

#[derive(Debug, Deserialize)]
struct Row {
    guid: String,
    character: String,
    speaker: String,
    text: String,
}

#[derive(Debug, Serialize)]
struct Suspect {
    guid: String,
    character: String,
    part: usize,
    speaker: String,
    /// Кто, вероятнее всего, говорит на самом деле.
    suggested: String,
    /// `fixable` — правило продолжения исправит само (часть после наррации).
    /// `ambiguous` — спорный случай: массовка ПЕРЕД наррацией рядом с именным.
    /// Может быть валидно (NPC обращается к персонажу) или баг — нужен глаз.
    kind: String,
    text: String,
}

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn is_pool(speaker: &str) -> bool {
    speaker.starts_with("Generic ") && speaker.ends_with("NPC")
}

/// `dxv lint speakers` — подозрительная атрибуция частей.
pub fn speakers(args: &[String]) -> Result<(), String> {
    let corpus = arg(args, "--corpus").unwrap_or_else(|| "tmp/build/corpus.jsonl".into());
    let out = arg(args, "--out").unwrap_or_else(|| "tmp/build/suspect_speakers.json".into());

    let file = File::open(&corpus).map_err(|e| format!("{corpus}: {e}"))?;
    // guid → части в порядке появления (порядок корпуса = порядок реплики)
    let mut order: Vec<String> = Vec::new();
    let mut by_guid: HashMap<String, Vec<Row>> = HashMap::new();
    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("{corpus}: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        let row: Row = serde_json::from_str(&line).map_err(|e| format!("{corpus}: {e}"))?;
        if !by_guid.contains_key(&row.guid) {
            order.push(row.guid.clone());
        }
        by_guid.entry(row.guid.clone()).or_default().push(row);
    }

    let mut suspects: Vec<Suspect> = Vec::new();
    for guid in &order {
        let parts = &by_guid[guid];
        let named: Vec<&str> = parts
            .iter()
            .map(|p| p.speaker.as_str())
            .filter(|s| !is_pool(s) && *s != "narrator")
            .collect();
        if named.is_empty() {
            continue;
        }
        for (i, part) in parts.iter().enumerate() {
            if !is_pool(&part.speaker) {
                continue;
            }
            let after_narration = i > 0 && parts[i - 1].speaker == "narrator";
            let before_narration = i + 1 < parts.len() && parts[i + 1].speaker == "narrator";
            if !after_narration && !before_narration {
                continue;
            }

            // Именной персонаж рядом — источник догадки и повод для ревью.
            let mut suggested: Option<&str> = None;
            for part_j in parts.iter().take(i).rev() {
                let s = part_j.speaker.as_str();
                if !is_pool(s) && s != "narrator" {
                    suggested = Some(s);
                    break;
                }
            }
            if suggested.is_none() {
                for part_j in parts.iter().skip(i + 1).take(2) {
                    let s = part_j.speaker.as_str();
                    if !is_pool(s) && s != "narrator" {
                        suggested = Some(s);
                        break;
                    }
                }
            }
            let Some(suggested) = suggested else { continue };
            let kind = if after_narration { "fixable" } else { "ambiguous" };
            suspects.push(Suspect {
                guid: guid.clone(),
                character: parts[0].character.clone(),
                part: i,
                speaker: part.speaker.clone(),
                suggested: suggested.to_string(),
                kind: kind.to_string(),
                text: part.text.clone(),
            });
        }
    }

    if let Some(dir) = Path::new(&out).parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let mut writer = std::io::BufWriter::new(File::create(&out).map_err(|e| format!("{out}: {e}"))?);
    write!(
        writer,
        "{}",
        serde_json::to_string_pretty(&suspects).map_err(|e| format!("{out}: {e}"))?
    )
    .map_err(|e| format!("{out}: {e}"))?;

    let mut by_character: HashMap<&str, usize> = HashMap::new();
    for s in &suspects {
        *by_character.entry(s.character.as_str()).or_default() += 1;
    }
    let mut pairs: Vec<_> = by_character.into_iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1));

    let fixable = suspects.iter().filter(|s| s.kind == "fixable").count();
    let ambiguous = suspects.len() - fixable;
    println!("подозрительных частей: {}", suspects.len());
    println!("  исправит правило продолжения: {fixable} · нужен глаз (перед наррацией): {ambiguous}");
    println!("  по бакетам: {:?}", pairs.iter().take(8).collect::<Vec<_>>());
    for s in suspects.iter().take(5) {
        println!(
            "  {}… часть {} · {} → скорее {} · {}",
            &s.guid[..8],
            s.part,
            s.speaker,
            s.suggested,
            s.text.chars().take(60).collect::<String>()
        );
    }
    println!("-> {out}");
    Ok(())
}

/// `dxv lint …`
pub fn run(args: &[String]) -> Result<(), String> {
    match args.first().map(String::as_str) {
        Some("speakers") => speakers(&args[1..]),
        _ => {
            eprintln!("использование: dxv lint speakers [--corpus <file>] [--out <file>]");
            Err("неизвестная команда lint".into())
        }
    }
}
