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
