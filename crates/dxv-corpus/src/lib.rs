//! `dxv corpus parts` — фраза → части для любого языка.
//!
//! Почему в Rust: это разбор 51 тыс. строк корпуса и 77 тыс. строк локали на
//! каждый язык. TS годится для типов и ревью-листов, а массовые вычисления —
//! здесь (правило проекта: Rust считает, TS описывает).
//!
//! Границы частей в локали заданы разметкой `{n}...{/n}` (наррация). Спикеры
//! берутся из корпуса по позиции — там они уже решены каталогом.
//!
//! Проверено 2026-12-08/09: число частей по разметке совпадает с корпусом в
//! 99,0–100 % фраз по языкам.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Команда CLI, которую обслуживает крейт.
pub const COMMAND: &str = "corpus";

/// Короткое описание для `dxv --help`.
pub const ABOUT: &str = "Разбор игры: ruRU.json, Sound.json, blueprints-pack.bbp -> карта корпуса";

#[derive(Debug, Clone, Deserialize)]
struct CorpusRow {
    guid: String,
    character: String,
    speaker: String,
    text: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct TextPart {
    guid: String,
    character: String,
    lang: String,
    index: usize,
    speaker: String,
    #[serde(default)]
    cast: Option<String>,
    text: String,
    /// Текст, который реально уйдёт модели, если он отличается от `text`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tts: Option<String>,
    /// Текст ВСЕЙ фразы одной строкой (только на части 0) — для ключа `mappings`.
    ///
    /// Ключ нельзя собирать склейкой очищенных частей: `clean` снимает внешние
    /// кавычки с КАЖДОЙ части, а игра показывает строку целиком, и мод снимает
    /// кавычки только если они обрамляют всю строку. Склейка теряла кавычки
    /// внутри фразы — ключ не совпадал у ~30 % фраз (аудит 2026-12-09).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    phrase_text: Option<String>,
    /// В тексте есть подстановка имени игрока (`{name}`, `{petname}`): по тексту
    /// такую фразу поймать нельзя (в игре там имя), ключ не эмитим.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    dynamic: bool,
    /// РЕШЕНИЕ из каталога: подача для этой части (эмоция поверх роли).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    emotion: Option<String>,
    /// Пометка «атрибуция на ревью»: спорный случай, решает человек.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    review_speaker: Option<String>,
    /// Есть ли у фразы НАТИВНАЯ озвучка НА ЭТОМ ЯЗЫКЕ.
    ///
    /// Событие в `Sound.json` значит «у фразы есть звук», но язык звука — язык
    /// единственного дубляжа игры (сейчас `en`). Поэтому для русского каталога
    /// флаг `false` даже там, где событие есть: английская дорожка не отменяет
    /// синтез. Когда у языка появится свой дубляж, флаг сам станет `true`.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    native_audio: bool,
    /// Флаг «разметка не сошлась»: при чтении может отсутствовать (skip при записи).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    mismatch: bool,
}

/// Мост решений (`tmp/build/catalog.<lang>.jsonl`, генерируется `tools/emit_catalog.mts`).
///
/// Здесь только решения человека: `voicing`, `speakerOverride`, `emotion`. Текст и
/// подсказки пайплайна остаются в `parts.<lang>.jsonl` — каталог не второй источник
/// текста, иначе они разъедутся.
#[derive(Debug, Default, Deserialize)]
struct CatalogEntry {
    #[serde(default)]
    voicing: Option<String>,
    #[serde(default)]
    parts: Vec<CatalogPartDecision>,
}

#[derive(Debug, Default, Deserialize)]
struct CatalogPartDecision {
    index: usize,
    #[serde(default, rename = "speakerOverride")]
    speaker_override: Option<String>,
    #[serde(default)]
    emotion: Option<String>,
}

impl CatalogEntry {
    fn part(&self, index: usize) -> Option<&CatalogPartDecision> {
        self.parts.iter().find(|p| p.index == index)
    }

