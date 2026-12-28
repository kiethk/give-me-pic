package com.givemepic.backend.common.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class RateLimitingService {

    private static final int MAX_BUCKET_CACHE_SIZE = 10_000;

    public enum ActionType {
        UPLOAD,
        CHAT,
        STUDIO,
        LOGIN,
        REFRESH,
        DELETE_ACCOUNT
    }

    // Bounded LRU cache per user/IP per action type to prevent heap OOM from rotating IP headers
    private final Map<String, Bucket> cache = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                    return size() > MAX_BUCKET_CACHE_SIZE;
                }
            }
    );

    public Bucket resolveBucket(String keyId, ActionType actionType) {
        String key = keyId + ":" + actionType.name();
        synchronized (cache) {
            Bucket existing = cache.get(key);
            if (existing != null) {
                return existing;
            }
            Bucket created = newBucket(actionType);
            cache.put(key, created);
            return created;
        }
    }

    private Bucket newBucket(ActionType actionType) {
        return switch (actionType) {
            case UPLOAD -> {
                // 50 requests per hour
                Bandwidth limit = Bandwidth.classic(50, Refill.intervally(50, Duration.ofHours(1)));
                yield Bucket.builder().addLimit(limit).build();
            }
            case CHAT -> {
                // 50 requests per hour
                Bandwidth limit = Bandwidth.classic(50, Refill.intervally(50, Duration.ofHours(1)));
                yield Bucket.builder().addLimit(limit).build();
            }
            case STUDIO -> {
                // 10 requests per hour
                Bandwidth limit = Bandwidth.classic(10, Refill.intervally(10, Duration.ofHours(1)));
                yield Bucket.builder().addLimit(limit).build();
            }
            case LOGIN -> {
                // 5 requests per minute
                Bandwidth limit = Bandwidth.classic(5, Refill.intervally(5, Duration.ofMinutes(1)));
                yield Bucket.builder().addLimit(limit).build();
            }
            case REFRESH -> {
                // 30 requests per minute per IP
                Bandwidth limit = Bandwidth.classic(30, Refill.intervally(30, Duration.ofMinutes(1)));
                yield Bucket.builder().addLimit(limit).build();
            }
            case DELETE_ACCOUNT -> {
                // 5 requests per 15 minutes per user
                Bandwidth limit = Bandwidth.classic(5, Refill.intervally(5, Duration.ofMinutes(15)));
                yield Bucket.builder().addLimit(limit).build();
            }
        };
    }
}
