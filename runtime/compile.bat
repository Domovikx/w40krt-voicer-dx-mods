@echo off
setlocal
REM Сборка мода: Roslyn (dotnet), НЕ старый csc 4.0.
REM Причина: Concentus использует Span-API, а csc из .NET Framework 4.0 знает
REM только C# 5 и путается в type-forwarding Unity-фасада netstandard.
REM Подробности и проверка — runtime/W40KRTAudioDirectMod.csproj.

cd /d "%~dp0"

dotnet build W40KRTAudioDirectMod.csproj -c Release -v q --nologo
if errorlevel 1 (
    echo.
    echo ===== BUILD FAILED =====
    pause
    exit /b 1
)

REM В папку мода (рядом с Info.json) кладём DLL и её зависимости.
copy /y "bin\Release\W40KRTAudioDirectMod.dll" "W40KRTAudioDirectMod.dll" >nul
for %%f in (Concentus.dll Newtonsoft.Json.dll System.Buffers.dll System.Memory.dll System.Numerics.Vectors.dll System.Runtime.CompilerServices.Unsafe.dll) do (
    if exist "bin\Release\%%f" copy /y "bin\Release\%%f" "%%f" >nul
)

echo.
echo ===== Compiled successfully =====
echo   W40KRTAudioDirectMod.dll + зависимости
echo.
pause
