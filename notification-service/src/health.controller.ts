import { Controller, Get } from '@nestjs/common';
import { NotificationConsumerService } from './notification-consumer.service';

@Controller('health')
export class HealthController {
  constructor(private readonly consumer: NotificationConsumerService) {}

  @Get()
  check() {
    return { status: 'ok', service: 'notification-service' };
  }
}
