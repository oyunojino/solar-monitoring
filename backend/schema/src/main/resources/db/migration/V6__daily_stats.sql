-- 일별 통계 (PMON-003·011·013). 연속 집계로 만들 수 없는 값을 날짜(한국 시간)별로 둔다.
-- 최대출력의 처음 발생 시각은 최대값을 낸 행이 필요하고, 가동률은 인버터 계측과 일사량 센서를 조인해야 한다.
-- 수집 서비스가 지난 날짜를 채우고, 오늘이나 아직 없는 날짜는 API가 같은 함수로 원자료에서 계산한다.
-- 시각(max_at)은 5분 구간의 끝이다(09:55~10:00 구간은 10:00). 출력이 0뿐인 날은 null이다.

-- 인버터별: 최대출력과 처음 발생 시각, 가동률 구간 수
-- possible_slots: 일사량이 기준 이상이고 그 인버터 계측을 받은 구간(통신 두절 구간은 빠진다)
-- running_slots: 그중 출력이 0보다 큰 구간
CREATE TABLE inverter_day_stat (
  plant_id       text NOT NULL,
  day            date NOT NULL,
  device_id      text NOT NULL,
  max_kw         double precision NOT NULL,
  max_at         timestamptz,
  possible_slots integer NOT NULL CHECK (possible_slots >= 0),
  running_slots  integer NOT NULL CHECK (running_slots BETWEEN 0 AND possible_slots),
  PRIMARY KEY (plant_id, day, device_id)
);

-- 발전소: 같은 구간 인버터 출력 합의 최대와 처음 발생 시각
CREATE TABLE plant_day_stat (
  plant_id text NOT NULL,
  day      date NOT NULL,
  max_kw   double precision NOT NULL,
  max_at   timestamptz,
  PRIMARY KEY (plant_id, day)
);

-- [p_from, p_until) 안에 끝나는 구간으로 날짜별 인버터 통계를 계산한다.
-- p_min_irradiance는 발전 가능 기준(W/m²)으로, 도메인 규칙의 값을 넘긴다.
CREATE FUNCTION inverter_day_stats(
  p_plant_id text, p_from timestamptz, p_until timestamptz, p_min_irradiance double precision)
RETURNS TABLE (day date, device_id text, max_kw double precision, max_at timestamptz,
               possible_slots integer, running_slots integer)
LANGUAGE sql STABLE AS $$
  WITH irradiance AS (
    SELECT s.time, avg(s.irradiance_wm2) AS wm2
    FROM sensor_measurement s
    WHERE s.plant_id = p_plant_id AND s.time >= p_from AND s.time < p_until
      AND s.irradiance_wm2 IS NOT NULL
    GROUP BY s.time
  )
  SELECT (i.time AT TIME ZONE 'Asia/Seoul')::date,
         i.device_id,
         max(i.active_kw),
         (array_agg(i.time + INTERVAL '5 minutes' ORDER BY i.active_kw DESC, i.time)
            FILTER (WHERE i.active_kw > 0))[1],
         (count(*) FILTER (WHERE r.wm2 >= p_min_irradiance))::integer,
         (count(*) FILTER (WHERE r.wm2 >= p_min_irradiance AND i.active_kw > 0))::integer
  FROM inverter_measurement i
  LEFT JOIN irradiance r ON r.time = i.time
  WHERE i.plant_id = p_plant_id AND i.time >= p_from
    AND i.time <= p_until - INTERVAL '5 minutes'
  GROUP BY 1, 2
$$;

CREATE FUNCTION plant_day_stats(p_plant_id text, p_from timestamptz, p_until timestamptz)
RETURNS TABLE (day date, max_kw double precision, max_at timestamptz)
LANGUAGE sql STABLE AS $$
  WITH slot AS (
    SELECT time, sum(active_kw) AS kw
    FROM inverter_measurement
    WHERE plant_id = p_plant_id AND time >= p_from AND time <= p_until - INTERVAL '5 minutes'
    GROUP BY time
  )
  SELECT (time AT TIME ZONE 'Asia/Seoul')::date,
         max(kw),
         (array_agg(time + INTERVAL '5 minutes' ORDER BY kw DESC, time) FILTER (WHERE kw > 0))[1]
  FROM slot
  GROUP BY 1
$$;

-- 모든 발전소의 [p_from, p_to] 날짜 통계를 다시 계산해 저장한다. 저장한 인버터 통계 행 수를 돌려준다.
CREATE FUNCTION refresh_day_stats(p_from date, p_to date, p_min_irradiance double precision)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  p        record;
  t_from   timestamptz := p_from::timestamp AT TIME ZONE 'Asia/Seoul';
  t_until  timestamptz := (p_to + 1)::timestamp AT TIME ZONE 'Asia/Seoul';
  n        integer := 0;
  added    integer;
BEGIN
  FOR p IN SELECT id FROM plant LOOP
    DELETE FROM inverter_day_stat WHERE plant_id = p.id AND day BETWEEN p_from AND p_to;
    DELETE FROM plant_day_stat WHERE plant_id = p.id AND day BETWEEN p_from AND p_to;
    INSERT INTO inverter_day_stat
      SELECT p.id, s.day, s.device_id, s.max_kw, s.max_at, s.possible_slots, s.running_slots
      FROM inverter_day_stats(p.id, t_from, t_until, p_min_irradiance) s;
    GET DIAGNOSTICS added = ROW_COUNT;
    n := n + added;
    INSERT INTO plant_day_stat
      SELECT p.id, s.day, s.max_kw, s.max_at FROM plant_day_stats(p.id, t_from, t_until) s;
  END LOOP;
  RETURN n;
END
$$;
