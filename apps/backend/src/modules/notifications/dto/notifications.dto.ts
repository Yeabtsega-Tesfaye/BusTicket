import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import type { Selectable } from 'kysely';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type {
  LanguageCode,
  NotificationRecordsTable,
} from '../../../database/database.types';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') {
        return true;
      }
      if (normalized === 'false') {
        return false;
      }
    }
    return value;
  })
  @IsBoolean()
  unreadOnly?: boolean = false;
}

export interface NotificationItemDto {
  id: string;
  eventType: string;
  title: string;
  body: string;
  language: LanguageCode;
  readAtUtc: string | null;
  createdAtUtc: string;
}

export function toNotificationItemDto(
  row: Selectable<NotificationRecordsTable>,
): NotificationItemDto {
  return {
    id: row.id,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    language: row.language,
    readAtUtc: row.read_at_utc ? row.read_at_utc.toISOString() : null,
    createdAtUtc: row.created_at_utc.toISOString(),
  };
}