    fn silenced(&self) -> bool {
        self.voicing.as_deref() == Some("off")
    }
}

fn read_catalog(path: &Path) -> Result<HashMap<String, CatalogEntry>, String> {
    let file = File::open(path).map_err(|e| format!("{path:?}: {e}"))?;
    let mut out = HashMap::new();
    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("{path:?}: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        #[derive(Deserialize)]
        struct Row {
            guid: String,
            #[serde(flatten)]
            entry: CatalogEntry,
        }
        let row: Row = serde_json::from_str(&line).map_err(|e| format!("{path:?}: {e}"))?;
        out.insert(row.guid, row.entry);
    }
    Ok(out)
}

/// Подача: роль + эмоция через запятую — ровно как `descriptionWithEmotion` в TS.
fn description_with_emotion(description: &str, emotion: Option<&str>) -> String {
    let base = description.trim().trim_end_matches('.');
    let mut extra = emotion.unwrap_or("").trim();
    extra = extra.strip_prefix(',').unwrap_or(extra);
    extra = extra.strip_suffix(',').unwrap_or(extra).trim();
    if extra.is_empty() {
        base.to_string()
    } else {
        format!("{base}, {extra}")
    }
}

/// Мост TS → Rust (`tmp/build/bridge.json`, генерируется `tools/emit_bridge.mts`).
#[derive(Deserialize)]
struct Bridge {
    /// код языка → файл локали игры (`ru` → `ruRU.json`)
    languages: HashMap<String, LangInfo>,
    /// спикер → каст (`null` = не озвучиваем)
    casts: HashMap<String, Option<String>>,
    /// каст → настройки голоса (роль, рефы, пул, параметры)
    #[serde(default)]
    voice: HashMap<String, VoiceConfig>,
}

#[derive(Deserialize)]
struct VoiceConfig {
    prompt: String,
    engine: String,
    params: Params,
    #[serde(default)]
    denoise: Option<bool>,
    #[serde(default)]
    refs: HashMap<String, RefPath>,
    #[serde(default)]
    pool: Vec<PoolRef>,
}

#[derive(Deserialize)]
struct Params {
    cfg: f64,
    steps: u32,
}

#[derive(Deserialize)]
struct RefPath {
    path: String,
}

#[derive(Deserialize)]
struct PoolRef {
    path: String,
    #[serde(default)]
    denoise: Option<bool>,
}

#[derive(Deserialize)]
struct LangInfo {
    #[allow(dead_code)]
    game: String,
    file: String,
    /// Есть ли у языка нативная озвучка (официальный дубляж).
    #[serde(default)]
    dub: bool,
}

#[derive(Deserialize)]
struct Locale {
    strings: HashMap<String, LocaleEntry>,
}

#[derive(Deserialize)]
struct LocaleEntry {
    #[serde(rename = "Text", default)]
    text: String,
}

/// Разбор аргументов вида `--flag value`.
fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn usage() -> ! {
    eprintln!(
        "использование: dxv corpus parts --lang <ru|en|…> --corpus <corpus.jsonl> \
         --locale <Localization dir> [--bridge tmp/build/bridge.json] [--out parts.<lang>.jsonl] [--guid <g>] [--limit N]"
    );
    std::process::exit(2);
}

/// Текст локали → куски: наррация в `{n}...{/n}`, остальное — реплики.
fn split_markup(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while let Some(open) = text[pos..].find("{n}") {
        let open = pos + open;
        let Some(close_rel) = text[open..].find("{/n}") else { break };
        let close = open + close_rel;
        let before = &text[pos..open];
        if !before.trim().is_empty() {
            out.push(before);
        }
        let inner = &text[open + 3..close];
        if !inner.trim().is_empty() {
            out.push(inner);
        }
        pos = close + 4;
    }
    let tail = &text[pos..];
    if !tail.trim().is_empty() {
        out.push(tail);
    }
    out
}

/// `--player-gender m|f` → пол для подстановок `{mf|…}` (по умолчанию мужской).
fn player_gender(args: &[String]) -> PlayerGender {
    arg(args, "--player-gender")
        .and_then(|value| PlayerGender::parse(&value))
        .unwrap_or(PlayerGender::Male)
}

/// Пол игрока для подстановок `{mf|муж|жен}` и `{rt_mf||ка}`.
///
/// Разметка игры разводит формы по полу Лорд-капитана: `{mf|Его|Ее} Светлость`,
/// `наследни{mf|к|ца}`. Это НЕ служебные ссылки — внутри лежат произносимые слова,
/// поэтому их нельзя выкидывать вместе со скобками (иначе получается «наследни
/// величайшего протектората»). Решение проекта: берём мужскую форму (индекс 0),
/// потому что она же стоит первой в разметке; пол при озвучке фиксирован.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlayerGender {
    Male,
    Female,
}

impl PlayerGender {
    fn index(self) -> usize {
        match self {
            Self::Male => 0,
            Self::Female => 1,
        }
    }

    /// Разбор аргумента `--player-gender m|f` (по умолчанию мужской).
    fn parse(value: &str) -> Option<Self> {
        match value {
            "m" | "male" | "м" => Some(Self::Male),
            "f" | "female" | "ж" => Some(Self::Female),
            _ => None,
        }
    }
}

/// Заглушка вместо имени игрока/клички питомца — по языку.
///
/// В игре тут подставляется имя, выбранное игроком, поэтому для озвучки нужна
/// заглушка (решение владельца 2026-12-09: «Кэп» и «Пет»). Заглушка обязана быть
/// на языке текста: в английской строке «Кэп» читается как кириллица.
fn placeholder(lang: &str, pet: bool) -> &'static str {
    match (lang, pet) {
        ("ru", false) => "Кэп",
        ("ru", true) => "Пет",
        // В китайской локали к игроку обращаются «舰长» (капитан) — латинское
        // «Cap» внутри иероглифов читается как мусор.
        ("zh", false) => "舰长",
        ("zh", true) => "宠物",
        ("ja", false) => "艦長",
        ("ja", true) => "ペット",
        (_, false) => "Cap",
        (_, true) => "Pet",
    }
}

/// Что даёт одна группа разметки `{…}`.
///
/// Различие принципиальное: `{g|Ключ}текст{/g}` — служебная ссылка (текст снаружи),
/// а `{mf|Его|Ее}` и `{nc|вариант|вариант}` — сам текст ВНУТРИ. Первое снимаем,
/// второе обязаны подставить, иначе теряются произносимые слова.
fn resolve_group<'a>(inner: &'a str, gender: PlayerGender, lang: &str) -> &'a str {
    if inner.starts_with('/') {
        return ""; // закрывающий тег: {/g}, {/d}, {/n}
    }
    // Имя игрока и кличка питомца — ПРОИЗНОСИМЫЕ слова, а не служебные: в игре
    // подставляется имя, выбранное игроком. Для озвучки берём заглушки (решение
    // владельца 2026-12-09): «Кэп» и «Пет». По тексту такие фразы всё равно не
    // матчатся (в игре другое имя) — они помечаются `dynamic`, ключ не эмитится.
    if inner == "name" || inner == "rt_name" {
        return placeholder(lang, false);
    }
    if inner == "petname" {
        return placeholder(lang, true);
    }
    let Some((name, args)) = inner.split_once('|') else {
        return ""; // {n}, {i}, {br} — служебное
    };
    match name {
        // Подстановка по полу игрока: {mf|Его|Ее}, {rt_mf||ка}.
        "mf" | "rt_mf" => args.split('|').nth(gender.index()).unwrap_or(""),
        // Условная наррация: {nc|вариант1|вариант2} — берём первый вариант.
        "nc" => args.split('|').next().unwrap_or(""),
        // Ссылки и плейсхолдеры: {g|…}, {d|…}, {uip|…}, {bind|…} — содержимое служебное.
        _ => "",
    }
}

/// Снять разметку, СОХРАНИВ текст, который она несёт (`{mf|…}`, `{nc|…}`).
fn strip_markup(text: &str, gender: PlayerGender, lang: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after = &rest[open + 1..];
        let Some(close) = after.find('}') else {
            out.push_str(&rest[open..]); // незакрытая скобка — оставляем как есть
            return out;
        };
        out.push_str(resolve_group(&after[..close], gender, lang));
        rest = &after[close + 1..];
    }
    out.push_str(rest);
    out
}

