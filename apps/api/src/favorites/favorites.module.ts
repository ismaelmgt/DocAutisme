import { Module } from '@nestjs/common';
import { SpecialistsModule } from '../specialists/specialists.module';
import { FavoritesController } from './favorites.controller';

@Module({
  imports: [SpecialistsModule],
  controllers: [FavoritesController],
})
export class FavoritesModule {}
