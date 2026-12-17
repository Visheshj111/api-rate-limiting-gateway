# API Rate Limiting Gateway

An API gateway that gives each client and route a request budget. The dashboard shows which requests passed, which hit a limit, and how much traffic each route handled.

## Features

- Configure per-client and per-route limits with Token Bucket or Sliding Window.
- Enforce shared limits across API instances and return HTTP 429 with a `Retry-After` header when a budget runs out.
- Forward admitted requests to configured upstream services and record the outcome.
- Inspect live traffic, request history, and background jobs from the React dashboard.
- Compare both algorithms against the same request pattern in the Algorithm Lab.

## Stack

React provides the dashboard. Express and Node.js handle gateway requests and management APIs. MongoDB stores accounts, policies, and request history. Redis shares rate-limit state across instances and backs the background queue.

## Architecture

The React workspace uses Next.js for navigation and a same-origin API proxy. Express routes validate requests and delegate to services. MongoDB repositories handle persistence. Redis executes both rate-limit policies atomically and backs the BullMQ worker.

### Request flow

1. Express checks the API key and finds the configured upstream route.
2. Redis evaluates the client-wide and per-route budgets together. The request goes through only when both policies allow it. A blocked request consumes neither budget.
3. MongoDB records the decision. For admitted gateway traffic, the audit record also tracks the upstream status and elapsed time. The Activity page shows that history.

## Start locally

Use Node.js 22 and Docker Desktop with Linux containers. Run the following from the repository root. The generator creates `.env` on a fresh clone. If you already have `.env`, including a copy of the blank template, set `JWT_SECRET`, `API_KEY_SECRET`, and `APP_PROXY_SECRET` to three distinct random values of at least 32 characters each before starting Compose.

```powershell
if (-not (Test-Path .env)) {
  node -e "const fs = require('node:fs'); const { randomBytes } = require('node:crypto'); const names = ['JWT_SECRET', 'API_KEY_SECRET', 'APP_PROXY_SECRET']; fs.writeFileSync('.env', names.map(name => name + '=' + randomBytes(32).toString('hex')).join(String.fromCharCode(10)) + String.fromCharCode(10), { flag: 'wx' });"
}
docker compose up -d --build --wait
```

Open [localhost:3100](http://localhost:3100) and register an admin account. The API is available at [localhost:4100](http://localhost:4100/health). Registration checks passwords against Have I Been Pwned using a hash prefix and requires outbound HTTPS.

## Demo the gateway

1. In **Clients**, create a client with a budget of 10 requests per 60 seconds. Copy its API key.
2. In **Gateway**, create a route named Orders with slug `orders`. Set its upstream to `http://demo-upstream:5000/v1` and its Sliding Window budget to 2 requests per 60 seconds.
3. Send the following request three times against a fresh route budget.

```powershell
curl.exe -i http://localhost:4100/gateway/orders/items -H "x-api-key: YOUR_CLIENT_KEY"
```

The first two calls return HTTP 200. The third returns `429` and includes `Retry-After`. Open **Activity** to see the three decisions and **Gateway** to see the route totals.

![Gateway dashboard after two admitted requests and one rate-limited request](docs/gateway.png)

## Verification

The local verification passed the production build, 17 unit tests, 10 integration tests, and the Chromium workflow against Docker Compose. The browser test covers account isolation, the gateway demo, and desktop and mobile layouts.

From `server`, run `npm ci`, `npm run build`, and `npm test`. With the local Compose stack running, use dedicated test connections for the integration suite:

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27018/?replicaSet=rs0&directConnection=true'
$env:TEST_REDIS_URL = 'redis://127.0.0.1:6380'
npm run test:integration
```

The tests use disposable database names and isolated Redis keys. The concurrency test checks every pairing of client and route algorithms across two API processes. For the browser suite, install the web dependencies and Chromium, then run the following from `web`:

```powershell
npm ci
npx playwright install chromium
$env:TEST_WEB_URL = 'http://localhost:3100'
$env:TEST_API_URL = 'http://127.0.0.1:4100'
$env:TEST_GATEWAY_UI = '1'
$env:TEST_GATEWAY_UPSTREAM = 'http://demo-upstream:5000/v1'
npm run test:browser
```

## Code0 development activities

Code0 inspected this repository in read-only mode. Changes and verification were performed separately.

| Activity | How Code0 helped | Verification and outcome |
| --- | --- | --- |
| Shared rate-limit walkthrough | Traced a request through Express, the atomic Redis decision, and MongoDB audit logging. | The two-process integration test sent 30 concurrent requests for each of the four client and route algorithm pairings. Each burst admitted 2 and blocked 28. The follow-up requests confirmed that a route rejection leaves the client budget available. |
| Debugging a stale route edit | Identified that a rename could resend an older limit and overwrite a newer policy. | The Chromium regression reproduced the stale PATCH on the previous build. It passed after the form was changed to send only edited fields. A rename preserved the newer limit and revision, and the exhausted budget still returned HTTP 429. |
| Designing an account-isolation test | Proposed giving both accounts traffic before deleting one so the test can catch accidental cleanup of the surviving account. | The MongoDB and Redis test confirmed that the deleted account lost access and its records were removed. The surviving account kept its existing client, log, job, and access. |
| Checking setup instructions | Found that copying the blank environment template before running the generator causes the generator to skip the file. | The production configuration loader rejected blank secrets and accepted three generated secrets. The README now explains how to fill an existing environment file. |

## Known limitations

The Compose stack uses a single-node MongoDB replica set for local development. The gateway forwards standard HTTP requests to operator-approved upstreams and buffers bodies within size limits. Streaming and WebSockets are outside the demo.
