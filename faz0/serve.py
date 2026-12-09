"""Faz 0 tanılama sayfası için yerel sunucu.

Yalnızca 127.0.0.1 adresini dinler ve yalnızca index.html dosyasını sunar.
  /         izolasyon başlıkları olmadan (sayfa zamanlayıcıyı ölçüp /izole/ adresine geçer)
  /izole/   COOP + COEP başlıklarıyla (crossOriginIsolated = true)

Kullanım: python serve.py [chrome|firefox|edge|none] [port]
"""
import http.server
import os
import subprocess
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(ROOT, "index.html")
DEFAULT_PORT = 5180

BROWSER_PATHS = {
    "chrome": [
        r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
        r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
        r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
    ],
    "firefox": [
        r"%ProgramFiles%\Mozilla Firefox\firefox.exe",
        r"%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe",
    ],
    "edge": [
        r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
        r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe",
    ],
}


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "SensBulucuFaz0"

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path not in ("/", "/index.html", "/izole", "/izole/"):
            self.send_error(404)
            return
        with open(PAGE, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if path.startswith("/izole"):
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    # On Windows SO_REUSEADDR would let a second copy bind the same port silently.
    allow_reuse_address = False
    daemon_threads = True


def find_browser(name):
    for raw in BROWSER_PATHS.get(name, []):
        path = os.path.expandvars(raw)
        if os.path.isfile(path):
            return path
    return None


def open_browser(name, url):
    if name == "none":
        return
    exe = find_browser(name)
    if exe:
        subprocess.Popen([exe, url])
    else:
        print(f"{name} bulunamadı; varsayılan tarayıcı açılıyor.")
        webbrowser.open(url)


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    browser = sys.argv[1].lower() if len(sys.argv) > 1 else "chrome"
    port = int(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_PORT
    url = f"http://localhost:{port}/"
    try:
        server = Server(("127.0.0.1", port), Handler)
    except OSError:
        print(f"{port} portu kullanımda. Sunucu zaten çalışıyor olabilir; tarayıcı açılıyor.")
        open_browser(browser, url)
        return 0
    print("CS2 Sens Bulucu - Faz 0 tanılama sunucusu")
    print(f"Adres: {url}")
    print("Bu pencere açık kaldığı sürece sayfa çalışır. Kapatmak için pencereyi kapat ya da Ctrl+C.")
    threading.Timer(0.4, open_browser, args=(browser, url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
