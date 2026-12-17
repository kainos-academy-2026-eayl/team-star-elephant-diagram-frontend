# team-star-elephant-diagram-frontend
Team Star Elephant Diagram Frontend

## CI vulnerability scanning

[CI](.github/workflows/ci.yml) runs Trivy filesystem and runtime-image scans on
pull requests and pushes to `main`. It scans the project root and
`team-star-elephant-frontend:<github.sha>`, reporting fixable
HIGH or CRITICAL vulnerabilities (`--severity HIGH,CRITICAL --ignore-unfixed
--exit-code 0`) without failing the pipeline for findings. Both scans run after
a successful container build in a separate `trivy` job with `needs: build`.
The build job exports its exact image as the `container-image` artifact (retained
for one day); Trivy downloads and loads it rather than rebuilding the image.
Scanner and report-upload errors still fail the Trivy job.

SARIF reports upload to **Security > Code scanning** under separate `trivy-fs`
and `trivy-image` categories. The workflow run summary shows the scanned image,
finding counts and expandable findings, styled like the Terraform plan summary.
Each scan preview shows up to 50 findings, with full details in the SARIF files.
Missing reports are explicitly marked unavailable, not reported as clean.
Download both SARIF files from the workflow run's
**Artifacts > trivy-reports** for seven days. Only the Trivy job
receives `security-events: write`; other jobs retain read-only access.
Direct action references in CI are pinned to commit SHAs. The Trivy action is
v0.36.0 with scanner v0.77.0 explicitly selected. This is an approved deviation
from the ticket's v0.28.0: that action references the unavailable
`aquasecurity/setup-trivy@v0.2.1`, and its default scanner release assets are
also unavailable.
GitHub controls token permissions for fork and Dependabot pull requests; SARIF
uploads remain subject to GitHub's code-scanning permissions.

This is a CI check, not a deployment gate: the separate
[publishing workflow](.github/workflows/frontend.yml) is unchanged and does not
wait for these scans. Requiring CI before merging and gating publishing are
separate follow-up work.

To collect acceptance evidence, open a disposable, unmerged pull request with a
known vulnerable locked npm dependency or runtime-image package. Verify both
scan steps execute and exit 0 despite findings, the SARIF artifact is available,
and findings appear in Code scanning. Record the Actions run URL in the ticket,
then close the test PR without merging. This live verification is still pending.
Advisory scanning intentionally differs from the original ticket's requirement
to fail the job on vulnerabilities; that acceptance criterion is not met.

## Run with Docker

Run these commands from this frontend repository with Docker Desktop running.
This is a server-rendered Node.js application, not a static frontend: the image
includes the compiled server, Nunjucks pages, styles, assets and production
dependencies. It runs as a non-root user on container port 3000.

### Build the image

```sh
docker build -t elephant-frontend:1.0.0 .
```

`-t` sets the image name and version; `.` is the build context containing the
[Dockerfile](Dockerfile). The build installs locked dependencies with `npm ci`,
type-checks and bundles the server, removes development dependencies, then copies
only runtime files into the final Node.js 22 Alpine image. Dependency installation
is cached until the package manifests change. `CACHED` means a layer was reused;
`exporting to image` and the tagged image name indicate a successful build.
An error and nonzero exit status mean the build failed; inspect the first failing
step. For more detailed output, rerun with `--progress=plain`. The runtime image
does not include npm or npx; those remain available in the build stage.

The [.dockerignore](.dockerignore) excludes local dependencies, Git history,
environment files and certificates. Configuration and TLS keys are supplied at
runtime, never baked into the image.

### Run the container

Start the backend on host port 3001 first (see below). For local authenticated
browser use, generate certificates with `npm run dev:cert` if they do not already
exist, then run:

```sh
docker run -d --name elephant-frontend \
  --user "$(id -u):$(id -g)" \
  -p 127.0.0.1:3000:3000 \
  -e API_BASE_URL=http://host.docker.internal:3001 \
  -e TLS_CERT_FILE=/app/.certs/localhost.pem \
  -e TLS_KEY_FILE=/app/.certs/localhost-key.pem \
  --mount "type=bind,source=$(pwd)/.certs,target=/app/.certs,readonly" \
  elephant-frontend:1.0.0
```

