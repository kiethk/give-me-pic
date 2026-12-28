package com.givemepic.backend.common.ratelimit;

import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

@Component
@RequiredArgsConstructor
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final Pattern STUDIO_GENERATE_PATH_PATTERN =
            Pattern.compile("^/api/studio/(guides|decks|quizzes)/generate$");

    private final RateLimitingService rateLimitingService;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        String rawUri = request.getRequestURI();
        String contextPath = request.getContextPath();
        String uri = (contextPath != null && !contextPath.isEmpty() && rawUri.startsWith(contextPath))
                ? rawUri.substring(contextPath.length())
                : rawUri;
        if (uri.length() > 1 && uri.endsWith("/")) {
            uri = uri.substring(0, uri.length() - 1);
        }

        RateLimitingService.ActionType actionType = null;
        if ((uri.startsWith("/api/media/upload") && request.getMethod().equalsIgnoreCase("POST"))
                || (uri.equals("/api/media/presigned-url") && request.getMethod().equalsIgnoreCase("GET"))
                || (uri.equals("/api/media/confirm-upload") && request.getMethod().equalsIgnoreCase("POST"))) {
            actionType = RateLimitingService.ActionType.UPLOAD;
        } else if (uri.startsWith("/api/chat") && request.getMethod().equalsIgnoreCase("POST")) {
            actionType = RateLimitingService.ActionType.CHAT;
        } else if (STUDIO_GENERATE_PATH_PATTERN.matcher(uri).matches() && request.getMethod().equalsIgnoreCase("POST")) {
            actionType = RateLimitingService.ActionType.STUDIO;
        } else if (uri.equals("/api/auth/login") && request.getMethod().equalsIgnoreCase("POST")) {
            actionType = RateLimitingService.ActionType.LOGIN;
        } else if (uri.equals("/api/auth/refresh") && request.getMethod().equalsIgnoreCase("POST")) {
            actionType = RateLimitingService.ActionType.REFRESH;
        } else if (uri.equals("/api/auth/account") && request.getMethod().equalsIgnoreCase("DELETE")) {
            actionType = RateLimitingService.ActionType.DELETE_ACCOUNT;
        }

        if (actionType != null) {
            String rateLimitKey;

            if (actionType == RateLimitingService.ActionType.LOGIN
                    || actionType == RateLimitingService.ActionType.REFRESH) {
                rateLimitKey = extractClientIp(request);
            } else {
                Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
                if (authentication == null || !authentication.isAuthenticated() || "anonymousUser".equals(authentication.getPrincipal())) {
                    return true; // Let auth filter handle unauthenticated requests
                }
                
                // Assuming the principal is the userId (as set in JwtAuthFilter)
                rateLimitKey = authentication.getName();
                if (rateLimitKey == null) {
                    return true;
                }
            }

            Bucket bucket = rateLimitingService.resolveBucket(rateLimitKey, actionType);
            ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
            
            if (!probe.isConsumed()) {
                long waitForRefill = probe.getNanosToWaitForRefill();
                long waitForRefillSeconds = TimeUnit.NANOSECONDS.toSeconds(waitForRefill);
                
                response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
                response.setHeader("Retry-After", String.valueOf(waitForRefillSeconds));
                response.setContentType("application/json");
                response.getWriter().write("{\"message\": \"Too many requests. Please try again later.\"}");
                return false;
            }
        }
        
        return true;
    }

    private String extractClientIp(HttpServletRequest request) {
        String xForwardedFor = request.getHeader("X-Forwarded-For");
        if (xForwardedFor != null && !xForwardedFor.isBlank()) {
            return xForwardedFor.split(",")[0].trim();
        }
        String xRealIp = request.getHeader("X-Real-IP");
        if (xRealIp != null && !xRealIp.isBlank()) {
            return xRealIp.trim();
        }
        return request.getRemoteAddr();
    }
}
