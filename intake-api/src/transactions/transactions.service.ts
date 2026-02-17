import { Injectable, OnModuleDestroy, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import { v4 as uuidv4 } from 'uuid';
import { Pool } from 'pg';
import { InitiateTxDto } from './dto/initiate-tx.dto';

@Injectable()
export class TransactionsService implements OnModuleDestroy {
  private pool: Pool;
  private kafka: Kafka;
  private producer: any;
  private topicReceived: string;

  constructor(private config: ConfigService) {
    this.pool = new Pool({
      connectionString: this.config.get('DATABASE_URL', 'postgresql://ips:ips_secret@localhost:5432/db'),
    });
    this.kafka = new Kafka({
      clientId: 'intake-api',
      brokers: (this.config.get('KAFKA_BROKERS') || 'localhost:9092').split(','),
    });
    this.producer = this.kafka.producer();
    this.topicReceived = this.config.get('KAFKA_TOPIC_RECEIVED', 'ips.tx.received');
  }

  async onModuleInit() {
    await this.producer.connect();
  }

  async onModuleDestroy() {
    await this.producer?.disconnect();
    await this.pool?.end();
  }

  async initiate(dto: InitiateTxDto): Promise<{ txnId: string; status: string }> {
    const txnId = uuidv4();
    const requestedAt = new Date().toISOString();

    try {
      console.log('POOL CONNECTION ACQUIRED');
      await this.pool.query(
        `INSERT INTO transactions (id, type, payer_id, payee_id, amount, channel, status, requested_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'RECEIVED', $7, $8)`,
        [txnId, dto.type, dto.payerId, dto.payeeId, dto.amount, dto.channel, requestedAt, requestedAt],
      );
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.error('[initiate] DB error:', msg);
      throw new InternalServerErrorException('Database error: ' + msg);
    }

    try {
      const payload = {
        txnId,
        type: dto.type,
        payerId: dto.payerId,
        payeeId: dto.payeeId,
        amount: dto.amount,
        channel: dto.channel,
        requestedAt,
      };
      await this.producer.send({
        topic: this.topicReceived,
        messages: [{ key: txnId, value: JSON.stringify(payload) }],
      });
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.error('[initiate] Kafka error:', msg);
      throw new InternalServerErrorException('Kafka error: ' + msg);
    }

    console.log(`[txnId=${txnId}] Published to ${this.topicReceived}`);
    return { txnId, status: 'RECEIVED' };
  }

  async list(params: { status?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const offset = (page - 1) * limit;

    let where = '1=1';
    const values: any[] = [];
    let i = 1;
    if (params.status) {
      where += ` AND status = $${i++}`;
      values.push(params.status);
    }
    if (params.from) {
      where += ` AND requested_at >= $${i++}`;
      values.push(params.from);
    }
    if (params.to) {
      where += ` AND requested_at <= $${i++}`;
      values.push(params.to);
    }
    values.push(limit, offset);

    const rows = await this.pool.query(
      `SELECT id, type, payer_id, payee_id, amount, channel, status, reason_code, reason_text, requested_at, updated_at
       FROM transactions WHERE ${where} ORDER BY requested_at DESC LIMIT $${i} OFFSET $${i + 1}`,
      values,
    );
    const countResult = await this.pool.query(
      `SELECT COUNT(*)::int AS total FROM transactions WHERE ${where}`,
      values.slice(0, -2),
    );
    const total = countResult.rows[0]?.total ?? 0;
    return { data: rows.rows, total, page, limit };
  }

  async getById(txnId: string) {
    const r = await this.pool.query(
      `SELECT id, type, payer_id, payee_id, amount, channel, status, reason_code, reason_text, requested_at, updated_at
       FROM transactions WHERE id = $1`,
      [txnId],
    );
    return r.rows[0] || null;
  }

  async getEvents(txnId: string) {
    const r = await this.pool.query(
      `SELECT id, txn_id, event_type, payload_json, created_at FROM txn_events WHERE txn_id = $1 ORDER BY created_at ASC`,
      [txnId],
    );
    return r.rows;
  }

  async retry(txnId: string): Promise<{ ok: boolean; message?: string }> {
    const row = await this.getById(txnId);
    if (!row) return { ok: false, message: 'Transaction not found' };
    if (row.status !== 'FAILED') return { ok: false, message: 'Only FAILED transactions can be retried' };

    await this.pool.query(
      `UPDATE transactions SET status = 'RECEIVED', reason_code = NULL, reason_text = NULL, updated_at = NOW() WHERE id = $1`,
      [txnId],
    );

    const payload = {
      txnId: row.id,
      type: row.type,
      payerId: row.payer_id,
      payeeId: row.payee_id,
      amount: parseFloat(row.amount),
      channel: row.channel,
      requestedAt: row.requested_at,
      retry: true,
    };
    await this.producer.send({
      topic: this.topicReceived,
      messages: [{ key: txnId, value: JSON.stringify(payload) }],
    });
    console.log(`[txnId=${txnId}] Retry published to ${this.topicReceived}`);
    return { ok: true };
  }
}
