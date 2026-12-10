# Threat Model

| ID | STRIDE Category | Element | Threat | Risk | Mitigation |
|----|----------------|---------|---------|------|------------|
| S1 | Spoofing | Login Flow | Credential stuffing using leaked or compromised passwords. | High | - Enforce Multi-Factor Authentication (MFA).<br>- Implement rate limiting on authentication endpoints.<br>- Block known breached passwords during password creation and reset flows. |
| T1 | Tampering | Requests Between Frontend and Backend | Interception and modification of requests between the frontend and backend.<br><br>SQL injection attacks or submission of malformed payloads. | High | - Restrict backend API access to services running within the application environment only.<br>- Validate all incoming requests against a defined schema.<br>- Use parameterised Prisma queries exclusively.<br>- Run Trivy dependency and runtime-image CI checks in both repositories to detect fixable HIGH/CRITICAL CVEs that could enable tampering; see scope below. |
| T2 | Tampering | User Interactions with Frontend | Cross-Site Scripting (XSS).<br><br>Clickjacking attacks. | High | - Apply a strict Content Security Policy (CSP) through HTTP response headers.<br>- Implement clickjacking protections such as `X-Frame-Options` or CSP `frame-ancestors`.<br>- Run Trivy dependency and runtime-image CI checks in both repositories to detect fixable HIGH/CRITICAL CVEs that could enable XSS; these checks do not replace browser protections. |
| R1 | Repudiation | Analytics Workbook | Logs relating to system changes are deleted, modified, or missing, preventing traceability. | Medium | - Enforce Role-Based Access Control (RBAC).<br>- Maintain immutable audit trails and activity logs. |
| I1 | Information Disclosure | PostgreSQL Database | Password hashes exposed.<br><br>Personally Identifiable Information (PII) exposed. | High | - Apply the principle of least privilege to database access.<br>- Use Azure Managed Identities instead of stored credentials.<br>- Run Trivy dependency and runtime-image CI checks in both repositories to detect fixable HIGH/CRITICAL CVEs that could expose application data; the separate PostgreSQL image is not scanned by this control. |
| I2 | Information Disclosure | Azure Key Vault | Environment secrets or application credentials exposed. | High | - Apply the principle of least privilege for Key Vault access.<br>- Use Azure Managed Identities instead of stored credentials.<br>- Redact secrets from application logs. |
| D1 | Denial of Service | Frontend Requests to Backend | Excessive requests overwhelm endpoints, resulting in service degradation or outage. | Medium | - Enforce request rate limiting.<br>- Enable Azure DDoS Protection. |
| E1 | Elevation of Privilege | Frontend Requests to Backend | A customer gains access to `/admin` endpoints or administrative functionality. | High | - Use JWTs to validate and authenticate sessions.<br>- Enforce Role-Based Access Control (RBAC) on protected endpoints.<br>- Run Trivy dependency and runtime-image CI checks in both repositories to detect fixable HIGH/CRITICAL CVEs that could enable privilege escalation; these checks do not replace authorization checks. |
| E2 | Elevation of Privilege | Frontend Requests to Backend | Insecure Direct Object Reference (IDOR) through manipulation of URL parameters or resource identifiers. | Medium | - Enforce RBAC on every request.<br>- Perform resource ownership checks before granting access to data or actions. |

## Trivy control scope and evidence

Both repositories' `.github/workflows/ci.yml` use Trivy action v0.36.0 (pinned
to its commit SHA) with scanner v0.77.0 for project-root filesystem and built
runtime-image scans on pull requests and pushes to `main`. The action version
is an approved deviation from v0.28.0 because its setup dependency is unavailable.
The backend also retains its existing
`master` push trigger. The policy is `--severity HIGH,CRITICAL --ignore-unfixed
--exit-code 0`; findings upload as SARIF to GitHub Security > Code scanning.
Both SARIF files are also downloadable from the workflow run's `trivy-reports`
artifact for seven days. Findings are advisory and do not fail the pipeline;
scanner and report-upload errors still fail the job.

This control supplements T1, T2, I1 and E1 for known vulnerable dependencies and
runtime OS packages only. It does not prove application logic is secure.
Publishing workflows are unchanged and are not gated by these CI checks.
This intentionally differs from the original ticket's blocking requirement.
The original deliberately vulnerable PR failure criterion is not met in advisory
mode. Live verification of non-blocking findings, downloadable reports and
Security-tab uploads is pending; record the verified Actions run URL in the ticket.