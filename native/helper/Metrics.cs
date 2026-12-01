using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Session;
using Microsoft.Win32;

namespace Fangcun.Helper;

/// <summary>
/// 本机资源采样：CPU / 内存 / GPU / 磁盘 / 网络 / 进程，以及 DxgKrnl Present 计数得到的帧率。
/// 只用公开性能计数器与 ETW，不安装驱动、不上传数据；某项不可用时置 null 并标记能力。
/// </summary>
internal static class Metrics
{
    private const uint PdhFmtDouble = 0x00000200;
    private const uint PdhMoreData = 0x800007D2;
    private static readonly object Gate = new();

    private static PdhQuery? query;
    private static IntPtr cpuCoreCounter;
    private static IntPtr gpuEngineCounter;
    private static IntPtr gpuMemoryCounter;
    private static IntPtr diskReadCounter;
    private static IntPtr diskWriteCounter;
    private static bool primed;

    private static Dictionary<int, CpuSample> processPrev = new();
    private static long networkRx;
    private static long networkTx;
    private static long networkAt;
    private static long idlePrev;
    private static long kernelPrev;
    private static long userPrev;
    private static string gpuName = string.Empty;
    private static long gpuMemoryTotal;
    private static bool gpuInfoRead;

    /// <summary>采集一次快照；helper 请求串行执行，采样状态在多次调用之间保留。</summary>
    public static object Collect(bool collectProcesses = true)
    {
        lock (Gate)
        {
            var now = Environment.TickCount64;
            var processorCount = Math.Max(1, Environment.ProcessorCount);

            EnsurePdh();
            // PDH 速率计数器至少要两次采集；首次调用间隔 250ms 补一次。
            var first = !primed;
            query!.Collect();
            if (first)
            {
                Thread.Sleep(250);
                query.Collect();
            }
            primed = true;

            var cpuUsage = ReadCpuUsage();
            var perCore = ReadPerCore();
            var cpuSpeed = ReadCpuSpeedGhz();
            var memory = ReadMemory();
            var (gpuUsage, gpuPerProcess, gpuMemoryUsed) = ReadGpu();
            ReadGpuInfo();
            var disks = ReadDisks();
            var diskIo = ReadDiskIo();
            var network = ReadNetwork(now);
            var (processes, processCount) = collectProcesses
                ? ReadProcesses(now, processorCount, gpuPerProcess)
                : (new List<(int pid, string name, double cpu, long memoryBytes)>(), 0);

            FpsCounter.EnsureStarted();
            var fpsSnapshot = FpsCounter.Snapshot();
            var foreground = ReadForeground(fpsSnapshot);
            var topFpsPid = fpsSnapshot.Count == 0
                ? (int?)null
                : fpsSnapshot.OrderByDescending(p => p.Value).First().Key;
            var topFps = topFpsPid is null ? null : (double?)fpsSnapshot[topFpsPid.Value];
            var topFpsName = topFpsPid is null ? null : ProcessName(topFpsPid.Value);
            var fpsPid = foreground is { fps: not null } ? foreground.pid : topFpsPid;
            var fpsAverage = fpsPid is null ? null : FpsCounter.Average(fpsPid.Value, 10);
            var fpsLow = fpsPid is null ? null : FpsCounter.Low(fpsPid.Value, 60);

            // 进程行带上各自的 GPU / 帧率，方便在页面里判断是哪个游戏。
            var processRows = processes
                .Select(p => new
                {
                    pid = p.pid,
                    name = p.name,
                    cpu = Math.Round(p.cpu, 1),
                    memoryBytes = p.memoryBytes,
                    gpu = gpuPerProcess.TryGetValue(p.pid, out var gpu) ? Math.Round(gpu, 1) : (double?)null,
                    fps = fpsSnapshot.TryGetValue(p.pid, out var fps) ? (double?)fps : null,
                })
                .ToArray();

            return new
            {
                ok = true,
                metrics = new
                {
                    at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                    cpu = new
                    {
                        usage = Math.Round(cpuUsage, 1),
                        perCore,
                        cores = processorCount,
                        speedGhz = cpuSpeed,
                    },
                    memory,
                    gpu = new
                    {
                        name = gpuName == string.Empty ? null : gpuName,
                        usage = gpuUsage,
                        memoryUsedBytes = gpuMemoryUsed,
                        memoryTotalBytes = gpuMemoryTotal > 0 ? gpuMemoryTotal : (long?)null,
                        temperatureC = (double?)null,
                    },
                    disks,
                    diskIo,
                    network,
                    system = new
                    {
                        os = OsName(),
                        hostname = Environment.MachineName,
                        uptimeSec = (long)TimeSpan.FromMilliseconds(Environment.TickCount64).TotalSeconds,
                    },
                    processes = processRows,
                    processCount,
                    foreground,
                    fps = foreground?.fps ?? topFps,
                    fpsAvg = fpsAverage is null ? (double?)null : Math.Round(fpsAverage.Value, 1),
                    fpsLow = fpsLow is null ? (double?)null : Math.Round(fpsLow.Value, 1),
                    fpsSource = foreground is { fps: not null } ? foreground.name : topFpsName,
                    capabilities = new
                    {
                        gpu = gpuUsage is not null,
                        gpuMemory = gpuMemoryUsed is not null,
                        temperature = false,
                        fps = FpsCounter.Available,
                        diskIo = diskIo is not null,
                        process = collectProcesses,
                    },
                },
            };
        }
    }

