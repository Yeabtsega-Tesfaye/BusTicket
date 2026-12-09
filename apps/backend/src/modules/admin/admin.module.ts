import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminOperatorsController } from './admin-operators.controller';
import { AdminOperatorsService } from './admin-operators.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminOperatorsController],
  providers: [AdminOperatorsService],
  exports: [AdminOperatorsService],
})
export class AdminModule {}
