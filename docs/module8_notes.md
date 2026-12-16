# Module 8 - Python package and configuration audit (Rev A)

## What was built
- `model/audit.py`: reads `config/plant.yaml` and `docs/references.md` and enforces the CLAUDE.md data-integrity rules (R1 tag on every parameter, R2 source on every [L]/[R] and every id exists, R3 list of open items, R4 source ids cited in code exist, R5 unused references, R6 numbers read as strings). Exit code 1 on any error.
- `model/run_all.py`: audit, then Modules 3, 5, 6, 7, then the tests, each in a fresh process; writes `outputs/MANIFEST.csv` (SHA-256 of every output CSV).
- `pyproject.toml`: `pip install -e .[dev]`, commands `soec-run` and `soec-audit`. `requirements.txt` no longer lists the unused pyomo and highspy.
- `tests/test_audit_module8.py`: 7 tests, including a deliberately broken config that the audit must catch, a determinism test and a manifest test. Suite: 134 passed.

## Results
- Parameters by tag: C 1, A 106, L 25, R 1, O 8, constants without a tag 5 (physical constants, warning only).
- The first audit run found 5 [L] values with no source. Abel-Noble covolume and the allowable stress now cite S17. The alkaline temperature (80 C), steel density (7850 kg/m3) and H2 gamma (1.41) were downgraded to [A] until a citation is checked (D-031). No numbers changed, only their labels.
- Two consecutive `run_all` runs give identical hashes for all 25 output tables.
- 8 open [O] parameters and 14 unused references are listed in `outputs/module8_config_audit.csv`.

## Limits
- The audit checks labels and links, not whether a cited source really says what the config claims. That is still your check.
- No CI workflow yet. `pip install -e .` was tested offline with the packages already installed.
- Hard-coded numbers inside code (not config) are not detected automatically; earlier audits (D-021) were by reading.

## Verification checklist
- [ ] Run `python -m model.run_all` on your PC and compare `outputs/MANIFEST.csv` with the one on GitHub.
- [ ] Check the three downgraded values against a source and restore [L] with a source id.
- [ ] Review the 8 open items and answer the ones that block Module 6B.

## Next prerequisites
Module 6B needs the steam source, base electricity price and an hourly renewable profile (public data). Module 9 (report, PFD/P&ID sheets, 5-slide summary, LinkedIn post) needs your review of Modules 1-7.
