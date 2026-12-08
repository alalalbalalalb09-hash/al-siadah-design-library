CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS hospital_staff (
  user_id text PRIMARY KEY,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','editor','viewer')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text
);

CREATE TABLE IF NOT EXISTS knowledge_records (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  category text NOT NULL CHECK (category IN ('identity','contact','department','service','doctor','price','offer','schedule','policy')),
  key text NOT NULL,
  value jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval','approved','rejected','suspended')),
  scope text NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL REFERENCES hospital_staff(user_id),
  reviewed_at timestamptz,
  reviewed_by text REFERENCES hospital_staff(user_id),
  approved_by text REFERENCES hospital_staff(user_id),
  decision_note text,
  expires_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (category NOT IN ('doctor','service','price','offer','schedule') OR expires_at IS NOT NULL),
  CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS knowledge_records_status_created_idx ON knowledge_records(status, created_at DESC);
CREATE INDEX IF NOT EXISTS knowledge_records_expiry_idx ON knowledge_records(expires_at) WHERE status='approved';

CREATE TABLE IF NOT EXISTS knowledge_audit (
  audit_id bigserial PRIMARY KEY,
  record_id text NOT NULL REFERENCES knowledge_records(id),
  actor_user_id text NOT NULL REFERENCES hospital_staff(user_id),
  action text NOT NULL CHECK (action IN ('created','approved','rejected','suspended')),
  note text,
  record_version integer NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_audit_record_idx ON knowledge_audit(record_id, occurred_at DESC);

-- Access is enforced by the API after JWT verification; do not expose these tables through a browser Data API.
