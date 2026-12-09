import { Global, Module } from '@nestjs/common';
import { PlatformPolicyService } from '../common/services/platform-policy.service';
import { DatabaseService } from './database.service';

@Global()
@Module({
  providers: [DatabaseService, PlatformPolicyService],
  exports: [DatabaseService, PlatformPolicyService],
})
export class DatabaseModule {}