    public static void Dispose()
    {
        FpsCounter.Dispose();
        query?.Dispose();
        query = null;
    }

    private static void EnsurePdh()
    {
        if (query is not null) return;
        query = new PdhQuery();
        cpuCoreCounter = query.Add(@"\Processor Information(*)\% Processor Time");
        gpuEngineCounter = query.Add(@"\GPU Engine(*)\Utilization Percentage");
        gpuMemoryCounter = query.Add(@"\GPU Adapter Memory(*)\Dedicated Usage");
        diskReadCounter = query.Add(@"\PhysicalDisk(_Total)\Disk Read Bytes/sec");
        diskWriteCounter = query.Add(@"\PhysicalDisk(_Total)\Disk Write Bytes/sec");
    }

    private static double ReadCpuUsage()
    {
        if (!GetSystemTimes(out var idle, out var kernel, out var user)) return 0;
        var idleNow = idle.ToInt64();
        var kernelNow = kernel.ToInt64();
        var userNow = user.ToInt64();
        double usage = 0;
        if (kernelPrev != 0 || userPrev != 0)
        {
            var total = kernelNow - kernelPrev + (userNow - userPrev);
            var idleDelta = idleNow - idlePrev;
            if (total > 0) usage = Math.Clamp((total - idleDelta) * 100.0 / total, 0, 100);
        }
        idlePrev = idleNow;
        kernelPrev = kernelNow;
        userPrev = userNow;
        return usage;
    }

    private static double[] ReadPerCore()
    {
        var values = new List<double>();
        foreach (var (name, value) in query!.Array(cpuCoreCounter))
        {
            if (name == "_Total") continue;
            values.Add(Math.Round(Math.Clamp(value, 0, 100), 1));
        }
        return values.ToArray();
    }

