"""Compare Spectral findings by rule and document path; line numbers move during edits."""
import argparse
import json
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("init", "check", "prune"))
    parser.add_argument("findings", type=Path)
    parser.add_argument("ledger", type=Path)
    args = parser.parse_args()
    findings = json.loads(args.findings.read_text(encoding="utf-8-sig"))
    if not isinstance(findings, list):
        raise ValueError("Ожидался JSON-массив сообщений Spectral")
    if any(f["severity"] == 0 for f in findings):
        print("Есть ошибки Spectral. Исправьте их до работы с предупреждениями.")
        return 1
    counts = {}
    for f in findings:
        if f["severity"] == 1:
            key = json.dumps([f["code"], f["path"]], ensure_ascii=False)
            counts[key] = counts.get(key, 0) + 1
    if args.action == "init":
        with args.ledger.open("x", encoding="utf-8") as out:
            json.dump(counts, out, ensure_ascii=False, indent=2)
        return 0
    old = json.loads(args.ledger.read_text(encoding="utf-8-sig"))
    new = {k: v for k, v in counts.items() if v > old.get(k, 0)}
    stale = {k: v for k, v in old.items() if v > counts.get(k, 0)}
    if args.action == "prune":
        reduced = {k: min(v, counts[k]) for k, v in old.items() if k in counts}
        args.ledger.write_text(json.dumps(reduced, ensure_ascii=False, indent=2), encoding="utf-8")
        stale = {}
    print("Новые:", new, "Исправленные, ожидающие удаления из списка:", stale)
    return int(bool(new or stale))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, TypeError, KeyError) as error:
        print(error, file=sys.stderr)
        sys.exit(2)
