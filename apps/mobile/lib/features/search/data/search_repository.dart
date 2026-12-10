import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/storage/local_database.dart';
import '../domain/search_models.dart';

class SearchRepository {
  SearchRepository({
    required DioClient dioClient,
    required LocalDatabase localDatabase,
  })  : _dio = dioClient.dio,
        _localDatabase = localDatabase;

  final Dio _dio;
  final LocalDatabase _localDatabase;

  Future<List<LocationModel>> getLocations() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/locations',
        options: Options(extra: {'skipAuth': true}),
      );
      final raw = (res.data?['data'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      await _localDatabase.saveLocations(raw);
      return raw.map(LocationModel.fromJson).toList();
    } on DioException catch (e) {
      final cached = await _localDatabase.getCachedLocations();
      if (cached.isNotEmpty) {
        return cached.map(LocationModel.fromJson).toList();
      }
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<TripSummaryModel>> searchTrips({
    required String originLocationId,
    required String destinationLocationId,
    required String travelDate,
    int passengers = 1,
    String? busClass,
    String sortBy = 'departure_time_asc',
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/trips/search',
        options: Options(extra: {'skipAuth': true}),
        queryParameters: {
          'originLocationId': originLocationId,
          'destinationLocationId': destinationLocationId,
          'travelDate': travelDate,
          'passengers': passengers,
          if (busClass != null && busClass.isNotEmpty) 'busClass': busClass,
          'sortBy': sortBy,
          'limit': 50,
        },
      );
      final raw = res.data?['data'] as List<dynamic>? ?? const [];
      return raw
          .map((e) => TripSummaryModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
