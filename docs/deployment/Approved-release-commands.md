# Production command sheet — HOLD

Prepared only. No command below authorizes a deployment. Do not use checkpoint 8d651f1 for launch. Use a clean approved release checkout, the reviewed production rewrite, approved target settings, an encrypted recovery point and explicit release authorization. Never use the developer's main database or local .env files. Run each block separately and stop on failure.

## Preflight in PowerShell 7

Supply APPROVED_RELEASE_SHA through the release system. Run the relevant offline config check in each corresponding environment with secrets already injected. No command prints secret values.

~~~powershell
if ($env:APPROVED_RELEASE_SHA -notmatch '^[0-9a-f]{40}$' -or (git rev-parse HEAD) -ne $env:APPROVED_RELEASE_SHA -or (git status --porcelain)) { throw 'Unapproved or dirty checkout' }
node apps/api/scripts/check-release-config.mjs api
node apps/api/scripts/check-release-config.mjs web
node apps/api/scripts/check-release-config.mjs mobile
~~~

Require passing checks, trusted production URLs, signed mobile acceptance, approved payment verification and a documented rollback owner. Confirm the actual target identity in the authorized release environment. Do not run migrations here.

## Render API

Set the Render root to `apps/api`. Use Node with development dependencies available during build. Set these commands in the approved Render service.

- Build — `npm ci --include=dev && npx --no-install prisma generate && npm run build`
- Pre-deploy only after separate database approval — `npx --no-install prisma migrate deploy`
- Start — `npm start`
- Health path — `/api/health`

For a Git-backed service, ensure the approved SHA is reachable on the approved release branch. Use the secret deploy hook from the release environment. Wait for that specific deployment to succeed in Render before checking health.

~~~powershell
if (!$env:RENDER_DEPLOY_HOOK -or !$env:APPROVED_RELEASE_SHA) { throw 'Missing release inputs' }
$hook = [uri]$env:RENDER_DEPLOY_HOOK
if ($hook.Scheme -ne 'https' -or $hook.Host -ne 'api.render.com' -or !$hook.Query) { throw 'Check Render hook' }
try {
  Invoke-RestMethod -Method Post -Uri ($env:RENDER_DEPLOY_HOOK + '&ref=' + $env:APPROVED_RELEASE_SHA) -MaximumRedirection 0 -ErrorAction Stop | Out-Null
} catch { throw 'Check Render deployment status before any retry' }
~~~

~~~powershell
$health = Invoke-RestMethod -Uri ($env:VITE_API_URL.TrimEnd('/') + '/api/health') -MaximumRedirection 0
if ($health.status -ne 'healthy' -or $health.database -ne 'connected') { throw 'Stop rollout' }
~~~

## Web and mobile

Use authenticated, approved CLI installations. For the web command, link the Vercel project to apps/web as its deployment directory and confirm the project/team before publishing. The mobile command builds signed artifacts only. Store submission is separate.

~~~powershell
Push-Location apps/web
try { vercel deploy --prod; if ($LASTEXITCODE) { throw 'Web deployment failed' } } finally { Pop-Location }
~~~

~~~powershell
Push-Location apps/mobile
try { eas build --platform all --profile production --non-interactive; if ($LASTEXITCODE) { throw 'Mobile build failed' } } finally { Pop-Location }
~~~

Verify the published release SHA, approved HTTPS origins, login, read-only invoice lookup and error rates. On failure pause writes and restore the previously approved application artifacts. Never automatically retry payments or reverse database migrations.

References: [Render hooks](https://render.com/docs/deploy-hooks), [Vercel deploy](https://vercel.com/docs/cli/deploy), [Expo builds](https://docs.expo.dev/build/setup/).
