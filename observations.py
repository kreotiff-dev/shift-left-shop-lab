import json
from urllib.parse import urlsplit

from schemathesis import checks
from schemathesis.errors import FailureGroup

CHECKS = [checks.status_code_conformance, checks.content_type_conformance, checks.response_schema_conformance]


def exchange(case, base_url, expected_status=None):
    response = case.call(base_url=base_url, timeout=5)
    findings = []
    try:
        case.validate_response(response, checks=CHECKS)
    except FailureGroup as failures:
        for failure in failures.exceptions:
            findings.append({
                "kind": type(failure).__name__, "title": failure.title,
                "message": getattr(failure, "validation_message", failure.message),
                "path": getattr(failure, "instance_path", None),
                "schemaPath": getattr(failure, "schema_path", None),
            })
    if expected_status is not None and response.status_code != expected_status:
        raise RuntimeError(f"{case.method} {case.formatted_path}: {response.status_code}, ожидался {expected_status}")
    request = response.request
    return {
        "method": request.method, "path": urlsplit(request.url).path,
        "request": json.loads(request.body) if request.body else None,
        "status": response.status_code, "body": response.json(), "findings": findings,
    }
