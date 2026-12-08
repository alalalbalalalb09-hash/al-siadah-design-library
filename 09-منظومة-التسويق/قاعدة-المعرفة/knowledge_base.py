#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""قراءة آمنة لقاعدة معرفة المستشفى. لا يتصل بفيسبوك ولا يرسل رسائل."""
import json
from pathlib import Path
from datetime import datetime, timezone

BASE = Path(__file__).resolve().parent
DATA = json.loads((BASE / "knowledge_base.json").read_text(encoding="utf-8"))

def public_facts():
    """الحقائق العامة المعتمدة فقط، دون بيانات مقيدة أو عروض قديمة."""
    h, c = DATA["hospital"], DATA["contact"]
    return {
        "name": h["name"]["value"],
        "english_name": h["english_name"]["value"],
        "phone": c["phone"]["value"],
        "address": c["address"]["value"],
    }

def active_approved_records():
    """يعيد السجلات المعتمدة وغير المنتهية فقط؛ لا يقرأ المسودات أو المرفوضة."""
    records_file = BASE / "knowledge_records.json"
    if not records_file.exists():
        return []
    records = json.loads(records_file.read_text(encoding="utf-8"))
    now = datetime.now(timezone.utc)
    active = []
    for record in records:
        if record.get("status") != "approved":
            continue
        expiry = record.get("expires_at")
        if expiry:
            try:
                if datetime.fromisoformat(expiry.replace("Z", "+00:00")) <= now:
                    continue
            except ValueError:
                continue
        elif record.get("category") in {"doctor", "service", "price", "offer", "schedule"}:
            continue
        active.append(record)
    return active

def lookup(query):
    """يعيد حقائق عامة مطابقة أو يطلب مراجعة بشرية؛ لا يستنتج حقائق."""
    q = (query or "").strip()
    if not q:
        return {"status": "needs_human", "reason": "السؤال فارغ أو غير واضح"}
    qn = q.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    if any(k in qn for k in ("عنوان", "موقع", "فين", "اين")):
        return {"status": "approved", "fact": "address", "value": DATA["contact"]["address"]["value"]}
    if any(k in qn for k in ("رقم", "اتصال", "تواصل", "هاتف", "جوال")):
        return {"status": "approved", "fact": "phone", "value": DATA["contact"]["phone"]["value"]}
    if any(k in qn for k in ("اسم المستشفى", "اسمكم", "المستشفى")) and not any(k in qn for k in ("سعر", "طبيب", "موعد", "خدمة", "علاج")):
        return {"status": "approved", "fact": "name", "value": DATA["hospital"]["name"]["value"]}
    return {"status": "needs_human", "reason": "لا توجد حقيقة عامة معتمدة تكفي للإجابة"}

def service_status(service_id):
    for item in DATA["services"]:
        if item["id"] == service_id:
            return {"status": item["status"], "auto_answer": False, "reason": item["reason"]}
    return {"status": "not_verified", "auto_answer": False, "reason": "الخدمة غير موجودة في قاعدة المعرفة"}

if __name__ == "__main__":
    print(json.dumps({"public_facts": public_facts(),
                      "sample_lookup": lookup("أين موقع المستشفى؟"),
                      "unknown_lookup": lookup("ما سعر العملية؟")},
                     ensure_ascii=False, indent=2))
