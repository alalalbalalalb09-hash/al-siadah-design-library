const AUTH_URL = "https://ep-tiny-bar-bgfysy8t.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth";
const DATA_URL = "https://ep-tiny-bar-bgfysy8t.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1";
let neonPromise;
async function getNeon() {
  if (!neonPromise) neonPromise = import("@neon/neon-js").then(({ createClient }) => createClient({
    auth: { url: AUTH_URL },
    dataApi: { url: DATA_URL, options: { db: { schema: "smh" } } }
  }));
  return neonPromise;
}

const departments = [
  ["competitors","استخبارات المنافسين"],
  ["research_development","البحث والتطوير"],
  ["quality_management","الإدارة العامة والجودة"],
  ["video_studio","استوديو الفيديو"],
  ["global_hospitals","دراسة المستشفيات العالمية"],
  ["audience_growth","تحليل الجمهور ونمو الصفحة"],
  ["human_resources","الموارد البشرية"],
  ["free_tools","مختبر الأدوات المجانية"]
];
const statuses = [
  ["not_started","لم يبدأ"],
  ["in_progress","جارٍ العمل"],
  ["completed","مكتمل"],
  ["blocked","متوقف"]
];
let currentUser = null;
let currentRole = null;
let reportRows = [];
let deptRows = [];

const app = document.querySelector("#app");
const fmt = n => Number(n ?? 0).toLocaleString("en-US");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const statusLabel = value => statuses.find(s => s[0] === value)?.[1] ?? value;

function renderLogin(message = "", otpMode = false) {
  app.innerHTML = `
    <header><div class="top"><div class="brand"><div class="mark">SMH</div><div><h1>لوحة قيادة التسويق</h1><p>مستشفى السيادة الحديث</p></div></div><span class="userbar">دخول آمن للموظفين المصرح لهم فقط</span></div></header>
    <main><section class="panel login-wrap">
      <h2>${otpMode ? "أدخل رمز التحقق" : "تسجيل الدخول"}</h2>
      <p class="muted">${otpMode ? "أرسلنا طلب رمز تحقق إلى بريدك. أدخل الرمز الذي وصلك." : "استخدم البريد المعتمد للمدير. لا يوجد تسجيل عام."}</p>
      <div id="authMessage">${message ? `<div class="error">${esc(message)}</div>` : ""}</div>
      <form id="loginForm">
        <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" type="email" value="alalalbalalalb09@gmail.com" required autocomplete="email" ${otpMode ? "readonly" : ""}></div>
        ${otpMode ? '<div class="field"><label for="otp">رمز التحقق</label><input id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="أدخل الرمز" required></div>' : ""}
        <button class="primary wide" type="submit">${otpMode ? "تحقق وادخل إلى اللوحة" : "أرسل رمز الدخول إلى بريدي"}</button>
      </form>
      ${!otpMode ? '<button id="restoreSession" class="light wide" type="button" style="margin-top:10px">متابعة بجلسة محفوظة</button>' : ""}
      <p class="muted">لا تشارك رمز التحقق مع أي شخص. لا تطلب اللوحة كلمة مرورك.</p>
    </section></main>`;
  const restoreButton = document.querySelector("#restoreSession");
  if (restoreButton) restoreButton.addEventListener("click", async () => {
    restoreButton.disabled = true;
    restoreButton.textContent = "جارٍ التحقق…";
    try { await loadSession(); }
    catch (err) { renderLogin(err.message || "تعذر استعادة الجلسة."); }
  });
  document.querySelector("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const email = document.querySelector("#email").value.trim().toLowerCase();
    const msg = document.querySelector("#authMessage");
    const btn = e.currentTarget.querySelector("button");
    btn.disabled = true;
    try {
      const neon = await getNeon();
      if (!otpMode) {
        const result = await neon.auth.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
        if (result.error) throw new Error(result.error.message || "تعذر إرسال رمز التحقق.");
        renderLogin("تم طلب رمز التحقق. افحص البريد الوارد ومجلد الرسائل غير المرغوب فيها.", true);
      } else {
        const otp = document.querySelector("#otp").value.trim();
        const result = await neon.auth.signIn.emailOtp({ email, otp });
        if (result.error) throw new Error(result.error.message || "رمز التحقق غير صحيح أو انتهت صلاحيته.");
        await loadSession();
      }
    } catch (err) {
      msg.innerHTML = `<div class="error">${esc(err.message || "حدث خطأ غير متوقع.")}</div>`;
      btn.disabled = false;
    }
  });
}

async function loadSession() {
  const neon = await getNeon();
  const result = await neon.auth.getSession();
  const session = result?.data?.session;
  const user = result?.data?.user || session?.user;
  if (!session || !user) { renderLogin(); return; }
  currentUser = user;
  await loadRoleAndDashboard();
}

