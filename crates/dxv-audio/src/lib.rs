//! `dxv audio` — склейка частей фразы в одну дорожку.
//!
//! Почему в Rust: это массовая обработка WAV (35 тыс. фраз, 138 ч аудио). TS-версия
//! (`tools/phrase_assemble.mts`) звала ffmpeg на каждую фразу — на полном прогоне
//! это десятки тысяч процессов; здесь WAV читается и склеивается в памяти.
//!
//! Правила (docs/PIPELINE_PLAN.md §5):
//!   • порядок строго по `index`;
//!   • пауза 0,20 с между частями одного спикера, 0,35 с при смене спикера;
//!   • если части нет — фраза НЕ собирается (в отчёт как неполная).

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};

use serde::Deserialize;

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "audio";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Склейка частей, loudnorm, упаковка в Opus";

const SR: u32 = 48_000;
const GAP_SAME: usize = 9_600; // 0,20 с
const GAP_CHANGE: usize = 16_800; // 0,35 с

#[derive(Debug, Deserialize)]
struct Part {
    guid: String,
    index: usize,
    speaker: String,
}

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn usage() -> ! {
    eprintln!("использование: dxv audio assemble --parts <parts.jsonl> --in <dir> --out <dir>");
    std::process::exit(2);
}

/// Минимальный WAV: читаем PCM16 mono 48 кГц, остальное — ошибка (в пайплайне только такое).
fn read_wav(path: &Path) -> Result<Vec<i16>, String> {
    let data = fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if data.len() < 44 || &data[0..4] != b"RIFF" || &data[8..12] != b"WAVE" {
        return Err(format!("{}: не WAV", path.display()));
    }
    let mut pos = 12usize;
    let mut channels = 0u16;
    let mut rate = 0u32;
    let mut bits = 0u16;
    let mut body: Option<&[u8]> = None;
    while pos + 8 <= data.len() {
        let id = &data[pos..pos + 4];
        let size = u32::from_le_bytes([data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]]) as usize;
        let start = pos + 8;
        if id == b"fmt " && start + 16 <= data.len() {
            channels = u16::from_le_bytes([data[start + 2], data[start + 3]]);
            rate = u32::from_le_bytes([data[start + 4], data[start + 5], data[start + 6], data[start + 7]]);
            bits = u16::from_le_bytes([data[start + 14], data[start + 15]]);
        } else if id == b"data" {
            let end = (start + size).min(data.len());
            body = Some(&data[start..end]);
        }
        pos = start + size + (size % 2);
    }
    if channels != 1 || rate != SR || bits != 16 {
        return Err(format!(
            "{}: ожидалось mono 16 бит 48 кГц, получено {channels} кан. / {rate} Гц / {bits} бит",
            path.display()
        ));
    }
    let body = body.ok_or_else(|| format!("{}: нет data-чанка", path.display()))?;
    Ok(body
        .chunks_exact(2)
        .map(|c| i16::from_le_bytes([c[0], c[1]]))
        .collect())
}

/// RMS в dBFS: грубая, но дешёвая проверка «одна часть шепчет, другая орёт».
/// Полноценный LUFS (EBU R128) считается в `audio_post`, здесь нужен только сторож.
fn rms_dbfs(samples: &[i16]) -> f64 {
    if samples.is_empty() {
        return -120.0;
    }
    let sum: f64 = samples
        .iter()
        .map(|s| {
            let v = *s as f64 / 32768.0;
            v * v
        })
        .sum();
    let rms = (sum / samples.len() as f64).sqrt();
    if rms <= 0.0 {
        -120.0
    } else {
        20.0 * rms.log10()
    }
}

fn write_wav(path: &Path, samples: &[i16]) -> Result<(), String> {
    let mut out = BufWriter::new(File::create(path).map_err(|e| format!("{}: {e}", path.display()))?);
    let data_len = (samples.len() * 2) as u32;
    let mut header = Vec::with_capacity(44);
    header.extend_from_slice(b"RIFF");
    header.extend_from_slice(&(36 + data_len).to_le_bytes());
    header.extend_from_slice(b"WAVEfmt ");
    header.extend_from_slice(&16u32.to_le_bytes());
    header.extend_from_slice(&1u16.to_le_bytes()); // PCM
    header.extend_from_slice(&1u16.to_le_bytes()); // mono
    header.extend_from_slice(&SR.to_le_bytes());
    header.extend_from_slice(&(SR * 2).to_le_bytes());
    header.extend_from_slice(&2u16.to_le_bytes());
    header.extend_from_slice(&16u16.to_le_bytes());
    header.extend_from_slice(b"data");
    header.extend_from_slice(&data_len.to_le_bytes());
    out.write_all(&header).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut pcm = Vec::with_capacity(samples.len() * 2);
    for s in samples {
        pcm.extend_from_slice(&s.to_le_bytes());
    }
    out.write_all(&pcm).map_err(|e| format!("{}: {e}", path.display()))?;
    out.flush().map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(())
}