/// Снятие префикса спикера — зеркало `runtime/Main.cs::normSpeakerPrefix`.
///
/// Игра присылает барки как `Кунрад Войгтвир: "…"`, и мод снимает этот префикс,
/// прежде чем искать ключ. Правило узкое: до 60 символов, двоеточие, сразу за ним
/// кавычка. Широкое «всё до первого двоеточия» резало обычные фразы (аудит 2026-12-09:
/// 1 367 фраз теряли ключ).
///
/// Зачем это в пайплайне: ключ должен быть равен тому, что вычислит мод. Для
/// фразы «Абеляр бурчит: "…"» мод снимает префикс, значит и наш ключ — без него.
/// Текст для синтеза при этом остаётся полным (наррацию читает рассказчик).
fn strip_speaker_prefix(text: &str) -> &str {
    let Some(colon) = text.find(':') else {
        return text;
    };
    // `find` даёт БАЙТОВОЕ смещение, а ограничение в правиле — в символах:
    // кириллица занимает 2 байта, поэтому «45 символов» = 80 байт.
    let head = &text[..colon];
    if head.is_empty() || head.chars().count() > 60 {
        return text;
    }
    // ВАЖНО: contains([..]) у char-массива ищет ПОСЛЕДОВАТЕЛЬНОСТЬ, а не любой
    // из символов — проверяем по одному.
    if head.contains('\n') || head.contains('\r') || head.contains(':') {
        return text;
    }
    let rest = text[colon + 1..].trim_start();
    let quoted = rest.starts_with('"')
        || rest.starts_with('«')
        || rest.starts_with('„')
        || rest.starts_with('“');
    if quoted {
        rest
    } else {
        text
    }
}

/// Висячая пунктуация после вырезанной подстановки: «контролировать, !» → «контролировать!».
///
/// Запятая перед `!`/`?` не встречается в нормальном тексте, а появляется ровно
/// там, где вырезали `{name}`/`{petname}`. Многоточие НЕ трогаем: «Нет, ...» —
/// законная пунктуация.
fn tidy_dangling(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == ',' {
            let mut look = chars.clone();
            let mut spaces = 0usize;
            while look.peek() == Some(&' ') {
                look.next();
                spaces += 1;
            }
            if spaces <= 1 && matches!(look.peek(), Some('!') | Some('?')) {
                continue;
            }
        }
        out.push(c);
    }
    out
}

/// Есть ли в строке буква (части из одной пунктуации синтезировать бессмысленно).
pub fn has_letters(text: &str) -> bool {
    text.chars().any(char::is_alphabetic)
}

/// Подстановки имени игрока/питомца: по тексту такие фразы не матчатся.
fn has_dynamic_name(text: &str) -> bool {
    ["{name}", "{petname}", "{rt_name}"]
        .iter()
        .any(|tag| text.contains(tag))
}

/// Мягкая чистка: разметка, лишние пробелы, висячие кавычки по краям.
///
/// `strip_prefix` — снимать ли префикс спикера. Он нужен ТОЛЬКО для ключа
/// (`key_text`): мод снимает префикс перед поиском, а текст для синтеза должен
/// остаться полным (наррацию читает рассказчик).
fn clean_impl(text: &str, gender: PlayerGender, strip_prefix: bool, lang: &str) -> String {
    // TMP-теги `<align="center">…</align>` — их снимает и мод, и TS-нормализатор.
    let text = {
        let mut out = String::with_capacity(text.len());
        let mut in_tag = false;
        for c in text.chars() {
            match c {
                '<' => in_tag = true,
                '>' if in_tag => in_tag = false,
                _ if !in_tag => out.push(c),
                _ => {}
            }
        }
        out
    };
    let stripped = strip_markup(&text, gender, lang);
    // Порядок как в моде: префикс спикера → пробелы → внешние кавычки.
    let stripped = if strip_prefix {
        strip_speaker_prefix(&stripped).to_string()
    } else {
        stripped
    };
    let s = if strip_prefix { stripped } else { tidy_dangling(&stripped) };
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut s = s.trim().to_string();
    // Кавычки — ровно как в моде и TS: снимаем ТОЛЬКО если строка целиком в них
    // («Текст». → Текст.), точку сохраняем. Иначе «Лорд-капитан...» Пауза.
    // остаётся как есть — иначе ключ в mappings не совпадёт с тем, что видит игра.
    let mut chars: Vec<char> = s.chars().collect();
    while chars.last().map_or(false, |c| c.is_whitespace()) {
        chars.pop();
    }
    let mut period = false;
    if chars.last() == Some(&'.') {
        period = true;
        chars.pop();
    }
    let open = chars.first().copied();
    let close = chars.last().copied();
    let is_wrapped = matches!(open, Some(c) if "«\"“„".contains(c))
        && matches!(close, Some(c) if "»\"”".contains(c));
    if is_wrapped && chars.len() > 2 {
        chars.remove(0);
        chars.pop();
    }
    if period {
        chars.push('.');
    }
    s = chars.into_iter().collect();
    s.trim().to_string()
}

/// Текст части: полный, без снятия префикса (его читает модель).
fn clean(text: &str, gender: PlayerGender, lang: &str) -> String {
    clean_impl(text, gender, false, lang)
}

/// Ключ поиска: ровно то, что вычислит мод (`runtime/Main.cs::NormalizeText`).
fn key_text(text: &str, gender: PlayerGender, lang: &str) -> String {
    clean_impl(text, gender, true, lang)
}

fn read_corpus(path: &Path, only: Option<&str>) -> Result<Vec<CorpusRow>, String> {
    let file = File::open(path).map_err(|e| format!("корпус: {e}"))?;
    let mut rows = Vec::new();
    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("корпус: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        let row: CorpusRow = serde_json::from_str(&line).map_err(|e| format!("корпус: {e}"))?;
        if let Some(g) = only {
            if row.guid != g {
                continue;
            }
        }
        rows.push(row);
    }
    Ok(rows)
}

fn read_bridge(path: &Path) -> Result<Bridge, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("bridge.json: {e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("bridge.json: {e}"))
}

/// Путь к файлу локали: имя берём из моста, а не из своей таблицы — иначе
/// список языков будет жить в двух местах и разъедется.
fn locale_path(dir: &Path, bridge: &Bridge, lang: &str) -> Result<PathBuf, String> {
    let info = bridge
        .languages
        .get(lang)
        .ok_or_else(|| format!("язык {lang} не описан в bridge.json (есть: {:?})", bridge.languages.keys().collect::<Vec<_>>()))?;
    Ok(dir.join(&info.file))
}

