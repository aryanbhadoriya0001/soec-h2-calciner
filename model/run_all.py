"""Module 8 - run the whole project reproducibly: audit, then every module script, then tests.
Usage:  python -m model.run_all          (or the `soec-run` command after `pip install -e .`)
Each step runs in a fresh Python process from the repository root, so results depend on config/plant.yaml and the code only.
Writes outputs/MANIFEST.csv with a SHA-256 of every output CSV (PNG files are excluded: image bytes can differ between library versions).
"""
import hashlib
import subprocess
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
STEPS = [
    ("config audit", [sys.executable, "-m", "model.audit"]),
    ("module 3 balances", [sys.executable, "scripts/run_module3.py"]),
    ("module 5 economics", [sys.executable, "scripts/run_module5.py"]),
    ("module 6 sensitivity", [sys.executable, "scripts/run_module6.py"]),
    ("module 6b hourly dispatch", [sys.executable, "scripts/run_module6b.py"]),
    ("module 7 carbon and safety", [sys.executable, "scripts/run_module7.py"]),
    ("tests", [sys.executable, "-m", "pytest", "-q"]),
]


def manifest(outputs=None):
    """SHA-256 of each output CSV, sorted by name."""
    outputs = Path(outputs or ROOT / "outputs")
    rows = [{"file": p.name, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(outputs.glob("*.csv")) if p.name != "MANIFEST.csv"]
    return pd.DataFrame(rows)


def main():
    for name, cmd in STEPS:
        print(f"== {name}", flush=True)
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout[-2000:], r.stderr[-2000:])
            print(f"FAILED at step: {name}")
            return r.returncode
    m = manifest()
    m.to_csv(ROOT / "outputs" / "MANIFEST.csv", index=False)
    print(f"all steps passed; {len(m)} output tables hashed in outputs/MANIFEST.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())
