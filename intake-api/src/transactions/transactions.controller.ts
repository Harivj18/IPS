import { Controller, Get, Post, Body, Param, Query, NotFoundException, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { TransactionsService } from './transactions.service';
import { InitiateTxDto } from './dto/initiate-tx.dto';

@ApiTags('tx')
@Controller('tx')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post('initiate')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Initiate a payment transaction' })
  @ApiResponse({ status: 201, description: 'Transaction received' })
  async initiate(@Body() dto: InitiateTxDto) {
    return this.transactionsService.initiate(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List transactions with filters and paging' })
  async list(
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.transactionsService.list({
      status,
      from,
      to,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get(':txnId')
  @ApiOperation({ summary: 'Get transaction by ID' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async getById(@Param('txnId') txnId: string) {
    const tx = await this.transactionsService.getById(txnId);
    if (!tx) throw new NotFoundException('Transaction not found');
    return tx;
  }

  @Get(':txnId/events')
  @ApiOperation({ summary: 'Get event timeline for a transaction' })
  async getEvents(@Param('txnId') txnId: string) {
    return this.transactionsService.getEvents(txnId);
  }

  @Post(':txnId/retry')
  @ApiOperation({ summary: 'Retry a failed transaction (OPS_ADMIN)' })
  @ApiResponse({ status: 200, description: 'Retry initiated' })
  async retry(@Param('txnId') txnId: string) {
    return this.transactionsService.retry(txnId);
  }
}
