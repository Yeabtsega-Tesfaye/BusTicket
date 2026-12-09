import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { PaginationMeta } from '../../common/dto/pagination-query.dto';
import {
  ListNotificationsQueryDto,
  type NotificationItemDto,
} from './dto/notifications.dto';
import { NotificationQueueService } from './notification-queue.service';

@ApiTags('20. Notifications')
@ApiBearerAuth('BearerAuth')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationQueueService: NotificationQueueService,
  ) {}

  /**
   * Lists authenticated user lifecycle notifications with optional unread filter (`FR-087`, `FR-090`, `FR-107`).
   */
  @Get()
  @ApiOperation({
    summary: 'List authenticated user bilingual lifecycle notifications',
  })
  @ApiOkResponse({ description: 'Paginated notification inbox.' })
  async listMyNotifications(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<{ data: NotificationItemDto[]; pagination: PaginationMeta }> {
    return this.notificationQueueService.listMyNotifications(user.sub, query);
  }

  /**
   * Marks an owned notification item as read (`FR-087`).
   */
  @Patch(':notificationId/read')
  @ApiOperation({ summary: 'Mark notification item as read' })
  @ApiOkResponse({ description: 'Notification marked read.' })
  async markNotificationRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId', new ParseUUIDPipe()) notificationId: string,
  ): Promise<NotificationItemDto> {
    return this.notificationQueueService.markNotificationRead(
      user.sub,
      notificationId,
    );
  }
}