    private static double? ReadCpuSpeedGhz()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(
                @"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            if (key?.GetValue("~MHz") is int mhz && mhz > 0)
                return Math.Round(mhz / 1000.0, 2);
        }
        catch
        {
            // 注册表不可读时隐藏频率。
        }
        return null;
    }

    private static object ReadMemory()
    {
        var status = new MemoryStatusEx();
        status.Length = (uint)Marshal.SizeOf<MemoryStatusEx>();
        if (!GlobalMemoryStatusEx(ref status)) return new { usedBytes = 0L, totalBytes = 0L, availableBytes = 0L };
        return new
        {
            usedBytes = (long)(status.TotalPhys - status.AvailPhys),
            totalBytes = (long)status.TotalPhys,
            availableBytes = (long)status.AvailPhys,
        };
    }

    private static (double? usage, Dictionary<int, double> perProcess, long? usedBytes) ReadGpu()
    {
        var perProcess = new Dictionary<int, double>();
        double total = 0;
        var any = false;
        foreach (var (name, value) in query!.Array(gpuEngineCounter))
        {
            if (!name.Contains("engtype_3D", StringComparison.OrdinalIgnoreCase)) continue;
            var usage = Math.Clamp(value, 0, 100);
            total += usage;
            any = true;
            var pid = ParsePid(name);
            if (pid > 0)
            {
                perProcess.TryGetValue(pid, out var current);
                perProcess[pid] = Math.Min(100, current + usage);
            }
        }

        long? used = null;
        var memory = query.Array(gpuMemoryCounter);
        if (memory.Count > 0)
        {
            long sum = 0;
            foreach (var (_, value) in memory) sum += (long)value;
            used = sum > 0 ? sum : null;
        }
        return (any ? Math.Round(Math.Min(100, total), 1) : null, perProcess, used);
    }

    private static void ReadGpuInfo()
    {
        if (gpuInfoRead) return;
        gpuInfoRead = true;
        try
        {
            using var root = Registry.LocalMachine.OpenSubKey(
                @"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
            if (root is null) return;
            (string name, long vram) best = (string.Empty, 0);
            foreach (var subName in root.GetSubKeyNames())
            {
                if (!int.TryParse(subName, NumberStyles.None, CultureInfo.InvariantCulture, out _)) continue;
                using var key = root.OpenSubKey(subName);
                var desc = key?.GetValue("DriverDesc") as string;
                if (string.IsNullOrWhiteSpace(desc)) continue;
                var vram = key?.GetValue("HardwareInformation.qwMemorySize") switch
                {
                    long value => value,
                    int value => value,
                    byte[] bytes when bytes.Length >= 8 => BitConverter.ToInt64(bytes, 0),
                    _ => 0L,
                };
                if (vram > best.vram) best = (desc, vram);
            }
            gpuName = best.name;
            gpuMemoryTotal = best.vram;
        }
        catch
        {
            // 个别系统读不到显示适配器信息；GPU 名称与显存总量留空。
        }
    }

    private static object[] ReadDisks()
    {
        var disks = new List<object>();
        foreach (var drive in DriveInfo.GetDrives())
        {
            if (drive.DriveType != DriveType.Fixed || !drive.IsReady) continue;
            try
            {
                disks.Add(new
                {
                    name = drive.Name.TrimEnd('\\'),
                    label = drive.VolumeLabel,
                    totalBytes = drive.TotalSize,
                    freeBytes = drive.AvailableFreeSpace,
                    format = drive.DriveFormat,
                });
            }
            catch
            {
                // 某个卷不可读时跳过，不影响其他卷。
            }
        }
        return disks.ToArray();
    }

    private static object? ReadDiskIo()
    {
        if (diskReadCounter == IntPtr.Zero || diskWriteCounter == IntPtr.Zero) return null;
        var read = query!.Value(diskReadCounter);
        var write = query.Value(diskWriteCounter);
        if (read is null && write is null) return null;
        return new
        {
            readBytesPerSec = Math.Max(0, read ?? 0),
            writeBytesPerSec = Math.Max(0, write ?? 0),
        };
    }

    private static object? ReadNetwork(long now)
    {
        long rx = 0;
        long tx = 0;
        string? name = null;
        string? ipv4 = null;
        var bestScore = int.MinValue;
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (adapter.OperationalStatus != OperationalStatus.Up) continue;
            if (adapter.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
            try
            {
                var stats = adapter.GetIPv4Statistics();
                rx += stats.BytesReceived;
                tx += stats.BytesSent;
                var properties = adapter.GetIPProperties();
                var address = properties.UnicastAddresses
                    .FirstOrDefault(a => a.Address.AddressFamily == AddressFamily.InterNetwork)?.Address.ToString();
                if (address is null) continue;
                // 优先有默认网关的物理网卡，跳过 Tailscale / Hyper-V 这类虚拟网卡。
                var physical = adapter.NetworkInterfaceType is NetworkInterfaceType.Ethernet
                    or NetworkInterfaceType.Wireless80211;
                var virtualAdapter = IsVirtualAdapter(adapter.Name);
                var score = (physical ? 4 : 0)
                    + (properties.GatewayAddresses.Count > 0 ? 3 : 0)
                    - (virtualAdapter ? 6 : 0);
                if (score > bestScore)
                {
                    bestScore = score;
                    name = adapter.Name;
                    ipv4 = address;
                }
            }
            catch
            {
                // 适配器不可读时跳过。
            }
        }

        double down = 0;
        double up = 0;
        if (networkAt != 0)
        {
            var seconds = (now - networkAt) / 1000.0;
            if (seconds > 0)
            {
                down = Math.Max(0, (rx - networkRx) / seconds);
                up = Math.Max(0, (tx - networkTx) / seconds);
            }
        }
        networkRx = rx;
        networkTx = tx;
        networkAt = now;
        if (name is null) return null;
        return new
        {
            name,
            ipv4,
            downBytesPerSec = Math.Round(down),
            upBytesPerSec = Math.Round(up),
        };
    }

    private static (List<(int pid, string name, double cpu, long memoryBytes)> rows, int count) ReadProcesses(
        long now,
        int processorCount,
        Dictionary<int, double> gpuPerProcess)
    {
        var rows = new List<(int pid, string name, double cpu, long memoryBytes)>();
        var next = new Dictionary<int, CpuSample>();
        Process[] processes;
        try
        {
            processes = Process.GetProcesses();
        }
        catch
        {
            return (rows, processPrev.Count);
        }

        foreach (var process in processes)
        {
            try
            {
                var cpuMs = process.TotalProcessorTime.TotalMilliseconds;
                var cpu = 0.0;
                if (processPrev.TryGetValue(process.Id, out var prev))
                {
                    var elapsed = now - prev.at;
                    if (elapsed > 0) cpu = Math.Clamp((cpuMs - prev.cpuMs) / elapsed / processorCount * 100, 0, 100);
                }
                next[process.Id] = new CpuSample(cpuMs, now);
                rows.Add((process.Id, process.ProcessName, cpu, process.WorkingSet64));
            }
            catch
            {
                // 受保护进程读不到 CPU / 内存时跳过。
            }
            finally
            {
                process.Dispose();
            }
        }
        processPrev = next;
        var count = processes.Length;
        // 页面只展示占用最高的十几个进程；CPU 相同时按内存排。
        rows.Sort((a, b) =>
        {
            var byCpu = b.cpu.CompareTo(a.cpu);
            return byCpu != 0 ? byCpu : b.memoryBytes.CompareTo(a.memoryBytes);
        });
        return (rows.Take(15).ToList(), count);
    }

    private static ForegroundInfo? ReadForeground(Dictionary<int, int> fps)
    {
        var hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return null;
        GetWindowThreadProcessId(hwnd, out var pid);
        if (pid == 0) return null;
        var name = ProcessName((int)pid);
        if (name is null) return null;
        fps.TryGetValue((int)pid, out var value);
        return new ForegroundInfo((int)pid, name, value > 0 ? value : null);
    }

    private sealed record ForegroundInfo(int pid, string name, double? fps);

    private static bool IsVirtualAdapter(string name) =>
        new[] { "virtual", "tailscale", "vpn", "vethernet", "hyper-v", "tap", "wireguard", "zerotier", "loopback" }
            .Any(keyword => name.Contains(keyword, StringComparison.OrdinalIgnoreCase));

    private static string? ProcessName(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return process.ProcessName;
        }
        catch
        {
            return null;
        }
    }

    private static string OsName()
    {
        var version = Environment.OSVersion.Version;
        return version.Build >= 22000 ? "Windows 11" : "Windows 10";
    }

    private static int ParsePid(string instanceName)
    {
        var start = instanceName.IndexOf("pid_", StringComparison.OrdinalIgnoreCase);
        if (start < 0) return 0;
        start += 4;
        var end = instanceName.IndexOf('_', start);
        var text = end < 0 ? instanceName[start..] : instanceName[start..end];
        return int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var pid) ? pid : 0;
    }

    private readonly record struct CpuSample(double cpuMs, long at);

    [StructLayout(LayoutKind.Sequential)]
    private struct FileTime
    {
        public uint Low;
        public uint High;
        public readonly long ToInt64() => ((long)High << 32) | Low;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatusEx
    {
        public uint Length;
        public uint MemoryLoad;
        public ulong TotalPhys;
        public ulong AvailPhys;
        public ulong TotalPageFile;
        public ulong AvailPageFile;
        public ulong TotalVirtual;
        public ulong AvailVirtual;
        public ulong AvailExtendedVirtual;
    }

    [DllImport("kernel32.dll")]
    private static extern bool GetSystemTimes(out FileTime idle, out FileTime kernel, out FileTime user);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatusEx status);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);

    [StructLayout(LayoutKind.Sequential)]
    private struct PdhFmtCounterValue
    {
        public uint Status;
        public double Value;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PdhFmtCounterValueItem
    {
        public IntPtr Name;
        public uint Status;
        public double Value;
    }

    /// <summary>PDH 查询封装：英文计数器名不受系统语言影响。</summary>
    private sealed class PdhQuery : IDisposable
    {
        private readonly IntPtr handle;

        public PdhQuery()
        {
            if (PdhOpenQueryW(null, IntPtr.Zero, out handle) != 0)
                throw new InvalidOperationException("无法打开性能计数器查询");
        }

        public IntPtr Add(string path)
        {
            if (PdhAddEnglishCounterW(handle, path, IntPtr.Zero, out var counter) != 0) return IntPtr.Zero;
            return counter;
        }

        public void Collect() => PdhCollectQueryData(handle);

        public double? Value(IntPtr counter)
        {
            if (counter == IntPtr.Zero) return null;
            if (PdhGetFormattedCounterValue(counter, PdhFmtDouble, out _, out var value) != 0) return null;
            return value.Value;
        }

        public List<(string name, double value)> Array(IntPtr counter)
        {
            var result = new List<(string, double)>();
            if (counter == IntPtr.Zero) return result;
            uint size = 0;
            var status = PdhGetFormattedCounterArrayW(counter, PdhFmtDouble, ref size, out var count, IntPtr.Zero);
            if (status != PdhMoreData || size == 0) return result;
            var buffer = Marshal.AllocHGlobal((int)size);
            try
            {
                status = PdhGetFormattedCounterArrayW(counter, PdhFmtDouble, ref size, out count, buffer);
                if (status != 0) return result;
                var itemSize = Marshal.SizeOf<PdhFmtCounterValueItem>();
                for (var index = 0; index < count; index++)
                {
                    var item = Marshal.PtrToStructure<PdhFmtCounterValueItem>(buffer + index * itemSize);
                    if (item.Status != 0 || item.Name == IntPtr.Zero) continue;
                    var name = Marshal.PtrToStringUni(item.Name);
                    if (name is null) continue;
                    result.Add((name, item.Value));
                }
            }
            finally
            {
                Marshal.FreeHGlobal(buffer);
            }
            return result;
        }

        public void Dispose()
        {
            if (handle != IntPtr.Zero) PdhCloseQuery(handle);
        }

        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhOpenQueryW(string? dataSource, IntPtr userData, out IntPtr query);

        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr userData, out IntPtr counter);

        [DllImport("pdh.dll")]
        private static extern uint PdhCollectQueryData(IntPtr query);

        [DllImport("pdh.dll")]
        private static extern uint PdhGetFormattedCounterValue(
            IntPtr counter,
            uint format,
            out uint type,
            out PdhFmtCounterValue value);

        [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
        private static extern uint PdhGetFormattedCounterArrayW(
            IntPtr counter,
            uint format,
            ref uint bufferSize,
            out uint itemCount,
            IntPtr buffer);

        [DllImport("pdh.dll")]
        private static extern uint PdhCloseQuery(IntPtr query);
    }
}

