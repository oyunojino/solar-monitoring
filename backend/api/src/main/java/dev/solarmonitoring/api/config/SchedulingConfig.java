package dev.solarmonitoring.api.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** 실시간 알람 연결 유지(AlarmStreamHub.heartbeat), 제어 시간초과(ControlTimeouts) */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
public class SchedulingConfig {}
