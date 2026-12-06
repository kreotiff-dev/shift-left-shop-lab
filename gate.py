"""Local PR check. The reports distinguish a rejected release from a broken check."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

from check import ROOT, probe, write_report


def command(args):
    result = subprocess.run(args, cwd=ROOT, capture_output=True, encoding="utf-8", timeout=120,
                            env={k: v for k, v in os.environ.items() if not k.upper().startswith("OASDIFF_")})
    if result.returncode not in (0, 1):
        raise RuntimeError(result.stderr or result.stdout)
    try:
        findings = json.loads(result.stdout)
    except ValueError as error:
        raise RuntimeError(result.stderr or result.stdout or "Нет JSON-отчёта инструмента") from error
    if not isinstance(findings, list) or (result.returncode and not findings):
        raise RuntimeError(result.stderr or "Неожиданный формат отчёта")
    if any(f.get("code") in ("parser", "invalid-ref") for f in findings):
        raise ValueError(f"Не удалось прочитать контракт: {findings}")
    return {"result": "fail" if result.returncode else "pass", "findings": findings, "command": args}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("build", choices=("P1", "P2", "P3", "P4", "P5"))
    parser.add_argument("--rules", required=True)
    parser.add_argument("--cases", required=True, type=Path)
    args = parser.parse_args()
    build = args.build
    base = "contracts/C1.1.yaml"
    spec = f"contracts/{build}.yaml"
    stages = {k: {"result": "not-run"} for k in ("spectral", "oasdiff", "schemathesis", "business")}
    report = {"build": build, "base": base, "candidate": spec, "stages": stages}
    step = "inputs"
    try:
        digest = hashlib.sha256((ROOT / base).read_bytes()).hexdigest()
        if digest != (ROOT / "contracts/C1.1.sha256").read_text().strip():
            raise ValueError("База отличается от снимка релиза C1.1. Восстановите файл из комплекта.")
        report["baseSHA256"] = digest
        report["candidateSHA256"] = hashlib.sha256((ROOT / spec).read_bytes()).hexdigest()
        step = "spectral"
        stages[step] = command(["node", "node_modules/@stoplight/spectral-cli/dist/index.js", "lint", spec,
                                "--ruleset", args.rules, "--fail-severity=error", "--format", "json"])
        step = "oasdiff"
        oasdiff = ROOT / "tools" / ("oasdiff.exe" if os.name == "nt" else "oasdiff")
        stages[step] = command([str(oasdiff), "--config", "oasdiff-config.yaml", "breaking", base, spec,
                                "--fail-on", "WARN", "--format", "json"])
        if all(stages[name]["result"] == "pass" for name in ("spectral", "oasdiff")):
            step = "schemathesis"
            samples = probe(build, ROOT / spec, args.cases)
            report["observations"] = samples
            stages[step] = {"result": "pass" if all(s["schemaOK"] for s in samples) else "fail"}
            stages["business"] = {"result": "pass" if all(s["businessOK"] for s in samples) else "fail"}
        code = int(any(s["result"] == "fail" for s in stages.values()))
    except Exception as error:
        code = 2
        report["error"] = {"step": step, "message": f"{type(error).__name__}: {error}"}
        if step in stages:
            stages[step] = {"result": "error"}
        print(report["error"], file=sys.stderr)
    report["exit"] = code
    write_report(ROOT / "reports" / (build + ".json"), report)
    print(build, *[f"{k}={v['result']}" for k, v in stages.items()], "exit", code)
    return code


if __name__ == "__main__":
    sys.exit(main())
