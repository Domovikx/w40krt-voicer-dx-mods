@echo off
set M=C:\Program Files (x86)\Steam\steamapps\common\Warhammer 40,000 Rogue Trader\WH40KRT_Data\Managed
"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" -nologo -target:library -out:tmp_check.dll ^
 -reference:"%M%\netstandard.dll" -reference:"%M%\UnityEngine.dll" ^
 -reference:"%M%\UnityEngine.CoreModule.dll" -reference:"%M%\UnityEngine.AudioModule.dll" ^
 -reference:lib\Concentus.dll -reference:lib\System.Memory.dll -reference:lib\System.Buffers.dll -reference:lib\System.Runtime.CompilerServices.Unsafe.dll -reference:lib\System.Numerics.Vectors.dll OpusPlayer.cs