Open **https://localhost:3002/login** and accept the self-signed certificate
warning for this local development server only. Host port 3002 avoids a running
development server on 3000; `3002:3000` maps the host port to the container port.
The user override matches your macOS/Linux user so the container can read the
owner-only development private key without weakening its file permissions.
The default image user remains `node` for deployments without this bind mount.

`host.docker.internal` reaches the host from Docker Desktop; `localhost` inside
the container refers to the container itself. On native Linux Docker Engine,
add `--add-host=host.docker.internal:host-gateway` and ensure the backend is
reachable on that interface. If the backend is on a shared Docker network,
use its container/service name instead.

For production, use a trusted certificate or a TLS-terminating reverse proxy
with the existing `TRUSTED_PROXY` configuration described below. Behind a TLS
proxy, omit the certificate mount, TLS variables and local user override.
HTTP alone can render public pages but cannot support authenticated sessions
because cookies are always Secure.

### Verify and inspect

```sh
docker ps --filter name=elephant-frontend
docker logs elephant-frontend
curl --fail --insecure https://localhost:3002/login
curl --fail --insecure https://localhost:3002/products
docker exec elephant-frontend node --input-type=module -e \
  'const response = await fetch(`${process.env.API_BASE_URL}/products`); console.log("Backend /products:", response.status); if (!response.ok) process.exit(1);'
```

Use `--insecure` only for this local self-signed certificate. The first requests
verify frontend rendering; the final command verifies the backend API from
inside the container. Check that the catalogue renders backend products, not
an unavailable message, and that browser styles/images load. The frontend calls
the API server-side; API endpoints themselves live in the backend.
`docker logs -f elephant-frontend` streams logs (Ctrl+C stops following, not
the container). A certificate permission error means the mounted key is not
readable by the selected user. A backend connection failure means the backend
is stopped or `API_BASE_URL` is unreachable.

Stop and remove this container when finished:

```sh
docker stop elephant-frontend
docker rm elephant-frontend
```

## Order management

See [Order management](ORDER_MANAGEMENT.md) for routes, existing-status workflow,
data limitations and the file-by-file pattern review. No database changes or
real email delivery are included.

## Run with the backend

Use Node.js 22 and run `npm ci` in each repository. In the sibling backend repo,
start PostgreSQL with `docker compose up -d`, apply migrations with
`npm run db:deploy`, and run `npm run dev` with `PORT=3001` in its `.env`.

In this repository, set the following in your local `.env`:

```ini
PORT=3000
API_BASE_URL=http://localhost:3001
```

Authenticated browser sessions require HTTPS because cookies are always Secure.
For local development, run `npm run dev:cert` once (requires OpenSSL), then add:

```ini
TLS_CERT_FILE=.certs/localhost.pem
TLS_KEY_FILE=.certs/localhost-key.pem
```

Restart `npm run dev` and open **https://localhost:3000/login**, not HTTP.
The generated certificate is self-signed: accept the certificate warning only
for this localhost development server, or use certificates from a trusted local
development CA instead. The generator does not modify the system trust store.
Certificates and private keys live in git-ignored `.certs/`; keep the private
key private and never deploy this development certificate to production.

