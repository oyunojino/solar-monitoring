package dev.solarmonitoring.api.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** 실시간 알람 연결 유지(AlarmStreamHub.heartbeat) */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
public class SchedulingConfig {}
