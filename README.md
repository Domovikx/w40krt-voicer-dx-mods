# w40krt-voicer-dx-mods — DomovikX Voice для Warhammer 40,000: Rogue Trader

Русская нейро-озвучка Rogue Trader: каталог фраз → TTS (VoxCPM2, **голос
проектируется по описанию**, без клонирования игровых актёров) → Opus → мод на
Unity Mod Manager.

**Статус: этап 0 (каркас).** Репозиторий пересоздан с чистого листа 2026-12-06:
история WAV не переносится, аудио перегенерируется с нуля на Vox, формат — Opus.

## Что здесь главное

- **Rust — вся логика и все вычисления.** Один бинарь `dxv` и крейты под него.
- **Python — только шим инференса** (`inference/`, `torch`). Никакой логики
  каталога, файлов и отчётов на Python не остаётся.
- **TypeScript — только UI** (`ui/`), когда он реально понадобится. Сейчас — нет.
- **C# — только рантайм в игре** (`runtime/`, Harmony + Unity). Не портируется.

## Дерево

```
schema/          МОДЕЛЬ ДАННЫХ (TS): типы, инварианты, стражи — сначала она
data/casts/      голоса: контракты voices/<Id>/<Id>.mts, реестр, карта «спикер → голос»
data/languages.mts  порядок языков: озвучка и интерфейс (единый источник)
data/annotations/ наши решения (оверрайды спикеров, skip, флаги) — .mts, в git
data/build/      текст реплик (corpus.jsonl) — артефакт сборки, не источник
data/catalog/    СТАРЫЙ формат (YAML) — выпиливается, см. docs/DATA_MODEL.md
crates/
  dxv-corpus/    разбор игры: ruRU.json, Sound.json, blueprints-pack.bbp → карта корпуса
  dxv-catalog/   каталог: YAML → merge → dedup → text_clean → mappings
  dxv-audio/     Opus encode/decode, trim, concat, loudnorm, аудит
  dxv-lint/      инварианты данных
  dxv-tts/       клиент инференс-шима (JSON-lines), очередь, резюм
  dxv-release/   паки и манифесты
  dxv-cli/       бинарь `dxv`
tools/           кодоген: спикеры из каталога, JSON → типизированный .mts
config/          голоса, карта имён
refs/samples_en/ референсы актёров — только для сравнения в A/B (голос делаем по описанию)
runtime/         Main.cs, Info.json (мод)
inference/       Python-шим (torch)
docs/            модель данных, ресерч движка, план миграции, ревью
```

Проверка модели: `npm run verify` (typecheck + актуальность списков + стражи).

`Localization/` (Opus) и `output/` — артефакты сборки, в git не попадают.

## Сборка

```bash
cargo build --release          # соберёт dxv
cargo test                     # тесты
cargo clippy --all-targets -- -D warnings
cargo fmt --check
target/release/dxv --help
```

## Документы

- `docs/REVIEW_2026-12-06.md` — ревью старого репозитория: состояние, находки P0/P1, замеры.
- `docs/MIGRATION_RUST_FIRST.md` — план миграции: этапы, приёмка, оракулы, риски.
- `docs/ENV_DESC_PIVOT.md` — история задачи environment descriptions (на паузе).
- `docs/MAP_MAXIMIZATION.md` — дизайн карты корпуса (`guid_map`).
- `docs/history/cosyvoice3.md` — CosyVoice 3: что пробовали и чем закончилось.

## Лицензия

MIT для кода. Для аудио и игровых данных — некоммерческое использование,
права принадлежат соответствующим правообладателям.
