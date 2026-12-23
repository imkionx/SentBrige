using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace SentBrige {
    internal sealed class SetupForm : Form {
        const int W = 648, H = 604;
        const string Initial = "按顺序完成浏览器中的确认。已有篡改猴可从第 2 步开始。";
        readonly float scale;
        readonly Label status, browserInfo;
        readonly ComboBox selector;
        readonly ActionButton choose;
        readonly Timer monitor = new Timer { Interval = 300 };
        LocalPackage package;
        System.Threading.CancellationTokenSource navigation;
        string custom;
        readonly System.Collections.Generic.List<string> embeddedFiles = new System.Collections.Generic.List<string>();
        DateTime checkStarted;
        bool verified;

        internal SetupForm() {
            AutoScaleMode = AutoScaleMode.None;
            Text = "句桥 SentBrige 安装向导";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Color.White;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            DoubleBuffered = true;
            using (Graphics g = CreateGraphics()) {
                Rectangle area = Screen.PrimaryScreen.WorkingArea;
                scale = Math.Min(g.DpiX/96f, Math.Min((area.Height-64f)/H, (area.Width-30f)/W));
            }
            ClientSize = new Size(S(W), S(H));
            AddLabel("目标浏览器", 34,122,105,32,15,true, Design.Ink);
            selector = new ComboBox {
                Name = "browser", AccessibleName = "目标浏览器", DropDownStyle = ComboBoxStyle.DropDownList,
                Font = Design.Type(S(15), false), ForeColor = Design.Ink,
                Bounds = BoundsFor(148,124,298,31)
            };
            selector.Items.AddRange(new object[]{"Microsoft Edge（默认）","Google Chrome","自定义浏览器…"});
            Controls.Add(selector);
            choose = AddButton("选择程序…",470,119,145,36,PickBrowser,false,false);
            browserInfo = AddLabel("",148,155,465,22,12,false,Design.Muted);

            Row(0, "安装篡改猴", "在官方商店确认添加扩展。已有版本由浏览器更新。", "打开商店", () => {
                monitor.Stop();
                var browser = Selected();
                browser.Open(browser.Store);
                Note("在商店确认添加 Tampermonkey。若显示已安装，继续第 2 步。");
            });
            Row(1, "允许用户脚本", "开启“允许用户脚本”和“允许访问文件网址”。", "打开权限页", OpenPermissions);
            AddButton("复制地址", 230, 277, 86, 26, () => {
                Clipboard.SetText(Selected().Details);
                Note("已复制权限页地址。请粘贴到所选浏览器的地址栏并回车。");
            },false,true);
            Row(2, "安装句桥 SentBrige  v" + Build.Version, "使用安装包内的插件，请在篡改猴中确认。", "安装或更新", OpenInstall);
            AddButton("导出脚本", 399,358,66,26,Export,false,true);
            Row(3,"检查安装结果","打开本机验证页，确认当前浏览器已运行目标版本。","验证版本", () => {
                var browser = Selected();
                monitor.Stop();
                Package.Verified = false;
                verified = false;
                browser.Open(Package.CheckUrl);
                checkStarted = DateTime.UtcNow;
                monitor.Start();
                Note("等待浏览器返回验证结果，请保持此窗口开启…");
                Invalidate();
            });

            status = AddLabel(Initial,34,533,425,55,13,false,Design.Muted);
            status.Name = "status";
            AddButton("完成安装",471,538,144,44,Close,true,false);
            monitor.Tick += delegate { CheckResult(); };
            selector.SelectedIndexChanged += delegate {
                Reset();
                choose.Visible = selector.SelectedIndex == 2;
                SetBrowserInfo();
                Note(Initial);
            };
            selector.SelectedIndex = 0;
        }

        int S(float n) { return (int)Math.Round(n*scale); }

        Rectangle BoundsFor(int x, int y, int w, int h) { return new Rectangle(S(x),S(y),S(w),S(h)); }

        Label AddLabel(string text, int x, int y, int w, int h, int px, bool bold, Color color) {
            var label = new Label { Text=text, AutoEllipsis=true, Font=Design.Type(S(px),bold),
                Bounds=BoundsFor(x,y,w,h), ForeColor=color, TextAlign=ContentAlignment.MiddleLeft,
                UseMnemonic=false };
            Controls.Add(label);
            return label;
        }

        ActionButton AddButton(string text, int x, int y, int w, int h, Action action, bool primary, bool link) {
            var button = new ActionButton(text,primary,link) {
                Bounds=BoundsFor(x,y,w,h), Font=Design.Type(S(link ? 12 : 14), !link)
            };
            button.Click += delegate {
                try { action(); }
                catch (Exception ex) { Note(ex.Message, Color.FromArgb(165,64,45)); }
            };
            Controls.Add(button);
            return button;
        }

        void Row(int index, string title, string description, string action, Action click) {
            int y = 185 + index*81;
            AddLabel(title,79,y+10,index == 1 ? 149 : index == 2 ? 249 : 365,26,16,true,Design.Ink);
            AddLabel(description,79,y+38,386,28,13,false,Design.Muted);
            AddButton(action,471,y+19,144,41,click,false,false);
        }

        void PickBrowser() {
            using (var dialog = new OpenFileDialog { Title="选择可信的 Chromium 浏览器程序",
                    Filter="浏览器程序 (*.exe)|*.exe", CheckFileExists=true, RestoreDirectory=true }) {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                custom = dialog.FileName;
                Reset();
                SetBrowserInfo();
                Note("请确认所选程序支持 Chrome 扩展，并在同一浏览器配置中完成安装。");
            }
        }

        void SetBrowserInfo() {
            browserInfo.Text = selector.SelectedIndex != 2 ? "请在同一个浏览器个人资料中完成以下步骤。" :
                custom ?? "请选择支持 Chrome 扩展的 Chromium 浏览器。";
        }

        Browser Selected() {
            if (selector.SelectedIndex == 2 && custom == null) PickBrowser();
            if (selector.SelectedIndex == 2 && custom == null) throw new InvalidOperationException("尚未选择浏览器程序。");
            return new Browser(selector.SelectedIndex, custom);
        }

        async void OpenPermissions() {
            if (navigation != null) return;
            using (var cancel = new System.Threading.CancellationTokenSource()) {
                try {
                    var browser = Selected();
                    navigation = cancel;
                    monitor.Stop();
                    foreach (Control item in Controls)
                        if (item == selector || (item is Button && item.Text != "完成安装")) item.Enabled = false;
                    Note("正在打开扩展详情，请保持浏览器标签页在前台…");
                    using (var local = new LocalPackage(browser)) {
                        browser.Open(local.PermissionUrl);
                        await Task.Run(() => PermissionNavigation.Navigate(browser, local, cancel.Token));
                    }
                    if (!IsDisposed) Note("已打开篡改猴详情。请开启“允许用户脚本”和“允许访问文件网址”。", Design.Green);
                } catch (Exception ex) {
                    if (!IsDisposed) Note(ex.Message + "。可点“复制地址”手动打开。", Color.FromArgb(165,64,45));
                } finally {
                    navigation = null;
                    if (!IsDisposed)
                        foreach (Control item in Controls) item.Enabled = true;
                }
            }
        }

        void Export() {
            monitor.Stop();
            using (var dialog = new SaveFileDialog { Title="导出句桥 SentBrige 脚本", Filter="用户脚本 (*.user.js)|*.user.js",
                    FileName="SentBrige.user.js", OverwritePrompt=true, RestoreDirectory=true }) {
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                File.WriteAllBytes(dialog.FileName, LocalPackage.Original);
                Note("已导出。在篡改猴管理面板的“实用工具”中从文件导入。");
            }
        }

        LocalPackage Package { get { return package ?? (package = new LocalPackage()); } }

        void OpenInstall() {
            var browser = Selected();
            Reset();
            // Keep the file available while the extension reads it asynchronously.
            string path = Path.Combine(Path.GetTempPath(), "SentBrige-" + Build.Version +
                "-" + Guid.NewGuid().ToString("N") + ".user.js");
            using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                embeddedFiles.Add(path);
                output.Write(LocalPackage.Original, 0, LocalPackage.Original.Length);
            }
            browser.Open(new Uri(path).AbsoluteUri);
            Note("请在篡改猴中确认后再关闭向导。若只显示源码，请开启“允许访问文件网址”后重试，或导出脚本再导入。");
        }

        void CheckResult() {
            if (package != null && package.Verified) {
                verified = true;
                Note("验证通过，句桥 SentBrige v" + Build.Version + " 已在浏览器中运行。", Design.Green);
                monitor.Stop();
                Invalidate();
            } else if ((DateTime.UtcNow-checkStarted).TotalSeconds > 14) {
                monitor.Stop();
                Note("尚未验证。请检查扩展权限、网站访问范围和脚本开关后重试。", Color.FromArgb(165,64,45));
            }
        }

        void Note(string text, Color? color = null) {
            status.Text = text;
            status.ForeColor = color ?? Design.Muted;
        }

        void Reset() {
            monitor.Stop();
            verified = false;
            if (package != null) package.Dispose();
            package = null;
            Invalidate();
        }

        protected override void Dispose(bool disposing) {
            if (disposing) {
                foreach (string path in embeddedFiles) {
                    try { File.Delete(path); }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                }
                embeddedFiles.Clear();
                if (navigation != null) navigation.Cancel();
                monitor.Dispose();
                if (package != null) package.Dispose();
            }
            base.Dispose(disposing);
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.ScaleTransform(scale,scale);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var ink = new SolidBrush(Design.Ink))
            using (var muted = new SolidBrush(Design.Muted))
            using (var accent = new SolidBrush(Design.Accent))
            using (var tint = new SolidBrush(Design.Tint))
            using (var green = new SolidBrush(Design.Green))
            using (var rule = new Pen(Design.Line))
            using (var header = new LinearGradientBrush(new Point(0,0),new Point(W,90),
                      Color.FromArgb(247,247,255),Color.FromArgb(236,235,255)))
            using (var heading = Design.Type(25,true))
            using (var wordmark = new Font("Segoe UI",22,FontStyle.Bold,GraphicsUnit.Pixel))
            using (var sample = new Font("Segoe UI",17,FontStyle.Bold,GraphicsUnit.Pixel))
            using (var medium = Design.Type(14,true))
            using (var small = Design.Type(13,false))
            using (var center = new StringFormat { Alignment=StringAlignment.Center, LineAlignment=StringAlignment.Center }) {
                g.FillRectangle(header,0,0,W,102);
                Design.Logo(g,34,24,54);
                g.DrawString("句桥",heading,ink,102,19);
                g.DrawString("SentBrige",wordmark,accent,161,22);
                g.DrawString("v" + Build.Version,small,muted,277,30);
                g.DrawString("双语对照阅读  ·  安装向导",small,muted,103,56);
                g.DrawString("Read",sample,ink,445,13);
                g.DrawString("together.",sample,ink,497,13);
                g.DrawString("一起",medium,green,474,55);
                g.DrawString("阅读",medium,accent,513,55);
                using (var violet = new Pen(Design.Accent,1.6f))
                using (var jade = new Pen(Design.Green,1.6f)) {
                    g.DrawLine(violet,448,39,487,39);
                    g.DrawLine(jade,501,39,571,39);
                    g.DrawLine(jade,477,76,504,76);
                    g.DrawLine(violet,516,76,543,76);
                    g.DrawBezier(violet,448,39,410,39,415,87,493,87);
                    g.DrawBezier(violet,493,87,521,87,529,82,529,76);
                }
                var circle = new RectangleF(34,205,30,30);
                g.DrawLine(rule,49,221,49,464);
                for (int i = 0; i < 4; i++) {
                    g.DrawLine(rule,i == 0 ? 34 : 79,185+i*81,614,185+i*81);
                    bool done = i==3 && verified;
                    g.FillEllipse(done ? green : tint,circle);
                    g.DrawString(done ? "✓" : (i+1).ToString(),medium,done ? Brushes.White : accent,circle,center);
                    circle.Offset(0,81);
                }
                g.DrawLine(rule,0,515,W,515);
            }
        }

        [STAThread]
        static void Main() {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
        }
    }
}
