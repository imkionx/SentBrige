using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

namespace SentBrige {
    // Edge can discard edge:// URLs passed on its command line. Only navigate the
    // foreground tab we just opened. Never type into the desktop or touch the clipboard.
    internal static class PermissionNavigation {
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll", CharSet=CharSet.Unicode)]
        static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int id);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, int key, int data);

        static bool IsTab(IntPtr window, string title) {
            var text = new StringBuilder(512);
            return window != IntPtr.Zero && window == GetForegroundWindow() &&
                GetWindowText(window, text, text.Capacity) > 0 && text.ToString().Contains(title);
        }

        static bool CorrectProcess(IntPtr window, Browser browser) {
            int id;
            if (GetWindowThreadProcessId(window, out id) == 0) return false;
            using (var process = Process.GetProcessById(id))
                return String.Equals(process.MainModule.FileName, browser.Exe, StringComparison.OrdinalIgnoreCase);
        }

        static string Value(AutomationElement element) {
            return element.GetCurrentPropertyValue(ValuePattern.ValueProperty, true) as string;
        }

        internal static bool MatchesPage(string value, string url) {
            return value == url || (url.StartsWith("http://127.0.0.1:", StringComparison.Ordinal) &&
                value == url.Substring("http://".Length));
        }

        static AutomationElement AddressBar(AutomationElement root, string url) {
            // Chromium shortens the displayed address on blur. Match its entire value,
            // independently of the language used for the accessible label.
            var edits = root.FindAll(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
            foreach (AutomationElement edit in edits) {
                if (MatchesPage(Value(edit), url) && edit.Current.IsEnabled && !edit.Current.IsOffscreen &&
                    edit.Current.IsKeyboardFocusable && edit.Current.ProcessId == root.Current.ProcessId)
                    return edit;
            }
            return null;
        }

        static bool Loaded(AutomationElement root, string url) {
            var docs = root.FindAll(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document));
            foreach (AutomationElement doc in docs) {
                if (!doc.Current.IsOffscreen && Value(doc) == url) return true;
            }
            return false;
        }

        static void Check(bool ok, string error) {
            if (!ok) throw new InvalidOperationException(error);
        }

        internal static void Navigate(Browser browser, LocalPackage local, CancellationToken cancel) {
            var clock = Stopwatch.StartNew();
            IntPtr window;
            AutomationElement root, bar;
            for (;;) {
                cancel.ThrowIfCancellationRequested();
                Check(clock.Elapsed.TotalSeconds < 14, "未找到安装向导打开的地址栏");
                window = GetForegroundWindow();
                if (IsTab(window,local.PermissionTitle) && CorrectProcess(window,browser)) {
                    try {
                        root = AutomationElement.FromHandle(window);
                        bar = AddressBar(root,local.PermissionUrl);
                        if (bar != null) break;
                    } catch (ElementNotAvailableException) { }
                }
                Thread.Sleep(120);
            }

            const string switched = "窗口或标签页已切换，已停止跳转";
            Check(IsTab(window,local.PermissionTitle) && MatchesPage(Value(bar),local.PermissionUrl), switched);
            bar.SetFocus();
            for (int i=0; i<20 && !bar.Current.HasKeyboardFocus; i++) Thread.Sleep(50);
            cancel.ThrowIfCancellationRequested();
            Check(IsTab(window,local.PermissionTitle) && bar.Current.HasKeyboardFocus &&
                MatchesPage(Value(bar),local.PermissionUrl), "未能定位地址栏");
            var pattern = (ValuePattern)bar.GetCurrentPattern(ValuePattern.Pattern);
            pattern.SetValue(browser.Details);
            cancel.ThrowIfCancellationRequested();
            Check(bar.Current.HasKeyboardFocus && Value(bar) == browser.Details &&
                IsTab(window,local.PermissionTitle), "未能核对地址栏");
            // Post only Enter, directly to the checked window. A held modifier would change its meaning.
            Check(GetAsyncKeyState(16) >= 0 && GetAsyncKeyState(17) >= 0 && GetAsyncKeyState(18) >= 0,
                "请松开 Shift、Ctrl 和 Alt 后重试");
            Check(PostMessage(window,0x100,13,0x001C0001) &&
                PostMessage(window,0x101,13,unchecked((int)0xC01C0001)), "无法确认导航");

            // A populated address bar is not proof of navigation. Read the loaded document.
            clock.Restart();
            while (clock.Elapsed.TotalSeconds < 8) {
                Thread.Sleep(180);
                cancel.ThrowIfCancellationRequested();
                try {
                    if (Loaded(root,browser.Details)) {
                        Thread.Sleep(350);
                        if (Loaded(root,browser.Details)) return;
                    }
                } catch (ElementNotAvailableException) { }
            }
            throw new InvalidOperationException("未确认扩展详情，请检查当前配置是否已安装篡改猴");
        }
    }
}
