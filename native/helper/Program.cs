using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace Fangcun.Helper;

/// <summary>
/// 桌面挂载 helper：通过 stdin JSONL 接收命令，把 Electron 壁纸窗挂到
/// Progman/WorkerW 之下（等价旧 DesktopHost.cs 的两条分支）。
/// 仅做窗口挂载，不承担 SMTC 与渲染。
/// </summary>
internal static class Program
{
    private static DesktopHook? hook;

    [STAThread]
    private static int Main()
    {
        TryEnablePerMonitorDpi();
        Console.OutputEncoding = Encoding.UTF8;
        Console.InputEncoding = Encoding.UTF8;
        Write(new { ok = true, mode = "ready", pid = Environment.ProcessId });

        string? line;
        while ((line = Console.ReadLine()) is not null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            try
            {
                Handle(line);
            }
            catch (Exception error)
            {
                Write(new { ok = false, mode = "error", detail = error.Message });
            }
        }

        Metrics.Dispose();
        hook?.DetachAll();
        return 0;
    }

    private static void Handle(string line)    {
        using var document = JsonDocument.Parse(line);
        var root = document.RootElement;
        var command = root.TryGetProperty("cmd", out var cmd) ? cmd.GetString() : null;
        switch (command)
        {
            case "ping":
                Write(new { ok = true, mode = "pong" });
                break;
            case "attach":
            {
                var hwnd = root.TryGetProperty("hwnd", out var h) ? h.GetInt64() : 0;
                if (hwnd == 0)
                {
                    Write(new { ok = false, mode = "error", detail = "hwnd 缺失" });
                    break;
                }
                RECT? rect = null;
                if (root.TryGetProperty("rect", out var r) && r.ValueKind == JsonValueKind.Object)
                {
                    var x = r.GetProperty("x").GetInt32();
                    var y = r.GetProperty("y").GetInt32();
                    var width = r.GetProperty("width").GetInt32();
                    var height = r.GetProperty("height").GetInt32();
                    rect = new RECT { Left = x, Top = y, Right = x + width, Bottom = y + height };
                }
                hook ??= new DesktopHook();
                Write(hook.Attach((IntPtr)hwnd, rect));
                break;
            }
            case "relayout":
                if (hook is null)
                    Write(new { ok = false, mode = "error", detail = "尚未挂载" });
                else
                    Write(hook.Relayout());
                break;
            case "detach":
            {
                var hwnd = root.TryGetProperty("hwnd", out var d) ? d.GetInt64() : 0;
                if (hwnd != 0) hook?.Detach((IntPtr)hwnd);
                else hook?.DetachAll();
                Write(new { ok = true, mode = "detached" });
                break;
            }
            case "metrics":
            {
                var collectProcesses = !root.TryGetProperty("processes", out var processes)
                    || processes.ValueKind != JsonValueKind.False;
                Write(Metrics.Collect(collectProcesses));
                break;
            }
            case "quit":
                Metrics.Dispose();
                Write(new { ok = true, mode = "bye" });
                Environment.Exit(0);
                break;
            default:
                Write(new { ok = false, mode = "error", detail = "未知命令" });
                break;
        }
    }

