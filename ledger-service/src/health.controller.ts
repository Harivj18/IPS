import { Controller, Get } from '@nestjs/common';
import { LedgerConsumerService } from './ledger-consumer.service';

@Controller('health')
export class HealthController {
  constructor(private readonly consumer: LedgerConsumerService) {}

  @Get()
  check() {
    return { status: 'ok', service: 'ledger-service' };
  }
}