/// Чистка текста для СИНТЕЗА (не для отображения!).
///
/// Мод сравнивает с игрой нормализованный текст, а модель читает то, что мы ей
/// дадим. Для модели вредны: кавычки (читает как паузу или артефакт), длинное
/// тире между словами (ломает интонацию), нагромождение знаков. Многоточие
/// наоборот полезно — это естественная пауза.
fn tts_clean(text: &str) -> String {
    let mut s: String = text
        .chars()
        .filter(|c| !"\"«»„“”".contains(*c))
        .collect();
    // «слово — слово» → «слово, слово»
    s = s.replace(" — ", ", ").replace(" – ", ", ");
    // пробел перед знаком препинания
    for mark in [",", ".", "!", "?", ";", ":"] {
        s = s.replace(&format!(" {mark}"), mark);
    }
    // Схлопываем нагромождение знаков: `!!!` → `!`, `?!` → `?`,
    // `.....` → `...` (три точки — это пауза, их оставляем).
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '.' {
            let mut dots = 1;
            while chars.peek() == Some(&'.') {
                chars.next();
                dots += 1;
            }
            out.push_str(if dots >= 3 { "..." } else { "." });
        } else if c == '!' || c == '?' {
            let keep = c;
            while matches!(chars.peek(), Some('!') | Some('?')) {
                chars.next();
            }
            out.push(keep);
        } else {
            out.push(c);
        }
    }
    s = out;
    s.split_whitespace().collect::<Vec<_>>().join(" ").trim().to_string()
}

/// `tts`, если он отличается от отображаемого текста (иначе поле не нужно).
fn tts_or_none(display: &str) -> Option<String> {
    let tts = tts_clean(display);
    if tts == display { None } else { Some(tts) }
}

