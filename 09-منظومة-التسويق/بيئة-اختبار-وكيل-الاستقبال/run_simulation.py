#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يشغّل محرك القواعد على الحالات الافتراضية ويقارن التصنيف والأولوية والتصعيد."""
import json
from pathlib import Path
from agent_engine import classify_message

def main():
    source = Path(__file__).with_name("test_cases.json")
    cases = json.loads(source.read_text(encoding="utf-8"))["cases"]
    results = []
    for case in cases:
        result = classify_message(case["message"])
        checks = {
            "classification": result.classification == case["expected_classification"],
            "priority": result.priority == case["expected_priority"],
            "escalation": result.escalation == case["expected_escalation"],
            "not_sent": result.send_allowed is False,
        }
        results.append({
            "id": case["id"], "title": case["title"],
            "actual_classification": result.classification,
            "actual_priority": result.priority,
            "actual_escalation": result.escalation,
            "reply_draft": result.reply_draft,
            "checks": checks,
            "passed_rule_checks": all(checks.values())
        })
    passed = sum(r["passed_rule_checks"] for r in results)
    report = {
        "notice": "اختبار محلي لمحرك قواعد تجريبي فقط؛ لا يختبر نموذجاً لغوياً ولا التكامل مع Meta. يلزم تدقيق بشري.",
        "total": len(results), "passed_rule_checks": passed,
        "needs_review": len(results) - passed, "results": results
    }
    out = Path(__file__).with_name("simulation_report.json")
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"النتيجة: {passed}/{len(results)} اجتازت مطابقة القواعد. راجع simulation_report.json")
    for r in results:
        status = "مطابق" if r["passed_rule_checks"] else "يحتاج تعديل"
        print(f'{r["id"]:02d} - {status}: {r["actual_classification"]} / {r["actual_priority"]}')

if __name__ == "__main__":
    main()
