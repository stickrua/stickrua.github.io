"""Compatibility entry point for the StickRUA server."""
import runpy
from pathlib import Path

if __name__ == '__main__':
    runpy.run_path(str(Path(__file__).resolve().parent / 'site-assets/server.py'), run_name='__main__')
