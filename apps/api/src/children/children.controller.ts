import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { childInputSchema, childUpdateSchema, type ChildDto } from '@paps/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { ChildrenService } from './children.service';

@Roles('PARENT', 'ADMIN')
@Controller('me/children')
export class ChildrenController {
  constructor(private readonly children: ChildrenService) {}

  @Get()
  list(@CurrentUser() user?: RequestUser): Promise<ChildDto[]> {
    if (!user) throw ApiException.unauthenticated();
    return this.children.list(user.id);
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(childInputSchema))
    body: ReturnType<typeof childInputSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<ChildDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.children.create(user.id, body);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(childUpdateSchema))
    body: ReturnType<typeof childUpdateSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<ChildDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.children.update(id, user.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: RequestUser,
  ): Promise<void> {
    if (!user) throw ApiException.unauthenticated();
    await this.children.remove(id, user.id);
  }
}
