import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import { Pool } from 'pg';

@Injectable()
export class LedgerConsumerService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool;
  private kafka: Kafka;
  private consumer: any;
  private producer: any;
  private topicValidated: string;
  private topicCompleted: string;
  private topicFailed: string;

  constructor(private config: ConfigService) {
    this.pool = new Pool({
      connectionString: this.config.get('DATABASE_URL', 'postgresql://ips:ips_secret@localhost:5432/db'),
    });
    this.kafka = new Kafka({
      clientId: 'ledger-service',
      brokers: (this.config.get('KAFKA_BROKERS') || 'localhost:9092').split(','),
    });
    this.consumer = this.kafka.consumer({ groupId: 'ledger-service' });
    this.producer = this.kafka.producer();
    this.topicValidated = this.config.get('KAFKA_TOPIC_VALIDATED', 'ips.tx.validated');
    this.topicCompleted = this.config.get('KAFKA_TOPIC_COMPLETED', 'ips.tx.completed');
    this.topicFailed = this.config.get('KAFKA_TOPIC_FAILED', 'ips.tx.failed');
  }

  async onModuleInit() {
    await this.producer.connect();
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topicValidated, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ topic, message }: any) => {
        try {
          const value = message.value?.toString();
          if (!value) return;
          const payload = JSON.parse(value);
          console.log(`[txnId=${payload.txnId}] Consumed from ${topic}`);
          await this.processMessage(payload);
        } catch (err) {
          console.error('Ledger consumer error:', err);
        }
      },
    });
  }

  async onModuleDestroy() {
    await this.consumer?.disconnect();
    await this.producer?.disconnect();
    await this.pool?.end();
  }

  private async processMessage(payload: {
    txnId: string;
    type: string;
    payerId: string;
    payeeId: string;
    amount: number;
    channel: string;
    requestedAt: string;
  }) {
    const { txnId, payerId, payeeId, amount } = payload;
    const amountNum = typeof amount === 'number' ? amount : parseFloat(amount);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Ensure accounts exist
      await client.query(
        `INSERT INTO wallet_accounts (account_id, balance) VALUES ($1, 0), ($2, 0) ON CONFLICT (account_id) DO NOTHING`,
        [payerId, payeeId],
      );

      const payerRow = await client.query(
        'SELECT balance FROM wallet_accounts WHERE account_id = $1 FOR UPDATE',
        [payerId],
      );
      const payerBalance = parseFloat(payerRow.rows[0]?.balance ?? '0');
      if (payerBalance < amountNum) {
        await client.query('ROLLBACK');
        await this.failTransaction(txnId, payload, 'INSUFFICIENT_FUNDS', 'Payer balance insufficient');
        return;
      }

      await client.query(
        'UPDATE wallet_accounts SET balance = balance - $1, updated_at = NOW() WHERE account_id = $2',
        [amountNum, payerId],
      );
      await client.query(
        'UPDATE wallet_accounts SET balance = balance + $1, updated_at = NOW() WHERE account_id = $2',
        [amountNum, payeeId],
      );
      await client.query(
        `INSERT INTO ledger_entries (txn_id, account_id, dr_cr, amount) VALUES ($1, $2, 'DR', $3), ($1, $4, 'CR', $3)`,
        [txnId, payerId, amountNum, payeeId],
      );
      await client.query(
        `UPDATE transactions SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1`,
        [txnId],
      );
      await client.query(
        `INSERT INTO txn_events (txn_id, event_type, payload_json) VALUES ($1, 'COMPLETED', $2)`,
        [txnId, JSON.stringify({ ...payload, status: 'COMPLETED' })],
      );
      await client.query('COMMIT');

      const completedPayload = { ...payload, txnId, status: 'COMPLETED' };
      await this.producer.send({
        topic: this.topicCompleted,
        messages: [{ key: txnId, value: JSON.stringify(completedPayload) }],
      });
      console.log(`[txnId=${txnId}] COMPLETED, published to ${this.topicCompleted}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`[txnId=${txnId}] Ledger error:`, err);
      await this.failTransaction(txnId, payload, 'SYSTEM_ERROR', (err as Error).message);
    } finally {
      client.release();
    }
  }

  private async failTransaction(
    txnId: string,
    payload: any,
    reasonCode: string,
    reasonText: string,
  ) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE transactions SET status = 'FAILED', reason_code = $2, reason_text = $3, updated_at = NOW() WHERE id = $1`,
        [txnId, reasonCode, reasonText],
      );
      await client.query(
        `INSERT INTO txn_events (txn_id, event_type, payload_json) VALUES ($1, 'FAILED', $2)`,
        [txnId, JSON.stringify({ ...payload, reasonCode, reasonText })],
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    const failedPayload = { txnId, status: 'FAILED', reasonCode, reasonText, ...payload };
    await this.producer.send({
      topic: this.topicFailed,
      messages: [{ key: txnId, value: JSON.stringify(failedPayload) }],
    });
    console.log(`[txnId=${txnId}] FAILED (${reasonCode}), published to ${this.topicFailed}`);
  }
}
