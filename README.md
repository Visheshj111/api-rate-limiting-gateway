# API Rate Limiting Gateway

APIs can be overwhelmed when one client sends too many requests. I built this gateway to protect a service from that kind of traffic while still letting other clients through. Each client gets an overall request limit, and individual routes can have limits of their own. The gateway forwards requests that pass both limits. If a limit is reached, it returns HTTP 429 with a `Retry-After` header that tells the client how long to wait. The dashboard shows what got through and what was blocked.

## Features

1. Request limits for each client and route, using Token Bucket or Sliding Window
2. Limits shared across API instances
3. Request forwarding to configured services
4. Live traffic, request history and background job views
5. Algorithm Lab to compare both algorithms on the same traffic

## Technologies used

MongoDB, Express, React (Next.js), Node.js, TypeScript, Tailwind CSS, Redis, BullMQ, Docker, Playwright

## How it works

I included two algorithms because they handle bursts differently. Token Bucket refills over time, so a client with a full bucket can send a burst and earn capacity back gradually. Sliding Window counts requests over the last configured interval, so capacity comes back as old requests age out. I added the Algorithm Lab so I could run the same traffic through both and see where they make different decisions.

Express handles incoming gateway requests. It checks the API key, looks up the destination, and asks Redis to decide whether the request can go through. Redis runs one Lua script that checks both limits and updates both counters only if the request is allowed. That is what makes the decision atomic. Two Express instances can handle requests at the same time without both spending the last available slot.

Redis handles those short-lived counters, which both instances need to check on every request. MongoDB keeps the records I want to look up later, such as clients, route settings, and request history. I configured the local MongoDB container as a one-member replica set so the API can use transactions for operations such as deleting an account and its data together.

The React dashboard sends management requests to the same address it was loaded from. A Next.js API proxy passes those requests to Express and relays the response, including sign-in cookies. The public gateway is a separate path. Clients call it with an API key, and Express forwards allowed traffic to the configured service.

The Jobs page uses BullMQ for the demo probe. The API adds a job to a Redis-backed queue and returns a job ID. A worker picks up the job in the background and saves its status in MongoDB so the dashboard can show its progress.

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

## How I used Code0

I used Code0 in read-only mode to walk through the code, investigate a bug, design a test, and check the setup instructions.

### Sharing a limit across two servers

I asked Code0 to trace a request from Express through Redis to the MongoDB log. It pointed out that the Redis script checks both limits before updating either counter. The integration test sent 30 requests across two API processes for each of the four algorithm pairings and got two through each time, with 28 blocked. Follow-up requests on another route could still use the remaining client budget. No change to the limiter was needed.

### A rename that could change the rate limit

I asked Code0 to look at what the dashboard sends when I save a route. It spotted that a form left open could send an old rate limit along with a new name, overwriting a more recent edit. I used a Chromium regression test to check what happened when the limit changed while the edit form was open. Once the form sent only the edited fields, Chromium confirmed that the rename kept the newer limit and requests still returned HTTP 429 after the budget ran out.

### Checking what account deletion leaves behind

I asked Code0 how to test that deleting one account leaves another account alone. It suggested giving both accounts traffic first so the test could catch the loss of records that already existed. The integration test covers that case against MongoDB and Redis. The deleted account lost access and its records were removed, while the other account kept its client, request log, job, and access.

### A setup step that left secrets blank

I asked Code0 to read the setup steps as if it were starting from a fresh clone. It found that copying the blank template to `.env` first made the generator skip that file. The production config check rejected blank secrets and accepted three generated ones. The setup section now explains what to do if `.env` already exists.

## Known limitations

The local stack runs one MongoDB node. The gateway handles standard HTTP requests to approved upstreams and buffers bodies up to its size limit. Streaming and WebSockets are outside the demo.
