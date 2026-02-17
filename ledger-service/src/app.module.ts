import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LedgerConsumerService } from './ledger-consumer.service';
import { HealthController } from './health.controller';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [HealthController],
  providers: [LedgerConsumerService],
})
export class AppModule {}
