-- 데모용 가상 데이터. 실제 회사, 고객, 설비와 관계없다. 프론트 가짜 API(frontend/src/mocks/data)와 같은 값이다.
-- 반복 마이그레이션이라 내용이 바뀌면 다시 실행된다. 이미 있는 행은 건너뛴다.
-- 계측값은 넣지 않는다. 시뮬레이터가 만든다.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 사업자
INSERT INTO business (id, name, kind, category, registration_no, representative, phone, address, email) VALUES
  ('biz-gaon', '가온에너지(가상)', '법인', '발전사업자', '000-00-00001', '가온대표(가상)', '000-000-0001', '전남 해남군 (가상 주소)', 'info@gaon.example.com'),
  ('biz-narae', '나래솔라(가상)', '개인', '발전사업자', '000-00-00002', '나래대표(가상)', '000-000-0002', '전남 영암군 (가상 주소)', 'info@narae.example.com')
ON CONFLICT (id) DO NOTHING;

-- 발전소 (가짜 API와 같은 순서)
INSERT INTO plant (id, business_id, name, region, latitude, longitude, capacity_kw, installed_on, grid_type, contract_type, unit_price, rec_weight) VALUES
  ('p-haessal1', 'biz-gaon', '햇살1발전소', '전남 해남군', 34.57, 126.6, 998, '2022-04-15'::date, 'high', 'fixed', 157.9, 1.2),
  ('p-haessal2', 'biz-gaon', '햇살2발전소', '전북 김제시', 35.8, 126.88, 499.5, '2023-06-01'::date, 'high', 'spot', NULL, 1),
  ('p-deulnyeok', 'biz-gaon', '들녘발전소', '충남 서산시', 36.78, 126.45, 1250, '2021-09-10'::date, 'high', 'spot', NULL, 1),
  ('p-baramgol', 'biz-gaon', '바람골발전소', '경북 의성군', 36.35, 128.7, 750, '2024-03-20'::date, 'high', 'spot', NULL, 1),
  ('p-noeul', 'biz-gaon', '노을발전소', '경남 고성군', 34.97, 128.32, 998.4, '2020-05-01'::date, 'high', 'fixed', 165.3, 1.2),
  ('p-solmaru', 'biz-gaon', '솔마루발전소', '강원 삼척시', 37.45, 129.17, 299, '2023-08-25'::date, 'high', 'spot', NULL, 1),
  ('p-saebyeok', 'biz-gaon', '새벽발전소', '경기 이천시', 37.27, 127.44, 499, '2025-07-01'::date, 'high', 'spot', NULL, 1),
  ('p-narae1', 'biz-narae', '나래1발전소', '전남 영암군', 34.8, 126.7, 650, '2024-10-05'::date, 'low', 'fixed', 159.3, 1.2),
  ('p-gangbyeon', 'biz-narae', '강변발전소', '충북 충주시', 36.99, 127.93, 420, '2022-11-11'::date, 'high', 'fixed', 162.4, 1),
  ('p-pureundeul', 'biz-narae', '푸른들발전소', '경북 상주시', 36.41, 128.16, 880, '2023-02-14'::date, 'high', 'fixed', 158.6, 1)
ON CONFLICT (id) DO NOTHING;

