import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthMailService } from './services/auth-mail.service';
import { AuthRateLimitService } from './services/auth-rate-limit.service';
import { PasswordHashService } from './services/password-hash.service';
import { TokenService } from './services/token.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordHashService,
    TokenService,
    AuthMailService,
    AuthRateLimitService,
  ],
  exports: [TokenService, PasswordHashService, AuthMailService],
})
export class AuthModule {}
