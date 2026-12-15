"""Config access. Every parameter lives in config/plant.yaml as {value, unit, tag}; code reads it here.

val(cfg, "balances.rectifier_eff") returns the value and raises a clear error if it is missing or null (OPEN).
"""
from pathlib import Path
import yaml

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "config" / "plant.yaml"


def load_config(path=None):
    with open(path or DEFAULT_PATH) as fh:
        return yaml.safe_load(fh)


def val(cfg, dotted, key="value"):
    node = cfg
    for part in dotted.split("."):
        if not isinstance(node, dict) or part not in node:
            raise KeyError(f"config key '{dotted}' not found")
        node = node[part]
    if isinstance(node, dict):
        if key not in node or node[key] is None:
            raise ValueError(f"config key '{dotted}' is OPEN (null); supply a value before running")
        return node[key]
    return node