Both TLS variables must be configured together; invalid or missing files fail
startup explicitly. With neither variable configured the server uses HTTP for
deployments behind a TLS proxy, which must preserve the public Host header.
Login/logout origin checks expect HTTPS on that host and do not trust
client-supplied forwarded headers. Cookie flags remain unchanged in every mode.
Registration redirects to login; successful login redirects to `/products`.
Forms display API validation errors without redisplaying passwords.
The login page links to `/forgot-password` beneath the sign-up prompt.
Password reset uses backend `POST /forgot-password` (`email`) and
`POST /reset-password` (`token`, `password`). A successful reset returns to login.
For local development, enable `PASSWORD_RESET_DELIVERY=console` and set
`FRONTEND_BASE_URL=https://localhost:3000` in the backend `.env`, then apply its
latest migration. Request a reset and open the link printed in the backend
console. Tokens expire after 15 minutes and can only be used once. Email delivery
and profile-page password changes are not implemented yet.
Only the newest requested link works. A successful reset updates the stored
password and revokes the customer's existing refresh sessions; access tokens
already issued can remain valid until their 15-minute expiry. Console delivery
is rejected in production, and requests fail explicitly if delivery is disabled.
The catalogue loads stored products from the backend, with search and category
filtering. An empty database displays an empty catalogue. Product prices are
returned by the backend in pounds (e.g. `349.99`) and formatted as GBP without
conversion, and `imageURL` supports HTTP(S) images. Catalogue cards show a
shortened description; the full text is on the product page.
Select a product to open `/products/:productId`, which renders the expanded
product page using `GET /products/:productId` on the backend, including stock
from `inventory.quantity`. Product IDs must be positive safe integers. Invalid
IDs return 400, missing products return 404, and backend failures display an
unavailable message with status 503.

The product page's Add to basket form posts `productId` and `quantity` (1–99,
capped by stock) to the frontend's `POST /basket`, which forwards them as JSON to
the backend's `POST /basket`, relays the `basketId` cookie, and redirects to
`/basket`. Errors return to the product page with a message.

API calls run on the frontend server, not in the browser, so CORS is not needed.
Backend requests time out after five seconds and show an unavailable message.
Every response, including static files and errors, includes a `Permissions-Policy`
that disables camera, microphone, geolocation, Payment Request API, and USB
access. The frontend does not use these browser capabilities; payment is
submitted through a regular HTML form. Other browser features keep their
standard browser defaults.

### Caching policy (`Cache-Control`)

Responses apply explicit `Cache-Control` headers by resource type (see
`src/middleware/cacheControl.ts`):

- **All server-rendered HTML, API/health, and error responses** (`/`, `/products`,
  `/products/:productId`, `/login`, `/admin/login`, `/register`, `/logout`,
  `/forgot-password`, `/reset-password`, `/profile`, `/basket`, `/checkout`,
  `/payment_gateway`, `/admin/*`, `/admin/inventory/*`, `/health`, and
  unmatched `404` responses): `Cache-Control: no-store, no-cache, must-revalidate`.
  Storefront pages also use `no-store` because global CSRF middleware issues a
  per-user `__Host-csrfToken` cookie (and `/products/:productId` embeds `_csrf`
  in the add-to-basket form).
- **Static assets** (unhashed filenames, served before CSRF middleware): CSS and
  JS use `Cache-Control: public, max-age=3600` (`1h`); images use
  `Cache-Control: public, max-age=86400` (`1d`).

In OWASP ZAP baseline scans, this resolves ZAP 10015 (`Re-examine Cache-control
Directives`) across all HTML pages; informational ZAP 10049 categorisations
remain expected (`Non-Storable` on HTML/dynamic routes and 404s; `Storable and
Cacheable` on static assets).

Customer login is at `/login`, staff login at `/admin/login`. The frontend
stores access and refresh credentials in Secure, HttpOnly, SameSite=Strict
cookies, preserves refresh expiry, and sends access tokens to the backend in
the Authorization header. Protected pages restore expired access credentials
through backend `POST /auth/refresh`, with one retry. A reload/browser restart
can restore the session until its absolute seven-day expiry. Stable backend
secrets and the refresh-session database migration are required.
Checkout and payment use these same cookie-based sessions. If access expires,
the refreshed credentials are reused for subsequent API calls in that page
request, including saving a shipping address before placing the order.
`POST /logout` revokes the refresh session and expires both cookies.
Access tokens already issued may remain valid for their remaining 15 minutes.
Customer and staff login share cookie names, so they replace one another.
Basket persistence and staff dashboard metrics still require backend functionality;
the profile shows identity and links to the authenticated order history page.

