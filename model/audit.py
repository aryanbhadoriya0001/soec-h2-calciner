"""Module 8 - configuration audit: enforces the data-integrity rules of CLAUDE.md on config/plant.yaml.

Rules checked (each finding has a severity):
  R1  every parameter {value: ...} carries a tag in C, L, A, R, O                          (error; physical constants under `constants` are warned)
  R2  tags L and R carry a source id (`source`), and every source id exists in docs/references.md  (error)
  R3  tag O (open) parameters are listed, so no open item is forgotten                      (info)
  R4  source ids quoted in code docstrings exist in docs/references.md                      (error)
  R5  references that nothing uses are listed                                               (info)
  R6  numeric values that PyYAML read as strings (for example 2.5e6 without a sign)         (error)
Run:  python -m model.audit      (writes outputs/module8_config_audit.csv, exit code 1 on any error)
"""
import re
import sys
from pathlib import Path

import pandas as pd

from .config import load_config

ROOT = Path(__file__).resolve().parent.parent
TAGS = {"C", "L", "A", "R", "O"}
SRC_RE = re.compile(r"\bS(\d{1,3})\b")
NUM_RE = re.compile(r"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$")


def reference_ids(path=None):
    """Source ids defined in the first column of docs/references.md table rows (| S12 | ...)."""
    text = Path(path or ROOT / "docs" / "references.md").read_text()
    return set(re.findall(r"^\|\s*(S\d{1,3})\s*\|", text, flags=re.M))


def _source_ids(node):
    out = []
    for k in ("source", "range_source"):
        v = node.get(k)
        if v is None:
            continue
        for item in (v if isinstance(v, list) else [v]):
            out += ["S" + m for m in SRC_RE.findall(str(item))]
    return out


def _leaves(d, path=""):
    if isinstance(d, dict):
        if "value" in d:
            yield path, d
        for k, v in d.items():
            if isinstance(v, (dict, list)):
                yield from _leaves(v, f"{path}.{k}" if path else str(k))


def _strings_that_are_numbers(x, path=""):
    if isinstance(x, dict):
        for k, v in x.items():
            yield from _strings_that_are_numbers(v, f"{path}.{k}" if path else str(k))
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from _strings_that_are_numbers(v, f"{path}[{i}]")
    elif isinstance(x, str) and NUM_RE.match(x.strip()):
        yield path, x


def audit_config(cfg=None, refs=None):
    """Return a DataFrame of findings: columns severity, rule, parameter, detail."""
    cfg = cfg or load_config()
    refs = refs if refs is not None else reference_ids()
    f = []
    for path, node in _leaves(cfg):
        tag = node.get("tag")
        if tag is None:
            sev = "warning" if path.startswith("constants.") else "error"
            f.append((sev, "R1", path, "no tag" + (" (physical constant)" if sev == "warning" else "")))
        elif tag not in TAGS:
            f.append(("error", "R1", path, f"tag '{tag}' not in {sorted(TAGS)}"))
        srcs = _source_ids(node)
        if tag in ("L", "R") and not srcs:
            f.append(("error", "R2", path, f"tag {tag} without a source id"))
        for s in srcs:
            if s not in refs:
                f.append(("error", "R2", path, f"source {s} not in docs/references.md"))
        if tag == "O" or node.get("value") is None:
            f.append(("info", "R3", path, "OPEN: " + str(node.get("note", ""))[:90]))
    for p, s in _strings_that_are_numbers(cfg):
        f.append(("error", "R6", p, f"numeric string {s!r}; PyYAML needs 2.5e+6 not 2.5e6"))
    used = {s for _, n in _leaves(cfg) for s in _source_ids(n)}
    for py in list((ROOT / "model").glob("*.py")) + list((ROOT / "flowsheet").glob("*.py")) + list((ROOT / "scripts").glob("*.py")):
        if py.name == "audit.py":
            continue
        ids = {"S" + m for m in SRC_RE.findall(py.read_text())}
        used |= ids
        for s in sorted(ids - refs):
            f.append(("error", "R4", py.relative_to(ROOT).as_posix(), f"cites {s}, not in docs/references.md"))
    for s in sorted(refs - used, key=lambda x: int(x[1:])):
        f.append(("info", "R5", s, "reference not used by config or code"))
    return pd.DataFrame(f, columns=["severity", "rule", "parameter", "detail"])


def tag_counts(cfg=None):
    """Number of parameters per tag."""
    cfg = cfg or load_config()
    out = {}
    for _, n in _leaves(cfg):
        out[n.get("tag")] = out.get(n.get("tag"), 0) + 1
    return out


def main():
    df = audit_config()
    out = ROOT / "outputs" / "module8_config_audit.csv"
    df.to_csv(out, index=False)
    print("tag counts:", tag_counts())
    print(df.groupby(["severity", "rule"]).size().to_string())
    errs = df[df.severity == "error"]
    if len(errs):
        print(errs.to_string(index=False))
    return 1 if len(errs) else 0


if __name__ == "__main__":
    sys.exit(main())