/// <summary>
/// 帧率计数：开启 DxgKrnl 实时 ETW 会话，统计 QueuePacket 里 bPresent 的包，
/// 每秒换一次桶。只读事件头与少量原始字段，不依赖显卡厂商 SDK。
/// </summary>
internal static class FpsCounter
{
    /** 固定会话名：helper 被强杀时下次启动可以清理残留，避免 ETW 会话越积越多。 */
    private const string SessionName = "FangcunMonitorFps";
    private const uint EventTraceControlStop = 1;
    private static readonly ConcurrentDictionary<(int pid, ulong context), int> Current = new();
    private static readonly ConcurrentDictionary<(int pid, ulong context), int> Last = new();
    private static readonly Dictionary<int, Queue<int>> History = new();
    private static readonly object HistoryGate = new();
    private const int HistorySeconds = 60;
    private static readonly object Gate = new();
    private static TraceEventSession? session;
    private static Thread? thread;
    private static Timer? timer;
    private static bool started;
    private static bool available;

    public static bool Available => available;

    public static void EnsureStarted()
    {
        lock (Gate)
        {
            if (started) return;
            started = true;
            try
            {
                StopExistingSession();
                session = new TraceEventSession(SessionName);
                session.EnableProvider("Microsoft-Windows-DxgKrnl", TraceEventLevel.Informational);
                session.Source.AllEvents += OnEvent;
                thread = new Thread(() =>
                {
                    try
                    {
                        session.Source.Process();
                    }
                    catch
                    {
                        available = false;
                    }
                })
                {
                    IsBackground = true,
                    Name = "fangcun-fps-etw",
                };
                thread.Start();
                timer = new Timer(_ => Swap(), null, 1000, 1000);
                available = true;
            }
            catch (Exception error)
            {
                available = false;
                Console.Error.WriteLine($"[fps] {error.GetType().Name}: {error.Message}");
                Stop();
            }
        }
    }

