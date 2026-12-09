import { Module } from '@nestjs/common';
import { OperatorTripsController } from './operator-trips.controller';
import { PublicTripsController } from './public-trips.controller';
import { TripSearchService } from './trip-search.service';
import { TripSeatsService } from './trip-seats.service';
import { TripsService } from './trips.service';

@Module({
  controllers: [OperatorTripsController, PublicTripsController],
  providers: [TripsService, TripSearchService, TripSeatsService],
  exports: [TripsService, TripSearchService, TripSeatsService],
})
export class TripsModule {}
