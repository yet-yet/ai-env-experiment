using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class ConInject
{
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool FreeConsole();

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool AttachConsole(uint pid);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool WriteConsoleInputW(IntPtr h, INPUT_RECORD[] recs, uint len, out uint written);

    [DllImport("kernel32.dll")]
    public static extern bool CloseHandle(IntPtr h);

    [StructLayout(LayoutKind.Explicit)]
    public struct INPUT_RECORD
    {
        [FieldOffset(0)] public ushort EventType;
        [FieldOffset(4)] public KEY_EVENT_RECORD KeyEvent;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEY_EVENT_RECORD
    {
        public int bKeyDown;
        public ushort wRepeatCount;
        public ushort wVirtualKeyCode;
        public ushort wVirtualScanCode;
        public char UnicodeChar;
        public uint dwControlKeyState;
    }

    private static INPUT_RECORD Key(char ch, bool down, ushort vk, ushort scan)
    {
        INPUT_RECORD r = new INPUT_RECORD();
        r.EventType = 1;
        r.KeyEvent.bKeyDown = down ? 1 : 0;
        r.KeyEvent.wRepeatCount = 1;
        r.KeyEvent.wVirtualKeyCode = vk;
        r.KeyEvent.wVirtualScanCode = scan;
        r.KeyEvent.UnicodeChar = ch;
        r.KeyEvent.dwControlKeyState = 0;
        return r;
    }

    public static string Send(uint pid, string text, bool enter)
    {
        FreeConsole();
        if (!AttachConsole(pid)) return "ATTACH_FAILED:" + Marshal.GetLastWin32Error();
        IntPtr h = CreateFileW("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) { FreeConsole(); return "OPEN_FAILED:" + Marshal.GetLastWin32Error(); }

        List<INPUT_RECORD> textRecs = new List<INPUT_RECORD>();
        foreach (char ch in text)
        {
            ushort vk = 0;
            if (ch == ' ') vk = 0x20;
            else if (ch >= 'a' && ch <= 'z') vk = (ushort)(0x41 + (ch - 'a'));
            else if (ch >= 'A' && ch <= 'Z') vk = (ushort)(0x41 + (ch - 'A'));
            else if (ch >= '0' && ch <= '9') vk = (ushort)(0x30 + (ch - '0'));
            textRecs.Add(Key(ch, true, vk, 0));
            textRecs.Add(Key(ch, false, vk, 0));
        }
        uint written;
        bool ok = true;
        for (int i = 0; i < textRecs.Count; i += 8)
        {
            int n = Math.Min(8, textRecs.Count - i);
            INPUT_RECORD[] chunk = new INPUT_RECORD[n];
            textRecs.CopyTo(i, chunk, 0, n);
            ok = WriteConsoleInputW(h, chunk, (uint)n, out written) && ok;
            System.Threading.Thread.Sleep(45);
        }
        CloseHandle(h);
        FreeConsole();
        return ok ? "OK" : "WRITE_FAILED:" + Marshal.GetLastWin32Error();
    }

    public static string PressEnter(uint pid)
    {
        FreeConsole();
        if (!AttachConsole(pid)) return "ATTACH_FAILED:" + Marshal.GetLastWin32Error();
        IntPtr h = CreateFileW("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) { FreeConsole(); return "OPEN_FAILED:" + Marshal.GetLastWin32Error(); }
        INPUT_RECORD[] recs = new INPUT_RECORD[2];
        recs[0] = Key('\r', true, 0x0D, 0x1C);
        recs[1] = Key('\r', false, 0x0D, 0x1C);
        uint written;
        bool ok = WriteConsoleInputW(h, recs, 2, out written);
        CloseHandle(h);
        FreeConsole();
        return ok ? "OK" : "WRITE_FAILED:" + Marshal.GetLastWin32Error();
    }
}