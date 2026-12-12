using System;
using System.IO;
using System.Runtime.InteropServices;

namespace W40KRTAudioDirectMod
{
    /// <summary>
    /// Проигрывание Ogg Opus через BASS + bassopus (нативные DLL, x64).
    ///
    /// Почему BASS: Unity-аудио в игре выключено, а собственный путь
    /// «Concentus → waveOut» требует декодировать весь файл до старта (замер: 355 мс на
    /// 19-секундной реплике). BASS стримит opus сам: создание потока ~0,2 мс, звук
    /// через 20–50 мс (замерено 2026-12-12, `tmp/research/opus-bass.md`).
    ///
    /// Лицензия: BASS «free for non-commercial use», BASSOPUS «free to use with BASS»;
    /// DLL можно распространять в архиве мода, ключ/регистрация не нужны.
    ///
    /// Порядок загрузки обязателен: сначала `bass.dll`, потом `bassopus.dll`
    /// (иначе LoadLibrary падает на отсутствующей зависимости).
    /// </summary>
    public static class BassPlayer
    {
        private const uint BASS_FILE_MEMCOPY = 3;
        private const uint BASS_ATTRIB_VOL = 2;
        private const uint BASS_ACTIVE_PLAYING = 1;
        private const uint BASS_ACTIVE_PAUSED = 3;

        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibrary(string path);

        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string path);

        [DllImport("bass", EntryPoint = "BASS_Init")]
        private static extern int BASS_Init(int device, uint freq, uint flags, IntPtr win, IntPtr proc);

        [DllImport("bass", EntryPoint = "BASS_Free")]
        private static extern int BASS_Free();

        [DllImport("bass", EntryPoint = "BASS_ErrorGetCode")]
        private static extern int BASS_ErrorGetCode();

        [DllImport("bass", EntryPoint = "BASS_PluginLoad", CharSet = CharSet.Ansi)]
        private static extern int BASS_PluginLoad(string file, uint flags);

        [DllImport("bass", EntryPoint = "BASS_StreamCreateFile")]
        private static extern int BASS_StreamCreateFile(
            [MarshalAs(UnmanagedType.Bool)] bool mem,
            IntPtr file, long offset, long length, uint flags);

        [DllImport("bass", EntryPoint = "BASS_ChannelSetAttribute")]
        private static extern int BASS_ChannelSetAttribute(uint handle, uint attrib, float value);

        [DllImport("bass", EntryPoint = "BASS_ChannelPlay")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BASS_ChannelPlay(uint handle, [MarshalAs(UnmanagedType.Bool)] bool restart);

        [DllImport("bass", EntryPoint = "BASS_ChannelIsActive")]
        private static extern uint BASS_ChannelIsActive(uint handle);

        [DllImport("bass", EntryPoint = "BASS_ChannelStop")]
        private static extern int BASS_ChannelStop(uint handle);

        [DllImport("bass", EntryPoint = "BASS_StreamFree")]
        private static extern int BASS_StreamFree(uint handle);

        public static string LastError = "";
        public static bool Ready { get; private set; }

        private static bool _initTried;
        private static uint _stream;

        /// <summary>Загрузить DLL из папки мода и инициализировать BASS (один раз).</summary>
        public static bool Init(string modDir)
        {
            if (Ready) return true;
            if (_initTried) return false;
            _initTried = true;

            try
            {
                SetDllDirectory(modDir);
                string bass = Path.Combine(modDir, "bass.dll");
                string bassOpus = Path.Combine(modDir, "bassopus.dll");
                if (!File.Exists(bass) || !File.Exists(bassOpus))
                {
                    LastError = "нет bass.dll/bassopus.dll в папке мода";
                    return false;
                }
                // Порядок важен: bassopus зависит от bass.
                if (LoadLibrary(bass) == IntPtr.Zero) { LastError = "LoadLibrary bass.dll"; return false; }
                if (LoadLibrary(bassOpus) == IntPtr.Zero) { LastError = "LoadLibrary bassopus.dll"; return false; }

                if (BASS_Init(-1, 48000, 0, IntPtr.Zero, IntPtr.Zero) == 0)
                {
                    LastError = "BASS_Init=" + BASS_ErrorGetCode();
                    return false;
                }
                if (BASS_PluginLoad(bassOpus, 0) == 0)
                {
                    LastError = "BASS_PluginLoad=" + BASS_ErrorGetCode();
                    return false;
                }
                Ready = true;
                return true;
            }
            catch (Exception e)
            {
                LastError = e.GetType().Name + ": " + e.Message;
                return false;
            }
        }

        /// <summary>Проиграть .opus (BASS читает файл сам, декода в моде нет).</summary>
        public static bool Play(string opusPath, float volume)
        {
            if (!Ready && !Init(Path.GetDirectoryName(opusPath))) return false;
            try
            {
                Stop();
                byte[] bytes = File.ReadAllBytes(opusPath);
                if (bytes.Length == 0) { LastError = "пустой файл"; return false; }

                GCHandle pinned = GCHandle.Alloc(bytes, GCHandleType.Pinned);
                int stream;
                try
                {
                    stream = BASS_StreamCreateFile(true, pinned.AddrOfPinnedObject(), 0, bytes.Length, BASS_FILE_MEMCOPY);
                }
                finally
                {
                    pinned.Free(); // MEMCOPY: данные уже скопированы внутрь BASS
                }
                if (stream == 0)
                {
                    LastError = "StreamCreateFile=" + BASS_ErrorGetCode();
                    return false;
                }
                _stream = (uint)stream;
                BASS_ChannelSetAttribute(_stream, BASS_ATTRIB_VOL, volume < 0f ? 0f : (volume > 1f ? 1f : volume));
                if (!BASS_ChannelPlay(_stream, true))
                {
                    LastError = "ChannelPlay=" + BASS_ErrorGetCode();
                    Stop();
                    return false;
                }
                LastError = "";
                return true;
            }
            catch (Exception e)
            {
                LastError = e.GetType().Name + ": " + e.Message;
                return false;
            }
        }

        public static bool IsPlaying
        {
            get
            {
                if (_stream == 0) return false;
                uint state = BASS_ChannelIsActive(_stream);
                return state == BASS_ACTIVE_PLAYING || state == BASS_ACTIVE_PAUSED;
            }
        }

        public static void Stop()
        {
            if (_stream == 0) return;
            try { BASS_ChannelStop(_stream); } catch { }
            try { BASS_StreamFree(_stream); } catch { }
            _stream = 0;
        }
    }
}