async function loadRoleAndDashboard() {
  const neon = await getNeon();
  const { data, error } = await neon.from("team_members").select("role,is_active").eq("auth_user_id", currentUser.id).single();
  if (error || !data || !data.is_active) {
    await neon.auth.signOut();
    currentUser = null;
    renderLogin("الحساب لا يملك صلاحية نشطة في فريق لوحة المستشفى.");
    return;
  }
  currentRole = data.role;
  if (!["admin","editor","viewer"].includes(currentRole)) {
    await neon.auth.signOut();
    renderLogin("صلاحية الحساب غير معروفة. تواصل مع مدير النظام.");
    return;
  }
  await refreshData();
}

async function refreshData() {
  const neon = await getNeon();
  app.innerHTML = '<main><div class="panel">جارٍ تحميل البيانات المحفوظة…</div></main>';
  const [d, r] = await Promise.all([
    neon.from("department_status").select("department_key,status,updated_at,updated_by").order("department_key"),
    neon.from("marketing_reports").select("id,period_label,views,reach,engagements,inquiries,created_at").order("created_at",{ascending:false}).limit(100)
  ]);
  if (d.error || r.error) {
    app.innerHTML = `<main><div class="error">تعذر تحميل البيانات من قاعدة البيانات: ${esc(d.error?.message || r.error?.message || "خطأ غير معروف")}</div><button id="retry" class="primary">إعادة المحاولة</button></main>`;
    document.querySelector("#retry").onclick = refreshData;
    return;
  }
  deptRows = d.data || [];
  reportRows = r.data || [];
  renderDashboard();
}

function renderDashboard() {
  const latest = reportRows[0] || {};
  const canEdit = currentRole === "admin" || currentRole === "editor";
  app.innerHTML = `
    <header><div class="top">
      <div class="brand"><div class="mark">SMH</div><div><h1>لوحة قيادة التسويق</h1><p>مستشفى السيادة الحديث</p></div></div>
      <div class="userbar"><span>${esc(currentUser.email)} · ${currentRole === "admin" ? "مدير" : currentRole === "editor" ? "محرر" : "مشاهد"}</span><button id="logout" class="light">تسجيل الخروج</button></div>
    </div></header>
    <main>
      <div class="notice">هذه اللوحة مخصصة لمؤشرات مجمعة وحالة الأقسام فقط. يمنع إدخال أسماء المرضى أو أرقامهم أو رسائلهم أو تشخيصاتهم أو أي بيانات صحية أو شخصية حساسة.</div>
      <div class="toolbar"><button id="reload" class="light">تحديث البيانات</button><button id="print" class="light">طباعة التقرير</button></div>
      <div class="grid">
        <div class="card kpi"><small>المشاهدات</small><strong>${latest.views == null ? "—" : fmt(latest.views)}</strong><span>آخر فترة مسجلة</span></div>
        <div class="card kpi"><small>الوصول</small><strong>${latest.reach == null ? "—" : fmt(latest.reach)}</strong><span>آخر فترة مسجلة</span></div>
        <div class="card kpi"><small>التفاعلات</small><strong>${latest.engagements == null ? "—" : fmt(latest.engagements)}</strong><span>آخر فترة مسجلة</span></div>
        <div class="card kpi"><small>الاستفسارات</small><strong>${latest.inquiries == null ? "—" : fmt(latest.inquiries)}</strong><span>آخر فترة مسجلة</span></div>
      </div>
      <div class="section-title"><h2>حالة الأقسام الثمانية</h2><p>التغييرات تحفظ مباشرة في قاعدة البيانات</p></div>
      <div class="departments" id="departments"></div>
      <div class="section-title"><h2>مؤشرات الأداء</h2><p>بيانات محفوظة مركزياً في Neon</p></div>
      <div class="two">
        <section class="card"><h2 style="font-size:15px;margin:0 0 12px">اتجاه الوصول والتفاعلات</h2><div class="chart" id="chart"></div><div class="muted">الأعمدة الزرقاء: الوصول · الحمراء: التفاعلات</div></section>
        <section class="card" id="reportPanel">
          <h2 style="font-size:15px;margin:0 0 12px">إضافة تقرير فترة</h2>
          ${canEdit ? `<form id="reportForm"><div class="formgrid">
            <div class="field"><label for="period">الفترة / التاريخ</label><input id="period" maxlength="80" placeholder="مثال: 1–7 ديسمبر" required></div>
            <div class="field"><label for="views">المشاهدات</label><input id="views" type="number" min="0"></div>
            <div class="field"><label for="reach">الوصول</label><input id="reach" type="number" min="0"></div>
            <div class="field"><label for="engagements">التفاعلات</label><input id="engagements" type="number" min="0"></div>
            <div class="field"><label for="inquiries">الاستفسارات</label><input id="inquiries" type="number" min="0"></div>
            <div class="field"><button class="primary wide" type="submit">حفظ التقرير</button></div>
          </div></form>` : '<p class="muted">صلاحية المشاهدة فقط. لا يمكنك إضافة أو تعديل البيانات.</p>'}
          <div id="reportMessage"></div>
        </section>
      </div>
      <div class="section-title"><h2>سجل التقارير</h2><p>الأحدث أولاً</p></div>
      <div class="card" style="overflow:auto"><table><thead><tr><th>الفترة</th><th>المشاهدات</th><th>الوصول</th><th>التفاعلات</th><th>الاستفسارات</th></tr></thead><tbody id="history"></tbody></table><div class="empty" id="noHistory">لا توجد تقارير مسجلة بعد.</div></div>
      <div class="foot">مستشفى السيادة الحديث · لوحة داخلية · Neon Auth + PostgreSQL + Row-Level Security</div>
    </main>`;
  document.querySelector("#logout").onclick = async () => { const neon = await getNeon(); await neon.auth.signOut(); currentUser=null; currentRole=null; renderLogin(); };
  document.querySelector("#reload").onclick = refreshData;
  document.querySelector("#print").onclick = () => window.print();
  renderDepartments(canEdit);
  renderReports();
  if (canEdit) document.querySelector("#reportForm").addEventListener("submit", saveReport);
}

