import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';
import { CryptoService } from './crypto.service';

@Global()
@Module({
  providers: [StorageService, CryptoService],
  exports: [StorageService, CryptoService],
})
export class StorageModule {}
