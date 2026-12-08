-- SMH dashboard Data API security.
-- The browser uses Neon Auth JWTs; PostgreSQL GRANTs and RLS enforce team roles.
-- Anonymous access remains denied. Only aggregated operational metrics are exposed.

CREATE OR REPLACE FUNCTION smh.current_team_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, smh, auth
AS $$
  SELECT tm.role
  FROM smh.team_members AS tm
  WHERE tm.auth_user_id = auth.user_id()::uuid
    AND tm.is_active = true
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION smh.current_team_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION smh.current_team_role() TO authenticated;

GRANT USAGE ON SCHEMA smh TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA smh TO authenticated;
GRANT UPDATE (status, updated_at, updated_by)
  ON smh.department_status TO authenticated;
GRANT INSERT (period_label, views, reach, engagements, inquiries, created_by)
  ON smh.marketing_reports TO authenticated;
GRANT UPDATE (period_label, views, reach, engagements, inquiries)
  ON smh.marketing_reports TO authenticated;
GRANT DELETE ON smh.marketing_reports TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA smh TO authenticated;

DROP POLICY IF EXISTS team_members_select_policy ON smh.team_members;
CREATE POLICY team_members_select_policy
  ON smh.team_members FOR SELECT TO authenticated
  USING (
    auth_user_id = auth.user_id()::uuid
    OR smh.current_team_role() = 'admin'
  );

DROP POLICY IF EXISTS department_status_select_policy ON smh.department_status;
CREATE POLICY department_status_select_policy
  ON smh.department_status FOR SELECT TO authenticated
  USING (smh.current_team_role() IS NOT NULL);

DROP POLICY IF EXISTS department_status_update_policy ON smh.department_status;
CREATE POLICY department_status_update_policy
  ON smh.department_status FOR UPDATE TO authenticated
  USING (smh.current_team_role() IN ('admin', 'editor'))
  WITH CHECK (
    smh.current_team_role() IN ('admin', 'editor')
    AND (updated_by IS NULL OR updated_by = auth.user_id()::uuid)
  );

DROP POLICY IF EXISTS marketing_reports_select_policy ON smh.marketing_reports;
CREATE POLICY marketing_reports_select_policy
  ON smh.marketing_reports FOR SELECT TO authenticated
  USING (smh.current_team_role() IS NOT NULL);

DROP POLICY IF EXISTS marketing_reports_insert_policy ON smh.marketing_reports;
CREATE POLICY marketing_reports_insert_policy
  ON smh.marketing_reports FOR INSERT TO authenticated
  WITH CHECK (
    smh.current_team_role() IN ('admin', 'editor')
    AND created_by = auth.user_id()::uuid
  );

DROP POLICY IF EXISTS marketing_reports_update_policy ON smh.marketing_reports;
CREATE POLICY marketing_reports_update_policy
  ON smh.marketing_reports FOR UPDATE TO authenticated
  USING (smh.current_team_role() IN ('admin', 'editor'))
  WITH CHECK (smh.current_team_role() IN ('admin', 'editor'));

DROP POLICY IF EXISTS marketing_reports_delete_policy ON smh.marketing_reports;
CREATE POLICY marketing_reports_delete_policy
  ON smh.marketing_reports FOR DELETE TO authenticated
  USING (smh.current_team_role() = 'admin');

-- No policies or grants are created for the anonymous role.
