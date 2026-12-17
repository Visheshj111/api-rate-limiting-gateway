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

## Run the backend

Use Node.js 22, a MongoDB replica set, and Redis. From `server`, copy `.env.example` to `.env` and set the connection URLs and secrets for your environment. Then run:

```powershell
npm ci
npm run dev
```

The default API address is `http://127.0.0.1:4100`. Use `/health` to check the process and `/ready` to check MongoDB and Redis connectivity.

Run `npm test` from `server` for the unit tests. Set `TEST_MONGODB_URI` and `TEST_REDIS_URL` to dedicated test services before running `npm run test:integration`.
