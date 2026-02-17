# IPS Demo Script (5–10 minutes)

## 1. Start the stack

```bash
cd d:\IPS
docker compose up -d
```

Wait ~30 seconds for Kafka and all app services to be healthy. Ensure you have run `db/init.sql` on your PostgreSQL once.

## 2. Successful transaction (P2P)

```bash
curl -X POST http://localhost:3000/api/tx/initiate ^
  -H "Content-Type: application/json" ^
  -d "{\"type\":\"P2P\",\"payerId\":\"user-001\",\"payeeId\":\"user-002\",\"amount\":100.50,\"channel\":\"APP\"}"
```

- Note the returned `txnId`.
- Open **http://localhost:4200** (Ops Console) → Transactions.
- Find the transaction (status should move to VALIDATED then COMPLETED).
- Open it and confirm event timeline: RECEIVED → VALIDATED → COMPLETED.

## 3. Rejected transaction (self-transfer)

```bash
curl -X POST http://localhost:3000/api/tx/initiate ^
  -H "Content-Type: application/json" ^
  -d "{\"type\":\"P2P\",\"payerId\":\"user-001\",\"payeeId\":\"user-001\",\"amount\":50,\"channel\":\"APP\"}"
```

- In Ops Console, find the new transaction.
- Status: **REJECTED**, reason: **SELF_TRANSFER**.

## 4. Failed transaction (insufficient funds)

Use a payer with no balance (e.g. a new account id), or amount &gt; balance:

```bash
curl -X POST http://localhost:3000/api/tx/initiate ^
  -H "Content-Type: application/json" ^
  -d "{\"type\":\"P2P\",\"payerId\":\"no-balance-user\",\"payeeId\":\"user-002\",\"amount\":1000,\"channel\":\"APP\"}"
```

- In Ops Console, find the transaction.
- Status: **FAILED**, reason: **INSUFFICIENT_FUNDS**.
- Click **Retry** and confirm a new attempt is sent (transaction moves back to RECEIVED and can fail again or succeed if balance exists).

## 5. API docs

- Open **http://localhost:3000/api/docs** (Swagger) and try `POST /api/tx/initiate` from the UI.

---

**Tip (PowerShell):** Use backticks for line continuation; for JSON use single quotes or escape double quotes. Example:

```powershell
curl -X POST http://localhost:3000/api/tx/initiate `
  -H "Content-Type: application/json" `
  -d '{"type":"P2P","payerId":"user-001","payeeId":"user-002","amount":100,"channel":"APP"}'
```

---

## Verification checklist

| Step | What to confirm |
|------|-----------------|
| 1 | Stack up: `docker compose ps` shows zookeeper, kafka, intake-api, validation-service, ledger-service, notification-service, ops-console. |
| 2 | Success flow: Transaction goes RECEIVED → VALIDATED → COMPLETED; event timeline in Ops Console shows all three; wallet balances/ledger updated (user-001 −100, user-002 +100). |
| 3 | Rejected flow: Transaction status REJECTED, reason SELF_TRANSFER. |
| 4 | Failed flow: Transaction status FAILED, reason INSUFFICIENT_FUNDS; Retry button works (republishes to Kafka). |
| 5 | Swagger at http://localhost:3000/api/docs loads and POST /api/tx/initiate works. |
