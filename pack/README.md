# pack/ — готовый пак для игры (не в git)

```
pack/<lang>/
  Localization/<Cast>/<guid>.opus   аудио, имена = GUID
  mappings/mappings.json            текст → файл (как читает мод)
  manifest.json                     версия, счётчики, контрольные суммы
  INSTALL.md                        куда класть
```

Формат аудио: Opus 24 кбит/с, 48 кГц, mono (контракт — `data/audio.mts`).
Пак собирается только целиком по касту: неполный каст в пак не попадает.
