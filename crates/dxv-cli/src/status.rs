//! `dxv status` — покрытие: что озвучим, что уже озвучено игрой, где дыры.
//!
//! Вопрос владельца (2026-12-10): «как понять, что не озвучено на en?» У игры
//! официальная озвучка есть не у всех строк: `Sound.json` содержит события
//! Wwise только для озвученных реплик (диалоги), остальное — текст без аудио.
//! Поэтому один счётчик «фраз» ничего не объясняет: нужно разложить по причинам.
//!
//! Что считаем (по `parts.<lang>.jsonl` + `Sound.json`):
//!   • `game` — у фразы есть событие в Sound.json: в игре она звучит, можно
//!     вытащить оригинал как референс или не переозвучивать;
//!   • `text-only` — события нет: игру озвучиваем МЫ, это и есть работа;
//!   • `voicing off` — каталог запретил (фразу нет смысла озвучивать);
//!   • `no cast` — спикер без голоса (такого быть не должно: карта тотальная);
//!   • `no letters` — часть без букв (только пунктуация, синтез не нужен);
//!   • `dynamic` — подстановка имени игрока: озвучим, но текстовых ключей нет;
//!   • `mismatch` — разметка `{n}` не сошлась с корпусом (фраза идёт одной частью).

use std::collections::HashSet;
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
struct Part {
    guid: String,
    lang: String,
    speaker: String,
    #[serde(default)]
    cast: Option<String>,
    text: String,
    #[serde(default)]
    dynamic: bool,
    #[serde(default)]
    mismatch: bool,
}

#[derive(Debug, Deserialize)]
struct Locale {
    strings: std::collections::HashMap<String, serde_json::Value>,
}

#[derive(Debug, Default, Serialize)]
struct Coverage {
    lang: String,
    phrases: usize,
    parts: usize,
    /// Фразы, у которых есть официальное аудио в игре (есть событие в Sound.json).
    game_voiced: usize,
    /// Фразы без аудио в игре: их озвучиваем мы.
    text_only: usize,
    /// Фразы с подстановкой имени игрока (озвучим, но текст-ключей нет).
    dynamic_phrases: usize,
    /// Части с расхождением разметки (одна часть вместо нескольких).
    mismatch_phrases: usize,
    /// Части без каста: озвучки не будет (дыра, если не ноль).
    parts_no_cast: usize,
    /// Части без букв: синтезировать нечего.
    parts_no_letters: usize,
    /// Спикеры без голоса (уникальные имена) — тревожный сигнал.
    speakers_no_cast: Vec<String>,
    /// Частей, для которых у нас УЖЕ есть файл (`--audio <папка>`).
    #[serde(skip_serializing_if = "Option::is_none")]
    parts_done: Option<usize>,
    /// Фраз, у которых есть хотя бы один файл.
    #[serde(skip_serializing_if = "Option::is_none")]
    phrases_done: Option<usize>,
}

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn has_letters(text: &str) -> bool {
    text.chars().any(char::is_alphabetic)
}

