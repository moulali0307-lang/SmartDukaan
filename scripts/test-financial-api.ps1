param(
    [string]$BaseUrl = "http://localhost:4000"
)

$ErrorActionPreference = "Stop"

Write-Host "SMART DUKAAN API SMOKE TEST" -ForegroundColor Cyan

try {
    $health = Invoke-RestMethod "$BaseUrl/api/health"
    $health | ConvertTo-Json
} catch {
    Write-Host "START BACKEND SERVER FIRST" -ForegroundColor Red
    return
}

$slug = Read-Host "Store slug"
$email = Read-Host "Registered email"
$secure = Read-Host "Password" -AsSecureString

$credential = New-Object System.Management.Automation.PSCredential($email, $secure)

$body = @{
    storeSlug = $slug
    email = $email
    password = $credential.GetNetworkCredential().Password
} | ConvertTo-Json

try {
    $login = Invoke-RestMethod `
        -Uri "$BaseUrl/api/auth/login" `
        -Method POST `
        -ContentType "application/json" `
        -Body $body
} catch {
    Write-Host "LOGIN FAILED" -ForegroundColor Red
    return
} finally {
    Remove-Variable body, credential, secure -ErrorAction SilentlyContinue
}

$token = $login.data.accessToken

if (-not $token) {
    Write-Host "ACCESS TOKEN NOT RECEIVED" -ForegroundColor Red
    return
}

$headers = @{
    Authorization = "Bearer $token"
}

$endpoints = @(
    "/api/auth/me",
    "/api/dashboard/overview",
    "/api/expenses",
    "/api/expenses/summary",
    "/api/reports/inventory",
    "/api/reports/sales",
    "/api/reports/payments",
    "/api/reports/gst",
    "/api/reports/profit-loss",
    "/api/reports/monthly-trends",
    "/api/reports/outstanding",
    "/api/cash-register/today",
    "/api/cash-register/history",
    "/api/cash-register/balance"
)

$passed = 0
$failed = 0

foreach ($endpoint in $endpoints) {
    try {
        $result = Invoke-RestMethod `
            -Uri "$BaseUrl$endpoint" `
            -Headers $headers `
            -Method GET `
            -TimeoutSec 30

        if ($result.success -eq $true) {
            Write-Host "PASS $endpoint" -ForegroundColor Green
            $passed++
        } else {
            Write-Host "REVIEW $endpoint" -ForegroundColor Yellow
            $failed++
        }

    } catch {
        $status = "UNKNOWN"

        if ($_.Exception.Response) {
            $status = [int]$_.Exception.Response.StatusCode
        }

        Write-Host "FAIL $endpoint HTTP $status" -ForegroundColor Red
        $failed++
    }
}

Remove-Variable token, headers, login -ErrorAction SilentlyContinue

Write-Host "`n===== FINAL API RESULTS =====" -ForegroundColor Cyan
Write-Host "PASSED: $passed" -ForegroundColor Green
Write-Host "FAILED OR NEEDS REVIEW: $failed" -ForegroundColor Yellow

if ($failed -eq 0) {
    Write-Host "ALL API SMOKE TESTS PASSED" -ForegroundColor Green
}