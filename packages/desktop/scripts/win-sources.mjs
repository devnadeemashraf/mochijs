import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderRgbaPng(size, pixelFn) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelFn(x / size, y / size);
      const pxOff = rowOff + 1 + x * 4;
      raw[pxOff] = r;
      raw[pxOff + 1] = g;
      raw[pxOff + 2] = b;
      raw[pxOff + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', deflateSync(raw)),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawMochiIconPixel(u, v) {
  // Rounded dark-slate badge with crimson border and pink mochi mascot
  const dx = Math.abs(u - 0.5) - 0.34;
  const dy = Math.abs(v - 0.5) - 0.34;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
  if (outside > 0.14) return [0, 0, 0, 0];

  // Mascot dome centered around (0.5, 0.54)
  const mx = (u - 0.5) / 0.28;
  const my = (v - 0.56) / 0.24;
  const distMochi = Math.hypot(mx, my);

  if (distMochi <= 1.0) {
    // Cute eyes
    const leftEye = Math.hypot(u - 0.41, v - 0.53);
    const rightEye = Math.hypot(u - 0.59, v - 0.53);
    if (leftEye < 0.036 || rightEye < 0.036) {
      return [15, 23, 42, 255];
    }
    // Rosy cheeks
    if (Math.hypot(u - 0.35, v - 0.6) < 0.045 || Math.hypot(u - 0.65, v - 0.6) < 0.045) {
      return [251, 113, 133, 255];
    }
    // Soft mochi pink gradient
    const shade = Math.max(0, Math.min(1, distMochi));
    return [
      Math.round(253 - 9 * shade),
      Math.round(242 - 128 * shade),
      Math.round(248 - 66 * shade),
      255,
    ];
  }

  // Crimson badge rim vs dark slate core
  if (outside > 0.105) {
    return [225, 29, 72, 255];
  }
  return [15, 23, 42, 255];
}