    public static Dictionary<int, int> Snapshot()
    {
        var result = new Dictionary<int, int>();
        foreach (var pair in Last)
        {
            if (pair.Value <= 0) continue;
            result.TryGetValue(pair.Key.pid, out var current);
            if (pair.Value > current) result[pair.Key.pid] = pair.Value;
        }
        return result;
    }

    public static double? For(int pid)
    {
        var max = 0;
        foreach (var pair in Last)
        {
            if (pair.Key.pid == pid && pair.Value > max) max = pair.Value;
        }
        return max > 0 ? max : null;
    }

    /** 最近 seconds 秒的平均帧率。 */
    public static double? Average(int pid, int seconds)
    {
        lock (HistoryGate)
        {
            if (!History.TryGetValue(pid, out var queue) || queue.Count == 0) return null;
            var values = queue.Skip(Math.Max(0, queue.Count - seconds)).ToArray();
            return values.Length == 0 ? null : values.Average();
        }
    }

    /** 最近 seconds 秒的 low 帧（取 5% 分位，近似 1% low）。 */
    public static double? Low(int pid, int seconds)
    {
        lock (HistoryGate)
        {
            if (!History.TryGetValue(pid, out var queue) || queue.Count == 0) return null;
            var values = queue.Skip(Math.Max(0, queue.Count - seconds)).OrderBy(value => value).ToArray();
            if (values.Length == 0) return null;
            var index = Math.Min(values.Length - 1, Math.Max(0, (int)(values.Length * 0.05)));
            return values[index];
        }
    }