/// `dxv corpus show --guid <g> [--locale <dir>] [--langs ru,en]` — показать фразу.
fn show(args: &[String]) -> Result<(), String> {
    let guid = arg(args, "--guid").unwrap_or_else(|| {
        eprintln!("использование: dxv corpus show --guid <guid> --corpus <corpus.jsonl> [--locale <dir>] [--langs ru,en]");
        std::process::exit(2)
    });
    let corpus = arg(args, "--corpus").ok_or("нужен --corpus")?;
    let locale_dir = arg(args, "--locale");
    let langs: Vec<String> = arg(args, "--langs")
        .unwrap_or_else(|| "ru".to_string())
        .split(',')
        .map(|s| s.trim().to_string())
        .collect();

    let bridge = read_bridge(Path::new(&arg(args, "--bridge").unwrap_or_else(|| "tmp/build/bridge.json".into())))?;
    let gender = player_gender(args);
    let rows = read_corpus(Path::new(&corpus), Some(&guid))?;
    if rows.is_empty() {
        return Err(format!("фраза {guid} не найдена в корпусе"));
    }
    println!("GUID:   {guid}");
    println!("бакет:  {}", rows[0].character);
    println!("частей: {}
", rows.len());
    println!("ЧАСТИ (источник истины — корпус):");
    for (i, row) in rows.iter().enumerate() {
        println!("  {i}) {:<20} | {}", row.speaker, row.text);
    }

    if let Some(dir) = locale_dir {
        for lang in &langs {
            let text = std::fs::read_to_string(locale_path(Path::new(&dir), &bridge, lang)?)
                .map_err(|e| format!("локаль {lang}: {e}"))?;
            let locale: Locale = serde_json::from_str(&text).map_err(|e| format!("локаль {lang}: {e}"))?;
            let Some(entry) = locale.strings.get(&guid) else {
                println!("
[{lang}] текста нет");
                continue;
            };
            let chunks = split_markup(&entry.text);
            let mark = if chunks.len() == rows.len() { "✓" } else { "✗ не сходится" };
            println!("
[{lang}] разметка даёт частей: {} {mark}", chunks.len());
            for (i, chunk) in chunks.iter().enumerate() {
                let speaker = rows.get(i).map(|r| r.speaker.as_str()).unwrap_or("?");
                println!("  {i}) {speaker:<20} | {}", clean(chunk, gender, lang));
            }
        }
    }
    Ok(())
}


/// Одно задание для воркера. Формат — мост в Python (единственное место, где JSON оправдан).
#[derive(Debug, Serialize)]
struct Job {
    id: String,
    cast: String,
    guid: String,
    lang: String,
    speaker: String,
    prompt: String,
    payload: String,
    #[serde(rename = "refPath")]
    ref_path: String,
    denoise: bool,
    engine: String,
    cfg: f64,
    steps: u32,
    #[serde(rename = "outPath")]
    out_path: String,
}

/// Хеш как в `refForGuid` (TS): hash = hash*31 + codepoint, 32-бит без знака.
/// Нужен, чтобы Rust и TS выбирали ОДИН и тот же голос пула для одной реплики.
fn pool_index(guid: &str, len: usize) -> usize {
    let mut hash: u32 = 0;
    for ch in guid.chars() {
        hash = hash.wrapping_mul(31).wrapping_add(ch as u32);
    }
    (hash as usize) % len
}

/// Спорные части: массовка ПЕРЕД наррацией рядом с именным персонажем.
///
/// Такие случаи НЕ исправляем автоматически: «Generic Male NPC → narrator →
/// Cassia» может быть валидной репликой безымянного NPC, обращённой к Кассии,
/// а может быть той же ошибкой атрибуции. Возвращаем индексы — их помечаем в
/// шаблоне как «на ревью», чтобы человек решил.
pub fn ambiguous_parts(speakers: &[String]) -> Vec<usize> {
    let mut out = Vec::new();
    for i in 0..speakers.len() {
        if !is_pool(&speakers[i]) {
            continue;
        }
        let before_narration = i + 1 < speakers.len() && speakers[i + 1] == "narrator";
        if !before_narration {
            continue;
        }
        let named_nearby = speakers
            .iter()
            .enumerate()
            .any(|(j, s)| j != i && !is_pool(s) && s != "narrator");
        if named_nearby {
            out.push(i);
        }
    }
    out
}

/// Есть ли у фразы нативная озвучка НА ЭТОМ ЯЗЫКЕ.
///
/// Событие в `Sound.json` значит «звук есть», но звук принадлежит языку дубляжа.
/// Английская дорожка в русском каталоге — это НЕ нативная озвучка: флаг
/// считается только при совпадении языка дубляжа с языком каталога.
pub fn native_audio_flag(dub_lang: Option<&str>, lang: &str, voiced: bool) -> bool {
    voiced && dub_lang == Some(lang)
}

fn is_pool(speaker: &str) -> bool {
    speaker.starts_with("Generic ") && speaker.ends_with("NPC")
}

/// Правило «продолжение после наррации» (найдено на дефекте 016a7e79).
///
/// В игре реплика часто устроена так: «Голос_1 …» {n}наррация{/n} «Голос_1 …».
/// Если атрибуция второй половины уехала в массовку (`Generic … NPC`), а рядом
/// говорит именной персонаж — это почти наверняка он же, а не толпа.
///
/// Правило узкое: трогаем ТОЛЬКО части, помеченные массовкой, и только если
/// рядом (в пределах двух частей) есть именной персонаж. Диалоги «A → наррация →
/// B» не затрагиваются: там у части уже стоит именной спикер.
pub fn fix_continuation(speakers: &mut [String]) -> usize {
    let mut fixed = 0;
    for i in 1..speakers.len() {
        // Правило работает ТОЛЬКО вперёд: часть идёт сразу после наррации.
        // Обратный случай (реплика ПЕРЕД наррацией) трогать нельзя: там массовка
        // может обращаться к именному персонажу («Ты правда готова пожертвовать…»
        // говорит NPC Кассии, а не Кассия).
        if speakers[i - 1] != "narrator" || !is_pool(&speakers[i]) {
            continue;
        }
        let mut source: Option<String> = None;
        for j in (0..i - 1).rev() {
            let s = &speakers[j];
            if !is_pool(s) && s != "narrator" {
                source = Some(s.clone());
                break;
            }
        }
        if let Some(speaker) = source {
            speakers[i] = speaker;
            fixed += 1;
        }
    }
    fixed
}

/// `dxv corpus jobs` — части → задания для воркера.
fn jobs(args: &[String]) -> Result<(), String> {
    let parts_path = arg(args, "--parts").ok_or("нужен --parts")?;
    let bridge_path = arg(args, "--bridge").unwrap_or_else(|| "tmp/build/bridge.json".into());
    let lang = arg(args, "--lang").unwrap_or_else(|| "ru".into());
    let out_path = arg(args, "--out").unwrap_or_else(|| "tmp/build/jobs.json".into());
    let only_path = arg(args, "--only");

    let bridge = read_bridge(Path::new(&bridge_path))?;
    let only: Option<std::collections::HashSet<String>> = match only_path {
        Some(path) => {
            let text = std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))?;
            let list: Vec<String> = serde_json::from_str(&text).map_err(|e| format!("{path}: {e}"))?;
            Some(list.into_iter().collect())
        }
        None => None,
    };

    let file = File::open(&parts_path).map_err(|e| format!("{parts_path}: {e}"))?;
    let mut result: Vec<Job> = Vec::new();
    let (mut skipped_no_cast, mut skipped_no_voice, mut skipped_filter, mut skipped_empty, mut skipped_native) =
        (0usize, 0usize, 0usize, 0usize, 0usize);
    // `--skip-native` — не синтезировать там, где есть официальная озвучка языка
    // (сейчас это только en: 5 089 фраз). Флаг в самой части ставит `parts`.
    let skip_native = args.iter().any(|a| a == "--skip-native");

    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| format!("{parts_path}: {e}"))?;
        if line.trim().is_empty() {
            continue;
        }
        let part: TextPart = serde_json::from_str(&line).map_err(|e| format!("{parts_path}: {e}"))?;
        if part.lang != lang {
            continue;
        }
        if let Some(set) = &only {
            if !set.contains(&part.guid) {
                skipped_filter += 1;
                continue;
            }
        }
        // Пропускаем только если дорожка на НУЖНОМ языке (флаг уже это учитывает).
        if skip_native && part.native_audio {
            skipped_native += 1;
            continue;
        }
        // Части из одной пунктуации («.», «?», «"".») модели нечего читать.
        if !has_letters(&part.text) {
            skipped_empty += 1;
            continue;
        }
        // Каст выбирается по СПИКЕРУ части, а не по бакету каталога.
        let cast = match bridge.casts.get(&part.speaker) {
            Some(Some(cast)) => cast.clone(),
            Some(None) => {
                skipped_no_cast += 1;
                continue;
            }
            None => {
                skipped_no_cast += 1;
                continue;
            }
        };
        let Some(voice) = bridge.voice.get(&cast) else {
            skipped_no_voice += 1;
            continue;
        };

        // Референс: пул → по хешу GUID; иначе — реф языка.
        let (ref_path, ref_denoise) = if !voice.pool.is_empty() {
            let idx = pool_index(&part.guid, voice.pool.len());
            let entry = &voice.pool[idx];
            (entry.path.clone(), entry.denoise)
        } else {
            // Реф может быть только под один язык (сейчас все рефы — английская
            // речь актёров: клонирование кросс-языковое). Если рефа под нужный язык
            // нет, берём базовый (`ru`) или первый по алфавиту — иначе озвучка
            // любого второго языка упиралась бы в «без голоса».
            let pick = voice
                .refs
                .get(&lang)
                .or_else(|| voice.refs.get("ru"))
                .or_else(|| {
                    let mut keys: Vec<&String> = voice.refs.keys().collect();
                    keys.sort();
                    keys.first().and_then(|key| voice.refs.get(*key))
                });
            match pick {
                Some(r) => (r.path.clone(), None),
                None => {
                    skipped_no_voice += 1;
                    continue;
                }
            }
        };
        let denoise = ref_denoise.or(voice.denoise).unwrap_or(false);

        // Payload по контракту: "(описание)текст". Подача = роль + эмоция из
        // каталога; точку в конце снимаем, как это делает TS, иначе формат разъедется.
        let description = description_with_emotion(&voice.prompt, part.emotion.as_deref());
        let text = part.tts.clone().unwrap_or_else(|| part.text.clone());
        let payload = format!("({description}){text}");

        result.push(Job {
            id: format!("{}__{}", part.guid, part.index),
            cast: cast.clone(),
            guid: part.guid.clone(),
            lang: lang.clone(),
            speaker: part.speaker.clone(),
            prompt: description,
            payload,
            ref_path,
            denoise,
            engine: voice.engine.clone(),
            cfg: voice.params.cfg,
            steps: voice.params.steps,
            out_path: format!("tmp/work/parts/{}/{}__{}.wav", lang, part.guid, part.index),
        });
    }

    if let Some(dir) = Path::new(&out_path).parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(&out_path, serde_json::to_vec_pretty(&result).unwrap()).map_err(|e| format!("{out_path}: {e}"))?;
    println!(
        "заданий: {} · пропущено: без каста {skipped_no_cast}, без голоса {skipped_no_voice}, не из фильтра {skipped_filter}, без букв {skipped_empty}, с нативной озвучкой {skipped_native}",
        result.len()
    );
    println!("-> {out_path}");
    Ok(())
}

