"""Student runner. Expectations come from the case file, independently of the server."""
import argparse
import json
import os
import subprocess
import sys
from contextlib import contextmanager, nullcontext
from importlib.metadata import version
from pathlib import Path
from queue import Queue
from tempfile import NamedTemporaryFile
from threading import Thread

import schemathesis
from observations import exchange

ROOT = Path(__file__).resolve().parent
RUNTIME = ("R1", "R2", "R3")
CATALOG = ("P1", "P2", "P3", "P4", "P5")


def write_report(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=path.parent, encoding="utf-8", delete=False) as out:
        json.dump(data, out, ensure_ascii=False, indent=2)
        out.write("\n")
    os.replace(out.name, path)


@contextmanager
def shop(build):
    with subprocess.Popen(["node", str(ROOT / "lab.mjs"), build, "0"],
                          stdout=subprocess.PIPE, encoding="utf-8") as server:
        try:
            ready = Queue()
            Thread(target=lambda: ready.put(server.stdout.readline()), daemon=True).start()
            line = ready.get(timeout=20).strip()
            if not line.startswith(build + " http://127.0.0.1:"):
                raise RuntimeError(f"Сервер {build} не запустился: {line!r}")
            yield line.split()[1] + "/api/v1"
        finally:
            server.kill()
            server.wait(timeout=10)


def observe(schema, url, case, catalog):
    if catalog:
        operation = schema["/products/{productId}"]["GET"]
        request = operation.Case(path_parameters={"productId": case["id"]})
    else:
        request = schema["/orders"]["POST"].Case(body=case["request"], media_type="application/json")
    first = exchange(request, url)
    events = [first]
    if not catalog and first["status"] == 201 and isinstance(first["body"].get("id"), str):
        read = schema["/orders/{orderId}"]["GET"].Case(path_parameters={"orderId": first["body"]["id"]})
        events.append(exchange(read, url))
    expected_status = case["status"]
    expected_fields = case["expect"]
    if not isinstance(expected_fields, dict) or not expected_fields:
        raise ValueError(f"{case['name']}: в expect укажите хотя бы одно поле из требований")
    differences = []
    for i, event in enumerate(events):
        wanted = expected_status if i == 0 else 200
        if event["status"] != wanted:
            differences.append([event["method"], "status", wanted, event["status"]])
        for field, expected in expected_fields.items():
            actual = event["body"].get(field)
            if field not in event["body"] or actual != expected:
                differences.append([event["method"], field, expected, actual])
    if not catalog and expected_status == 201:
        if len(events) != 2 or first["body"] != events[1]["body"]:
            differences.append(["GET", "saved-order", "совпадает с ответом POST", "отличается или отсутствует"])
    return {"name": case["name"], "expected": expected_fields, "expectedStatus": expected_status,
            "http": events, "schemaOK": all(not e["findings"] for e in events),
            "businessOK": not differences, "differences": differences}


def probe(build, spec, cases, url=None):
    if version("schemathesis") != "4.30.1":
        raise RuntimeError("Установите зависимости из requirements.txt")
    inputs = json.loads(cases.read_text(encoding="utf-8-sig"))
    if not isinstance(inputs, list) or not inputs:
        raise ValueError("Нужен непустой список контрольных примеров")
    schema = schemathesis.openapi.from_path(spec, config=schemathesis.Config())
    with (nullcontext(url) if url else shop(build)) as api:
        return [observe(schema, api, case, build in CATALOG) for case in inputs]


def main():
    parser = argparse.ArgumentParser(description="Сверить запросы и ответы с контрактом и вашими примерами")
    parser.add_argument("build", choices=RUNTIME + CATALOG)
    parser.add_argument("--cases", type=Path, required=True)
    parser.add_argument("--url", help="Адрес уже запущенного API, включая /api/v1")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    spec = ROOT / "contracts" / (args.build + ".yaml" if args.build in CATALOG else "C1.1.yaml")
    report = {"build": args.build, "contract": spec.name, "cases": str(args.cases)}
    try:
        rows = probe(args.build, spec, args.cases, args.url)
        report["observations"] = rows
        for row in rows:
            print(row["name"], "schema", row["schemaOK"], "business", row["businessOK"], row["differences"])
        code = int(any(not row["schemaOK"] or not row["businessOK"] for row in rows))
    except Exception as error:
        code = 2
        report["error"] = f"{type(error).__name__}: {error}"
        print(report["error"], file=sys.stderr)
    report["exit"] = code
    write_report(args.report or ROOT / "reports" / (args.build + ".json"), report)
    return code


if __name__ == "__main__":
    sys.exit(main())
