"""Build the static Pages artifact from the website and its demo catalog."""
import json
import shutil
from pathlib import Path


def build():
    assets = Path("site-assets")
    catalog = (assets / "catalog.js").read_text(encoding="utf-8")
    demos = json.loads(catalog.split("=", 1)[1].strip().removesuffix(";"))
    files = {Path("index.html")}
    files.update(assets / name for name in (
        "style.css", "catalog.js", "gallery.js", "motion.js", "trajectory.js",
        "framework.png", "demo-wall.jpg", "demo-wall.mp4",
    ))
    for demo in demos:
        for url in [demo["video"], *(part["url"] for part in demo["parts"])]:
            path = Path(url)
            if (not path.is_relative_to(assets / "demos") or ".." in path.parts
                    or path.suffix not in {".mp4", ".html"}):
                raise ValueError(f"Unexpected demo path: {url}")
            files.add(path)

    output = Path("public")
    output.mkdir()  # Never mix in files from a previous build.
    for path in sorted(files):
        if path.resolve() != Path.cwd() / path or not path.stat().st_size:
            raise ValueError(f"Expected a nonempty local file: {path}")
        target = output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
    print(f"Built {len(files)} files for {len(demos)} demos")


if __name__ == "__main__":
    build()