/// `dxv corpus parts …`
pub fn run(args: &[String]) -> Result<(), String> {
    match args.first().map(String::as_str) {
        Some("jobs") => return jobs(&args[1..]),
        Some("show") => return show(&args[1..]),
        Some("parts") => {}
        _ => usage(),
    }
    let args = &args[1..];
    let lang = arg(args, "--lang").unwrap_or_else(|| usage());
    let corpus = arg(args, "--corpus").unwrap_or_else(|| usage());
    let locale_dir = arg(args, "--locale").unwrap_or_else(|| usage());
    let bridge_path = arg(args, "--bridge").unwrap_or_else(|| "tmp/build/bridge.json".to_string());
    let out = arg(args, "--out").unwrap_or_else(|| format!("tmp/build/parts.{lang}.jsonl"));
    let only = arg(args, "--guid");
    let limit: usize = arg(args, "--limit").and_then(|v| v.parse().ok()).unwrap_or(0);
    let gender = player_gender(args);
    // Решения человека (мост из `data/catalog/<lang>/*.mts`). Без него правки в
    // каталоге не влияли бы на синтез — а именно каталог и есть источник решений.
    let catalog = match arg(args, "--catalog") {
        Some(path) => read_catalog(Path::new(&path))?,
        None => HashMap::new(),
    };

    let rows = read_corpus(Path::new(&corpus), only.as_deref())?;
    let bridge = read_bridge(Path::new(&bridge_path))?;
    let casts = &bridge.casts;
    let locale_text = std::fs::read_to_string(locale_path(Path::new(&locale_dir), &bridge, &lang)?)
        .map_err(|e| format!("локаль {lang}: {e}"))?;
    let locale: Locale = serde_json::from_str(&locale_text).map_err(|e| format!("локаль {lang}: {e}"))?;

    // Нативная озвучка: событие игры есть у фразы + у языка есть официальный
    // дубляж. Сейчас дубляж только у `en`; когда приедет русский — флаг в мосте
    // (`languages[lang].dub`) переключится, и те же фразы станут «озвученными».
    // Язык нативной дорожки: тот, у которого есть официальный дубляж. Сейчас
    // это en — единственный дубляж игры.
    let dub_lang: Option<String> = bridge
        .languages
        .iter()
        .find(|(_, info)| info.dub)
        .map(|(code, _)| code.clone());
    // Дубляж именно ЭТОГО языка (а не «какой-нибудь есть»).
    let dub_here = dub_lang.as_deref() == Some(lang.as_str());
    let native_voiced: std::collections::HashSet<String> = if dub_here {
        let sound_path = Path::new(&locale_dir).join("Sound.json");
        let text = std::fs::read_to_string(&sound_path)
            .map_err(|e| format!("{}: {e}", sound_path.display()))?;
        let value: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| format!("{}: {e}", sound_path.display()))?;
        value["strings"]
            .as_object()
            .map(|map| map.keys().cloned().collect())
            .unwrap_or_default()
    } else {
        std::collections::HashSet::new()
    };

    // guid → части в порядке появления (порядок корпуса = порядок реплики)
    let mut by_guid: Vec<(String, Vec<CorpusRow>)> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    for row in rows {
        match index.get(&row.guid) {
            Some(&i) => by_guid[i].1.push(row),
            None => {
                index.insert(row.guid.clone(), by_guid.len());
                by_guid.push((row.guid.clone(), vec![row]));
            }
        }
    }

    // Правило продолжения: правим атрибуцию частей-«массовки» рядом с именными.
    // Отключается флагом `--no-fix-continuation` (для аудита «как есть»).
    let fix = !args.iter().any(|a| a == "--no-fix-continuation");
    let mut continuation_fixed = 0usize;
    let mut ambiguous_total = 0usize;
    let mut ambiguous_by_guid: HashMap<String, Vec<usize>> = HashMap::new();
    if fix {
        for (_, parts) in by_guid.iter_mut() {
            let mut speakers: Vec<String> = parts.iter().map(|p| p.speaker.clone()).collect();
            let fixed = fix_continuation(&mut speakers);
            if fixed > 0 {
                continuation_fixed += fixed;
                for (part, speaker) in parts.iter_mut().zip(speakers.clone()) {
                    part.speaker = speaker;
                }
            }
            // Спорные случаи считаем уже ПОСЛЕ автофикса: то, что правило не
            // тронуло (массовка перед наррацией), идёт на ревью человеку.
            let after: Vec<String> = parts.iter().map(|p| p.speaker.clone()).collect();
            let ambiguous = ambiguous_parts(&after);
            if !ambiguous.is_empty() {
                ambiguous_total += ambiguous.len();
                ambiguous_by_guid.insert(parts[0].guid.clone(), ambiguous);
            }
        }
    }

    let mut writer = BufWriter::new(File::create(&out).map_err(|e| format!("{out}: {e}"))?);
    let (mut written, mut mismatch, mut missing, mut silenced) = (0usize, 0usize, 0usize, 0usize);
    let mut native = 0usize;
    let mut phrases = 0usize;

    for (guid, parts) in &by_guid {
        if limit > 0 && phrases >= limit {
            break;
        }
        let decision = catalog.get(guid);
        if decision.is_some_and(CatalogEntry::silenced) {
            silenced += 1;
            continue;
        }
        let Some(entry) = locale.strings.get(guid) else {
            missing += 1;
            continue;
        };
        phrases += 1;
        if native_voiced.contains(guid) {
            native += 1;
        }
        let chunks = split_markup(&entry.text);

        if chunks.len() != parts.len() {
            mismatch += 1;
            let first = &parts[0];
            let part = TextPart {
                guid: guid.clone(),
                character: first.character.clone(),
                lang: lang.clone(),
                index: 0,
                speaker: first.speaker.clone(),
                cast: casts.get(&first.speaker).cloned().flatten(),
                text: clean(&entry.text, gender, &lang),
                tts: tts_or_none(&clean(&entry.text, gender, &lang)),
                phrase_text: Some(key_text(&entry.text, gender, &lang)),
                dynamic: has_dynamic_name(&entry.text),
                native_audio: native_audio_flag(dub_lang.as_deref(), &lang, native_voiced.contains(guid)),
                emotion: decision.and_then(|d| d.part(0)).and_then(|p| p.emotion.clone()),
                review_speaker: None,
                mismatch: true,
            };
            writeln!(writer, "{}", serde_json::to_string(&part).unwrap())
                .map_err(|e| format!("{out}: {e}"))?;
            written += 1;
            continue;
        }

        // Текст всей фразы одной строкой — ключ `mappings` строится из него,
        // а не из склейки частей (иначе теряются внутренние кавычки).
        // Ключ = то, что вычислит мод: префикс спикера снимается ДО кавычек.
        let phrase_text = key_text(&entry.text, gender, &lang);
        let dynamic = has_dynamic_name(&entry.text);

        for (i, (chunk, row)) in chunks.iter().zip(parts.iter()).enumerate() {
            let shown = clean(chunk, gender, &lang);
            let chosen = decision.and_then(|d| d.part(i));
            let speaker = chosen
                .and_then(|p| p.speaker_override.clone())
                .unwrap_or_else(|| row.speaker.clone());
            let part = TextPart {
                guid: guid.clone(),
                character: row.character.clone(),
                lang: lang.clone(),
                index: i,
                cast: casts.get(&speaker).cloned().flatten(),
                speaker,
                tts: tts_or_none(&shown),
                text: shown,
                phrase_text: (i == 0).then(|| phrase_text.clone()),
                dynamic,
                native_audio: native_audio_flag(dub_lang.as_deref(), &lang, native_voiced.contains(guid)),
                emotion: chosen.and_then(|p| p.emotion.clone()),
                review_speaker: ambiguous_by_guid
                    .get(guid)
                    .filter(|list| list.contains(&i))
                    .map(|_| "атрибуция: массовка перед наррацией рядом с именным — проверить".to_string()),
                mismatch: false,
            };
            writeln!(writer, "{}", serde_json::to_string(&part).unwrap())
                .map_err(|e| format!("{out}: {e}"))?;
            written += 1;
        }
    }
    writer.flush().map_err(|e| format!("{out}: {e}"))?;

    println!("язык {lang}: частей {written} · фраз {phrases}");
    println!("  разметка не сошлась: {mismatch} фраз · нет текста в локали: {missing}");
    if silenced > 0 {
        println!("  выключено каталогом (voicing: off): {silenced} фраз");
    }
    if continuation_fixed > 0 {
        println!("  атрибуция исправлена правилом продолжения: {continuation_fixed} частей");
    }
    if dub_here {
        println!("  нативная озвучка языка: {native} фраз");
    }
    if ambiguous_total > 0 {
        println!("  на ревью (массовка перед наррацией): {ambiguous_total} частей — см. reviewSpeaker в каталоге");
    }
    println!("-> {out}");
    Ok(())
}