    public static void Dispose() => Stop();

    private static void OnEvent(TraceEvent data)
    {
        if ((int)data.ID != 178) return;
        byte[] payload;
        try
        {
            payload = data.EventData();
        }
        catch
        {
            return;
        }
        // QueuePacket 的原始字段：偏移 8 是 PacketType，偏移 32 是 bPresent；
        // 只有 PacketType == 7 且 bPresent 非零的包才是一帧的提交。
        if (payload.Length < 36) return;
        if (BitConverter.ToUInt32(payload, 8) != 7) return;
        if (BitConverter.ToUInt32(payload, 32) == 0) return;
        // 同一个进程可能同时向多个 swapchain 提交；按 hContext 分组，取最忙的一条作为进程帧率。
        var context = BitConverter.ToUInt64(payload, 0);
        Current.AddOrUpdate((data.ProcessID, context), 1, (_, value) => value + 1);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WnodeHeader
    {
        public uint BufferSize;
        public uint ProviderId;
        public ulong HistoricalContext;
        public ulong TimeStamp;
        public Guid Guid;
        public uint ClientContext;
        public uint Flags;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct EventTraceProperties
    {
        public WnodeHeader Wnode;
        public uint BufferSize;
        public uint MinimumBuffers;
        public uint MaximumBuffers;
        public uint MaximumFileSize;
        public uint LogFileMode;
        public uint FlushTimer;
        public uint EnableFlags;
        public int AgeLimit;
        public uint NumberOfBuffers;
        public uint FreeBuffers;
        public uint EventsLost;
        public uint BuffersWritten;
        public uint LogBuffersLost;
        public uint RealTimeBuffersLost;
        public IntPtr LoggerThreadId;
        public uint LogFileNameOffset;
        public uint LoggerNameOffset;
    }

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    private static extern uint ControlTraceW(
        ulong sessionHandle,
        string sessionName,
        IntPtr properties,
        uint controlCode);

    private static void Swap()
    {
        var perPid = new Dictionary<int, int>();
        foreach (var pair in Current)
        {
            Last[pair.Key] = pair.Value;
            perPid.TryGetValue(pair.Key.pid, out var current);
            if (pair.Value > current) perPid[pair.Key.pid] = pair.Value;
        }
        foreach (var key in Last.Keys)
        {
            if (!Current.ContainsKey(key)) Last[key] = 0;
        }
        lock (HistoryGate)
        {
            foreach (var (pid, fps) in perPid) Push(pid, fps);
            foreach (var pid in History.Keys.ToList())
            {
                if (!perPid.ContainsKey(pid)) Push(pid, 0);
            }
            foreach (var pid in History.Keys.ToList())
            {
                var queue = History[pid];
                if (queue.Count >= HistorySeconds && queue.All(value => value == 0)) History.Remove(pid);
            }
        }
        Current.Clear();
    }

    private static void Push(int pid, int fps)
    {
        if (!History.TryGetValue(pid, out var queue))
        {
            queue = new Queue<int>();
            History[pid] = queue;
        }
        queue.Enqueue(fps);
        while (queue.Count > HistorySeconds) queue.Dequeue();
    }

    /** 用固定名字停掉上一次残留的实时会话；不存在时返回 ERROR_WMI_INSTANCE_NOT_FOUND，忽略即可。 */
    private static void StopExistingSession()
    {
        var size = Marshal.SizeOf<EventTraceProperties>();
        var nameBytes = Encoding.Unicode.GetBytes($"{SessionName} ");
        var buffer = Marshal.AllocHGlobal(size + nameBytes.Length);
        try
        {
            var properties = new EventTraceProperties();
            properties.Wnode.BufferSize = (uint)(size + nameBytes.Length);
            properties.LoggerNameOffset = (uint)size;
            Marshal.StructureToPtr(properties, buffer, false);
            Marshal.Copy(nameBytes, 0, buffer + size, nameBytes.Length);
            ControlTraceW(0, SessionName, buffer, EventTraceControlStop);
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    private static void Stop()
    {
        try
        {
            timer?.Dispose();
            timer = null;
            session?.Stop();
            session?.Dispose();
            session = null;
        }
        catch
        {
            // 关闭 ETW 会话失败时进程退出会回收资源。
        }
    }
}
