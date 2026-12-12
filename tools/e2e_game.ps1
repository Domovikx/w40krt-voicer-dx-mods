<#
.SYNOPSIS
  E2E-бот: проверяет в живой игре, что мод находит пак и проигрывает файл.

.DESCRIPTION
  Что делает:
    1) находит окно игры Warhammer 40,000 Rogue Trader (процесс WH40KRT);
    2) поднимает его на передний план;
    3) отправляет дебаг-хоткей мода Ctrl+Shift+F7 (он есть только при
       «Подробный лог» = включён): мод берёт первую запись из mappings,
       проигрывает её и пишет в trigger_debug.log строки `TEST play` / `TEST state`;
    4) ждёт и читает лог, печатает результат.

  Хоткей специально не F9/F5 — в игре это quickload/quicksave.

.PARAMETER GameLog
  Путь к trigger_debug.log (по умолчанию — папка мода в LocalLow).

.PARAMETER TimeoutSeconds
  Сколько ждать появления строки `TEST state` (по умолчанию 8).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools/e2e_game.ps1
#>
[CmdletBinding()]
param(
    [string]$GameLog = (Join-Path $env:USERPROFILE "AppData\LocalLow\Owlcat Games\Warhammer 40000 Rogue Trader\UnityModManager\W40KRTAudioDirectMod\trigger_debug.log"),
    [int]$TimeoutSeconds = 8
)

$ErrorActionPreference = "Stop"

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32E2E {
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
}
"@

# ── 1. Игра ────────────────────────────────────────────────────────────────
$proc = Get-Process WH40KRT -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) {
    Write-Host "игра не запущена (нет окна WH40KRT) — запусти и повтори" -ForegroundColor Red
    exit 1
}
Write-Host "игра: PID $($proc.Id) · окно $($proc.MainWindowTitle)"

# ── 2. Фокус ───────────────────────────────────────────────────────────────
[void][Win32E2E]::ShowWindow($proc.MainWindowHandle, 9)   # SW_RESTORE
[void][Win32E2E]::SetForegroundWindow($proc.MainWindowHandle)
Start-Sleep -Milliseconds 600

# Сколько строк уже есть: смотрим ТОЛЬКО новые — иначе бот покажет результат
# прошлого нажатия.
$beforeLines = 0
if (Test-Path -LiteralPath $GameLog) { $beforeLines = @(Get-Content -LiteralPath $GameLog).Count }

# ── 3. Хоткей Ctrl+Shift+F7 ───────────────────────────────────────────────
$VK_CONTROL = 0x11
$VK_SHIFT = 0x10
$VK_F7 = 0x76
$KEYEVENTF_KEYUP = 0x0002

[Win32E2E]::keybd_event($VK_CONTROL, 0, 0, [UIntPtr]::Zero)
[Win32E2E]::keybd_event($VK_SHIFT, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 80
[Win32E2E]::keybd_event($VK_F7, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 120
[Win32E2E]::keybd_event($VK_F7, 0, $KEYEVENTF_KEYUP, [UIntPtr]::Zero)
[Win32E2E]::keybd_event($VK_SHIFT, 0, $KEYEVENTF_KEYUP, [UIntPtr]::Zero)
[Win32E2E]::keybd_event($VK_CONTROL, 0, $KEYEVENTF_KEYUP, [UIntPtr]::Zero)
Write-Host "отправлен Ctrl+Shift+F7"

# ── 4. Ждём результат в логе ───────────────────────────────────────────────
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$play = $null
$state = $null
while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $GameLog) {
        $all = @(Get-Content -LiteralPath $GameLog -ErrorAction SilentlyContinue)
        $lines = if ($all.Count -gt $beforeLines) { $all[$beforeLines..($all.Count - 1)] } else { @() }
        $play = $lines | Where-Object { $_ -match "TEST play" } | Select-Object -Last 1
        $state = $lines | Where-Object { $_ -match "TEST state" } | Select-Object -Last 1
        if ($play -and $state) { break }
    }
    Start-Sleep -Milliseconds 500
}

# ── 5. Итог ────────────────────────────────────────────────────────────────
Write-Host ""
if (-not $play) {
    Write-Host "❌ мод не записал TEST play — хоткей не дошёл или «Подробный лог» выключен" -ForegroundColor Red
    Write-Host "   проверь: Settings.xml → VerboseDebugLog=true, и что игра перезапущена с новой DLL"
    exit 2
}
Write-Host "мод:  $play"
if ($state) {
    Write-Host "итог: $state"
    if ($state -match "bass=True") {
        Write-Host "OK: реплика звучит через BASS (opus стримится напрямую, без WAV)" -ForegroundColor Green
        exit 0
    }
    if ($state -match "wave=True") {
        Write-Host "✅ реплика звучит: mappings -> opus -> декод в память -> waveOut (без WAV на диске)" -ForegroundColor Green
        exit 0
    }
    if ($state -match "mci=True") {
        Write-Host "✅ реплика звучит через MCI-fallback (opus -> WAV -> MCI)" -ForegroundColor Green
        exit 0
    }
    if ($state -match "opus=False") {
        Write-Host "⚠ файл найден, но декод/воспроизведение не стартовало — смотри лог UMM на ошибки Concentus" -ForegroundColor Yellow
        exit 3
    }
}
Write-Host "⚠ строка состояния не пришла за $TimeoutSeconds с" -ForegroundColor Yellow
exit 4
