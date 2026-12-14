# Установка пака ru

1. Скопировать СОДЕРЖИМОЕ `pack/ru/` (всё, кроме `manifest.json` и этого файла)
   в `<мод>/Localization/ru/` — там окажутся `<Cast>/*.opus` и `mappings/*.json`.
   Проще: `powershell -File tools/pack_install.ps1 -PackDir pack/ru`.
2. В настройках мода в UMM выбрать язык `ru`.

Фраз: 352, записей в mappings: 713, размер: 17.3 МБ.
Одна фраза = один файл; внутри — все её части разными голосами.
