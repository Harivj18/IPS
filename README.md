# IPS Microservices - Transaction Pipeline

Event-driven mini IPS-style transaction workflow: **intake → validation → posting (ledger) → notification**, with an Angular Ops Console for monitoring.

## Architecture

| Step | Producer | Kafka Topic | Consumer | Status Change |
|------|----------|-------------|----------|----------------|
| 1 | Intake API | `ips.tx.received` | Validation Service | RECEIVED → VALIDATED / REJECTED |
| 2 | Validation Service | `ips.tx.validated` | Ledger Service | VALIDATED → COMPLETED / FAILED |
| 3 | Validation Service | `ips.tx.rejected` | Notification Service | REJECTED → notify |
| 4 | Ledger Service | `ips.tx.completed` / `ips.tx.failed` | Notification Service | COMPLETED / FAILED → notify |

## Prerequisites

- Docker and Docker Compose (for Kafka and app services)
- **Your own PostgreSQL** – no Postgres image is used; connection is set in `docker-compose.yml`.
- Node.js 20+ (for local dev without Docker)

**Database:** All services use this connection (configured in Docker Compose):

- `postgresql://csp_dev_pg:ws9XgGB6AdzUX5H2@192.168.58.194:5757/d_csp_db`

**First time:** Run the schema on your database:

```bash
psql "postgresql://csp_dev_pg:ws9XgGB6AdzUX5H2@192.168.58.194:5757/d_csp_db" -f db/init.sql
```

## Quick Start (Docker Compose)

```bash
# Start Kafka and all services (no Postgres container)
docker compose up -d

# Wait for services to be healthy (~30s), then:
# - Intake API: http://localhost:3000
# - API docs: http://localhost:3000/api/docs
# - Ops Console: http://localhost:4200
```

If the Ops Console is served from Docker on port 4200, open **http://localhost:4200**. The UI calls the Intake API at `http://localhost:3000` from the browser.

## Local Development (without Docker)

1. **Start Kafka only**:

   ```bash
   docker compose up -d zookeeper kafka
   ```

2. **Apply DB schema** on your PostgreSQL (first time, if not done yet):

   ```bash
   psql "postgresql://csp_dev_pg:ws9XgGB6AdzUX5H2@192.168.58.194:5757/d_csp_db" -f db/init.sql
   ```

3. **Set `DATABASE_URL`** for each service to your connection string (or add to shell/env).

4. **Run each service** in its own terminal:

   ```bash
   cd intake-api && npm ci && npm run start:dev
   cd validation-service && npm ci && npm run start:dev
   cd ledger-service && npm ci && npm run start:dev
   cd notification-service && npm ci && npm run start:dev
   ```

5. **Ops Console**:

   ```bash
   cd ops-console && npm ci && npm run start
   # Open http://localhost:4200
   ```

## Sample API Requests

### Initiate a transaction (success path)

```bash
curl -X POST http://localhost:3000/api/tx/initiate \
  -H "Content-Type: application/json" \
  -d '{
    "type": "P2P",
    "payerId": "user-001",
    "payeeId": "user-002",
    "amount": 100.50,
    "channel": "APP"
  }'
```

Expected: `{"txnId":"<uuid>","status":"RECEIVED"}` with HTTP 201.

### Initiate a rejected transaction (self-transfer)

```bash
curl -X POST http://localhost:3000/api/tx/initiate \
  -H "Content-Type: application/json" \
  -d '{
    "type": "P2P",
    "payerId": "user-001",
    "payeeId": "user-001",
    "amount": 50,
    "channel": "APP"
  }'
```

Validation service will set status to REJECTED and publish to `ips.tx.rejected` (reason: SELF_TRANSFER).

### Initiate a failed transaction (insufficient funds)

Use a payer that has no balance or amount &gt; balance. Ledger service will set status to FAILED and publish to `ips.tx.failed` (reason: INSUFFICIENT_FUNDS).

### List and inspect transactions

```bash
# List all (with optional filters)
curl "http://localhost:3000/api/tx?status=RECEIVED&page=1&limit=10"

# By ID
curl "http://localhost:3000/api/tx/<txnId>"

# Event timeline
curl "http://localhost:3000/api/tx/<txnId>/events"

# Retry a failed transaction
curl -X POST "http://localhost:3000/api/tx/<txnId>/retry"
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | (see docker-compose / your env) | PostgreSQL connection string (e.g. `postgresql://csp_dev_pg:...@192.168.58.194:5757/d_csp_db`) |
| `KAFKA_BROKERS` | `localhost:9092` | Kafka broker list |
| `KAFKA_TOPIC_RECEIVED` | `ips.tx.received` | Topic for received transactions |
| `KAFKA_TOPIC_VALIDATED` | `ips.tx.validated` | Topic for validated transactions |
| `KAFKA_TOPIC_REJECTED` | `ips.tx.rejected` | Topic for rejected transactions |
| `KAFKA_TOPIC_COMPLETED` | `ips.tx.completed` | Topic for completed transactions |
| `KAFKA_TOPIC_FAILED` | `ips.tx.failed` | Topic for failed transactions |
| `MAX_AMOUNT_LIMIT` | `5000` | Max amount per transaction (validation service) |

## Demo Script (5–10 minutes)

1. Start stack: `docker compose up -d`; wait for health.
2. **Successful flow**: POST `/api/tx/initiate` with P2P, user-001 → user-002, amount 100, channel APP. Note `txnId`. In Ops Console, open transaction list, filter by status or date, open the transaction and confirm event timeline (RECEIVED → VALIDATED → COMPLETED) and that balances/ledger updated.
3. **Rejected flow**: POST same with `payerId` = `payeeId`. In Ops Console, find the transaction; status REJECTED, reason SELF_TRANSFER.
4. **Failed flow**: POST with a large amount or a payer with zero balance. Find transaction in Ops Console; status FAILED, reason INSUFFICIENT_FUNDS. Use “Retry” (optional) and confirm a new attempt is published.
5. Show Swagger: `http://localhost:3000/api/docs`.

## Project Layout

- `intake-api/` – Transaction Intake API (NestJS): POST initiate, GET list/detail/events, POST retry, Swagger, Kafka producer.
- `validation-service/` – Consumes `ips.tx.received`; validates; updates status; publishes `ips.tx.validated` or `ips.tx.rejected`; writes `txn_events`.
- `ledger-service/` – Consumes `ips.tx.validated`; atomic debit/credit; ledger entries; publishes `ips.tx.completed` or `ips.tx.failed`.
- `notification-service/` – Consumes `ips.tx.completed`, `ips.tx.failed`, `ips.tx.rejected`; creates idempotent notification records.
- `ops-console/` – Angular app: transaction list (filters, paging), detail view, event timeline, retry for FAILED.
- `db/init.sql` – PostgreSQL schema (transactions, txn_events, wallet_accounts, ledger_entries, notifications).

## Health and API Docs

- Intake API: `GET http://localhost:3000/api/health`
- Swagger: `http://localhost:3000/api/docs`
- Validation / Ledger / Notification services expose `GET /health` (no port in default Docker setup; add ports in `docker-compose.yml` if needed).

## Status and Reason Codes

- **Statuses**: RECEIVED, VALIDATED, REJECTED, COMPLETED, FAILED  
- **Reason codes**: AMOUNT_INVALID, LIMIT_EXCEEDED, SELF_TRANSFER, INVALID_TYPE, INSUFFICIENT_FUNDS, SYSTEM_ERROR
