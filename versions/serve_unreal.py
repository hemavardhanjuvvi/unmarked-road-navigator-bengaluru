"""Runs a downloaded Unreal browser build on this computer.

    python3 serve_unreal.py FOLDER      (Windows: py serve_unreal.py FOLDER)

FOLDER is the unzipped build, with index.html at its top. Then open http://localhost:8080 in Chrome.
Unreal needs two headers that an ordinary web server does not send.
"""
import functools
import http.server
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript'}

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    http.server.ThreadingHTTPServer(('127.0.0.1', 8080), functools.partial(Handler, directory=sys.argv[1])).serve_forever()