/// `dxv audio assemble …`
pub fn run(args: &[String]) -> Result<(), String> {
    match args.first().map(String::as_str) {
        Some("assemble") => assemble(&args[1..]),
        _ => {
            usage();
        }
    }
}

fn assemble(args: &[String]) -> Result<(), String> {
    let parts_path = arg(args, "--parts").unwrap_or_else(|| usage());
    let in_dir = PathBuf::from(arg(args, "--in").unwrap_or_else(|| usage()));
    let out_dir = PathBuf::from(arg(args, "--out").unwrap_or_else(|| usage()));
    fs::create_dir_all(&out_dir).map_err(|e| format!("{}: {e}", out_dir.display()))?;

    // guid → части (порядок по index)
    let mut by_guid: Vec<(String, Vec<Part>)> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    let file = File::open(&parts_path).map_err(|e| format!("{parts_path}: {e}"))?;
    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("{parts_path}: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        let part: Part = serde_json::from_str(&line).map_err(|e| format!("{parts_path}: {e}"))?;
        match index.get(&part.guid) {
            Some(&i) => by_guid[i].1.push(part),
            None => {
                index.insert(part.guid.clone(), by_guid.len());
                by_guid.push((part.guid.clone(), vec![part]));
            }
        }
    }

    let (mut assembled, mut incomplete, mut total_samples) = (0usize, Vec::new(), 0usize);
    let mut unbalanced = 0usize;
    for (guid, mut parts) in by_guid {
        parts.sort_by_key(|p| p.index);
        let mut tracks: Vec<Vec<i16>> = Vec::with_capacity(parts.len());
        let mut missing = false;
        for part in &parts {
            let path = in_dir.join(format!("{}__{}.wav", guid, part.index));
            match read_wav(&path) {
                Ok(samples) => tracks.push(samples),
                Err(_) => {
                    missing = true;
                    break;
                }
            }
        }
        if missing {
            incomplete.push(guid);
            continue;
        }

        // Сторож выравнивания: части должны быть нормализованы ПО ОТДЕЛЬНОСТИ
        // (loudnorm до склейки). Если разброс больше 3 дБ — одна часть шепчет,
        // другая орёт; нормализация после склейки это уже не исправит.
        let levels: Vec<f64> = tracks.iter().map(|t| rms_dbfs(t)).collect();
        let (min, max) = levels.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), v| (lo.min(*v), hi.max(*v)));
        if max - min > 3.0 {
            unbalanced += 1;
            eprintln!(
                "  ⚠ {guid}: разброс уровня частей {:.1} дБ (от {:.1} до {:.1} dBFS) — выровняй части до склейки",
                max - min, min, max
            );
        }

        let mut out: Vec<i16> = Vec::new();
        for (i, track) in tracks.iter().enumerate() {
            if i > 0 {
                let gap = if parts[i - 1].speaker == parts[i].speaker { GAP_SAME } else { GAP_CHANGE };
                out.extend(std::iter::repeat_n(0i16, gap));
            }
            out.extend_from_slice(track);
        }
        total_samples += out.len();
        write_wav(&out_dir.join(format!("{guid}.wav")), &out)?;
        assembled += 1;
    }

    println!(
        "собрано фраз: {assembled} · неполных: {} · аудио {:.1} с",
        incomplete.len(),
        total_samples as f64 / SR as f64
    );
    if unbalanced > 0 {
        eprintln!("  ⚠ фраз с невыровненными частями: {unbalanced} (сначала loudnorm по частям, потом склейка)");
    }
    if !incomplete.is_empty() {
        let report = Path::new("tmp/build/incomplete.txt");
        if let Some(dir) = report.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let mut w = BufWriter::new(File::create(report).map_err(|e| format!("{}: {e}", report.display()))?);
        for guid in &incomplete {
            writeln!(w, "{guid}").map_err(|e| format!("{}: {e}", report.display()))?;
        }
        println!("  список неполных: tmp/build/incomplete.txt");
    }
    Ok(())
}
