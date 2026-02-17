import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import { Pool } from 'pg';

@Injectable()
export class NotificationConsumerService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool;
  private kafka: Kafka;
  private consumer: any;
  private topicCompleted: string;
  private topicFailed: string;
  private topicRejected: string;

  constructor(private config: ConfigService) {
    this.pool = new Pool({
      connectionString: this.config.get('DATABASE_URL', 'postgresql://ips:ips_secret@localhost:5432/db'),
    });
    this.kafka = new Kafka({
      clientId: 'notification-service',
      brokers: (this.config.get('KAFKA_BROKERS') || 'localhost:9092').split(','),
    });
    this.consumer = this.kafka.consumer({ groupId: 'notification-service' });
    this.topicCompleted = this.config.get('KAFKA_TOPIC_COMPLETED', 'ips.tx.completed');
    this.topicFailed = this.config.get('KAFKA_TOPIC_FAILED', 'ips.tx.failed');
    this.topicRejected = this.config.get('KAFKA_TOPIC_REJECTED', 'ips.tx.rejected');
  }

  async onModuleInit() {
    await this.consumer.connect();
    await this.consumer.subscribe([
      { topic: this.topicCompleted, fromBeginning: true },
      { topic: this.topicFailed, fromBeginning: true },
      { topic: this.topicRejected, fromBeginning: true },
    ]);
    await this.consumer.run({
      eachMessage: async ({ topic, message }: any) => {
        try {
          const value = message.value?.toString();
          if (!value) return;
          const payload = JSON.parse(value);
          console.log(`[txnId=${payload.txnId}] Notification consumed from ${topic}`);
          await this.createNotification(payload, topic);
        } catch (err) {
          console.error('Notification consumer error:', err);
        }
      },
    });
  }

  async onModuleDestroy() {
    await this.consumer?.disconnect();
    await this.pool?.end();
  }

  private outcomeTypeFromTopic(topic: string): string {
    if (topic.includes('completed')) return 'COMPLETED';
    if (topic.includes('failed')) return 'FAILED';
    if (topic.includes('rejected')) return 'REJECTED';
    return 'UNKNOWN';
  }

  private async createNotification(payload: any, topic: string) {
    const txnId = payload.txnId;
    const outcomeType = this.outcomeTypeFromTopic(topic);
    const message = `Transaction ${txnId}: ${outcomeType}` + (payload.reasonCode ? ` (${payload.reasonCode})` : '');
    const userId = payload.payerId || 'system';

    await this.pool.query(
      `INSERT INTO notifications (txn_id, user_id, outcome_type, message, status)
       VALUES ($1, $2, $3, $4, 'CREATED')
       ON CONFLICT (txn_id, outcome_type) DO UPDATE SET message = EXCLUDED.message`,
      [txnId, userId, outcomeType, message],
    );
    console.log(`[txnId=${txnId}] Notification created for outcome ${outcomeType}`);
  }
}