Admin user management (`/admin/users`, `/admin/users/:id`) forwards the staff
`Authorization`/`Cookie` headers to backend `GET /admin/users?search=&page=`
(`{ users, pagination? }`), `GET /admin/users/:id`
(`{ user, recentOrders, basket }`), and `POST /admin/users/:id/suspend` or
`/reactivate`. Admin and SuperAdmin can also permanently delete customers from
either user-management page after expanding "Delete permanently" and checking
the confirmation box. The frontend posts to backend
`POST /admin/users/:id/delete`; the backend atomically deletes the customer,
orders and order items, payment details, basket/items and customer refresh
sessions. This cannot be undone. Other staff roles cannot delete customers.
See `src/models/adminUser.ts` for the user response shapes.
Unimplemented staff-account and permission-management controls are not shown.
Staff login uses an email address, not a separate username; incorrect credentials
keep the staff login form visible with HTTP 401 and an accessible
"Invalid email or password" error, without redisplaying the password.
When deployed behind a TLS-terminating reverse proxy, set `TRUSTED_PROXY` to
the proxy's IP address or CIDR (comma-separated for multiple proxies) so HTTPS
origin checks use the forwarded protocol, or set `PUBLIC_ORIGIN` (for example,
`https://shop.example`) to fix the expected public origin explicitly. Only trust
the actual proxy addresses and prevent untrusted clients from connecting
directly to the frontend.

FinanceManager staff use the same `/admin` page with a read-only finance
dashboard: all-time revenue, total orders and pending orders. Revenue excludes
cancelled orders and does not represent confirmed payments. Its menu provides
dashboard navigation and logout, but no operational quick actions or
customer/inventory panels. Other roles retain
their existing dashboard. Direct resource URLs still use the backend permission
matrix; the finance-only dashboard does not expose operational navigation.

Staff sections are accessed through the top navigation and its matching menu,
not dashboard quick-action buttons. Users, Baskets and Inventory links only
appear when granted by the backend's role-scoped sections; the admin navigation
never includes Orders. Users and Baskets open their existing pages. The frontend
has no admin orders pages, so `/admin/orders` (including detail and mutation
URLs) returns the standard 404. Inventory (`/admin/inventory`) opens the integrated inventory section.
Finance navigation remains dashboard-only.

### Admin inventory (KAN-71)

Inventory reuses KAN-97's backend-derived access context/session service and
KAN-104's admin navigation, icons, cards, tables, buttons, dialogs,
alerts and access-denied page. Inventory permissions come from the dashboard's
`inventoryPermissions`; missing permissions fail closed. No frontend role matrix
is introduced. The backend must include the KAN-71 API changes and database
migration; do not point the running app at an empty test database to preview
existing customer/product data.

The dashboard adds a clickable Inventory Management card with Total Products,
Low Stock Products and Out Of Stock Products. The inventory page supports
server-side name/SKU search, status filtering, sorting and pagination. Staff with
the corresponding backend permissions can create products, edit metadata/stock/
threshold/image, adjust stock with a reason, and delete after a cancel-first
confirmation dialog. Product details display paginated staff adjustment history
with UTC dates, actor, reason, adjustment, previous stock and new stock.

Admin pages ship no client-side JavaScript. Sort options are server-rendered
links, and admin POST forms carry a one-time `_submission` token: a repeated
POST with the same token (e.g. a double-click) waits for the first request and
replays its response instead of repeating the action.

Create includes a supplier selector because the existing stock model requires
supplier-backed inventory. Images accept HTTP(S) URLs and existing `/images/`
paths, not uploads. SKU cannot be edited. Reserved stock cannot be removed;
products referenced by orders, baskets or reservations cannot be deleted.
Validation errors retain entered values; backend conflicts and outages are
displayed explicitly. Writes require the existing same-origin check.

