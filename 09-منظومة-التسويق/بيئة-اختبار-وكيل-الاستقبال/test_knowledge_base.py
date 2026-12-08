#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""اختبارات قاعدة المعرفة: حقائق معتمدة فقط، والمجهول إلى الموظف."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "قاعدة-المعرفة"))
import knowledge_base
from knowledge_base import public_facts, lookup, service_status, active_approved_records

def test_public_facts_are_official():
    facts = public_facts()
    assert facts["phone"] == "780852292"
    assert facts["address"] == "عمران / ريدة – المثلث – جوار مطاعم الأقصى – خط صنعاء صعدة"

def test_location_lookup():
    result = lookup("أين موقع المستشفى؟")
    assert result["status"] == "approved"
    assert result["fact"] == "address"

def test_unknown_price_goes_to_human():
    result = lookup("ما سعر العملية؟")
    assert result["status"] == "needs_human"

def test_services_are_not_auto_answered():
    result = service_status("knee_surgeries")
    assert result["auto_answer"] is False

def test_approved_records_filter():
    import tempfile, json
    from pathlib import Path
    original = knowledge_base.BASE
    with tempfile.TemporaryDirectory() as tmp:
        knowledge_base.BASE = Path(tmp)
        records = [
            {"id":"pending1","category":"service","status":"pending_approval","expires_at":"2099-01-01T00:00:00+00:00"},
            {"id":"expired1","category":"service","status":"approved","expires_at":"2000-01-01T00:00:00+00:00"},
            {"id":"active1","category":"service","status":"approved","expires_at":"2099-01-01T00:00:00+00:00"}
        ]
        (Path(tmp)/"knowledge_records.json").write_text(json.dumps(records),encoding="utf-8")
        assert [r["id"] for r in active_approved_records()] == ["active1"]
    knowledge_base.BASE = original

if __name__ == "__main__":
    tests = [test_public_facts_are_official, test_location_lookup,
             test_unknown_price_goes_to_human, test_services_are_not_auto_answered,
             test_approved_records_filter]
    for test in tests:
        test()
        print("PASS:", test.__name__)
    print(f"\n{len(tests)}/{len(tests)} knowledge-base checks passed")
