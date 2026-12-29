import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PhoneVerificationService } from './phone-verification.service';
import { SmsService } from './sms.service';
import { AccountDeletionService } from './account-deletion.service';

@Module({
  // `global` : JwtAuthGuard est enregistrée comme APP_GUARD dans AppModule et
  // doit pouvoir injecter JwtService depuis ce contexte d'injection.
  imports: [JwtModule.register({ global: true })],
  controllers: [AuthController],
  providers: [AuthService, PhoneVerificationService, SmsService, AccountDeletionService],
  exports: [AuthService, PhoneVerificationService, AccountDeletionService],
})
export class AuthModule {}
