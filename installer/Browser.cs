using System;
using System.Diagnostics;
using System.IO;
using Microsoft.Win32;

namespace SentBrige {
    internal sealed class Browser {
        const string EdgeId = "iikmkjmpaadaobahmlepeloendndfphd";
        const string ChromeId = "dhdgffkkebhmkfjojejmpbldmpobfkfo";
        // The selected browser's userscript manager generates its own confirmation URL.
        internal const string InstallUrl = "https://raw.githubusercontent.com/imkionx/SentBrige/v" +
            Build.Version + "/dist/SentBrige.user.js";
        internal readonly string Exe, Store, Details;

        internal Browser(int index, string customPath) {
            Exe = index == 2 ? customPath : Locate(index == 0);
            bool edge = index == 0 || (index == 2 &&
                string.Equals(Path.GetFileName(Exe), "msedge.exe", StringComparison.OrdinalIgnoreCase));
            Store = edge ? "https://microsoftedge.microsoft.com/addons/detail/tampermonkey/" + EdgeId :
                "https://chromewebstore.google.com/detail/tampermonkey/" + ChromeId;
            Details = edge ? "edge://extensions/?id=" + EdgeId : "chrome://extensions/?id=" + ChromeId;
        }

        static string Locate(bool edge) {
            string file = edge ? "msedge.exe" : "chrome.exe";
            string folder = edge ? @"Microsoft\Edge\Application" : @"Google\Chrome\Application";
            foreach (var dir in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles,
                                        Environment.SpecialFolder.LocalApplicationData }) {
                string parent = Environment.GetFolderPath(dir);
                if (String.IsNullOrEmpty(parent)) continue;
                string path = Path.Combine(parent, folder, file);
                if (File.Exists(path)) return path;
            }
            const string key = @"\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\";
            foreach (string hive in new [] { "HKEY_LOCAL_MACHINE", "HKEY_CURRENT_USER" }) {
                var value = Registry.GetValue(hive + key + file, null, null) as string;
                if (!String.IsNullOrWhiteSpace(value)) {
                    string path = value.Trim('"');
                    if (Path.IsPathRooted(path) && String.Equals(Path.GetFileName(path), file,
                        StringComparison.OrdinalIgnoreCase) && File.Exists(path)) return path;
                }
            }
            return null;
        }

        internal void Open(string url) {
            if (String.IsNullOrEmpty(Exe) || !Path.IsPathRooted(Exe) ||
                !String.Equals(Path.GetExtension(Exe), ".exe", StringComparison.OrdinalIgnoreCase) || !File.Exists(Exe))
                throw new FileNotFoundException("找不到浏览器，请选“自定义浏览器”并指定浏览器程序。");
            using (Process.Start(new ProcessStartInfo(Exe, "\"" + url + "\"") {
                UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(Exe)
            })) {}
        }
    }
}