-- 체험 계정. 비밀번호는 공개된 체험용 demo1234 (BCrypt)
INSERT INTO app_user (id, login_id, password_hash, name, role, phone, email, business_id, selected_business_id) VALUES
  ('u-admin', 'admin', crypt('demo1234', gen_salt('bf', 10)), '김관리', 'admin', '010-0000-0001', 'admin@example.com', 'biz-gaon', 'biz-gaon'),
  ('u-operator', 'operator', crypt('demo1234', gen_salt('bf', 10)), '이운영', 'operator', '010-0000-0002', 'operator@example.com', 'biz-gaon', NULL),
  ('u-customer', 'customer', crypt('demo1234', gen_salt('bf', 10)), '박고객', 'customer', '010-0000-0003', 'customer@example.com', 'biz-narae', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO user_plant (user_id, plant_id) VALUES
  ('u-operator', 'p-haessal1'),
  ('u-operator', 'p-haessal2'),
  ('u-operator', 'p-deulnyeok'),
  ('u-operator', 'p-baramgol'),
  ('u-customer', 'p-narae1'),
  ('u-customer', 'p-gangbyeon')
ON CONFLICT (user_id, plant_id) DO NOTHING;

-- 설비. 발전소 안 순번은 종류별 연결 순서
INSERT INTO device (id, type, model, rated_kw, plant_id, plant_seq) VALUES
  ('INV-001', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 1),
  ('INV-002', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 2),
  ('INV-003', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 3),
  ('INV-004', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 4),
  ('INV-005', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 5),
  ('INV-006', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 6),
  ('INV-007', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 7),
  ('INV-008', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 8),
  ('INV-009', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 9),
  ('INV-010', 'inverter', 'SV-100K (가상)', 99.8, 'p-haessal1', 10),
  ('INV-011', 'inverter', 'SV-100K (가상)', 99.9, 'p-haessal2', 1),
  ('INV-012', 'inverter', 'SV-100K (가상)', 99.9, 'p-haessal2', 2),
  ('INV-013', 'inverter', 'SV-100K (가상)', 99.9, 'p-haessal2', 3),
  ('INV-014', 'inverter', 'SV-100K (가상)', 99.9, 'p-haessal2', 4),
  ('INV-015', 'inverter', 'SV-100K (가상)', 99.9, 'p-haessal2', 5),
  ('INV-016', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 1),
  ('INV-017', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 2),
  ('INV-018', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 3),
  ('INV-019', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 4),
  ('INV-020', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 5),
  ('INV-021', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 6),
  ('INV-022', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 7),
  ('INV-023', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 8),
  ('INV-024', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 9),
  ('INV-025', 'inverter', 'SV-125K (가상)', 125, 'p-deulnyeok', 10),
  ('INV-026', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 1),
  ('INV-027', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 2),
  ('INV-028', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 3),
  ('INV-029', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 4),
  ('INV-030', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 5),
  ('INV-031', 'inverter', 'SV-125K (가상)', 125, 'p-baramgol', 6),
  ('INV-032', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 1),
  ('INV-033', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 2),
  ('INV-034', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 3),
  ('INV-035', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 4),
  ('INV-036', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 5),
  ('INV-037', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 6),
  ('INV-038', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 7),
  ('INV-039', 'inverter', 'SV-125K (가상)', 124.8, 'p-noeul', 8),
  ('INV-040', 'inverter', 'SV-100K (가상)', 99.7, 'p-solmaru', 1),
  ('INV-041', 'inverter', 'SV-100K (가상)', 99.7, 'p-solmaru', 2),
  ('INV-042', 'inverter', 'SV-100K (가상)', 99.7, 'p-solmaru', 3),
  ('INV-043', 'inverter', 'SV-100K (가상)', 99.8, 'p-saebyeok', 1),
  ('INV-044', 'inverter', 'SV-100K (가상)', 99.8, 'p-saebyeok', 2),
  ('INV-045', 'inverter', 'SV-100K (가상)', 99.8, 'p-saebyeok', 3),
  ('INV-046', 'inverter', 'SV-100K (가상)', 99.8, 'p-saebyeok', 4),
  ('INV-047', 'inverter', 'SV-100K (가상)', 99.8, 'p-saebyeok', 5),
  ('INV-048', 'inverter', 'SV-130K (가상)', 130, 'p-narae1', 1),
  ('INV-049', 'inverter', 'SV-130K (가상)', 130, 'p-narae1', 2),
  ('INV-050', 'inverter', 'SV-130K (가상)', 130, 'p-narae1', 3),
  ('INV-051', 'inverter', 'SV-130K (가상)', 130, 'p-narae1', 4),
  ('INV-052', 'inverter', 'SV-130K (가상)', 130, 'p-narae1', 5),
  ('INV-053', 'inverter', 'SV-105K (가상)', 105, 'p-gangbyeon', 1),
  ('INV-054', 'inverter', 'SV-105K (가상)', 105, 'p-gangbyeon', 2),
  ('INV-055', 'inverter', 'SV-105K (가상)', 105, 'p-gangbyeon', 3),
  ('INV-056', 'inverter', 'SV-105K (가상)', 105, 'p-gangbyeon', 4),
  ('INV-057', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 1),
  ('INV-058', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 2),
  ('INV-059', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 3),
  ('INV-060', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 4),
  ('INV-061', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 5),
  ('INV-062', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 6),
  ('INV-063', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 7),
  ('INV-064', 'inverter', 'SV-110K (가상)', 110, 'p-pureundeul', 8),
  ('INV-065', 'inverter', 'SV-100K (가상)', 100, NULL, NULL),
  ('SEN-001', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-haessal1', 1),
  ('SEN-002', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-haessal1', 1),
  ('SEN-003', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-haessal2', 1),
  ('SEN-004', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-haessal2', 1),
  ('SEN-005', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-deulnyeok', 1),
  ('SEN-006', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-deulnyeok', 1),
  ('SEN-007', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-baramgol', 1),
  ('SEN-008', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-baramgol', 1),
  ('SEN-009', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-noeul', 1),
  ('SEN-010', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-noeul', 1),
  ('SEN-011', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-solmaru', 1),
  ('SEN-012', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-solmaru', 1),
  ('SEN-013', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-saebyeok', 1),
  ('SEN-014', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-saebyeok', 1),
  ('SEN-015', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-narae1', 1),
  ('SEN-016', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-narae1', 1),
  ('SEN-017', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-gangbyeon', 1),
  ('SEN-018', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-gangbyeon', 1),
  ('SEN-019', 'irradiance_sensor', 'IR-100 (가상)', NULL, 'p-pureundeul', 1),
  ('SEN-020', 'temperature_sensor', 'TP-10 (가상)', NULL, 'p-pureundeul', 1),
  ('SEN-021', 'temperature_sensor', 'TP-10 (가상)', NULL, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

SELECT setval('device_inverter_no', greatest(65, (SELECT last_value FROM device_inverter_no)));
SELECT setval('device_sensor_no', greatest(21, (SELECT last_value FROM device_sensor_no)));

-- RTU
INSERT INTO rtu (id, name, plant_id) VALUES
  ('rtu-p-haessal1', 'RTU-001', 'p-haessal1'),
  ('rtu-p-haessal2', 'RTU-002', 'p-haessal2'),
  ('rtu-p-deulnyeok', 'RTU-003', 'p-deulnyeok'),
  ('rtu-p-baramgol', 'RTU-004', 'p-baramgol'),
  ('rtu-p-noeul', 'RTU-005', 'p-noeul'),
  ('rtu-p-solmaru', 'RTU-006', 'p-solmaru'),
  ('rtu-p-saebyeok', 'RTU-007', 'p-saebyeok'),
  ('rtu-p-narae1', 'RTU-008', 'p-narae1'),
  ('rtu-p-gangbyeon', 'RTU-009', 'p-gangbyeon'),
  ('rtu-p-pureundeul', 'RTU-010', 'p-pureundeul')
ON CONFLICT (id) DO NOTHING;

SELECT setval('rtu_no', greatest(10, (SELECT last_value FROM rtu_no)));

-- MLPE 구성
INSERT INTO mlpe_layout (plant_id, rated_w, string_count) VALUES
  ('p-haessal2', 550, 6)
ON CONFLICT (plant_id) DO NOTHING;

INSERT INTO mlpe_zone (plant_id, id, name, rows, cols, sort_order) VALUES
  ('p-haessal2', 'z1', 'A구역', 3, 8, 1),
  ('p-haessal2', 'z2', 'B구역', 3, 8, 2)
ON CONFLICT (plant_id, id) DO NOTHING;

INSERT INTO mlpe_module (plant_id, id, no, zone_id, row_no, col_no, string_no, string_order) VALUES
  ('p-haessal2', 'M01', 1, 'z1', 0, 0, 1, 1),
  ('p-haessal2', 'M02', 2, 'z1', 0, 1, 1, 2),
  ('p-haessal2', 'M03', 3, 'z1', 0, 2, 1, 3),
  ('p-haessal2', 'M04', 4, 'z1', 0, 3, 1, 4),
  ('p-haessal2', 'M05', 5, 'z1', 0, 4, 1, 5),
  ('p-haessal2', 'M06', 6, 'z1', 0, 5, 1, 6),
  ('p-haessal2', 'M07', 7, 'z1', 0, 6, 1, 7),
  ('p-haessal2', 'M08', 8, 'z1', 0, 7, 1, 8),
  ('p-haessal2', 'M09', 9, 'z1', 1, 0, 2, 1),
  ('p-haessal2', 'M10', 10, 'z1', 1, 1, 2, 2),
  ('p-haessal2', 'M11', 11, 'z1', 1, 2, 2, 3),
  ('p-haessal2', 'M12', 12, 'z1', 1, 3, 2, 4),
  ('p-haessal2', 'M13', 13, 'z1', 1, 4, 2, 5),
  ('p-haessal2', 'M14', 14, 'z1', 1, 5, 2, 6),
  ('p-haessal2', 'M15', 15, 'z1', 1, 6, 2, 7),
  ('p-haessal2', 'M16', 16, 'z1', 1, 7, 2, 8),
  ('p-haessal2', 'M17', 17, 'z1', 2, 0, 3, 1),
  ('p-haessal2', 'M18', 18, 'z1', 2, 1, 3, 2),
  ('p-haessal2', 'M19', 19, 'z1', 2, 2, 3, 3),
  ('p-haessal2', 'M20', 20, 'z1', 2, 3, 3, 4),
  ('p-haessal2', 'M21', 21, 'z1', 2, 4, 3, 5),
  ('p-haessal2', 'M22', 22, 'z1', 2, 5, 3, 6),
  ('p-haessal2', 'M23', 23, 'z1', 2, 6, 3, 7),
  ('p-haessal2', 'M24', 24, 'z1', 2, 7, 3, 8),
  ('p-haessal2', 'M25', 25, 'z2', 0, 0, 4, 1),
  ('p-haessal2', 'M26', 26, 'z2', 0, 1, 4, 2),
  ('p-haessal2', 'M27', 27, 'z2', 0, 2, 4, 3),
  ('p-haessal2', 'M28', 28, 'z2', 0, 3, 4, 4),
  ('p-haessal2', 'M29', 29, 'z2', 0, 4, 4, 5),
  ('p-haessal2', 'M30', 30, 'z2', 0, 5, 4, 6),
  ('p-haessal2', 'M31', 31, 'z2', 0, 6, 4, 7),
  ('p-haessal2', 'M32', 32, 'z2', 0, 7, 4, 8),
  ('p-haessal2', 'M33', 33, 'z2', 1, 0, 5, 1),
  ('p-haessal2', 'M34', 34, 'z2', 1, 1, 5, 2),
  ('p-haessal2', 'M35', 35, 'z2', 1, 2, 5, 3),
  ('p-haessal2', 'M36', 36, 'z2', 1, 3, 5, 4),
  ('p-haessal2', 'M37', 37, 'z2', 1, 4, 5, 5),
  ('p-haessal2', 'M38', 38, 'z2', 1, 5, 5, 6),
  ('p-haessal2', 'M39', 39, 'z2', 1, 6, 5, 7),
  ('p-haessal2', 'M40', 40, 'z2', 1, 7, 5, 8),
  ('p-haessal2', 'M41', 41, 'z2', 2, 0, 6, 1),
  ('p-haessal2', 'M42', 42, 'z2', 2, 1, 6, 2),
  ('p-haessal2', 'M43', 43, 'z2', 2, 2, 6, 3),
  ('p-haessal2', 'M44', 44, 'z2', 2, 3, 6, 4),
  ('p-haessal2', 'M45', 45, 'z2', 2, 4, 6, 5),
  ('p-haessal2', 'M46', 46, 'z2', 2, 5, 6, 6),
  ('p-haessal2', 'M47', 47, 'z2', 2, 6, 6, 7),
  ('p-haessal2', 'M48', 48, 'z2', 2, 7, 6, 8)
ON CONFLICT (plant_id, id) DO NOTHING;

INSERT INTO mlpe_layout (plant_id, rated_w, string_count) VALUES
  ('p-gangbyeon', 550, 5)
ON CONFLICT (plant_id) DO NOTHING;

INSERT INTO mlpe_zone (plant_id, id, name, rows, cols, sort_order) VALUES
  ('p-gangbyeon', 'z1', 'A구역', 2, 10, 1),
  ('p-gangbyeon', 'z2', 'B구역', 3, 6, 2),
  ('p-gangbyeon', 'z3', 'C구역', 2, 6, 3)
ON CONFLICT (plant_id, id) DO NOTHING;

INSERT INTO mlpe_module (plant_id, id, no, zone_id, row_no, col_no, string_no, string_order) VALUES
  ('p-gangbyeon', 'M01', 1, 'z1', 0, 0, 1, 1),
  ('p-gangbyeon', 'M02', 2, 'z1', 0, 1, 1, 2),
  ('p-gangbyeon', 'M03', 3, 'z1', 0, 2, 1, 3),
  ('p-gangbyeon', 'M04', 4, 'z1', 0, 3, 1, 4),
  ('p-gangbyeon', 'M05', 5, 'z1', 0, 4, 1, 5),
  ('p-gangbyeon', 'M06', 6, 'z1', 0, 5, 1, 6),
  ('p-gangbyeon', 'M07', 7, 'z1', 0, 6, 1, 7),
  ('p-gangbyeon', 'M08', 8, 'z1', 0, 7, 1, 8),
  ('p-gangbyeon', 'M09', 9, 'z1', 0, 8, 1, 9),
  ('p-gangbyeon', 'M10', 10, 'z1', 0, 9, 1, 10),
  ('p-gangbyeon', 'M11', 11, 'z1', 1, 0, 2, 1),
  ('p-gangbyeon', 'M12', 12, 'z1', 1, 1, 2, 2),
  ('p-gangbyeon', 'M13', 13, 'z1', 1, 2, 2, 3),
  ('p-gangbyeon', 'M14', 14, 'z1', 1, 3, 2, 4),
  ('p-gangbyeon', 'M15', 15, 'z1', 1, 4, 2, 5),
  ('p-gangbyeon', 'M16', 16, 'z1', 1, 5, 2, 6),
  ('p-gangbyeon', 'M17', 17, 'z1', 1, 6, 2, 7),
  ('p-gangbyeon', 'M18', 18, 'z1', 1, 7, 2, 8),
  ('p-gangbyeon', 'M19', 19, 'z1', 1, 8, 2, 9),
  ('p-gangbyeon', 'M20', 20, 'z1', 1, 9, 2, 10),
  ('p-gangbyeon', 'M21', 21, 'z2', 0, 0, 3, 1),
  ('p-gangbyeon', 'M22', 22, 'z2', 0, 1, 3, 2),
  ('p-gangbyeon', 'M23', 23, 'z2', 0, 2, 3, 3),
  ('p-gangbyeon', 'M24', 24, 'z2', 0, 3, 3, 4),
  ('p-gangbyeon', 'M25', 25, 'z2', 0, 4, 3, 5),
  ('p-gangbyeon', 'M26', 26, 'z2', 0, 5, 3, 6),
  ('p-gangbyeon', 'M27', 27, 'z2', 1, 0, 3, 7),
  ('p-gangbyeon', 'M28', 28, 'z2', 1, 1, 3, 8),
  ('p-gangbyeon', 'M29', 29, 'z2', 1, 2, 3, 9),
  ('p-gangbyeon', 'M30', 30, 'z2', 1, 3, 4, 1),
  ('p-gangbyeon', 'M31', 31, 'z2', 1, 4, 4, 2),
  ('p-gangbyeon', 'M32', 32, 'z2', 1, 5, 4, 3),
  ('p-gangbyeon', 'M33', 33, 'z2', 2, 0, 4, 4),
  ('p-gangbyeon', 'M34', 34, 'z2', 2, 1, 4, 5),
  ('p-gangbyeon', 'M35', 35, 'z2', 2, 2, 4, 6),
  ('p-gangbyeon', 'M36', 36, 'z2', 2, 3, 4, 7),
  ('p-gangbyeon', 'M37', 37, 'z2', 2, 4, 4, 8),
  ('p-gangbyeon', 'M38', 38, 'z2', 2, 5, 4, 9),
  ('p-gangbyeon', 'M39', 39, 'z3', 0, 0, 5, 1),
  ('p-gangbyeon', 'M40', 40, 'z3', 0, 1, 5, 2),
  ('p-gangbyeon', 'M41', 41, 'z3', 0, 2, 5, 3),
  ('p-gangbyeon', 'M42', 42, 'z3', 0, 3, 5, 4),
  ('p-gangbyeon', 'M43', 43, 'z3', 0, 4, 5, 5),
  ('p-gangbyeon', 'M44', 44, 'z3', 0, 5, 5, 6),
  ('p-gangbyeon', 'M45', 45, 'z3', 1, 0, 5, 7),
  ('p-gangbyeon', 'M46', 46, 'z3', 1, 1, 5, 8),
  ('p-gangbyeon', 'M47', 47, 'z3', 1, 2, 5, 9),
  ('p-gangbyeon', 'M48', 48, 'z3', 1, 3, 5, 10)
ON CONFLICT (plant_id, id) DO NOTHING;

-- 시뮬레이터: 모든 발전소 실행 중, 날씨 자동
INSERT INTO sim_plant (plant_id) VALUES
  ('p-haessal1'),
  ('p-haessal2'),
  ('p-deulnyeok'),
  ('p-baramgol'),
  ('p-noeul'),
  ('p-solmaru'),
  ('p-saebyeok'),
  ('p-narae1'),
  ('p-gangbyeon'),
  ('p-pureundeul')
ON CONFLICT (plant_id) DO NOTHING;
