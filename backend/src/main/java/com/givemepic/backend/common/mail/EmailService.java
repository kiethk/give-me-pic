package com.givemepic.backend.common.mail;

import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Asynchronous transactional email sender backed by Spring JavaMailSender (Gmail SMTP).
 * Gracefully no-ops with a warning log when SMTP credentials are not configured.
 */
@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final String mailUsername;
    private final String mailPassword;
    private final String fromName;
    private final String primaryFrontendUrl;

    public EmailService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${spring.mail.username:}") String mailUsername,
            @Value("${spring.mail.password:}") String mailPassword,
            @Value("${app.mail.from-name:Give Me Pic}") String fromName,
            @Value("${app.frontend-origin:http://localhost:3000}") String frontendOrigin) {
        this.mailSenderProvider = mailSenderProvider;
        this.mailUsername = mailUsername != null ? mailUsername.trim() : "";
        this.mailPassword = mailPassword != null ? mailPassword.trim() : "";
        this.fromName = (fromName != null && !fromName.isBlank()) ? fromName.trim() : "Give Me Pic";
        this.primaryFrontendUrl = resolvePrimaryFrontendUrl(frontendOrigin);
    }

    public boolean isConfigured() {
        return !mailUsername.isEmpty() && !mailPassword.isEmpty() && mailSenderProvider.getIfAvailable() != null;
    }

    @Async("mailTaskExecutor")
    public void sendWelcomeEmail(String toEmail, String displayName) {
        String safeName = escapeHtml(displayName != null && !displayName.isBlank() ? displayName.trim() : "there");
        String appUrl = primaryFrontendUrl + "/dashboard/chat";

        String html = """
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
                  <h2 style="margin: 0 0 12px; color: #111827;">Welcome to Give Me Pic!</h2>
                  <p style="margin: 0 0 16px; line-height: 1.6;">Hi %s,</p>
                  <p style="margin: 0 0 16px; line-height: 1.6;">
                    Thanks for joining <strong>Give Me Pic</strong>. You can now upload lecture slides and study photos, organize them by subject, and ask AI questions grounded in your own notes.
                  </p>
                  <p style="margin: 24px 0;">
                    <a href="%s" style="display: inline-block; background-color: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
                      Open Give Me Pic
                    </a>
                  </p>
                  <p style="margin: 24px 0 0; font-size: 12px; color: #6b7280;">
                    If you did not create this account, you can safely ignore this email.
                  </p>
                </div>
                """.formatted(safeName, appUrl);

        sendHtmlEmail(toEmail, "Welcome to Give Me Pic!", html);
    }

    @Async("mailTaskExecutor")
    public void sendPasswordResetEmail(String toEmail, String displayName, String rawToken) {
        String safeName = escapeHtml(displayName != null && !displayName.isBlank() ? displayName.trim() : "there");
        String encodedToken = URLEncoder.encode(rawToken, StandardCharsets.UTF_8);
        String resetUrl = primaryFrontendUrl + "/reset-password?token=" + encodedToken;

        String html = """
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
                  <h2 style="margin: 0 0 12px; color: #111827;">Reset your password</h2>
                  <p style="margin: 0 0 16px; line-height: 1.6;">Hi %s,</p>
                  <p style="margin: 0 0 16px; line-height: 1.6;">
                    We received a request to reset the password for your <strong>Give Me Pic</strong> account. Click the button below to choose a new password. This link expires in <strong>15 minutes</strong>.
                  </p>
                  <p style="margin: 24px 0;">
                    <a href="%s" style="display: inline-block; background-color: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
                      Reset Password
                    </a>
                  </p>
                  <p style="margin: 0 0 12px; font-size: 13px; color: #4b5563; word-break: break-all;">
                    Or copy and paste this link into your browser:<br />
                    <a href="%s" style="color: #2563eb;">%s</a>
                  </p>
                  <p style="margin: 24px 0 0; font-size: 12px; color: #6b7280;">
                    If you didn't request a password reset, you can safely ignore this email.
                  </p>
                </div>
                """.formatted(safeName, resetUrl, resetUrl, escapeHtml(resetUrl));

        sendHtmlEmail(toEmail, "Reset your Give Me Pic password", html);
    }

    private void sendHtmlEmail(String toEmail, String subject, String htmlBody) {
        if (!isConfigured()) {
            log.warn("SMTP credentials are not configured; skipping email '{}' to {}", subject, toEmail);
            return;
        }

        try {
            JavaMailSender mailSender = mailSenderProvider.getObject();
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(new InternetAddress(mailUsername, fromName, StandardCharsets.UTF_8.name()));
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlBody, true);
            mailSender.send(message);
            log.info("Sent email '{}' to {}", subject, toEmail);
        } catch (Exception ex) {
            log.error("Failed to send email '{}' to {}: {}", subject, toEmail, ex.getMessage(), ex);
        }
    }

    private static String resolvePrimaryFrontendUrl(String frontendOrigin) {
        if (frontendOrigin == null || frontendOrigin.isBlank()) {
            return "http://localhost:3000";
        }
        return Arrays.stream(frontendOrigin.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .findFirst()
                .map(url -> url.endsWith("/") ? url.substring(0, url.length() - 1) : url)
                .orElse("http://localhost:3000");
    }

    private static String escapeHtml(String input) {
        return input
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }
}
