import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNumber, IsPositive, IsString, IsUUID, MinLength, MaxLength } from 'class-validator';

export class InitiateTxDto {
  @ApiProperty({ example: 'P2P', enum: ['P2P', 'P2M'] })
  @IsIn(['P2P', 'P2M'])
  type!: 'P2P' | 'P2M';

  @ApiProperty({ example: 'user-001' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  payerId!: string;

  @ApiProperty({ example: 'user-002' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  payeeId!: string;

  @ApiProperty({ example: 100.5 })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'APP', enum: ['APP', 'USSD'] })
  @IsIn(['APP', 'USSD'])
  channel!: 'APP' | 'USSD';
}
