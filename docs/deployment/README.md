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