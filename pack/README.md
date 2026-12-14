# pack/ — готовый пак для игры (в git)

```
pack/<lang>/
  <Cast>/<guid>.opus      аудио, имя файла = GUID фразы
  mappings/<Cast>.json    текст → файл (ровно в том виде, как читает мод)
  manifest.json           язык, куда ставить, счётчики, sha256 mappings
  INSTALL.md              как поставить (есть автоматический путь)
```

## Раскладка

Пак = **содержимое папки языка**, без `Localization/` и без второго `<lang>`:
куда копировать, написано в `manifest.json` (`"install": "Localization/ru"`).

Релизный архив (`dist/*.7z`, `node tools/release_pack.mts`) наоборот кладёт пути с префиксом
`Localization/<lang>/` — «распаковал в папку мода = поставил».

## Почему JSON, а не `.mts`

`mappings/` и `manifest.json` — **не данные проекта, а рантайм-контракт**:

- `mappings/*.json` читает мод в игре на C# (`Newtonsoft.Json`), формат
  `{"version":1,"entries":[{"t":"<текст>","w":"<Cast>/<guid>.opus"}]}`;
- `manifest.json` читает установщик на PowerShell (`ConvertFrom-Json`).

`.mts` — модуль TypeScript: его понимают только инструменты сборки, а C# и PowerShell — нет.
Поэтому типизированные данные живут в `.mts` (`data/catalog/template`, `data/casts`), а всё, что
уезжает в игру или читается установщиком, остаётся JSON.

Сжатие JSON без отступов даёт всего ~7 % (основной объём — сам текст), поэтому отступы оставлены
ради читаемых диффов.

## Формат аудио

Opus 24 кбит/с, 48 кГц, mono (контракт — `data/audio.mts`). Пак собирается только целиком по
касту: неполный каст в пак не попадает.

Сборка: `node tools/pack_build.mts --parts tmp/build/parts.<lang>.jsonl --audio <папка WAV> --lang <lang>`.
Установка: `powershell -File tools/pack_install.ps1 -PackDir pack/<lang>`.
