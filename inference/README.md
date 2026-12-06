# inference/ — единственный разрешённый Python

Здесь живёт **только** инференс: `torch` + модель. Никакой логики каталога,
файлов, YAML, отчётов. Всё остальное делает `dxv` (Rust).

## Что сюда встаёт

Готовый шим из второго проекта — переиспользуем **как есть**, новый Python не пишем:

```
Third-Crisis/…  нет
The-Survival-of-Sarah-Rose-Mods/patches/ai-voice-pack/tools/generate/scripts/voxcpmworker.py
```

## Контракт (протокол v2, как в TSSR)

stdout — только JSON-ответы, логи — в stderr.

```
-> {"id": 1, "cmd": "ping"}
<- {"id": 1, "ok": true, "device": "cuda ...", "model_loaded": true}

-> {"id": 2, "cmd": "gen", "text": "...", "ref": "C:/.../X.wav",
    "emotion": "..."|null, "prompt_text": "..."|null, "opts": {...}|null}
<- {"id": 2, "ok": true, "pcm_b64": "...", "sr": 48000, "raw_dur": 6.6}
    или {"id": 2, "ok": false, "error": "..."}

-> {"cmd": "quit"}
```

`pcm_b64` — сырой PCM: float32 LE mono, `sr` = частота модели. **Opus кодирует
Rust** (`dxv audio`), а не Python — ровно как в TSSR, где «opus делает TS-сторона».

Запуск (venv и модель уже стоят локально):

```
C:\tools\voxcpm2\.venv\Scripts\python.exe inference\voxcpmworker.py
```

## Правило

Любой PR, который добавляет в `inference/` чтение каталога, обход файлов или
отчёт, — отклоняется: этому место в `crates/`.