/// `dxv status coverage --lang <lang> --parts <file> --locale <Localization dir>`
fn coverage(args: &[String]) -> Result<(), String> {
    let lang = arg(args, "--lang").unwrap_or_else(|| "en".into());
    let parts_path = arg(args, "--parts").unwrap_or_else(|| format!("tmp/build/parts.{lang}.jsonl"));
    let locale_dir = arg(args, "--locale")
        .or_else(|| std::env::var("W40K_LOCALE").ok())
        .ok_or("нужен --locale <папка Localization игры> (или переменная W40K_LOCALE)")?;
    let out = arg(args, "--out");
    let audio_dir = arg(args, "--audio");

    // GUID с официальным аудио: ключи Sound.json.
    let sound_path = Path::new(&locale_dir).join("Sound.json");
    let sound_text = std::fs::read_to_string(&sound_path)
        .map_err(|e| format!("{}: {e}", sound_path.display()))?;
    let locale: Locale = serde_json::from_str(&sound_text)
        .map_err(|e| format!("{}: {e}", sound_path.display()))?;
    let voiced: HashSet<&str> = locale.strings.keys().map(String::as_str).collect();

    let file = File::open(&parts_path).map_err(|e| format!("{parts_path}: {e}"))?;
    let mut stat = Coverage {
        lang: lang.clone(),
        ..Default::default()
    };
    let mut seen_phrases: HashSet<String> = HashSet::new();
    let mut no_cast_speakers: HashSet<String> = HashSet::new();

    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("{parts_path}: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        let part: Part = serde_json::from_str(&line).map_err(|e| format!("{parts_path}: {e}"))?;
        if part.lang != lang {
            continue;
        }
        stat.parts += 1;
        if seen_phrases.insert(part.guid.clone()) {
            stat.phrases += 1;
            if voiced.contains(part.guid.as_str()) {
                stat.game_voiced += 1;
            } else {
                stat.text_only += 1;
            }
            if part.dynamic {
                stat.dynamic_phrases += 1;
            }
            if part.mismatch {
                stat.mismatch_phrases += 1;
            }
        }
        if part.cast.is_none() {
            stat.parts_no_cast += 1;
            no_cast_speakers.insert(part.speaker.clone());
        }
        if !has_letters(&part.text) {
            stat.parts_no_letters += 1;
        }
    }
    // Наш прогресс: файлы уже сгенерированных частей (`<guid>__<i>.wav`).
    if let Some(dir) = &audio_dir {
        let mut done_parts = 0usize;
        let mut done_phrases: HashSet<String> = HashSet::new();
        let mut guids = HashSet::new();
        for line in BufReader::new(File::open(&parts_path).map_err(|e| format!("{parts_path}: {e}"))?).lines() {
            let line = line.map_err(|e| format!("{parts_path}: {e}"))?;
            if line.trim().is_empty() {
                continue;
            }
            let part: Part = serde_json::from_str(&line).map_err(|e| format!("{parts_path}: {e}"))?;
            if part.lang == lang {
                guids.insert(part.guid);
            }
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let Some((guid, _)) = name.split_once("__") else { continue };
                if !(name.ends_with(".wav") || name.ends_with(".opus")) {
                    continue;
                }
                if guids.contains(guid) {
                    done_parts += 1;
                    done_phrases.insert(guid.to_string());
                }
            }
        }
        stat.parts_done = Some(done_parts);
        stat.phrases_done = Some(done_phrases.len());
    }

    stat.speakers_no_cast = {
        let mut list: Vec<String> = no_cast_speakers.into_iter().collect();
        list.sort();
        list
    };

    let pct = |n: usize| -> f64 {
        if stat.phrases == 0 {
            0.0
        } else {
            n as f64 / stat.phrases as f64 * 100.0
        }
    };

    println!("язык {}: фраз {} · частей {}", stat.lang, stat.phrases, stat.parts);
    println!(
        "  есть речь в игре (английская дорожка, Sound.json): {} ({:.1}%)",
        stat.game_voiced,
        pct(stat.game_voiced)
    );
    println!(
        "  только текст — озвучиваем сами: {} ({:.1}%)",
        stat.text_only,
        pct(stat.text_only)
    );
    println!("  с подстановкой имени игрока (dynamic): {}", stat.dynamic_phrases);
    println!("  разметка не сошлась (одна часть): {}", stat.mismatch_phrases);
    println!("части:");
    println!("  без букв (синтез не нужен): {}", stat.parts_no_letters);
    if stat.parts_no_cast == 0 {
        println!("  без голоса: 0 ✅");
    } else {
        println!(
            "  без голоса: {} ❌ спикеры: {}",
            stat.parts_no_cast,
            stat.speakers_no_cast.join(", ")
        );
    }

    if let (Some(parts_done), Some(phrases_done)) = (stat.parts_done, stat.phrases_done) {
        let left_parts = stat.parts.saturating_sub(parts_done);
        println!(
            "наше покрытие (--audio): частей {parts_done}/{} ({:.1}%) · фраз {phrases_done}/{} · осталось {} частей",
            stat.parts,
            parts_done as f64 / stat.parts.max(1) as f64 * 100.0,
            stat.phrases,
            left_parts
        );
    }

    if let Some(path) = out {
        if let Some(dir) = Path::new(&path).parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let mut writer = std::io::BufWriter::new(
            File::create(&path).map_err(|e| format!("{path}: {e}"))?,
        );
        write!(
            writer,
            "{}",
            serde_json::to_string_pretty(&stat).map_err(|e| format!("{path}: {e}"))?
        )
        .map_err(|e| format!("{path}: {e}"))?;
        println!("-> {path}");
    }
    Ok(())
}

/// `dxv status …`
pub fn run(args: &[String]) -> Result<(), String> {
    match args.first().map(String::as_str) {
        Some("coverage") => coverage(&args[1..]),
        _ => {
            eprintln!("использование: dxv status coverage --lang <en|ru|…> [--parts <file>] --locale <dir> [--audio <папка с нашими wav>] [--out <json>]");
            Err("неизвестная команда status".into())
        }
    }
}

/// Описание для `dxv --help`.
pub const ABOUT: &str = "Покрытие: что озвучим, что уже озвучено игрой, где дыры";
