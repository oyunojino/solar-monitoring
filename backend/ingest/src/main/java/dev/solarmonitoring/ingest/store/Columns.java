package dev.solarmonitoring.ingest.store;

import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/**
 * 여러 행을 배열 열로 묶어 INSERT ... SELECT unnest(...) 한 문장으로 넣는다. 행마다 문장을 보내는 것보다 훨씬 빠르다.
 *
 * @param <R> 행 타입
 */
final class Columns<R> {

  private record Column<R>(String sqlType, Function<R, Object> getter) {}

  private final List<Column<R>> columns = new ArrayList<>();

  Columns<R> text(Function<R, String> f) {
    columns.add(new Column<>("text", f::apply));
    return this;
  }

  Columns<R> float8(Function<R, Double> f) {
    columns.add(new Column<>("float8", f::apply));
    return this;
  }

  Columns<R> int4(Function<R, Integer> f) {
    columns.add(new Column<>("int4", f::apply));
    return this;
  }

  Columns<R> time(Function<R, Instant> f) {
    columns.add(
        new Column<>(
            "timestamptz",
            r -> {
              Instant t = f.apply(r);
              return t == null ? null : Timestamp.from(t);
            }));
    return this;
  }

  /** 열 순서대로 배열 매개변수를 채운다. */
  void bind(Connection con, PreparedStatement ps, List<R> rows) throws SQLException {
    for (int c = 0; c < columns.size(); c++) {
      Column<R> col = columns.get(c);
      Object[] values = new Object[rows.size()];
      for (int i = 0; i < rows.size(); i++) values[i] = col.getter().apply(rows.get(i));
      Array array = con.createArrayOf(col.sqlType(), values);
      ps.setArray(c + 1, array);
    }
  }

  /** "unnest(?::text[], ?::float8[], ...)" */
  String unnest() {
    StringBuilder sb = new StringBuilder("unnest(");
    for (int c = 0; c < columns.size(); c++) {
      if (c > 0) sb.append(", ");
      sb.append("?::").append(columns.get(c).sqlType()).append("[]");
    }
    return sb.append(")").toString();
  }
}
