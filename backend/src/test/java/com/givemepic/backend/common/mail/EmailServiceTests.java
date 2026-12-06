package com.givemepic.backend.common.mail;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Properties;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EmailServiceTests {

    @Test
    void skipsSendingWhenCredentialsAreMissing() {
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = Mockito.mock(ObjectProvider.class);
        JavaMailSender sender = Mockito.mock(JavaMailSender.class);

        EmailService service = new EmailService(provider, "", "", "Give Me Pic", "https://give-me-pic.vercel.app");

        assertFalse(service.isConfigured());
        service.sendWelcomeEmail("user@example.com", "Alice");
        service.sendPasswordResetEmail("user@example.com", "Alice", "raw-token");

        verify(sender, never()).send(any(MimeMessage.class));
    }

    @Test
    void sendsWelcomeAndPasswordResetHtmlEmailsWhenConfigured() {
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = Mockito.mock(ObjectProvider.class);
        JavaMailSender sender = Mockito.mock(JavaMailSender.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        when(provider.getObject()).thenReturn(sender);
        when(sender.createMimeMessage()).thenAnswer(inv -> new MimeMessage(Session.getInstance(new Properties())));

        EmailService service = new EmailService(
                provider,
                "sender@gmail.com",
                "app-password-16ch",
                "Give Me Pic",
                "https://give-me-pic.vercel.app,http://localhost:3000");

        assertTrue(service.isConfigured());
        service.sendWelcomeEmail("user@example.com", "Alice <script>");
        service.sendPasswordResetEmail("user@example.com", "Alice", "token-abc");

        verify(sender, Mockito.times(2)).send(any(MimeMessage.class));
    }
}
