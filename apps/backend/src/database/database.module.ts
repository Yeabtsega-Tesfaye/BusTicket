import { Global, Module } from '@nestjs/common';
import { IdempotencyService } from '../common/services/idempotency.service';
import { PlatformPolicyService } from '../common/services/platform-policy.service';
import { DatabaseService } from './database.service';

@Global()
@Module({
  providers: [DatabaseService, PlatformPolicyService, IdempotencyService],
  exports: [DatabaseService, PlatformPolicyService, IdempotencyService],
})
export class DatabaseModule {}
