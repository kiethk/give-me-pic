package com.givemepic.backend.common.observability;

import io.sentry.SentryEvent;
import io.sentry.SentryOptions;
import io.sentry.protocol.Message;
import io.sentry.protocol.Request;
import io.sentry.protocol.SentryException;
import io.sentry.protocol.SentryTransaction;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;
import java.util.regex.Pattern;

@Configuration
public class SentryScrubbingConfig {

    private static final int MAX_EXCEPTION_MESSAGE_LEN = 300;
    private static final Pattern SECRET_PARAM = Pattern.compile(
            "(?i)(token|key|secret|password|authorization|signature)=[^&\\s\"']+"
    );

    @Bean
    public SentryOptions.BeforeSendCallback sentryBeforeSendCallback() {
        return (event, hint) -> scrubEvent(event);
    }

    @Bean
    public SentryOptions.BeforeSendTransactionCallback sentryBeforeSendTransactionCallback() {
        return (transaction, hint) -> scrubTransaction(transaction);
    }

    static SentryEvent scrubEvent(SentryEvent event) {
        scrubRequest(event.getRequest());
        event.setUser(null);
        event.setServerName(null);

        Message msg = event.getMessage();
        if (msg != null && msg.getMessage() != null) {
            msg.setMessage(sanitizeMessage(msg.getMessage()));
        }
        if (msg != null && msg.getFormatted() != null) {
            msg.setFormatted(sanitizeMessage(msg.getFormatted()));
        }

        List<SentryException> exceptions = event.getExceptions();
        if (exceptions != null) {
            for (SentryException ex : exceptions) {
                if (ex.getValue() != null) {
                    ex.setValue(sanitizeMessage(ex.getValue()));
                }
            }
        }
        return event;
    }

    static SentryTransaction scrubTransaction(SentryTransaction transaction) {
        scrubRequest(transaction.getRequest());
        transaction.setUser(null);
        transaction.setServerName(null);
        return transaction;
    }

    private static void scrubRequest(Request request) {
        if (request == null) {
            return;
        }
        request.setQueryString(null);
        request.setCookies(null);
        request.setHeaders(null);
        request.setData(null);
        String url = request.getUrl();
        if (url != null) {
            int q = url.indexOf('?');
            if (q >= 0) {
                url = url.substring(0, q);
            }
            int h = url.indexOf('#');
            if (h >= 0) {
                url = url.substring(0, h);
            }
            request.setUrl(url);
        }
    }

    private static String sanitizeMessage(String raw) {
        String scrubbed = SECRET_PARAM.matcher(raw).replaceAll("$1=[REDACTED]");
        if (scrubbed.contains("response") && scrubbed.length() > MAX_EXCEPTION_MESSAGE_LEN) {
            return scrubbed.substring(0, MAX_EXCEPTION_MESSAGE_LEN) + "...[TRUNCATED]";
        }
        if (scrubbed.length() > MAX_EXCEPTION_MESSAGE_LEN) {
            return scrubbed.substring(0, MAX_EXCEPTION_MESSAGE_LEN) + "...[TRUNCATED]";
        }
        return scrubbed;
    }
}
