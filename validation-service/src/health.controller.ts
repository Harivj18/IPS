import { Controller, Get } from '@nestjs/common';
import { ValidationConsumerService } from './validation-consumer.service';

@Controller('health')
export class HealthController {
  constructor(private readonly consumer: ValidationConsumerService) {}

  @Get()
  check() {
    return { status: 'ok', service: 'validation-service' };
  }
}
