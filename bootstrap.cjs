const { Pool } = require('pg');
const { migrate } = require('./dist/src/migrate.js');
async function main() {
  const admin = new Pool({ connectionString: process.env.ADMIN_URL });
  const migration = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const roles = [['br_migrate',process.env.MIGRATE_PASSWORD],['br_runtime',process.env.RUNTIME_PASSWORD]];
    if (process.env.MONITOR_PASSWORD) roles.push(['br_monitor', process.env.MONITOR_PASSWORD]);
    for (const [role,password] of roles) {
      if (!/^[a-f0-9]{64}$/.test(password)) throw Error('bad generated password for '+role);
      const result = await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role]);
      if (!result.rowCount) await admin.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+password+"'");
    }
    await admin.query('GRANT CREATE ON DATABASE bharathreports TO br_migrate');
    await migrate(process.env.DATABASE_URL);
    await migration.query('GRANT USAGE ON SCHEMA br TO br_runtime');
    await migration.query('GRANT SELECT, INSERT, UPDATE, DELETE ON br.invitations, br.users, br.otp_challenges, br.sessions, br.persons, br.reports, br.results, br.consents, br.rate_buckets, br.family_links, br.ocr_monthly_usage, br.email_challenges TO br_runtime');
    await migration.query('GRANT SELECT ON br.schema_migrations, br.subscriptions TO br_runtime');
    await migration.query('GRANT SELECT, INSERT, UPDATE ON br.product_feedback TO br_runtime');
    await migration.query('GRANT SELECT, INSERT, UPDATE ON br.admin_settings TO br_runtime');
    await migration.query('GRANT SELECT, INSERT ON br.audit_events TO br_runtime');
    await migration.query('GRANT SELECT, INSERT, UPDATE, DELETE ON br.admin_users, br.admin_sessions, br.admin_login_challenges TO br_runtime');
    await migration.query('GRANT SELECT, INSERT ON br.admin_audit_log, br.security_events, br.app_events TO br_runtime');
    await migration.query('GRANT SELECT ON br.ops_uptime_monitors, br.ops_uptime_hourly, br.ops_host_snapshot, br.ops_host_history, br.ops_containers, br.ops_container_events, br.ops_backup_runs, br.ops_alert_state, br.ops_notifications, br.ops_ssl_status TO br_runtime');
    if (process.env.MONITOR_PASSWORD) {
      await admin.query('GRANT CONNECT ON DATABASE bharathreports TO br_monitor');
      await migration.query('GRANT USAGE ON SCHEMA br TO br_monitor');
      // Column-limited access for the monitoring worker: no feedback text, no clinical tables.
      await migration.query('GRANT SELECT (id,page,category,created_at,status) ON br.product_feedback TO br_monitor');
      await migration.query('GRANT SELECT (triage_status,triage_category,severity,processed_at,agent_authorized,agent_job_queued_at,github_issue_number) ON br.product_feedback TO br_monitor');
      await migration.query('GRANT SELECT (key,value), UPDATE (value,updated_at) ON br.admin_settings TO br_monitor');
      await migration.query('GRANT SELECT (kind,severity,created_at) ON br.security_events TO br_monitor');
      await migration.query('GRANT SELECT (id,created_at) ON br.users TO br_monitor');
      await migration.query('GRANT SELECT (id,created_at) ON br.reports TO br_monitor');
      await migration.query('GRANT SELECT, INSERT, UPDATE, DELETE ON br.ops_uptime_monitors, br.ops_uptime_hourly, br.ops_host_snapshot, br.ops_host_history, br.ops_containers, br.ops_container_events, br.ops_alert_state, br.ops_notifications, br.ops_ssl_status TO br_monitor');
      await migration.query('GRANT SELECT ON br.ops_backup_runs TO br_monitor');
    }
    console.log('Migrations and runtime grants complete');
  } finally { await migration.end(); await admin.end(); }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
