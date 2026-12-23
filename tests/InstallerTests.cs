using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

namespace SentBrige {
    internal static class InstallerTests {
        static void Require(bool pass, string test) {
            if (!pass) throw new InvalidOperationException(test);
        }

        static void Screenshot(Form form, string name) {
            using (var full = new Bitmap(form.Width, form.Height)) {
                form.DrawToBitmap(full, new Rectangle(0,0,form.Width,form.Height));
                var offset = form.PointToScreen(Point.Empty);
                offset.Offset(-form.Left,-form.Top);
                using (var client = full.Clone(new Rectangle(offset,form.ClientSize),full.PixelFormat))
                    client.Save(".work/setup/" + name + ".png");
            }
        }

        static void CheckUI(string installer) {
            Assembly binary = Assembly.Load(File.ReadAllBytes(installer));
            Require(binary.GetName().Version.ToString(3) == Build.Version, "binary version");
            Require(binary.GetCustomAttribute<AssemblyProductAttribute>().Product == "SentBrige", "product name");
            using (var file = binary.GetManifestResourceStream("SentBrige.user.js"))
            using (var buffer = new MemoryStream()) {
                file.CopyTo(buffer);
                Require(File.ReadAllBytes("dist/SentBrige.user.js").SequenceEqual(buffer.ToArray()),"script in release binary");
            }
            using (var page = new StreamReader(binary.GetManifestResourceStream("permissions.html")))
                Require(page.ReadToEnd() == File.ReadAllText("installer/permissions.html"), "permission page in release binary");
            using (var form = (Form)Activator.CreateInstance(binary.GetType("SentBrige.SetupForm"), true)) {
                Require(form.Text == "句桥 SentBrige 安装向导", "branded window title");
                form.Opacity = 0;
                form.ShowInTaskbar = false;
                form.StartPosition = FormStartPosition.Manual;
                form.Location = new Point(-10000,-10000);
                form.Show();
                var list = (ComboBox)form.Controls["browser"];
                Require(list.SelectedIndex == 0 && list.Items.Count == 3, "Edge default and browser choices");
                Screenshot(form,"preview");
                list.SelectedIndex = 1;
                Require(list.Text == "Google Chrome", "Chrome choice");
                list.SelectedIndex = 2;
                Screenshot(form,"custom");
                list.SelectedIndex = 0;
                var flags = BindingFlags.NonPublic | BindingFlags.Instance;
                var type = form.GetType();
                list.SelectedIndex = 2;
                type.GetField("custom",flags).SetValue(form, Assembly.GetExecutingAssembly().Location);
                var buttons = form.Controls.OfType<Button>();
                var install = buttons.Single(b => b.Text == "安装或更新");
                Require(!buttons.Any(b => b.Text == "内置安装" || b.Text == "复制链接"),
                    "single install action");
                var receipt = ".work/setup/navigation.txt";
                var paths = new string[2];
                for (int attempt=0; attempt<paths.Length; attempt++) {
                    File.Delete(receipt);
                    install.PerformClick();
                    Require(type.GetField("package",flags).GetValue(form) == null, "embedded install starts no listener");
                    for (int i=0; i<100 && !File.Exists(receipt); i++) System.Threading.Thread.Sleep(50);
                    var uri = new Uri(File.ReadAllText(receipt));
                    Require(uri.IsFile && !uri.IsUnc && uri.LocalPath.EndsWith(".user.js"), "direct local file URL");
                    paths[attempt] = uri.LocalPath;
                    Require(File.ReadAllBytes(uri.LocalPath).SequenceEqual(LocalPackage.Original), "unchanged embedded file");
                }
                Require(paths[0] != paths[1], "fresh file for each retry");
                list.SelectedIndex = 0;
                object package = type.GetProperty("Package",flags).GetValue(form,null);
                package.GetType().GetField("Verified",flags).SetValue(package,true);
                type.GetMethod("CheckResult",flags).Invoke(form,null);
                Require(form.Controls["status"].Text.Contains(Build.Version), "version confirmation");
                Screenshot(form,"verified");
                list.SelectedIndex = 1;
                Require(!form.Controls["status"].Text.Contains(Build.Version),"clear when changing browser");
                Button finish = form.Controls.OfType<Button>().Single(b => b.Text == "完成安装");
                finish.PerformClick();
                Require(form.IsDisposed, "finish closes");
                Require(!paths.Any(File.Exists), "remove embedded files on exit");
                Console.WriteLine("OK: embedded file installation, retry, no listener and cleanup.");
            }
            var edge = new Browser(0,null);
            var chrome = new Browser(1,null);
            Require(edge.Store.StartsWith("https://microsoftedge.microsoft.com/") &&
                edge.Details == "edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd", "Edge Tampermonkey details");
            Require(chrome.Store.StartsWith("https://chromewebstore.google.com/") && chrome.Details.StartsWith("chrome:"), "Chrome");
            Require(new Browser(2,@"C:\App\msedge.exe").Store == edge.Store,"custom Edge");
            Require(new Browser(2,@"C:\App\other.exe").Store == chrome.Store,"custom Chromium");
            Console.WriteLine("OK: EXE version, embedded bytes, browser choices, result display and Finish.");
        }

