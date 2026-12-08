#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""نموذج محلي لسير اعتماد حقائق المستشفى. لا يرسل ولا ينشر ولا يثبت هوية المعتمد."""
import argparse, json, re
from datetime import datetime, timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parent
DB=ROOT/"knowledge_records.json"
LOG=ROOT/"approval_audit.jsonl"
STATUSES={"draft","pending_approval","approved","rejected","expired","suspended","scoped_confirmation"}
CATEGORIES={"identity","contact","department","service","doctor","price","offer","schedule","policy"}
def now(): return datetime.now(timezone.utc).isoformat()
def load(): return json.loads(DB.read_text(encoding="utf-8")) if DB.exists() else []
def save(rows): DB.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def audit(event):
 with LOG.open("a",encoding="utf-8") as f: f.write(json.dumps(event,ensure_ascii=False)+"\n")
def validate_record(r):
 required={"id","category","key","value","status","scope","source","created_at","reviewed_at","expires_at","version"}
 if not required.issubset(r): raise ValueError("حقول إلزامية ناقصة")
 if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,63}",r["id"]): raise ValueError("معرّف غير صالح")
 if r["category"] not in CATEGORIES: raise ValueError("تصنيف غير صالح")
 if r["status"] not in STATUSES: raise ValueError("حالة غير صالحة")
 if not isinstance(r["key"],str) or not r["key"].strip(): raise ValueError("المفتاح مطلوب")
 if not isinstance(r["source"],str) or not r["source"].strip(): raise ValueError("المصدر مطلوب")
 if r["status"]=="approved" and (not r.get("approved_by") or not r.get("reviewed_at")): raise ValueError("لا اعتماد دون اسم معتمد وتاريخ مراجعة")
 if r["category"] in {"price","offer","schedule","doctor","service"} and not r.get("expires_at"): raise ValueError("المعلومات التشغيلية تتطلب تاريخ انتهاء")
 return True
def submit(a):
 rows=load()
 if any(x["id"]==a.id for x in rows): raise ValueError("المعرّف موجود مسبقاً")
 r={"id":a.id,"category":a.category,"key":a.key,"value":a.value,"status":"pending_approval","scope":a.scope,"source":a.source,"created_at":now(),"reviewed_at":None,"expires_at":a.expires_at,"approved_by":None,"decision_note":None,"version":1}
 validate_record(r); rows.append(r); save(rows); audit({"at":now(),"event":"submitted","id":r["id"],"version":1})
 print(json.dumps(r,ensure_ascii=False,indent=2))
def decide(a):
 rows=load(); r=next((x for x in rows if x["id"]==a.id),None)
 if r is None: raise ValueError("السجل غير موجود")
 if r["status"]!="pending_approval": raise ValueError("القرار متاح فقط لسجل بانتظار الاعتماد")
 if a.action=="approve":
  if not a.approver: raise ValueError("اسم المعتمد مطلوب")
  if r["category"] in {"price","offer","schedule","doctor","service"} and not (a.expires_at or r["expires_at"]): raise ValueError("تاريخ الانتهاء مطلوب")
  r.update(status="approved",approved_by=a.approver,reviewed_at=now(),decision_note=a.note,expires_at=a.expires_at or r["expires_at"])
 else: r.update(status="rejected",approved_by=a.approver,reviewed_at=now(),decision_note=a.note)
 r["version"]+=1; validate_record(r); save(rows); audit({"at":now(),"event":a.action,"id":r["id"],"version":r["version"],"approver":a.approver,"note":a.note})
 print(json.dumps(r,ensure_ascii=False,indent=2))
def listing(a): print(json.dumps(load(),ensure_ascii=False,indent=2))
def main():
 p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(required=True)
 s=sub.add_parser("submit"); s.add_argument("--id",required=True); s.add_argument("--category",choices=sorted(CATEGORIES),required=True); s.add_argument("--key",required=True); s.add_argument("--value",required=True); s.add_argument("--scope",required=True); s.add_argument("--source",required=True); s.add_argument("--expires-at"); s.set_defaults(func=submit)
 d=sub.add_parser("decide"); d.add_argument("--id",required=True); d.add_argument("--action",choices=["approve","reject"],required=True); d.add_argument("--approver",required=True); d.add_argument("--note",required=True); d.add_argument("--expires-at"); d.set_defaults(func=decide)
 l=sub.add_parser("list"); l.set_defaults(func=listing)
 a=p.parse_args()
 try: a.func(a)
 except (ValueError,OSError,json.JSONDecodeError) as e: p.error(str(e))
if __name__=="__main__": main()
