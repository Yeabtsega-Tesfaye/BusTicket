import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  OperatorProfileController,
  OperatorsPublicController,
} from './operators.controller';
import { OperatorsService } from './operators.service';

@Module({
  imports: [AuthModule],
  controllers: [OperatorsPublicController, OperatorProfileController],
  providers: [OperatorsService],
  exports: [OperatorsService],
})
export class OperatorsModule {}
