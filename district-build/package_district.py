"""Build the Luanti district pack and update its cache key in the web launcher."""
import hashlib
import io
from pathlib import Path
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "voxel-field" / "district"
WEB = ROOT / "voxel-field"


def main():
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w", format=tarfile.GNU_FORMAT) as tar:
        for path in sorted(SOURCE.rglob("*")):
            if not path.is_file():
                continue
            name = path.relative_to(SOURCE).as_posix()
            if name.startswith("tools/"):
                continue
            data = path.read_bytes()
            info = tarfile.TarInfo("./luanti/games/mineclone2/mods/district/" + name)
            info.size = len(data)
            info.mode = 0o644
            tar.addfile(info, io.BytesIO(data))
    raw = archive.getvalue()
    identifier = "riverside-" + hashlib.sha256(raw).hexdigest()[:12]
    launcher = WEB / "index.html"
    html = launcher.read_text()
    previous = re.search(r"const districtPack = '(riverside-[a-z0-9]+)';", html)
    if not previous:
        raise ValueError("District pack declaration missing in index.html")
    pack_dir = WEB / "663f7017ad2a" / "packs"
    packed = subprocess.run(["zstd", "-q", "-c", "-6"], input=raw, capture_output=True, check=True)
    destination = pack_dir / (identifier + ".pack")
    destination.write_bytes(packed.stdout)
    launcher.write_text(html[:previous.start(1)] + identifier + html[previous.end(1):])
    if previous.group(1) != identifier:
        (pack_dir / (previous.group(1) + ".pack")).unlink(missing_ok=True)
    print(destination.relative_to(ROOT))


if __name__ == "__main__":
    main()
