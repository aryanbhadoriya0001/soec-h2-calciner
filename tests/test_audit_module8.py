import copy
import pandas as pd
import pytest
from model import audit
from model.config import load_config


@pytest.fixture(scope="module")
def cfg():
    return load_config()


def test_project_config_passes_audit(cfg):
    df = audit.audit_config(cfg)
    assert df[df.severity == "error"].empty, df[df.severity == "error"].to_string()


def test_every_parameter_is_tagged_except_physical_constants(cfg):
    df = audit.audit_config(cfg)
    r1 = df[df.rule == "R1"]
    assert all(p.startswith("constants.") for p in r1.parameter)


def test_references_table_has_all_ids():
    ids = audit.reference_ids()
    assert {f"S{i}" for i in range(1, 33)} <= ids


def test_audit_catches_missing_tag_source_and_numeric_string(cfg):
    bad = copy.deepcopy(cfg)
    bad["demo"] = {"a": {"value": 1.0}, "b": {"value": 2.0, "tag": "L"}, "c": {"value": 3.0, "tag": "L", "source": "S999"},
                   "d": {"value": "2.5e6", "tag": "A"}, "e": {"value": 1.0, "tag": "Z"}}
    df = audit.audit_config(bad)
    got = {(r.rule, r.parameter) for r in df.itertuples() if r.severity == "error"}
    assert ("R1", "demo.a") in got and ("R1", "demo.e") in got
    assert ("R2", "demo.b") in got and ("R2", "demo.c") in got
    assert ("R6", "demo.d.value") in got


def test_open_items_listed(cfg):
    df = audit.audit_config(cfg)
    assert (df.rule == "R3").sum() >= 8


def test_build_is_deterministic(cfg):
    import flowsheet.build_module4 as b4
    a, b = b4.build(cfg)["comparison"], b4.build(cfg)["comparison"]
    pd.testing.assert_frame_equal(a, b)


def test_manifest_hashes_are_stable(tmp_path):
    from model.run_all import manifest
    (tmp_path / "x.csv").write_text("a,b\n1,2\n")
    m1, m2 = manifest(tmp_path), manifest(tmp_path)
    assert m1.equals(m2) and len(m1) == 1 and len(m1.sha256[0]) == 64