/** Generates a multi-resolution (32x32 + 64x64 PNG-encoded) Windows `.ico` buffer. */
export function buildMochiIcoBuffer() {
  const sizes = [32, 64];
  const images = sizes.map((sz) => ({ size: sz, png: renderRgbaPng(sz, drawMochiIconPixel) }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(images.length, 4);

  const dirEntries = [];
  let offset = 6 + images.length * 16;
  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(img.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += img.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...images.map((i) => i.png)]);
}

/** C# native console launcher (`mochi.exe` / `create-mochi-app.exe`) using bundled Electron as Node. */
export function renderCliShimCSharpSource(relEntryFromInstallRoot) {
  const escaped = relEntryFromInstallRoot.replace(/\\/g, '\\\\');
  return `using System;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace MochiCliShim {
  internal static class Program {
    private static string QuoteArg(string arg) {
      if (string.IsNullOrEmpty(arg)) return "\\"\\"";
      if (arg.IndexOfAny(new[] { ' ', '\\t', '"' }) == -1) return arg;
      var sb = new StringBuilder();
      sb.Append('"');
      int backslashes = 0;
      foreach (char c in arg) {
        if (c == '\\\\') {
          backslashes++;
        } else if (c == '"') {
          sb.Append('\\\\', backslashes * 2 + 1);
          sb.Append('"');
          backslashes = 0;
        } else {
          if (backslashes > 0) sb.Append('\\\\', backslashes);
          backslashes = 0;
          sb.Append(c);
        }
      }
      if (backslashes > 0) sb.Append('\\\\', backslashes * 2);
      sb.Append('"');
      return sb.ToString();
    }

    private static int Main(string[] args) {
      string binDir = AppDomain.CurrentDomain.BaseDirectory;
      string installRoot = Path.GetFullPath(Path.Combine(binDir, ".."));
      string studioExe = Path.Combine(installRoot, "Mochi Studio.exe");
      string targetScript = Path.Combine(installRoot, "${escaped}");
      string engineRoot = Path.Combine(installRoot, "resources", "engine");

      if (!File.Exists(studioExe) || !File.Exists(targetScript)) {
        Console.Error.WriteLine("[mochi] Installation appears incomplete. Missing: " + studioExe);
        return 1;
      }

      var argParts = new StringBuilder();
      argParts.Append(QuoteArg(targetScript));
      foreach (string a in args) {
        argParts.Append(' ').Append(QuoteArg(a));
      }

      var psi = new ProcessStartInfo {
        FileName = studioExe,
        Arguments = argParts.ToString(),
        UseShellExecute = false,
      };
      psi.EnvironmentVariables["ELECTRON_RUN_AS_NODE"] = "1";
      if (Directory.Exists(engineRoot) && string.IsNullOrEmpty(psi.EnvironmentVariables["MOCHI_ENGINE_ROOT"])) {
        psi.EnvironmentVariables["MOCHI_ENGINE_ROOT"] = engineRoot;
      }

      using (var proc = Process.Start(psi)) {
        if (proc == null) return 1;
        proc.WaitForExit();
        return proc.ExitCode;
      }
    }
  }
}
`;
}

const SHARED_WINDOWS_ENV_HELPERS = `
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    private static extern IntPtr SendMessageTimeout(
      IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam,
      uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);

    private static void BroadcastEnvironmentChange() {
      UIntPtr res;
      SendMessageTimeout((IntPtr)0xffff, 0x001A, UIntPtr.Zero, "Environment", 0x0002, 2000, out res);
    }

    private static void AddToUserPath(string binDir) {
      string normalizedTarget = binDir.TrimEnd('\\\\').ToLowerInvariant();
      using (RegistryKey envKey = Registry.CurrentUser.OpenSubKey("Environment", true)
        ?? Registry.CurrentUser.CreateSubKey("Environment")) {
        object rawObj = envKey.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames);
        string existing = rawObj == null ? "" : rawObj.ToString();
        var entries = new List<string>();
        bool alreadyPresent = false;
        foreach (string part in existing.Split(';')) {
          string trimmed = part.Trim();
          if (string.IsNullOrEmpty(trimmed)) continue;
          entries.Add(trimmed);
          if (Environment.ExpandEnvironmentVariables(trimmed).TrimEnd('\\\\').ToLowerInvariant() == normalizedTarget) {
            alreadyPresent = true;
          }
        }
        if (!alreadyPresent) {
          entries.Add(binDir);
          envKey.SetValue("Path", string.Join(";", entries.ToArray()), RegistryValueKind.ExpandString);
          BroadcastEnvironmentChange();
        }
      }
    }

    private static void RemoveFromUserPath(string binDir) {
      string normalizedTarget = binDir.TrimEnd('\\\\').ToLowerInvariant();
      using (RegistryKey envKey = Registry.CurrentUser.OpenSubKey("Environment", true)) {
        if (envKey == null) return;
        object rawObj = envKey.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames);
        string existing = rawObj == null ? "" : rawObj.ToString();
        var kept = new List<string>();
        bool changed = false;
        foreach (string part in existing.Split(';')) {
          string trimmed = part.Trim();
          if (string.IsNullOrEmpty(trimmed)) continue;
          if (Environment.ExpandEnvironmentVariables(trimmed).TrimEnd('\\\\').ToLowerInvariant() == normalizedTarget) {
            changed = true;
            continue;
          }
          kept.Add(trimmed);
        }
        if (changed) {
          envKey.SetValue("Path", string.Join(";", kept.ToArray()), RegistryValueKind.ExpandString);
          BroadcastEnvironmentChange();
        }
      }
    }
`;

/** C# WinForms + silent uninstaller (`Uninstall-MochiStudio.exe`) removing files, shortcuts & PATH. */
export function renderUninstallerCSharpSource() {
  return `using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MochiUninstaller {
  internal static class Program {
    ${SHARED_WINDOWS_ENV_HELPERS}

    private static void DeleteShortcutIfExists(string path) {
      try { if (File.Exists(path)) File.Delete(path); } catch {}
    }

    [STAThread]
    private static int Main(string[] args) {
      bool silent = false;
      foreach (string a in args) {
        if (a.Equals("/S", StringComparison.OrdinalIgnoreCase) || a.Equals("--silent", StringComparison.OrdinalIgnoreCase)) {
          silent = true;
        }
      }

      string installDir = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory).TrimEnd('\\\\');
      if (!silent) {
        var answer = MessageBox.Show(
          "Uninstall Mochi Studio & Mochi CLI from:\\n" + installDir + "\\n\\nGame project folders you created will NOT be deleted.",
          "Uninstall Mochi Studio",
          MessageBoxButtons.YesNo,
          MessageBoxIcon.Question
        );
        if (answer != DialogResult.Yes) return 0;
      }

      RemoveFromUserPath(Path.Combine(installDir, "bin"));

      string startMenuDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
        "Mochi Studio"
      );
      DeleteShortcutIfExists(Path.Combine(startMenuDir, "Mochi Studio.lnk"));
      DeleteShortcutIfExists(Path.Combine(startMenuDir, "Uninstall Mochi Studio.lnk"));
      try { if (Directory.Exists(startMenuDir) && Directory.GetFiles(startMenuDir).Length == 0) Directory.Delete(startMenuDir); } catch {}
      DeleteShortcutIfExists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Mochi Studio.lnk"));

      try {
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MochiStudio", false);
      } catch {}

      // Self-cleanup directory after process exits
      var psi = new ProcessStartInfo {
        FileName = "cmd.exe",
        Arguments = "/d /c ping -n 2 127.0.0.1 >nul & rmdir /s /q \\"" + installDir + "\\"",
        CreateNoWindow = true,
        WindowStyle = ProcessWindowStyle.Hidden,
        UseShellExecute = false,
      };
      Process.Start(psi);

      if (!silent) {
        MessageBox.Show("Mochi Studio and the mochi CLI PATH entry were uninstalled.", "Uninstall Complete", MessageBoxButtons.OK, MessageBoxIcon.Information);
      }
      return 0;
    }
  }
}
`;
}

/** C# WinForms + `/S` silent installer (`Mochi-Studio-Setup.exe`) embedding `mochi_payload.zip`. */
export function renderInstallerCSharpSource(version) {
  return `using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MochiInstaller {
  internal static class InstallerCore {
    ${SHARED_WINDOWS_ENV_HELPERS}

    internal const string VsCodeDownloadUrl = "https://code.visualstudio.com/sha/download?build=stable&os=win32-x64-user";

    internal static string DefaultInstallDir() {
      string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      return Path.Combine(localAppData, "Programs", "Mochi Studio");
    }

    internal static string FindVsCodeExe() {
      string[] known = new string[] {
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Microsoft VS Code", "Code.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft VS Code", "Code.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft VS Code", "Code.exe"),
      };
      foreach (string candidate in known) {
        if (!string.IsNullOrEmpty(candidate) && File.Exists(candidate)) return candidate;
      }
      try {
        var psi = new ProcessStartInfo {
          FileName = "where.exe",
          Arguments = "code",
          UseShellExecute = false,
          CreateNoWindow = true,
          RedirectStandardOutput = true,
          RedirectStandardError = true,
        };
        using (Process p = Process.Start(psi)) {
          string output = p.StandardOutput.ReadToEnd();
          p.WaitForExit(3000);
          if (p.ExitCode == 0 && !string.IsNullOrWhiteSpace(output)) {
            string first = output.Split(new[] { '\\r', '\\n' }, StringSplitOptions.RemoveEmptyEntries)[0].Trim();
            if (File.Exists(first)) return first;
          }
        }
      } catch {}
      return null;
    }

    internal static string FindVsCodeCli() {
      string detected = FindVsCodeExe();
      if (string.IsNullOrEmpty(detected)) return null;
      if (detected.EndsWith("Code.exe", StringComparison.OrdinalIgnoreCase)) {
        string cmdPath = Path.Combine(Path.GetDirectoryName(detected), "bin", "code.cmd");
        if (File.Exists(cmdPath)) return cmdPath;
      }
      return detected;
    }

    internal static void DownloadAndInstallVsCode(Action<string> onProgress) {
      ServicePointManager.SecurityProtocol = (SecurityProtocolType)(3072 | 768 | 192);
      string tempInstaller = Path.Combine(Path.GetTempPath(), "Mochi-VSCodeUserSetup-" + Guid.NewGuid().ToString("N") + ".exe");
      try {
        onProgress("Downloading latest Visual Studio Code installer...");
        using (var client = new WebClient()) {
          client.Headers.Add("User-Agent", "MochiStudioSetup/${version}");
          int lastPct = -1;
          var tcs = new TaskCompletionSource<bool>();
          client.DownloadProgressChanged += (sender, args) => {
            if (args.ProgressPercentage != lastPct && args.ProgressPercentage % 10 == 0) {
              lastPct = args.ProgressPercentage;
              onProgress("Downloading Visual Studio Code... " + args.ProgressPercentage + "%");
            }
          };
          client.DownloadFileCompleted += (sender, args) => {
            if (args.Error != null) tcs.TrySetException(args.Error);
            else tcs.TrySetResult(true);
          };
          client.DownloadFileAsync(new Uri(VsCodeDownloadUrl), tempInstaller);
          tcs.Task.GetAwaiter().GetResult();
        }

        onProgress("Installing Visual Studio Code silently...");
        var psi = new ProcessStartInfo {
          FileName = tempInstaller,
          Arguments = "/VERYSILENT /NORESTART /MERGETASKS=!runcode,addtopath",
          UseShellExecute = false,
          CreateNoWindow = true,
        };
        using (Process proc = Process.Start(psi)) {
          proc.WaitForExit();
          if (proc.ExitCode != 0) {
            throw new InvalidOperationException("VS Code installer exited with code " + proc.ExitCode);
          }
        }
        onProgress("Visual Studio Code installed.");
      } finally {
        try { if (File.Exists(tempInstaller)) File.Delete(tempInstaller); } catch {}
      }
    }

    internal static void InstallBundledVsCodeExtension(string installDir, Action<string> onProgress) {
      string vsixPath = Path.Combine(installDir, "resources", "vscode", "mochi-vscode-0.1.0.vsix");
      if (!File.Exists(vsixPath)) return;
      string codeCli = FindVsCodeCli();
      if (string.IsNullOrEmpty(codeCli)) return;
      try {
        onProgress("Installing MochiJS VS Code developer extension...");
        var psi = new ProcessStartInfo {
          FileName = "cmd.exe",
          Arguments = "/d /c \\"\\"" + codeCli + "\\" --install-extension \\"" + vsixPath + "\\" --force\\"",
          UseShellExecute = false,
          CreateNoWindow = true,
          RedirectStandardOutput = true,
          RedirectStandardError = true,
        };
        using (Process p = Process.Start(psi)) {
          p.WaitForExit(30000);
        }
      } catch {}
    }

    internal static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string iconPath, string desc) {
      Directory.CreateDirectory(Path.GetDirectoryName(shortcutPath));
      Type shellType = Type.GetTypeFromProgID("WScript.Shell");
      if (shellType == null) return;
      object shell = Activator.CreateInstance(shellType);
      object shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
      Type scType = shortcut.GetType();
      scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
      scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
      scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { desc });
      if (File.Exists(iconPath)) {
        scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { iconPath });
      }
      scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
    }

    internal static void PerformInstall(
      string installDir,
      bool addPath,
      bool createShortcuts,
      bool installVsCodeIfMissing,
      bool skipVsCodeSetup,
      Action<string> onProgress
    ) {
      string absDir = Path.GetFullPath(installDir).TrimEnd('\\\\');
      string stagingZip = Path.Combine(Path.GetTempPath(), "mochi-studio-payload-" + Guid.NewGuid().ToString("N") + ".zip");
      try {
        if (!skipVsCodeSetup && installVsCodeIfMissing && string.IsNullOrEmpty(FindVsCodeExe())) {
          DownloadAndInstallVsCode(onProgress);
        }

        onProgress("Extracting Mochi Studio & portable MochiJS engine...");
        using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("mochi_payload.zip")) {
          if (resStream == null) throw new InvalidOperationException("Embedded installer payload is missing.");
          using (var fs = File.Create(stagingZip)) {
            resStream.CopyTo(fs);
          }
        }

        if (Directory.Exists(absDir)) {
          onProgress("Updating existing installation at " + absDir + "...");
          Directory.Delete(absDir, true);
        }
        Directory.CreateDirectory(absDir);
        ZipFile.ExtractToDirectory(stagingZip, absDir);

        if (addPath) {
          onProgress("Adding mochi CLI to Windows User PATH...");
          AddToUserPath(Path.Combine(absDir, "bin"));
        }

        if (!skipVsCodeSetup) {
          InstallBundledVsCodeExtension(absDir, onProgress);
        }

        string studioExe = Path.Combine(absDir, "Mochi Studio.exe");
        string iconPath = Path.Combine(absDir, "resources", "mochi.ico");
        string uninstallExe = Path.Combine(absDir, "Uninstall-MochiStudio.exe");

        if (createShortcuts) {
          onProgress("Creating Start Menu and Desktop shortcuts...");
          string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Mochi Studio");
          CreateShortcut(Path.Combine(startMenu, "Mochi Studio.lnk"), studioExe, absDir, iconPath, "Launch Mochi Studio");
          if (File.Exists(uninstallExe)) {
            CreateShortcut(Path.Combine(startMenu, "Uninstall Mochi Studio.lnk"), uninstallExe, absDir, iconPath, "Uninstall Mochi Studio");
          }
          string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Mochi Studio.lnk");
          CreateShortcut(desktopLnk, studioExe, absDir, iconPath, "Launch Mochi Studio");
        }

        onProgress("Registering Windows application metadata...");
        using (RegistryKey uninst = Registry.CurrentUser.CreateSubKey(@"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MochiStudio")) {
          uninst.SetValue("DisplayName", "Mochi Studio & MochiJS CLI");
          uninst.SetValue("DisplayVersion", "${version}");
          uninst.SetValue("Publisher", "MochiJS");
          uninst.SetValue("InstallLocation", absDir);
          uninst.SetValue("DisplayIcon", iconPath);
          uninst.SetValue("UninstallString", "\\"" + uninstallExe + "\\"");
          uninst.SetValue("NoModify", 1, RegistryValueKind.DWord);
          uninst.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }

        onProgress("Installation complete!");
      } finally {
        try { if (File.Exists(stagingZip)) File.Delete(stagingZip); } catch {}
      }
    }
  }

  internal sealed class SetupForm : Form {
    private readonly TextBox dirBox;
    private readonly CheckBox pathCheck;
    private readonly CheckBox shortcutsCheck;
    private readonly CheckBox vsCodeCheck;
    private readonly CheckBox launchCheck;
    private readonly Label vsCodeBanner;
    private readonly Label statusLabel;
    private readonly ProgressBar progress;
    private readonly Button installBtn;

    internal SetupForm() {
      Text = "Mochi Studio Setup (v${version} — Windows x64)";
      ClientSize = new Size(575, 420);
      FormBorderStyle = FormBorderStyle.FixedDialog;
      MaximizeBox = false;
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = Color.FromArgb(11, 14, 20);
      ForeColor = Color.FromArgb(241, 245, 249);
      Font = new Font("Segoe UI", 9.5f);

      var title = new Label {
        Text = "Mochi Studio & MochiJS CLI",
        Font = new Font("Segoe UI", 16f, FontStyle.Bold),
        ForeColor = Color.FromArgb(244, 114, 182),
        Location = new Point(22, 18),
        AutoSize = true,
      };
      var subtitle = new Label {
        Text = "Installs the native Mochi Studio game editor, configures mochi CLI on PATH, and wires VS Code tooling.",
        ForeColor = Color.FromArgb(148, 163, 184),
        Location = new Point(24, 52),
        Size = new Size(525, 34),
      };

      bool vsCodeFound = !string.IsNullOrEmpty(InstallerCore.FindVsCodeExe());
      vsCodeBanner = new Label {
        Text = vsCodeFound
          ? "[OK] Visual Studio Code detected — Mochi extension will be wired automatically."
          : "[Missing] Visual Studio Code not detected — Mochi uses VS Code strictly for all code edits.",
        ForeColor = vsCodeFound ? Color.FromArgb(74, 222, 128) : Color.FromArgb(251, 191, 36),
        BackColor = Color.FromArgb(15, 23, 42),
        Location = new Point(24, 92),
        Size = new Size(525, 28),
        TextAlign = ContentAlignment.MiddleLeft,
        Padding = new Padding(8, 0, 8, 0),
      };

      var dirLabel = new Label {
        Text = "Install Directory:",
        Location = new Point(24, 130),
        AutoSize = true,
      };
      dirBox = new TextBox {
        Text = InstallerCore.DefaultInstallDir(),
        Location = new Point(24, 152),
        Size = new Size(436, 26),
        BackColor = Color.FromArgb(15, 23, 42),
        ForeColor = Color.White,
        BorderStyle = BorderStyle.FixedSingle,
      };
      var browseBtn = new Button {
        Text = "Browse...",
        Location = new Point(468, 150),
        Size = new Size(82, 28),
        FlatStyle = FlatStyle.Flat,
        BackColor = Color.FromArgb(30, 41, 59),
        ForeColor = Color.White,
      };
      browseBtn.Click += (s, e) => {
        using (var dlg = new FolderBrowserDialog { SelectedPath = dirBox.Text }) {
          if (dlg.ShowDialog() == DialogResult.OK) dirBox.Text = dlg.SelectedPath;
        }
      };

      pathCheck = new CheckBox {
        Text = "Add mochi CLI & create-mochi-app to Windows User PATH",
        Checked = true,
        Location = new Point(24, 192),
        AutoSize = true,
      };
      shortcutsCheck = new CheckBox {
        Text = "Create Start Menu & Desktop shortcuts",
        Checked = true,
        Location = new Point(24, 218),
        AutoSize = true,
      };
      vsCodeCheck = new CheckBox {
        Text = vsCodeFound
          ? "Install MochiJS extension into detected VS Code"
          : "Download & install latest Visual Studio Code (one-click, silent) + Mochi extension",
        Checked = true,
        Location = new Point(24, 244),
        AutoSize = true,
      };
      launchCheck = new CheckBox {
        Text = "Launch Mochi Studio after installation",
        Checked = true,
        Location = new Point(24, 270),
        AutoSize = true,
      };

      statusLabel = new Label {
        Text = "Ready to install.",
        ForeColor = Color.FromArgb(148, 163, 184),
        Location = new Point(24, 308),
        Size = new Size(525, 20),
      };
      progress = new ProgressBar {
        Location = new Point(24, 332),
        Size = new Size(525, 18),
        Style = ProgressBarStyle.Continuous,
      };

      installBtn = new Button {
        Text = vsCodeFound ? "Install Mochi Studio" : "Install VS Code & Mochi Studio",
        Location = new Point(320, 366),
        Size = new Size(230, 36),
        FlatStyle = FlatStyle.Flat,
        BackColor = Color.FromArgb(225, 29, 72),
        ForeColor = Color.White,
        Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
      };
      installBtn.Click += async (s, e) => {
        bool needVsCodeInstall = false;
        bool skipVsCode = false;
        if (string.IsNullOrEmpty(InstallerCore.FindVsCodeExe())) {
          if (vsCodeCheck.Checked) {
            needVsCodeInstall = true;
          } else {
            var prompt = MessageBox.Show(
              "Visual Studio Code is not installed on this PC. Mochi Studio requires VS Code for editing game code and TypeScript scenes.\\n\\nClick Yes to download & install the latest VS Code automatically, No to install Mochi Studio anyway, or Cancel to return.",
              "Visual Studio Code Recommended",
              MessageBoxButtons.YesNoCancel,
              MessageBoxIcon.Question
            );
            if (prompt == DialogResult.Cancel) return;
            if (prompt == DialogResult.Yes) needVsCodeInstall = true;
            else skipVsCode = true;
          }
        } else if (!vsCodeCheck.Checked) {
          skipVsCode = true;
        }

        installBtn.Enabled = false;
        progress.Style = ProgressBarStyle.Marquee;
        string targetDir = dirBox.Text.Trim();
        bool addPath = pathCheck.Checked;
        bool shortcuts = shortcutsCheck.Checked;
        bool launch = launchCheck.Checked;
        try {
          await Task.Run(() => InstallerCore.PerformInstall(targetDir, addPath, shortcuts, needVsCodeInstall, skipVsCode, msg => {
            if (IsHandleCreated) BeginInvoke((Action)(() => { statusLabel.Text = msg; }));
          }));
          progress.Style = ProgressBarStyle.Continuous;
          progress.Value = 100;
          if (launch) {
            string exe = Path.Combine(targetDir, "Mochi Studio.exe");
            if (File.Exists(exe)) Process.Start(new ProcessStartInfo { FileName = exe, WorkingDirectory = targetDir, UseShellExecute = true });
          }
          MessageBox.Show("Mochi Studio installed successfully!\\nOpen a fresh terminal and run 'mochi --help' anytime.", "Installation Complete", MessageBoxButtons.OK, MessageBoxIcon.Information);
          Close();
        } catch (Exception ex) {
          progress.Style = ProgressBarStyle.Continuous;
          installBtn.Enabled = true;
          MessageBox.Show("Install failed: " + ex.Message, "Mochi Studio Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
      };

      Controls.AddRange(new Control[] {
        title, subtitle, vsCodeBanner, dirLabel, dirBox, browseBtn,
        pathCheck, shortcutsCheck, vsCodeCheck, launchCheck,
        statusLabel, progress, installBtn
      });
    }
  }

  internal static class Program {
    [STAThread]
    private static int Main(string[] args) {
      bool silent = false;
      bool noPath = false;
      bool noShortcuts = false;
      bool installVsCode = false;
      bool skipVsCode = false;
      string targetDir = InstallerCore.DefaultInstallDir();

      foreach (string a in args) {
        if (a.Equals("/S", StringComparison.OrdinalIgnoreCase) || a.Equals("--silent", StringComparison.OrdinalIgnoreCase)) {
          silent = true;
        } else if (a.Equals("/NOPATH", StringComparison.OrdinalIgnoreCase)) {
          noPath = true;
        } else if (a.Equals("/NOSHORTCUTS", StringComparison.OrdinalIgnoreCase)) {
          noShortcuts = true;
        } else if (a.Equals("/INSTALLVSCODE", StringComparison.OrdinalIgnoreCase)) {
          installVsCode = true;
        } else if (a.Equals("/SKIPVSCODE", StringComparison.OrdinalIgnoreCase)) {
          skipVsCode = true;
        } else if (a.StartsWith("/D=", StringComparison.OrdinalIgnoreCase)) {
          targetDir = a.Substring(3).Trim('"');
        }
      }

      if (silent) {
        try {
          InstallerCore.PerformInstall(targetDir, !noPath, !noShortcuts, installVsCode, skipVsCode, Console.WriteLine);
          return 0;
        } catch (Exception ex) {
          Console.Error.WriteLine("[setup] Install failed: " + ex.Message);
          return 1;
        }
      }

      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new SetupForm());
      return 0;
    }
  }
}
`;
}
