using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;

namespace SentBrige {
    // No URL reservation or disk server. Only serve the installer's resources on loopback.
    internal sealed class LocalPackage : IDisposable {
        static byte[] Resource(string name) {
            using (Stream file = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var copy = new MemoryStream()) {
                if (file == null) throw new InvalidDataException("找不到安装包资源 " + name);
                file.CopyTo(copy);
                return copy.ToArray();
            }
        }

        internal static readonly byte[] Original = Resource("SentBrige.user.js");
        // A temporary local URL must never become the user's automatic update source.
        static readonly byte[] LocalCopy = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(Original)
            .Replace("// ==/UserScript==", "// @downloadURL  none\n// ==/UserScript=="));
        static readonly byte[] CheckPage = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(Resource("check.html"))
            .Replace("{{version}}", Build.Version));
        readonly byte[] permissionPage;
        readonly TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
        readonly string prefix = "/" + Guid.NewGuid().ToString("N") + "/";
        readonly string host;
        volatile bool stopped;
        internal volatile bool Verified;

        internal string ScriptUrl { get { return "http://" + host + prefix + "SentBrige.user.js"; } }
        internal string CheckUrl { get { return "http://" + host + prefix + "check"; } }
        internal string PermissionUrl { get { return "http://" + host + prefix + "permissions"; } }
        internal readonly string PermissionTitle;

        internal LocalPackage() : this(null) {}

        internal LocalPackage(Browser browser) {
            if (browser != null) {
                PermissionTitle = "句桥 SentBrige · 扩展详情 " + Guid.NewGuid().ToString("N").Substring(0,12);
                permissionPage = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(Resource("permissions.html"))
                    .Replace("{{title}}", PermissionTitle).Replace("{{details}}", browser.Details));
            }
            listener.Start(12);
            host = listener.LocalEndpoint.ToString();
            var worker = new Thread(Accept) { IsBackground = true };
            worker.Start();
        }

        void Accept() {
            while (!stopped) {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); }
                catch (SocketException) { return; }
                catch (ObjectDisposedException) { return; }
                catch (InvalidOperationException) { return; }
                ThreadPool.QueueUserWorkItem(Handle, client);
            }
        }

        void Handle(object item) {
            using (var client = (TcpClient)item) {
                try {
                    client.ReceiveTimeout = client.SendTimeout = 3000;
                    using (NetworkStream stream = client.GetStream()) {
                        var buffer = new byte[8192];
                        int used = 0;
                        string request;
                        do {
                            int count = stream.Read(buffer, used, buffer.Length - used);
                            if (count == 0 || stopped) return;
                            used += count;
                            request = Encoding.ASCII.GetString(buffer, 0, used);
                        } while (used < buffer.Length && !request.Contains("\r\n\r\n"));
                        int end = request.IndexOf("\r\n\r\n", StringComparison.Ordinal);
                        if (end < 0) return;
                        string[] lines = request.Substring(0,end).Split(new [] { "\r\n" }, StringSplitOptions.None);
                        string[] parts = lines[0].Split(' ');
                        string target = null, origin = null;
                        foreach (string line in lines) {
                            if (line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase)) target = line.Substring(5).Trim();
                            if (line.StartsWith("Origin:", StringComparison.OrdinalIgnoreCase)) origin = line.Substring(7).Trim();
                        }
                        if (target != host || parts.Length != 3) { Reply(stream, "404 Not Found"); return; }
                        string method = parts[0], path = parts[1];
                        bool head = method == "HEAD";
                        if (permissionPage != null) {
                            if ((head || method == "GET") && path == prefix + "permissions")
                                Reply(stream, "200 OK", permissionPage, "text/html", head);
                            else Reply(stream, "404 Not Found");
                        } else if ((head || method == "GET") && path == prefix + "SentBrige.user.js") {
                            Reply(stream, "200 OK", LocalCopy, "application/javascript", head);
                        } else if ((head || method == "GET") && path == prefix + "check") {
                            Reply(stream, "200 OK", CheckPage, "text/html", head);
                        } else if (method == "POST" && origin == "http://" + host &&
                                   path == prefix + "ready/" + Build.Version) {
                            Verified = true;
                            Reply(stream, "204 No Content");
                        } else Reply(stream, "404 Not Found");
                    }
                } catch (IOException) { /* Browser closed the tab or timed out. */ }
                  catch (SocketException) { }
                  catch (ObjectDisposedException) { }
                  catch (InvalidOperationException) { /* Client disconnected before GetStream. */ }
            }
        }

        static void Reply(Stream stream, string status, byte[] body = null, string type = "text/plain", bool head = false) {
            string headers = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n" +
                "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n" +
                "Content-Security-Policy: default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; " +
                "style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'\r\n" +
                "Content-Type: " + type + "; charset=utf-8\r\n" +
                (status.StartsWith("204") ? "" : "Content-Length: " + (body == null ? 0 : body.Length) + "\r\n") + "\r\n";
            byte[] bytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(bytes, 0, bytes.Length);
            if (!head && body != null) stream.Write(body, 0, body.Length);
        }

        public void Dispose() {
            if (stopped) return;
            stopped = true;
            listener.Stop();
        }
    }
}