function renderDepartments(canEdit) {
  const root = document.querySelector("#departments");
  root.innerHTML = "";
  departments.forEach(([key,name],i) => {
    const row = deptRows.find(d => d.department_key === key);
    const status = row?.status || "not_started";
    const card = document.createElement("section");
    card.className = "card dept";
    card.innerHTML = `<div class="dept-head"><h3>${esc(name)}</h3><span class="num">${i+1}</span></div><select aria-label="حالة ${esc(name)}" ${canEdit ? "" : "disabled"}>${statuses.map(([v,l])=>`<option value="${v}" ${v===status?"selected":""}>${l}</option>`).join("")}</select><div class="muted" style="margin-top:7px;font-size:10px">${row?.updated_at ? "آخر تحديث: "+new Date(row.updated_at).toLocaleDateString("ar") : "لم يحدث بعد"}</div>`;
    const select = card.querySelector("select");
    select.addEventListener("change", async () => {
      const neon = await getNeon();
      select.disabled = true;
      const { error } = await neon.from("department_status").update({status:select.value,updated_at:new Date().toISOString(),updated_by:currentUser.id}).eq("department_key",key);
      if (error) { alert("تعذر حفظ الحالة: "+error.message); select.value=status; }
      else { const ix=deptRows.findIndex(x=>x.department_key===key); if(ix>=0){deptRows[ix].status=select.value;deptRows[ix].updated_at=new Date().toISOString()} }
      select.disabled = !canEdit;
    });
    root.append(card);
  });
}

async function saveReport(e) {
  e.preventDefault();
  const neon = await getNeon();
  const form = e.currentTarget;
  const btn = form.querySelector("button");
  btn.disabled = true;
  const n = id => { const v=document.querySelector("#"+id).value; return v === "" ? null : Number(v); };
  const payload = {period_label:document.querySelector("#period").value.trim(),views:n("views"),reach:n("reach"),engagements:n("engagements"),inquiries:n("inquiries"),created_by:currentUser.id};
  const { error } = await neon.from("marketing_reports").insert(payload);
  const msg=document.querySelector("#reportMessage");
  if(error){msg.innerHTML=`<div class="error">${esc(error.message)}</div>`;btn.disabled=false;return;}
  msg.innerHTML='<div class="success">تم حفظ التقرير في قاعدة البيانات.</div>';
  form.reset();
  await refreshData();
}

function renderReports() {
  const body = document.querySelector("#history");
  body.innerHTML = reportRows.map(r => `<tr><td>${esc(r.period_label)}</td><td>${r.views==null?"—":fmt(r.views)}</td><td>${r.reach==null?"—":fmt(r.reach)}</td><td>${r.engagements==null?"—":fmt(r.engagements)}</td><td>${r.inquiries==null?"—":fmt(r.inquiries)}</td></tr>`).join("");
  document.querySelector("#noHistory").style.display = reportRows.length ? "none" : "block";
  const rows = [...reportRows].slice(0,7).reverse();
  const max = Math.max(1,...rows.flatMap(r=>[Number(r.reach||0),Number(r.engagements||0)]));
  document.querySelector("#chart").innerHTML = rows.length ? rows.map((r,i)=>`<div class="bar-group"><div class="bar" style="height:${Math.max(2,Number(r.reach||0)/max*100)}%"></div><div class="bar red" style="height:${Math.max(2,Number(r.engagements||0)/max*100)}%"></div><span class="bar-label">${i+1}</span></div>`).join("") : '<div class="empty">أضف أول تقرير لعرض الرسم البياني.</div>';
}

// لا يتم تحميل مكتبة المصادقة أو الاتصال بالشبكة عند فتح الصفحة.
// تُحمّل المكتبة فقط عند طلب تسجيل الدخول أو استعادة جلسة محفوظة.
renderLogin();
