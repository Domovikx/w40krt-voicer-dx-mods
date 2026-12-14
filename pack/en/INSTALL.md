# Установка пака en

1. Скопировать СОДЕРЖИМОЕ `pack/en/` (всё, кроме `manifest.json` и этого файла)
   в `<мод>/Localization/en/` — там окажутся `<Cast>/*.opus` и `mappings/*.json`.
   Проще: `powershell -File tools/pack_install.ps1 -PackDir pack/en`.
2. В настройках мода в UMM выбрать язык `en`.

Фраз: 346, записей в mappings: 698, размер: 16.5 МБ.
Одна фраза = один файл; внутри — все её части разными голосами.
