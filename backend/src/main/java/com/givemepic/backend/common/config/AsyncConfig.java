package com.givemepic.backend.common.config;

import org.slf4j.MDC;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.TaskDecorator;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.client.RestClient;

import java.util.Map;
import java.util.concurrent.Executor;

@Configuration
@EnableAsync
@EnableScheduling
public class AsyncConfig {

	@Bean
	public RestClient.Builder restClientBuilder() {
		return RestClient.builder();
	}

	@Bean(name = "ocrTaskExecutor")
	public Executor ocrTaskExecutor() {
		ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
		executor.setCorePoolSize(2);
		executor.setMaxPoolSize(4);
		executor.setQueueCapacity(100);
		executor.setThreadNamePrefix("ocr-worker-");
		executor.setTaskDecorator(mdcTaskDecorator());
		executor.initialize();
		return executor;
	}

	@Bean(name = "mailTaskExecutor")
	public Executor mailTaskExecutor() {
		ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
		executor.setCorePoolSize(2);
		executor.setMaxPoolSize(4);
		executor.setQueueCapacity(100);
		executor.setThreadNamePrefix("mail-worker-");
		executor.setTaskDecorator(mdcTaskDecorator());
		executor.initialize();
		return executor;
	}

	@Bean(name = "studioTaskExecutor")
	public Executor studioTaskExecutor() {
		ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
		executor.setCorePoolSize(2);
		executor.setMaxPoolSize(4);
		executor.setQueueCapacity(100);
		executor.setThreadNamePrefix("studio-worker-");
		executor.setTaskDecorator(mdcTaskDecorator());
		executor.initialize();
		return executor;
	}

	private TaskDecorator mdcTaskDecorator() {
		return runnable -> {
			Map<String, String> contextMap = MDC.getCopyOfContextMap();
			return () -> {
				Map<String, String> previous = MDC.getCopyOfContextMap();
				if (contextMap != null) {
					MDC.setContextMap(contextMap);
				} else {
					MDC.clear();
				}
				try {
					runnable.run();
				} finally {
					if (previous != null) {
						MDC.setContextMap(previous);
					} else {
						MDC.clear();
					}
				}
			};
		};
	}
}
