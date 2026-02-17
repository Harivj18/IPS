import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ValidationConsumerService } from './validation-consumer.service';
import { HealthController } from './health.controller';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [HealthController],
  providers: [ValidationConsumerService],
})
export class AppModule {}