#[cfg(test)]
mod tests {
    //! Нормализация проверяется теми же кейсами, что TS и (в перспективе) мод:
    //! `data/fixtures/normalize.json`. Три реализации одного правила обязаны
    //! совпадать, иначе игра не найдёт файл по тексту.

    use super::clean;

    #[derive(serde::Deserialize)]
    struct Fixture {
        note: String,
        #[serde(rename = "in")]
        input: String,
        out: String,
    }

    #[derive(serde::Deserialize)]
    struct Fixtures {
        cases: Vec<Fixture>,
    }

    #[derive(serde::Deserialize)]
    struct TtsCase {
        note: String,
        #[serde(rename = "in")]
        input: String,
        out: String,
    }

    #[derive(serde::Deserialize)]
    struct TtsFixtures {
        cases: Vec<TtsCase>,
    }

    #[test]
    fn tts_fixtures() {
        let raw = include_str!("../../../data/fixtures/tts.json");
        let fixtures: TtsFixtures = serde_json::from_str(raw).expect("фикстуры TTS читаются");
        for case in fixtures.cases {
            assert_eq!(super::tts_clean(&case.input), case.out, "{}", case.note);
        }
    }

    #[test]
    fn native_audio_flag_cases() {
        // Дубляж есть только у en: английская дорожка на ru — не нативная озвучка.
        assert!(super::native_audio_flag(Some("en"), "en", true));
        assert!(!super::native_audio_flag(Some("en"), "ru", true));
        // События нет — нет и озвучки, на любом языке.
        assert!(!super::native_audio_flag(Some("en"), "en", false));
        // Дубляжей нет вовсе.
        assert!(!super::native_audio_flag(None, "ru", true));
        // Когда у языка появится свой дубляж — флаг сработает для него.
        assert!(super::native_audio_flag(Some("ru"), "ru", true));
    }

    #[test]
    fn strip_speaker_prefix_cases() {
        // Формат игры: «Имя: "реплика"» — префикс снимается.
        assert_eq!(
            super::strip_speaker_prefix("Кунрад Войгтвир: \"Одна из трофейных фон Валанциус\"."),
            "\"Одна из трофейных фон Валанциус\"."
        );
        // Двоеточие без кавычки — это наррация/интерфейс, НЕ префикс спикера.
        let warning = "Некоторые люди имеют предрасположенность к приступам: потеря сознания";
        assert_eq!(super::strip_speaker_prefix(warning), warning);
        // Кириллица в head: ограничение правила — 60 СИМВОЛОВ, а не байт.
        let long_name = "Очень длинное имя говорящего персонажа, которое не влезает в правило: \"реплика\"";
        assert_eq!(super::strip_speaker_prefix(long_name), long_name);
        // Переход строки в head — не префикс.
        let multiline = "Первая строка
Вторая: \"реплика\"";
        assert_eq!(super::strip_speaker_prefix(multiline), multiline);
    }

