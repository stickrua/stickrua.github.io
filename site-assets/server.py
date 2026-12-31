"""Serve the showcase with the Python standard library, including MP4 byte ranges."""
import argparse
import errno
import re
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'site-assets'


class Showcase(SimpleHTTPRequestHandler):
    server_version = 'StickRUA/1.0'

    def send_head(self):
        path = Path(self.translate_path(self.path))
        self.remaining = None
        if path == ROOT:
            path = ROOT / 'index.html'
        if (path != ROOT / 'index.html' and ASSETS not in path.parents
                or not path.is_file() or path.suffix == '.py'):
            self.send_error(404)
            return None

        requested = self.headers.get('Range', '')
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', requested)
        if not match or not any(match.groups()) or self.headers.get('If-Range'):
            return super().send_head()

        size = path.stat().st_size
        first, last = match.groups()
        start = int(first) if first else max(0, size - int(last))
        end = min(int(last), size - 1) if first and last else size - 1
        if start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        file = path.open('rb')
        file.seek(start)
        self.remaining = end - start + 1
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(str(path)))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(self.remaining))
        self.end_headers()
        return file

    def end_headers(self):
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    def copyfile(self, source, output):
        try:
            if self.remaining is None:
                return super().copyfile(source, output)
            while self.remaining:
                block = source.read(min(self.remaining, 65536))
                if not block:
                    break
                output.write(block)
                self.remaining -= len(block)
        except (BrokenPipeError, ConnectionResetError):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8878)
    args = parser.parse_args()
    url = f'http://127.0.0.1:{args.port}/'
    handler = partial(Showcase, directory=str(ROOT))
    try:
        server = ThreadingHTTPServer(('', args.port), handler)
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE:
            try:
                with urlopen(Request(url, method='HEAD'), timeout=1) as response:
                    if response.headers.get('Server', '').startswith(Showcase.server_version):
                        print(f'StickRUA is already running at {url}')
                        return
            except OSError:
                pass
            parser.exit(1, f'Port {args.port} is in use. Try ./start.sh --port 8880\n')
        raise
    with server:
        print(f'StickRUA  {url}    Press Ctrl+C to exit', flush=True)
        threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
