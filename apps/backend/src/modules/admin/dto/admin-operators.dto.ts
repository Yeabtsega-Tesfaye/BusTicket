import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type { OperatorStatus } from '../../../database/database.types';

export class ListAdminOperatorsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'],
  })
  @IsOptional()
  @IsIn(['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'])
  status?: OperatorStatus;
}

export class OperatorReviewDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @ApiPropertyOptional({
    description: 'Mandatory when decision is REJECT.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  rejectionReason?: string;
}

export class UpdateOperatorStatusDto {
  @ApiProperty({ enum: ['APPROVED', 'SUSPENDED'] })
  @IsIn(['APPROVED', 'SUSPENDED'])
  status!: 'APPROVED' | 'SUSPENDED';

  @ApiProperty({ minLength: 5, maxLength: 500 })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}