    #[test]
    fn key_text_strips_prefix_but_clean_does_not() {
        let raw = "Абеляр бурчит: \"И вновь Лорд-капитан\".";
        // Текст для синтеза остаётся полным: наррацию читает рассказчик.
        assert!(super::clean(raw, super::PlayerGender::Male, "ru").starts_with("Абеляр бурчит:"));
        // Ключ — как в моде: префикс снят, внешние кавычки сняты.
        assert_eq!(
            super::key_text(raw, super::PlayerGender::Male, "ru"),
            "И вновь Лорд-капитан."
        );
    }

    #[test]
    fn description_with_emotion_cases() {
        // Роль без эмоции: точка в конце описания снимается (как в TS).
        assert_eq!(super::description_with_emotion("Older male officer.", None), "Older male officer");
        // Эмоция добавляется через запятую — ровно как `descriptionWithEmotion`.
        assert_eq!(
            super::description_with_emotion("Older male officer.", Some("tired, weary")),
            "Older male officer, tired, weary"
        );
        // Пустая эмоция и эмоция из одних запятых ничего не добавляют.
        assert_eq!(super::description_with_emotion("Narrator.", Some("  ")), "Narrator");
        assert_eq!(super::description_with_emotion("Narrator.", Some(",")), "Narrator");
    }

    #[test]
    fn catalog_decisions_cases() {
        let json = r#"{"guid":"g1","voicing":"off","parts":[]}
{"guid":"g2","voicing":"on","parts":[{"index":1,"speakerOverride":"Yrliet Lanaeviss","emotion":"voice trembling"}]}"#;
        let dir = std::env::temp_dir().join("dxv_catalog_test");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("catalog.jsonl");
        std::fs::write(&path, json).unwrap();
        let catalog = super::read_catalog(&path).unwrap();
        assert!(catalog["g1"].silenced(), "voicing off должен глушить фразу");
        assert!(!catalog["g2"].silenced());
        let part = catalog["g2"].part(1).expect("решение по части 1");
        assert_eq!(part.speaker_override.as_deref(), Some("Yrliet Lanaeviss"));
        assert_eq!(part.emotion.as_deref(), Some("voice trembling"));
        assert!(catalog["g2"].part(0).is_none(), "по части 0 решений нет");
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn ambiguous_parts_cases() {
        // Массовка перед наррацией рядом с именным → на ревью.
        let v: Vec<String> = vec!["Generic Male NPC".into(), "narrator".into(), "Cassia Orsellio".into()];
        assert_eq!(super::ambiguous_parts(&v), vec![0]);

        // После наррации — это уже правит правило продолжения, не ревью.
        let v: Vec<String> = vec!["Cassia Orsellio".into(), "narrator".into(), "Generic Male NPC".into()];
        assert!(super::ambiguous_parts(&v).is_empty());

        // Массовка без именного рядом — обычная массовка.
        let v: Vec<String> = vec!["Generic Male NPC".into(), "narrator".into()];
        assert!(super::ambiguous_parts(&v).is_empty());
    }

    #[test]
    fn fix_continuation_cases() {
        let mut v = vec!["Yrliet Lanaeviss".into(), "narrator".into(), "Generic Male NPC".into()];
        assert_eq!(super::fix_continuation(&mut v), 1);
        assert_eq!(v[2], "Yrliet Lanaeviss", "продолжение после наррации → тот же голос");

        // Реплика ПЕРЕД наррацией не трогается: NPC обращается к персонажу.
        let mut v = vec!["Generic Male NPC".into(), "narrator".into(), "Cassia Orsellio".into()];
        assert_eq!(super::fix_continuation(&mut v), 0);
        assert_eq!(v[0], "Generic Male NPC");

        // Диалог двух именных персонажей через наррацию не трогаем.
        let mut v = vec!["Jae Heydari".into(), "narrator".into(), "Abelard Werserian".into()];
        assert_eq!(super::fix_continuation(&mut v), 0);

        // Массовка без именного соседа остаётся массовкой.
        let mut v = vec!["narrator".into(), "Generic Male NPC".into()];
        assert_eq!(super::fix_continuation(&mut v), 0);

        // Две части подряд после наррации — обе продолжают именного героя.
        let mut v = vec!["Kibellah".into(), "narrator".into(), "Generic Female NPC".into()];
        assert_eq!(super::fix_continuation(&mut v), 1);
        assert_eq!(v[2], "Kibellah");
    }

    #[test]
    fn split_markup_cases() {
        // Без наррации — одна часть.
        assert_eq!(super::split_markup("Просто реплика.").len(), 1);
        // Наррация в середине — три части (реплика, наррация, реплика).
        let parts = super::split_markup("Речь один. {n}Он охает.{/n} Речь два.");
        assert_eq!(parts.len(), 3);
        assert!(parts[1].contains("охает"), "наррация отдельной частью");
        // Наррация в начале — две части, первая пустая не создаётся.
        let parts = super::split_markup("{n}Он входит.{/n} Здравствуй.");
        assert_eq!(parts.len(), 2);
        assert!(parts[0].contains("входит"));
        // Наррация в конце — две части.
        assert_eq!(super::split_markup("Здравствуй. {n}Он уходит.{/n}").len(), 2);
        // Только наррация — одна часть.
        assert_eq!(super::split_markup("{n}Тишина.{/n}").len(), 1);
    }

    #[test]
    fn normalize_fixtures() {
        let raw = include_str!("../../../data/fixtures/normalize.json");
        let fixtures: Fixtures = serde_json::from_str(raw).expect("фикстуры читаются");
        for case in fixtures.cases {
            assert_eq!(clean(&case.input, super::PlayerGender::Male, "ru"), case.out, "{}", case.note);
        }
    }
}
