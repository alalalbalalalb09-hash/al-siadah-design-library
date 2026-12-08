import { Hono } from "hono";
import { Pool } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const databaseUrl = process.env.DATABASE_URL;
const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
const issuer = process.env.NEON_AUTH_BASE_URL;
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "").split(",").map(x => x.trim()).filter(Boolean);
if (!databaseUrl || !jwksUrl || !issuer) throw new Error("DATABASE_URL, NEON_AUTH_JWKS_URL and NEON_AUTH_BASE_URL are required");

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const JWKS = createRemoteJWKSet(new URL(jwksUrl));
const app = new Hono();

app.use("*", async (c, next) => {
  const origin = c.req.header("Origin");
  if (origin && allowedOrigins.includes(origin)) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Vary", "Origin");
    c.header("Access-Control-Allow-Headers", "Authorization, Content-Type");
    c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
  if (c.req.method === "OPTIONS") return c.body(null, 204);
  if (origin && !allowedOrigins.includes(origin)) return c.json({ error: "Origin not allowed" }, 403);
  await next();
});

type Principal = { id: string; role: "admin"|"editor"|"viewer"; displayName: string };
type Access = { p?: Principal; error?: Response };
async function principal(c: any): Promise<Principal | null> {
  const auth = c.req.header("Authorization") ?? "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    const { payload } = await jwtVerify(match[1], JWKS, { issuer });
    if (typeof payload.sub !== "string") return null;
    const result = await pool.query(
      "SELECT user_id, role, display_name FROM hospital_staff WHERE user_id=$1 AND active=true",
      [payload.sub]
    );
    const staff = result.rows[0];
    if (!staff) return null;
    return { id: staff.user_id, role: staff.role, displayName: staff.display_name };
  } catch { return null; }
}
async function requireUser(c: any, roles: string[]): Promise<Access> {
  const p = await principal(c);
  if (!p) return { error: c.json({ error: "Unauthorized" }, 401) };
  if (!roles.includes(p.role)) return { error: c.json({ error: "Forbidden" }, 403) };
  return { p };
}
const operational = new Set(["doctor","service","price","offer","schedule"]);
const validCategories = new Set(["identity","contact","department","service","doctor","price","offer","schedule","policy"]);

app.get("/health", c => c.json({ ok: true, service: "al-siadah-knowledge-api" }));

app.get("/records", async c => {
  const access = await requireUser(c, ["admin","editor","viewer"]);
  if (access.error) return access.error;
  const status = c.req.query("status");
  const result = await pool.query(
    "SELECT id,category,key,value,status,scope,source,created_at,created_by,reviewed_at,approved_by,decision_note,expires_at,version FROM knowledge_records WHERE ($1::text IS NULL OR status=$1) ORDER BY created_at DESC LIMIT 300",
    [status || null]
  );
  return c.json({ records: result.rows });
});

app.post("/records", async c => {
  const access = await requireUser(c, ["admin","editor"]);
  if (access.error) return access.error;
  const p = access.p!;
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.id !== "string" || !/^[a-z0-9][a-z0-9_-]{2,63}$/.test(body.id) ||
      !validCategories.has(body.category) || typeof body.key !== "string" ||
      !body.key.trim() || typeof body.scope !== "string" || !body.scope.trim() ||
      typeof body.source !== "string" || !body.source.trim() || body.value === undefined) {
    return c.json({ error: "Invalid record fields" }, 400);
  }
  const expiry = body.expires_at ? new Date(body.expires_at) : null;
  if (operational.has(body.category) && (!expiry || Number.isNaN(expiry.getTime()) || expiry <= new Date()))
    return c.json({ error: "A future expires_at is required for this category" }, 400);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO knowledge_records(id,category,key,value,status,scope,source,created_by,expires_at) VALUES($1,$2,$3,$4::jsonb,'pending_approval',$5,$6,$7,$8)",
      [body.id,body.category,body.key,JSON.stringify(body.value),body.scope,body.source,p.id,expiry]
    );
    await client.query(
      "INSERT INTO knowledge_audit(record_id,actor_user_id,action,record_version) VALUES($1,$2,'created',1)",
      [body.id,p.id]
    );
    await client.query("COMMIT");
    return c.json({ ok: true, id: body.id, status: "pending_approval" }, 201);
  } catch (e) {
    await client.query("ROLLBACK");
    return c.json({ error: "Could not create record" }, 409);
  } finally { client.release(); }
});

app.post("/records/:id/decision", async c => {
  const access = await requireUser(c, ["admin"]);
  if (access.error) return access.error;
  const p = access.p!;
  const body = await c.req.json().catch(() => null);
  if (!body || !["approved","rejected","suspended"].includes(body.status) ||
      typeof body.note !== "string" || body.note.trim().length < 3)
    return c.json({ error: "Decision status and review note are required" }, 400);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM knowledge_records WHERE id=$1 FOR UPDATE",[c.req.param("id")]);
    const r = found.rows[0];
    if (!r || r.status !== "pending_approval") {
      await client.query("ROLLBACK");
      return c.json({ error: "Record not found or not pending" }, 409);
    }
    if (body.status === "approved" && r.expires_at && new Date(r.expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return c.json({ error: "Record has expired" }, 400);
    }
    if (body.status === "approved" && operational.has(r.category) && !r.expires_at) {
      await client.query("ROLLBACK");
      return c.json({ error: "Expiry date required" }, 400);
    }
    const updated = await client.query(
      "UPDATE knowledge_records SET status=$1, reviewed_at=now(), reviewed_by=$2, approved_by=CASE WHEN $1='approved' THEN $2 ELSE NULL END, decision_note=$3, version=version+1 WHERE id=$4 RETURNING id,status,version",
      [body.status,p.id,body.note.trim(),r.id]
    );
    await client.query(
      "INSERT INTO knowledge_audit(record_id,actor_user_id,action,note,record_version) VALUES($1,$2,$3,$4,$5)",
      [r.id,p.id,body.status==="approved"?"approved":"rejected",body.note.trim(),updated.rows[0].version]
    );
    await client.query("COMMIT");
    return c.json({ ok: true, record: updated.rows[0] });
  } catch {
    await client.query("ROLLBACK");
    return c.json({ error: "Decision failed" }, 500);
  } finally { client.release(); }
});

app.get("/public/approved-facts", async c => {
  const rows = await pool.query(
    "SELECT id,category,key,value,scope,expires_at,version FROM knowledge_records WHERE status='approved' AND (expires_at IS NULL OR expires_at>now()) AND category IN ('identity','contact','department','service','doctor','price','offer','schedule','policy') ORDER BY category,key"
  );
  return c.json({ records: rows.rows });
});

export default app;
