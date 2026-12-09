import { Module } from '@nestjs/common';
import { HoldExpirationService } from './hold-expiration.service';
import { HoldsController } from './holds.controller';
import { HoldsService } from './holds.service';

@Module({
  controllers: [HoldsController],
  providers: [HoldsService, HoldExpirationService],
  exports: [HoldsService, HoldExpirationService],
})
export class HoldsModule {}
