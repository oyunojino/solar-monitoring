package dev.solarmonitoring.ingest.pipeline;

import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.stereotype.Component;

/** 밀린 메시지를 다 읽었는지. 과거 채우기를 읽는 동안에는 수신 기록이 실제 시각보다 뒤처져 있어 통신 두절로 잘못 판정하므로, 처음 따라잡은 뒤부터 통신 판정을 한다. */
@Component
public class CatchUp {

  private final AtomicBoolean caughtUp = new AtomicBoolean();

  public boolean caughtUp() {
    return caughtUp.get();
  }

  public void markCaughtUp() {
    caughtUp.set(true);
  }
}