All API calls use the existing server-side HTTP/session utilities and
`/api/admin/inventory` endpoints. Create uses POST, edit PUT, stock/threshold
changes PATCH and deletion DELETE. Form routes are `/admin/inventory/new`,
`/admin/inventory/:id/edit` and `/admin/inventory/:id`; history is on the details page.

Integration notes: KAN-97 and KAN-104 were merged into this feature branch before
implementation. Their admin controller/service, session service and test
conflicts were resolved retaining the shared access context, refreshed-request
credentials and KAN-104 UI. The backend must retain KAN-104's `lowStock` response
alongside KAN-71's new inventory summary/permissions. The existing supplier-line
low-stock panel is separate from product-level status counts. Finance's
finance-only dashboard remains unchanged; permission-granted direct inventory
URLs are read-only for that role. There are no admin order routes.

Dashboard summary cards include a green role badge under "Your access"; its
glow is disabled for reduced-motion preferences. Staff whose backend-granted
sections include Inventory also see "Low in stock", showing up to five stock
lines at or below their individual reorder levels (including zero stock).
The list includes suppliers because a product can have multiple stock lines.
Roles without inventory access do not see this panel. Missing inventory data
is shown as unavailable, rather than as an empty list.

Admin basket viewing (`/admin/baskets`, `/admin/baskets/:id`) uses the same
staff session handling as user management (access-token cookie, automatic
refresh, admin-login redirects with `returnTo`, customers sent to `/products`)
and calls backend `GET /admin/baskets?search=` (`{ baskets }`) and
`GET /admin/baskets/:id` (`{ basket }`). The `q` search term (max 100
characters) is passed to the backend, which matches basket ID, customer name or
email. See `src/models/adminBasket.ts` for the response shapes.

## End-to-end tests

The sibling test harness repository runs Playwright tests against this frontend
and the backend. Its suite logs in many times, which would trip the per-IP limits
on login, registration and basket changes, so for local test runs start the
server with `RATE_LIMIT_MAX=1000` (or set it in `.env`). It replaces every per-IP
limit and is ignored when `NODE_ENV=production`.

## Continuous integration

Use Node.js 22 (see [.nvmrc](.nvmrc)). To run the same checks as CI:

```sh
npm ci
npm run build
npm run lint
npm run format
npm test
```

[The CI workflow](.github/workflows/ci.yml) runs on pull requests (including
new commits and reopened PRs) and pushes to `main` or `master`, including merges.
It builds the TypeScript application, checks lint and formatting with Biome,
and runs the Vitest tests. A failed command fails the job.

Template filenames must match the casing used by `res.render()` exactly.
The Linux CI runner uses a case-sensitive filesystem; the page tests check
the filenames explicitly so casing mistakes are also caught on macOS.

### Test organization

Keep tests in focused files for the unit or feature under test. The
[app tests](src/tests/app.test.ts) cover application-level behavior only;
do not add authentication, admin, basket, or product cases there.
Controller, route, service, and model tests live in their respective
directories under [src/tests](src/tests). The former `src/products.test.ts`
suite is now [productController.test.ts](src/tests/controllers/productController.test.ts).
[Login redesign tests](src/login.test.ts) and
[expanded product tests](src/productExpanded.test.ts) remain separate suites.
Unit tests should exercise the target directly with mocked dependencies;
existing HTTP-level regression tests also remain in their feature suites.

### Required GitHub configuration

A workflow alone does not block merging. A repository administrator must:

1. Push this workflow and let it run so GitHub can discover its status check.
2. Open **Settings > Branches > Add branch protection rule** for `main`.
   Repeat for `master` if that branch is used.
3. Enable **Require a pull request before merging**.
4. Enable **Require status checks to pass before merging** and select
   **Build, lint and test** from this workflow.
5. Enable **Require branches to be up to date before merging**.
6. Enable **Do not allow bypassing the above settings**, then save the rule.

With this rule enabled, a failed build, lint or test check prevents merging.
Verify it using a PR with an intentionally failing test; merging should be
blocked until the test is fixed and CI passes.

The backend needs its own workflow and required status check in its repository;
this frontend workflow does not protect backend pull requests.
