# Mana Business Cloud Deployment

Status: Development staging preparation.

## Infrastructure

- Frontend: Vercel
- Backend: Render
- Database: Managed PostgreSQL
- Mobile: Expo / EAS

## Deployment restrictions

- Never upload local .env files.
- Never use development database credentials.
- Generate independent production secrets.
- Keep mock payments disabled.
- Keep offline cash synchronization disabled.
- Keep public registration disabled until verified.
- Restrict CORS to trusted frontend origins.
- Review Prisma migrations before applying them.
- Configure durable product image storage.
- Verify backup and recovery.
- Pin mobile WebView to the trusted HTTPS origin.
- Review unresolved dependency vulnerabilities.
- No public production release until approved.
See the [verified staging recovery rehearsal](Staging-recovery-rehearsal.md) for the isolated PostgreSQL 18.6 restore and its limits.

See the [migration rehearsal and staging runbook](Migration-rehearsal.md) for the isolated clone, validation results and checkpoint inventory.

See [private Railway staging preparation](Railway-private-staging.md) for the API/database service settings and secret requirements. It is a runbook only: Railway access, service settings and auto-deploy state were not inspected, and no staging deployment was made. Keep the checkpoint push held until any Railway branch auto-deploy is confirmed disabled.

See the [V1.0 final readiness audit](V1-FINAL-READINESS-AUDIT.md) for module statuses, exact external blockers, and the NO-GO launch recommendation.
