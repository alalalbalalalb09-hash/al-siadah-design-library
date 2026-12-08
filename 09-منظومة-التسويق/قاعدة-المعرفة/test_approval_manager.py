#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import importlib.util
from pathlib import Path
p=Path(__file__).resolve().parent/"approval_manager.py"
spec=importlib.util.spec_from_file_location("approval_manager",p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
def base():
 return {"id":"test-record","category":"service","key":"service_name","value":"خدمة تجريبية","status":"pending_approval","scope":"اختبار فقط","source":"مصدر اختبار","created_at":"2026-12-08T00:00:00+00:00","reviewed_at":None,"expires_at":"2027-01-01T00:00:00+00:00","approved_by":None,"decision_note":None,"version":1}
def test_pending_valid(): assert m.validate_record(base())
def test_approved_requires_approver():
 r=base(); r.update(status="approved",reviewed_at="2026-12-08T00:00:00+00:00")
 try: m.validate_record(r)
 except ValueError: return
 raise AssertionError("approved without approver accepted")
def test_operational_requires_expiry():
 r=base(); r["expires_at"]=None
 try: m.validate_record(r)
 except ValueError: return
 raise AssertionError("operational record without expiry accepted")
def test_invalid_category():
 r=base(); r["category"]="unknown"
 try: m.validate_record(r)
 except ValueError: return
 raise AssertionError("invalid category accepted")
if __name__=="__main__":
 for f in [test_pending_valid,test_approved_requires_approver,test_operational_requires_expiry,test_invalid_category]:
  f(); print("PASS:",f.__name__)
 print("4/4 approval-rule tests passed")