    private static void TryEnablePerMonitorDpi()
    {
        try
        {
            // PER_MONITOR_AWARE_V2；失败时退回系统级 DPI 感知。
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware();
        }
        catch
        {
            SetProcessDPIAware();
        }
    }

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    private static void Write(object payload)
    {
        Console.WriteLine(JsonSerializer.Serialize(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        Console.Out.Flush();
    }
}

internal sealed class DesktopHook
{
    private const int GwlStyle = -16;
    private const long WsChild = 0x40000000L;
    private const long WsPopup = unchecked((long)0x80000000);
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpShowWindow = 0x0040;
    private const uint SwpFrameChanged = 0x0020;
    private const uint SmtoNormal = 0x0000;
    private static readonly IntPtr MessageSpawnWorkerW = (IntPtr)0x052C;

    private sealed class SavedWindow
    {
        public long Style;
        public RECT Rect;
    }

    private readonly Dictionary<IntPtr, SavedWindow> windows = new();
    private IntPtr host = IntPtr.Zero;
    private string hostMode = "failed";

    public object Attach(IntPtr target, RECT? rect)
    {
        if (windows.ContainsKey(target)) Detach(target);

        // 每次挂载都重新定位桌面宿主，资源管理器重启后旧句柄会失效。
        host = FindDesktopHost(out hostMode);
        if (host == IntPtr.Zero)
            return new { ok = false, mode = "failed", detail = "未找到 Progman/WorkerW" };

        var area = rect ?? GetDesktopRect();
        var defView = FindDefView(host);
        var savedStyle = GetWindowLongPtr(target, GwlStyle).ToInt64();

        Marshal.SetLastPInvokeError(0);
        var previousParent = SetParent(target, host);
        var parentError = Marshal.GetLastPInvokeError();
        if (previousParent == IntPtr.Zero && parentError != 0)
            return new { ok = false, mode = "failed", detail = $"SetParent 失败（{parentError}）" };

        SetWindowLongPtr(target, GwlStyle, (IntPtr)((savedStyle & ~WsPopup) | WsChild));
        Place(target, area, defView);
        FillArea(target, area, defView);
        windows[target] = new SavedWindow { Style = savedStyle, Rect = area };

        var parentClass = GetClassNameOf(host);
        return new
        {
            ok = true,
            mode = hostMode,
            detail = $"parent={parentClass} hwnd=0x{target.ToInt64():X} z={GetZOrderDescription(target)}",
        };
    }

    /// <summary>按已保存的屏幕矩形重新铺满；屏幕矩形变化时主进程会再次 attach。</summary>
    public object Relayout()
    {
        if (windows.Count == 0) return new { ok = false, mode = "failed", detail = "尚未挂载" };
        var defView = FindDefView(host);
        foreach (var entry in windows) Place(entry.Key, entry.Value.Rect, defView);
        return new { ok = true, mode = hostMode, detail = $"已重新布局 {windows.Count} 个窗口" };
    }

    public void Detach(IntPtr target)
    {
        if (!windows.TryGetValue(target, out var saved)) return;
        windows.Remove(target);
        SetParent(target, IntPtr.Zero);
        SetWindowLongPtr(target, GwlStyle, (IntPtr)saved.Style);
    }

    public void DetachAll()
    {
        foreach (var handle in windows.Keys.ToArray()) Detach(handle);
        host = IntPtr.Zero;
        hostMode = "failed";
    }

    private static void Place(IntPtr target, RECT area, IntPtr insertAfter)
    {
        SetWindowPos(
            target,
            insertAfter,
            area.Left,
            area.Top,
            area.Right - area.Left,
            area.Bottom - area.Top,
            SwpNoActivate | SwpShowWindow | SwpFrameChanged
        );
    }

    /// <summary>
    /// 子窗口带非客户区时 client 会小于目标区域；按差值扩大窗口直到客户区铺满，
    /// 避免右下角露出黑边（Electron 内容按客户区布局）。
    /// </summary>
    private static void FillArea(IntPtr target, RECT area, IntPtr insertAfter)
    {
        var targetWidth = area.Right - area.Left;
        var targetHeight = area.Bottom - area.Top;
        for (var attempt = 0; attempt < 4; attempt++)
        {
            if (!GetClientRect(target, out var client)) return;
            var clientWidth = client.Right - client.Left;
            var clientHeight = client.Bottom - client.Top;
            if (clientWidth == targetWidth && clientHeight == targetHeight) return;

            if (!GetWindowRect(target, out var outer)) return;
            var width = (outer.Right - outer.Left) + (targetWidth - clientWidth);
            var height = (outer.Bottom - outer.Top) + (targetHeight - clientHeight);
            SetWindowPos(
                target,
                insertAfter,
                area.Left,
                area.Top,
                width,
                height,
                SwpNoActivate | SwpShowWindow | SwpFrameChanged
            );
        }
    }

    private static string GetZOrderDescription(IntPtr target)
    {
        var defView = FindWindowEx(GetParent(target), IntPtr.Zero, "SHELLDLL_DefView", null);
        return defView == IntPtr.Zero ? "no-defview" : "behind-defview";
    }


    private static string GetClassNameOf(IntPtr handle)
    {
        var buffer = new StringBuilder(256);
        return GetClassName(handle, buffer, buffer.Capacity) ? buffer.ToString() : "?";
    }

    private static IntPtr FindDesktopHost(out string mode)
    {
        var progman = FindWindow("Progman", null);
        if (progman != IntPtr.Zero)
        {
            // 触发 Win11 的桌面拆分消息；失败也继续用 Progman 尝试。
            SendMessageTimeout(progman, (uint)MessageSpawnWorkerW, IntPtr.Zero, IntPtr.Zero, SmtoNormal, 1000, out _);
            if (FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
            {
                mode = "progman";
                return progman;
            }
        }

        IntPtr workerw = IntPtr.Zero;
        EnumWindows(
            (handle, _) =>
            {
                if (FindWindowEx(handle, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
                {
                    workerw = handle;
                    return false;
                }
                return true;
            },
            IntPtr.Zero
        );

        if (workerw != IntPtr.Zero)
        {
            mode = "workerw";
            return workerw;
        }

        mode = "failed";
        return IntPtr.Zero;
    }

    private static IntPtr FindDefView(IntPtr host)
    {
        var direct = FindWindowEx(host, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (direct != IntPtr.Zero) return direct;
        return FindWindowEx(IntPtr.Zero, IntPtr.Zero, "SHELLDLL_DefView", null);
    }

    private static RECT GetDesktopRect()
    {
        var x = GetSystemMetrics(76);
        var y = GetSystemMetrics(77);
        var width = GetSystemMetrics(78);
        var height = GetSystemMetrics(79);
        return new RECT { Left = x, Top = y, Right = x + width, Bottom = y + height };
    }

    private delegate bool EnumWindowsProc(IntPtr handle, IntPtr param);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindow(string? className, string? windowName);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr childAfter, string? className, string? windowName);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(
        IntPtr handle,
        uint message,
        IntPtr wParam,
        IntPtr lParam,
        uint flags,
        uint timeout,
        out IntPtr result
    );

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr param);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetParent(IntPtr child, IntPtr newParent);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetParent(IntPtr handle);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetWindowLongPtr(IntPtr handle, int index);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowLongPtr(IntPtr handle, int index, IntPtr value);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetWindowRect(IntPtr handle, out RECT rect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetClientRect(IntPtr handle, out RECT rect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(
        IntPtr handle,
        IntPtr insertAfter,
        int x,
        int y,
        int width,
        int height,
        uint flags
    );

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int GetSystemMetrics(int index);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool GetClassName(IntPtr handle, StringBuilder buffer, int capacity);
}

/// <summary>Win32 矩形；helper 内统一使用物理像素。</summary>
[StructLayout(LayoutKind.Sequential)]
internal struct RECT
{
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
}


