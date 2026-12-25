# 读取某个控制台进程窗口里当前可见的文字，用于核对截图内容。
# 用法：powershell -File read-console.ps1 -TargetPid 1234 -Out dump.txt
param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [Parameter(Mandatory = $true)][string]$Out
)

$code = @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ConReader {
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetConsoleScreenBufferInfo(IntPtr h, out CONSOLE_SCREEN_BUFFER_INFO info);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool ReadConsoleOutputCharacterW(IntPtr h, StringBuilder buf, uint len, COORD coord, out uint read);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  public struct COORD { public short X; public short Y; }
  public struct SMALL_RECT { public short Left, Top, Right, Bottom; }
  public struct CONSOLE_SCREEN_BUFFER_INFO {
    public COORD dwSize; public COORD dwCursorPosition; public ushort wAttributes;
    public SMALL_RECT srWindow; public COORD dwMaximumWindowSize;
  }
  public static string Read(uint pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return "ATTACH_FAILED:" + Marshal.GetLastWin32Error();
    IntPtr h = CreateFileW("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h == new IntPtr(-1)) { FreeConsole(); return "OPEN_FAILED:" + Marshal.GetLastWin32Error(); }
    CONSOLE_SCREEN_BUFFER_INFO info;
    if (!GetConsoleScreenBufferInfo(h, out info)) { FreeConsole(); return "INFO_FAILED"; }
    StringBuilder sb = new StringBuilder();
    int top = info.srWindow.Top, bottom = info.srWindow.Bottom;
    for (int y = top; y <= bottom && y < info.dwSize.Y; y++) {
      int len = info.dwSize.X;
      StringBuilder line = new StringBuilder(len);
      COORD c = new COORD(); c.X = 0; c.Y = (short)y;
      uint read;
      if (ReadConsoleOutputCharacterW(h, line, (uint)len, c, out read)) {
        string s = line.ToString(0, (int)read);
        sb.Append(s.TrimEnd()).Append("\n");
      }
    }
    CloseHandle(h);
    FreeConsole();
    return sb.ToString();
  }
}
"@

$tmp = [System.IO.Path]::GetTempFileName()
$b64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("Add-Type -TypeDefinition @`"`n$code`n`"@; [ConReader]::Read($TargetPid) | Out-File -FilePath '$tmp' -Encoding UTF8"))
$p = Start-Process powershell.exe -ArgumentList "-NoProfile","-ExecutionPolicy","Bypass","-EncodedCommand",$b64 -PassThru -WindowStyle Hidden
$p.WaitForExit(15000) | Out-Null
if (Test-Path $tmp) { Move-Item -Force $tmp $Out }
else { "" | Out-File -FilePath $Out -Encoding UTF8 }
Write-Output $Out