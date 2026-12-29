import { Module } from '@nestjs/common';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';
import { RegistryService } from './registry.service';
import { RevalidationService } from './revalidation.service';

@Module({
  controllers: [VerificationController],
  providers: [VerificationService, RegistryService, RevalidationService],
  exports: [VerificationService],
})
export class VerificationModule {}