        static string Fetch(string url, string method, string origin, int expected) {
            var request = (HttpWebRequest)WebRequest.Create(url);
            request.Proxy = null;
            request.Timeout = 3000;
            request.Method = method;
            if (origin != null) request.Headers["Origin"] = origin;
            if (method == "POST") request.ContentLength=0;
            WebResponse response = null;
            try { response = request.GetResponse(); }
            catch (WebException ex) { if (ex.Response == null) throw; response = ex.Response; }
            using (response) using (var reader = new StreamReader(response.GetResponseStream())) {
                Require((int)((HttpWebResponse)response).StatusCode == expected, method + " status");
                Require(response.Headers["Cache-Control"] == "no-store", "no caching");
                return reader.ReadToEnd();
            }
        }

        static void CheckServer() {
            string url;
            using (var local = new LocalPackage()) {
                url = local.CheckUrl;
                string origin = new Uri(url).GetLeftPart(UriPartial.Authority);
                Require(origin.StartsWith("http://127.0.0.1:"), "loopback");
                string removed = new Uri(new Uri(url), "SentBrige.user.js").ToString();
                Fetch(removed,"GET",null,404);
                Fetch(removed,"HEAD",null,404);
                Fetch(origin+"/SentBrige.user.js","GET",null,404);
                Fetch(local.PermissionUrl,"GET",null,404);
                Require(Fetch(local.CheckUrl,"GET",null,200).Contains("v"+Build.Version), "verification page");
                string ready = new Uri(new Uri(url), "ready/").ToString();
                Fetch(ready+"0.0.0","POST",origin,404);
                Fetch(ready+Build.Version,"POST","https://other.invalid",404);
                Fetch(ready+Build.Version,"GET",origin,404);
                Require(!local.Verified, "no false positive");
                Fetch(ready+Build.Version,"POST",origin,204);
                Require(local.Verified, "confirmation");
            }
            bool closed = false;
            try { Fetch(url,"GET",null,200); }
            catch (WebException) { closed=true; }
            Require(closed,"closed port");
            Console.WriteLine("OK: verification only, no script serving, version checks, invalid requests and shutdown.");
        }

        static void CheckPermissions() {
            var browser = new Browser(0,null);
            using (var local = new LocalPackage(browser))
            using (var second = new LocalPackage(browser)) {
                var url = local.PermissionUrl;
                Require(local.PermissionTitle != second.PermissionTitle && url != second.PermissionUrl, "fresh tab marker");
                var html = Fetch(url,"GET",null,200);
                Require(html.Contains("<title>" + local.PermissionTitle + "</title>") &&
                    html.Contains("<code>" + browser.Details + "</code>"), "tab marker and fallback address");
                Fetch(url,"HEAD",null,200);
                Fetch(new Uri(new Uri(url), "SentBrige.user.js").ToString(),"GET",null,404);
                Fetch(local.CheckUrl,"GET",null,404);
                Require(PermissionNavigation.MatchesPage(url,url) &&
                    PermissionNavigation.MatchesPage(url.Substring(7),url), "full and abbreviated address bars");
                foreach (string other in new[]{null, "", second.PermissionUrl, url+"x", "https://example.org/"+url,
                                                "file:///example.user.js", browser.Details, "about:blank"})
                    Require(!PermissionNavigation.MatchesPage(other,url), "never replace a different address");
            }
            Console.WriteLine("OK: permission page isolation, unique marker, exact address checks and fallback.");
        }

        [STAThread]
        static int Main(string[] args) {
            try {
                if (args.Length == 1 && args[0].Contains("://")) {
                    var file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "navigation.txt");
                    File.WriteAllText(file + ".tmp", args[0]);
                    File.Move(file + ".tmp", file);
                    return 0;
                }
                if (args[0] == "--serve") {
                    using (var permissions = new LocalPackage(new Browser(0,null)))
                    using (var local = new LocalPackage()) {
                        Console.WriteLine(local.CheckUrl);
                        Console.WriteLine(permissions.PermissionUrl);
                        Console.ReadLine();
                        return local.Verified ? 0 : 1;
                    }
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                CheckUI(args[0]);
                CheckServer();
                CheckPermissions();
                return 0;
            } catch (Exception ex) { Console.Error.WriteLine(ex); return 1; }
        }
    }
}
