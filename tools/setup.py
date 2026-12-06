"""Install the course tools into this checkout, using the current platform."""
import hashlib
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIGESTS = {
    "windows_amd64": "22f98c7247075f8a446e783595802d6d38637de1760df264f3d4b3309f766c5b",
    "darwin_all": "2a479337c15afdcbf0b1e89c0b4d0cf0176472dbc11483358fed1f831d1e46c5",
    "linux_amd64": "43a4e328e2d13ba1552d760aa68d2485c75c5621f309f6ff64ae895188345247",
    "linux_arm64": "4ae3c362d6074d919aada2dea82d0ee84366591600384455d0bdc658ddf8f7ae",
}


def install_oasdiff():
    system = platform.system().lower()
    machine = platform.machine().lower()
    arch = {"x86_64": "amd64", "amd64": "amd64", "aarch64": "arm64", "arm64": "arm64"}.get(machine)
    target = "darwin_all" if system == "darwin" and arch else f"{system}_{arch}"
    if target not in DIGESTS:
        sys.exit(f"Для {system} {machine} в курсе нет сборки oasdiff.")
    tools = ROOT / "tools"
    name = f"oasdiff_1.33.0_{target}.tar.gz"
    with tempfile.TemporaryDirectory(dir=tools) as temporary:
        archive = tools / name
        if not archive.exists():
            archive = Path(temporary) / name
            url = "https://github.com/oasdiff/oasdiff/releases/download/v1.33.0/" + name
            with urllib.request.urlopen(url, timeout=90) as response, archive.open("wb") as out:
                shutil.copyfileobj(response, out)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGESTS[target]:
            sys.exit(f"Не совпала контрольная сумма {name}. Повторите установку.")
        binary = "oasdiff.exe" if system == "windows" else "oasdiff"
        with tarfile.open(archive, "r:gz") as tar:
            for entry in (binary, "LICENSE"):
                destination = Path(temporary) / entry
                with tar.extractfile(entry) as source, destination.open("wb") as out:
                    shutil.copyfileobj(source, out)
                if entry == binary:
                    destination.chmod(0o755)
                os.replace(destination, tools / entry)


if __name__ == "__main__":
    os.chdir(ROOT)
    if sys.version_info < (3, 10):
        sys.exit("Установите Python 3.12, заново откройте терминал и повторите node qa.mjs setup.")
    install_oasdiff()
    subprocess.run([sys.executable, "-m", "venv", ".venv"], check=True)
    python = ROOT / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
    subprocess.run([python, "-m", "pip", "install", "-r", "requirements.txt"], check=True)
    npm = ["cmd.exe", "/d", "/c", "npm.cmd"] if os.name == "nt" else ["npm"]
    subprocess.run([*npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"], check=True)
    for tool in ("spectral", "oasdiff", "st"):
        subprocess.run(["node", "qa.mjs", tool, "--version"], check=True)
