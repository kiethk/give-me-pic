package com.givemepic.backend.auth.service;

import com.givemepic.backend.auth.dto.AuthResponse;
import com.givemepic.backend.auth.dto.ForgotPasswordRequest;
import com.givemepic.backend.auth.dto.GoogleAuthRequest;
import com.givemepic.backend.auth.dto.GoogleTokenPayload;
import com.givemepic.backend.auth.dto.LoginRequest;
import com.givemepic.backend.auth.dto.RegisterRequest;
import com.givemepic.backend.auth.dto.ResetPasswordRequest;
import com.givemepic.backend.auth.dto.SetPasswordRequest;
import com.givemepic.backend.auth.dto.UpdateLanguageRequest;
import com.givemepic.backend.auth.dto.UserProfileResponse;
import com.givemepic.backend.auth.entity.PasswordResetToken;
import com.givemepic.backend.auth.entity.RefreshToken;
import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.PasswordResetTokenRepository;
import com.givemepic.backend.auth.repository.RefreshTokenRepository;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.common.mail.EmailService;
import com.givemepic.backend.common.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTests {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtService jwtService;

    @Mock
    private GoogleTokenVerifier googleTokenVerifier;

    @Mock
    private EmailService emailService;

    @InjectMocks
    private AuthService authService;

    private User testUser;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(userId)
                .email("test@example.com")
                .passwordHash("hashed-password")
                .displayName("Test User")
                .build();
    }

    @Test
    void register_Success() {
        // Arrange
        RegisterRequest request = new RegisterRequest("test@example.com", "password", "Test User", true);
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("password")).thenReturn("hashed-password");
        
        // Stub save user to assign id for token generation
        doAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(userId);
            return u;
        }).when(userRepository).save(any(User.class));

        when(jwtService.generateAccessToken(userId, "test@example.com")).thenReturn("mock-access-token");

        // Act
        AuthResponse response = authService.register(request);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("test@example.com");
        assertThat(response.accessToken()).isEqualTo("mock-access-token");
        assertThat(response.refreshToken()).isNotNull();

        verify(userRepository).save(any(User.class));
        verify(refreshTokenRepository).save(any(RefreshToken.class));
        verify(emailService).sendWelcomeEmail("test@example.com", "Test User");
    }

    @Test
    void register_ThrowsException_WhenEmailExists() {
        // Arrange
        RegisterRequest request = new RegisterRequest("test@example.com", "password", "Test User", true);
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(testUser));

        // Act & Assert
        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Email is already in use");

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void register_ThrowsGoogleHint_WhenEmailBelongsToGoogleOnlyUser() {
        User googleOnlyUser = User.builder()
                .id(userId)
                .email("google@example.com")
                .displayName("Google User")
                .passwordHash(null)
                .provider("google")
                .providerId("sub-1")
                .build();
        RegisterRequest request = new RegisterRequest("GOOGLE@example.com", "password123", "Google User", true);
        when(userRepository.findByEmailIgnoreCase("google@example.com")).thenReturn(Optional.of(googleOnlyUser));

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("This email is registered with Google. Please sign in with Google.");

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void login_Success() {
        // Arrange
        LoginRequest request = new LoginRequest("test@example.com", "password");
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("password", "hashed-password")).thenReturn(true);
        when(jwtService.generateAccessToken(userId, "test@example.com")).thenReturn("mock-access-token");

        // Act
        AuthResponse response = authService.login(request);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("test@example.com");
        assertThat(response.accessToken()).isEqualTo("mock-access-token");

        ArgumentCaptor<RefreshToken> tokenCaptor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(tokenCaptor.capture());
        
        RefreshToken savedToken = tokenCaptor.getValue();
        assertThat(savedToken.getUserId()).isEqualTo(userId);
        assertThat(savedToken.getTokenHash()).isNotNull();
    }

    @Test
    void login_ThrowsException_WhenUserNotFound() {
        // Arrange
        LoginRequest request = new LoginRequest("test@example.com", "password");
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> authService.login(request))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid email or password");
    }

    @Test
    void login_ThrowsException_WhenPasswordWrong() {
        // Arrange
        LoginRequest request = new LoginRequest("test@example.com", "wrong-password");
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("wrong-password", "hashed-password")).thenReturn(false);

        // Act & Assert
        assertThatThrownBy(() -> authService.login(request))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid email or password");
    }

    @Test
    void getProfile_Success() {
        // Arrange
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));

        // Act
        UserProfileResponse response = authService.getProfile(userId);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("test@example.com");
        assertThat(response.displayName()).isEqualTo("Test User");
        assertThat(response.hasPassword()).isTrue();
    }

    @Test
    void getProfile_ThrowsException_WhenUserNotFound() {
        // Arrange
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> authService.getProfile(userId))
                .isInstanceOf(ResponseStatusException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.NOT_FOUND);
    }

    @Test
    void authenticateWithGoogle_NewUser_CreatesUser() {
        // Arrange
        GoogleAuthRequest request = new GoogleAuthRequest("valid-id-token", true);
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "google-sub-123",
                "googleuser@example.com",
                "true",
                "Google User",
                "https://avatar.url/pic.jpg",
                "client-id-123",
                "https://accounts.google.com"
        );
        when(googleTokenVerifier.verify("valid-id-token")).thenReturn(payload);
        when(userRepository.findByEmailIgnoreCase("googleuser@example.com")).thenReturn(Optional.empty());

        UUID newUserId = UUID.randomUUID();
        doAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(newUserId);
            return u;
        }).when(userRepository).save(any(User.class));

        when(jwtService.generateAccessToken(newUserId, "googleuser@example.com")).thenReturn("access-token-xyz");

        // Act
        AuthResponse response = authService.authenticateWithGoogle(request);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("googleuser@example.com");
        assertThat(response.displayName()).isEqualTo("Google User");

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        User savedUser = userCaptor.getValue();
        assertThat(savedUser.getProvider()).isEqualTo("google");
        assertThat(savedUser.getProviderId()).isEqualTo("google-sub-123");
        assertThat(savedUser.getPasswordHash()).isNull();
        assertThat(savedUser.getAvatarUrl()).isEqualTo("https://avatar.url/pic.jpg");
        assertThat(savedUser.getTermsAcceptedAt()).isNotNull();
        assertThat(savedUser.getTermsVersion()).isEqualTo(AuthService.CURRENT_TERMS_VERSION);
        verify(emailService).sendWelcomeEmail("googleuser@example.com", "Google User");
    }

    @Test
    void authenticateWithGoogle_NewUserWithoutConsent_ThrowsConsentRequired() {
        GoogleAuthRequest request = new GoogleAuthRequest("valid-id-token");
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "google-sub-no-consent",
                "noconsent@example.com",
                "true",
                "No Consent",
                null,
                "client-id-123",
                "https://accounts.google.com"
        );
        when(googleTokenVerifier.verify("valid-id-token")).thenReturn(payload);
        when(userRepository.findByEmailIgnoreCase("noconsent@example.com")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.authenticateWithGoogle(request))
                .isInstanceOf(com.givemepic.backend.common.exception.ConsentRequiredException.class);
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void authenticateWithGoogle_NewUser_TruncatesLongDisplayNameAndIgnoresOversizedAvatar() {
        // Arrange
        String veryLongName = "A".repeat(150);
        String veryLongAvatar = "https://example.com/" + "x".repeat(600);
        GoogleAuthRequest request = new GoogleAuthRequest("valid-id-token", true);
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "google-sub-789",
                "LONGNAME@EXAMPLE.COM",
                "true",
                veryLongName,
                veryLongAvatar,
                "client-id-123",
                "https://accounts.google.com"
        );
        when(googleTokenVerifier.verify("valid-id-token")).thenReturn(payload);
        when(userRepository.findByEmailIgnoreCase("longname@example.com")).thenReturn(Optional.empty());

        UUID newUserId = UUID.randomUUID();
        doAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(newUserId);
            return u;
        }).when(userRepository).save(any(User.class));

        when(jwtService.generateAccessToken(newUserId, "longname@example.com")).thenReturn("access-token-long");

        // Act
        AuthResponse response = authService.authenticateWithGoogle(request);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("longname@example.com");

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        User savedUser = userCaptor.getValue();
        assertThat(savedUser.getDisplayName()).hasSize(100);
        assertThat(savedUser.getAvatarUrl()).isNull(); // Exceeds 500 characters
    }

    @Test
    void authenticateWithGoogle_ExistingUser_LinksAndSyncsAvatar() {
        // Arrange
        User existingUser = User.builder()
                .id(userId)
                .email("existing@example.com")
                .displayName("Existing Local")
                .passwordHash("local-hash")
                .avatarUrl(null)
                .provider("local")
                .build();

        GoogleAuthRequest request = new GoogleAuthRequest("valid-id-token");
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "google-sub-456",
                "EXISTING@EXAMPLE.COM",
                "true",
                "Google Display",
                "https://new-avatar.url/pic.jpg",
                "client-id-123",
                "https://accounts.google.com"
        );
        when(googleTokenVerifier.verify("valid-id-token")).thenReturn(payload);
        when(userRepository.findByEmailIgnoreCase("existing@example.com")).thenReturn(Optional.of(existingUser));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(jwtService.generateAccessToken(userId, "existing@example.com")).thenReturn("access-token-existing");

        // Act
        AuthResponse response = authService.authenticateWithGoogle(request);

        // Assert
        assertThat(response).isNotNull();
        assertThat(response.email()).isEqualTo("existing@example.com");

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        User savedUser = userCaptor.getValue();
        assertThat(savedUser.getProvider()).isEqualTo("google");
        assertThat(savedUser.getProviderId()).isEqualTo("google-sub-456");
        assertThat(savedUser.getAvatarUrl()).isEqualTo("https://new-avatar.url/pic.jpg");
        assertThat(savedUser.getPasswordHash()).isEqualTo("local-hash"); // Preserved
        verify(emailService, never()).sendWelcomeEmail(any(), any());
    }

    @Test
    void login_ThrowsGoogleHint_WhenPasswordHashIsNull() {
        // Arrange: User signed up via Google with null passwordHash
        User googleOnlyUser = User.builder()
                .id(userId)
                .email("google-only@example.com")
                .displayName("Google User")
                .passwordHash(null)
                .provider("google")
                .providerId("sub-123")
                .build();
        when(userRepository.findByEmailIgnoreCase("google-only@example.com")).thenReturn(Optional.of(googleOnlyUser));

        LoginRequest request = new LoginRequest("google-only@example.com", "any-password");

        // Act & Assert
        assertThatThrownBy(() -> authService.login(request))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("This account uses Google Sign-In");
    }

    @Test
    void setOrChangePassword_SetsPasswordForGoogleOnlyUserWithoutRevokingTokens() {
        User googleOnlyUser = User.builder()
                .id(userId)
                .email("google-only@example.com")
                .displayName("Google User")
                .passwordHash(null)
                .provider("google")
                .providerId("sub-123")
                .build();
        when(userRepository.findById(userId)).thenReturn(Optional.of(googleOnlyUser));
        when(passwordEncoder.encode("newpassword123")).thenReturn("encoded-new-pass");

        AuthService.PasswordUpdateResult result = authService.setOrChangePassword(
                userId, new SetPasswordRequest(null, "newpassword123"));

        assertThat(googleOnlyUser.getPasswordHash()).isEqualTo("encoded-new-pass");
        assertThat(result.profile().hasPassword()).isTrue();
        assertThat(result.rotatedAuth()).isNull();
        verify(refreshTokenRepository, never()).revokeAllActiveByUserId(any());
        verify(userRepository).save(googleOnlyUser);
    }

    @Test
    void setOrChangePassword_ChangesPasswordAndRotatesSessionWhenAlreadyHasPassword() {
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("oldpassword", "hashed-password")).thenReturn(true);
        when(passwordEncoder.matches("newpassword123", "hashed-password")).thenReturn(false);
        when(passwordEncoder.encode("newpassword123")).thenReturn("encoded-new-pass");
        when(jwtService.generateAccessToken(userId, "test@example.com")).thenReturn("rotated-access-token");

        AuthService.PasswordUpdateResult result = authService.setOrChangePassword(
                userId, new SetPasswordRequest("oldpassword", "newpassword123"));

        assertThat(testUser.getPasswordHash()).isEqualTo("encoded-new-pass");
        assertThat(result.profile().hasPassword()).isTrue();
        assertThat(result.rotatedAuth()).isNotNull();
        assertThat(result.rotatedAuth().accessToken()).isEqualTo("rotated-access-token");
        verify(refreshTokenRepository).revokeAllActiveByUserId(userId);
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void setOrChangePassword_ThrowsBadRequestWhenCurrentPasswordIncorrect() {
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("wrong-current", "hashed-password")).thenReturn(false);

        assertThatThrownBy(() -> authService.setOrChangePassword(
                userId, new SetPasswordRequest("wrong-current", "newpassword123")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Current password is incorrect");

        verify(userRepository, never()).save(any());
        verify(refreshTokenRepository, never()).revokeAllActiveByUserId(any());
    }

    @Test
    void requestPasswordReset_CreatesHashedTokenAndSendsEmail() {
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(testUser));
        when(passwordResetTokenRepository.existsByUserIdAndCreatedAtAfter(eq(userId), any(Instant.class)))
                .thenReturn(false);

        authService.requestPasswordReset(new ForgotPasswordRequest("TEST@example.com"));

        verify(passwordResetTokenRepository).invalidateAllActiveByUserId(eq(userId), any(Instant.class));
        verify(passwordResetTokenRepository).save(any(PasswordResetToken.class));
        verify(emailService).sendPasswordResetEmail(eq("test@example.com"), eq("Test User"), anyString());
    }

    @Test
    void requestPasswordReset_RespectsCooldownWindow() {
        when(userRepository.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(testUser));
        when(passwordResetTokenRepository.existsByUserIdAndCreatedAtAfter(eq(userId), any(Instant.class)))
                .thenReturn(true);

        authService.requestPasswordReset(new ForgotPasswordRequest("test@example.com"));

        verify(passwordResetTokenRepository, never()).save(any());
        verify(emailService, never()).sendPasswordResetEmail(any(), any(), any());
    }

    @Test
    void requestPasswordReset_SilentlyIgnoresUnknownEmail() {
        when(userRepository.findByEmailIgnoreCase("nobody@example.com")).thenReturn(Optional.empty());

        authService.requestPasswordReset(new ForgotPasswordRequest("nobody@example.com"));

        verify(passwordResetTokenRepository, never()).save(any());
        verify(emailService, never()).sendPasswordResetEmail(any(), any(), any());
    }

    @Test
    void resetPassword_UpdatesPasswordMarksTokenUsedAndRevokesRefreshTokens() {
        PasswordResetToken token = PasswordResetToken.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .tokenHash("hashed-token")
                .expiresAt(Instant.now().plusSeconds(600))
                .usedAt(null)
                .build();
        when(passwordResetTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(token));
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));
        when(passwordEncoder.encode("brandNewPass123")).thenReturn("encoded-brand-new");

        authService.resetPassword(new ResetPasswordRequest("raw-token-value", "brandNewPass123"));

        assertThat(testUser.getPasswordHash()).isEqualTo("encoded-brand-new");
        assertThat(token.getUsedAt()).isNotNull();
        verify(userRepository).save(testUser);
        verify(passwordResetTokenRepository).save(token);
        verify(refreshTokenRepository).revokeAllActiveByUserId(userId);
    }

    @Test
    void resetPassword_RejectsExpiredOrUsedToken() {
        PasswordResetToken expiredToken = PasswordResetToken.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .tokenHash("hashed-token")
                .expiresAt(Instant.now().minusSeconds(10))
                .usedAt(null)
                .build();
        when(passwordResetTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(expiredToken));

        assertThatThrownBy(() -> authService.resetPassword(new ResetPasswordRequest("raw-token", "newPassword123")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Reset link is invalid or has expired");

        verify(userRepository, never()).save(any());
        verify(refreshTokenRepository, never()).revokeAllActiveByUserId(any());
    }

    @Test
    void updateLanguage_normalizesCodeAndPreservesOtherProfileFields() {
        testUser.setDisplayName("Test User");
        testUser.setAvatarUrl("https://cdn.example/a.png");
        testUser.setPasswordHash("hashed-password");
        testUser.setPreferredLanguage(null);
        when(userRepository.findById(userId)).thenReturn(Optional.of(testUser));

        UserProfileResponse response = authService.updateLanguage(userId, new UpdateLanguageRequest(" VI "));

        assertThat(response.preferredLanguage()).isEqualTo("vi");
        assertThat(response.displayName()).isEqualTo("Test User");
        assertThat(response.avatarUrl()).isEqualTo("https://cdn.example/a.png");
        assertThat(response.hasPassword()).isTrue();

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getPreferredLanguage()).isEqualTo("vi");
    }

    @Test
    void updateLanguage_rejectsUnsupportedOrBlankLocale() {
        assertThatThrownBy(() -> authService.updateLanguage(userId, new UpdateLanguageRequest("fr")))
                .isInstanceOf(ResponseStatusException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_REQUEST);

        assertThatThrownBy(() -> authService.updateLanguage(userId, new UpdateLanguageRequest("  ")))
                .isInstanceOf(ResponseStatusException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.BAD_REQUEST);

        verify(userRepository, never()).save(any());
    }
}
