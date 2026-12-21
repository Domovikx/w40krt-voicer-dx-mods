# Установка пака ru

1. Скопировать СОДЕРЖИМОЕ `pack/ru/` (всё, кроме `manifest.json` и этого файла)
   в `<мод>/Localization/ru/` — там окажутся `<Cast>/*.opus` и `mappings/*.json`.
   Проще: `powershell -File tools/pack_install.ps1 -PackDir pack/ru`.
2. В настройках мода в UMM выбрать язык `ru`.

Фраз: 11049, записей в mappings: 20060, размер: 434.9 МБ.
Одна фраза = один файл; внутри — все её части разными голосами.
