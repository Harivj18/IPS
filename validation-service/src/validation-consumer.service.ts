import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import { Pool } from 'pg';

const ALLOWED_TYPES = ['P2P', 'P2M'];
const REASON = {
  AMOUNT_INVALID: 'Amount must be positive and within limit',
  LIMIT_EXCEEDED: 'Daily limit exceeded',
  SELF_TRANSFER: 'Payer and payee cannot be the same',
  INVALID_TYPE: 'Invalid transaction type',
  SYSTEM_ERROR: 'Validation error',
} as const;

@Injectable()
export class ValidationConsumerService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool;
  private kafka: Kafka;
  private consumer: any;
  private producer: any;
  private topicReceived: string;
  private topicValidated: string;
  private topicRejected: string;
  private maxAmountLimit: number;

  constructor(private config: ConfigService) {
    this.pool = new Pool({
      connectionString: this.config.get('DATABASE_URL', 'postgresql://ips:ips_secret@localhost:5432/db'),
    });
    this.kafka = new Kafka({
      clientId: 'validation-service',
      brokers: (this.config.get('KAFKA_BROKERS') || 'localhost:9092').split(','),
    });
    this.consumer = this.kafka.consumer({ groupId: 'validation-service' });
    this.producer = this.kafka.producer();
    this.topicReceived = this.config.get('KAFKA_TOPIC_RECEIVED', 'ips.tx.received');
    this.topicValidated = this.config.get('KAFKA_TOPIC_VALIDATED', 'ips.tx.validated');
    this.topicRejected = this.config.get('KAFKA_TOPIC_REJECTED', 'ips.tx.rejected');
    this.maxAmountLimit = parseInt(this.config.get('MAX_AMOUNT_LIMIT', '5000'), 10);
  }

  async onModuleInit() {
    await this.producer.connect();
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topicReceived, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }: any) => {
        try {
          const value = message.value?.toString();
          if (!value) return;
          const payload = JSON.parse(value);
          console.log(`[txnId=${payload.txnId}] Consumed from ${topic}`);
          await this.processMessage(payload);
        } catch (err) {
          console.error('Validation consumer error:', err);
          // Log and move on - do not crash loop (per doc)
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
    const { txnId, type, payerId, payeeId, amount } = payload;

    const validation = this.validate(payload);
    if (!validation.valid) {
      await this.reject(txnId, validation.reasonCode!, validation.reasonText!, payload);
      return;
    }
    const dailyCheck = await this.dailyLimitCheck(payload.payerId, payload.amount);
    if (!dailyCheck.ok) {
      await this.reject(txnId, dailyCheck.reasonCode!, dailyCheck.reasonText!, payload);
      return;
    }

    await this.accept(txnId, payload);
  }

  private validate(payload: { type: string; payerId: string; payeeId: string; amount: number }) {
    const { type, payerId, payeeId, amount } = payload;

    if (!ALLOWED_TYPES.includes(type)) {
      return { valid: false, reasonCode: 'INVALID_TYPE', reasonText: REASON.INVALID_TYPE };
    }
    if (amount <= 0 || amount > this.maxAmountLimit) {
      return { valid: false, reasonCode: 'AMOUNT_INVALID', reasonText: REASON.AMOUNT_INVALID };
    }
    if (payerId === payeeId) {
      return { valid: false, reasonCode: 'SELF_TRANSFER', reasonText: REASON.SELF_TRANSFER };
    }

    return { valid: true };
  }

  private async dailyLimitCheck(payerId: string, amount: number): Promise<{ ok: boolean; reasonCode?: string; reasonText?: string }> {
    const today = new Date().toISOString().slice(0, 10);
    const r = await this.pool.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric AS total
       FROM transactions WHERE payer_id = $1 AND status = 'COMPLETED' AND requested_at::date = $2`,
      [payerId, today],
    );
    const total = parseFloat(r.rows[0]?.total || '0');
    const limit = this.maxAmountLimit * 5;
    if (total + amount > limit) {
      return { ok: false, reasonCode: 'LIMIT_EXCEEDED', reasonText: REASON.LIMIT_EXCEEDED };
    }
    return { ok: true };
  }

  private async accept(txnId: string, payload: any) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE transactions SET status = 'VALIDATED', updated_at = NOW() WHERE id = $1`,
        [txnId],
      );
      await client.query(
        `INSERT INTO txn_events (txn_id, event_type, payload_json) VALUES ($1, 'VALIDATED', $2)`,
        [txnId, JSON.stringify(payload)],
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    await this.producer.send({
      topic: this.topicValidated,
      messages: [{ key: txnId, value: JSON.stringify(payload) }],
    });
    console.log(`[txnId=${txnId}] Status VALIDATED, published to ${this.topicValidated}`);
  }

  private async reject(txnId: string, reasonCode: string, reasonText: string, payload: any) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE transactions SET status = 'REJECTED', reason_code = $2, reason_text = $3, updated_at = NOW() WHERE id = $1`,
        [txnId, reasonCode, reasonText],
      );
      await client.query(
        `INSERT INTO txn_events (txn_id, event_type, payload_json) VALUES ($1, 'REJECTED', $2)`,
        [txnId, JSON.stringify({ ...payload, reasonCode, reasonText })],
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    const rejectedPayload = { ...payload, reasonCode, reasonText };
    await this.producer.send({
      topic: this.topicRejected,
      messages: [{ key: txnId, value: JSON.stringify(rejectedPayload) }],
    });
    console.log(`[txnId=${txnId}] Status REJECTED (${reasonCode}), published to ${this.topicRejected}`);
  }
}
