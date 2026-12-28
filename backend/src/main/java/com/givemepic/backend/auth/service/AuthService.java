package com.givemepic.backend.auth.service;

import com.givemepic.backend.auth.dto.AuthResponse;
import com.givemepic.backend.auth.dto.DeleteAccountRequest;
import com.givemepic.backend.auth.dto.ForgotPasswordRequest;
import com.givemepic.backend.auth.dto.GoogleAuthRequest;
import com.givemepic.backend.auth.dto.GoogleTokenPayload;
import com.givemepic.backend.auth.dto.LoginRequest;
import com.givemepic.backend.auth.dto.RegisterRequest;
import com.givemepic.backend.auth.dto.ResetPasswordRequest;
import com.givemepic.backend.auth.dto.SetPasswordRequest;
import com.givemepic.backend.auth.dto.UiLocale;
import com.givemepic.backend.auth.dto.UpdateLanguageRequest;
import com.givemepic.backend.auth.dto.UpdateProfileRequest;
import com.givemepic.backend.auth.dto.UserProfileResponse;
import com.givemepic.backend.auth.dto.UserQuotaSnapshot;
import com.givemepic.backend.auth.entity.PasswordResetToken;
import com.givemepic.backend.auth.entity.RefreshToken;
import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.PasswordResetTokenRepository;
import com.givemepic.backend.auth.repository.RefreshTokenRepository;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.common.exception.ConsentRequiredException;
import com.givemepic.backend.common.mail.EmailService;
import com.givemepic.backend.common.security.JwtService;
import com.givemepic.backend.media.storage.ObjectStorageService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

@Service
@RequiredArgsConstructor
public class AuthService {

    public static final String CURRENT_TERMS_VERSION = "2026-12-28";

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final long PASSWORD_RESET_TTL_SECONDS = 15 * 60L;
    private static final long PASSWORD_RESET_COOLDOWN_SECONDS = 60L;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final ObjectStorageService storageService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final EmailService emailService;

    @Value("${jwt.refresh-token-expiration-ms:604800000}")
    private long refreshTokenExpirationMs = 604_800_000L;

    @Value("${app.storage.public-avatar-base-url:}")
    private String publicAvatarBaseUrl = "";

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        userRepository.findByEmailIgnoreCase(normalizedEmail).ifPresent(existingUser -> {
            if (existingUser.getPasswordHash() == null || existingUser.getPasswordHash().isBlank()) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "This email is registered with Google. Please sign in with Google."
                );
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email is already in use");
        });

        User user = User.builder()
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(request.password()))
                .displayName(request.displayName())
                .termsAcceptedAt(Instant.now())
                .termsVersion(CURRENT_TERMS_VERSION)
                .build();

        userRepository.save(user);
        runAfterCommit(() -> emailService.sendWelcomeEmail(user.getEmail(), user.getDisplayName()));

        return buildAuthResponse(user);
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        User user = userRepository.findByEmailIgnoreCase(request.email().trim())
                .orElseThrow(() -> new BadCredentialsException("Invalid email or password"));

        if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            throw new BadCredentialsException(
                    "This account uses Google Sign-In. Please continue with Google, or set a password in Profile after signing in."
            );
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new BadCredentialsException("Invalid email or password");
        }

        return buildAuthResponse(user);
    }

    @Transactional
    public AuthResponse authenticateWithGoogle(GoogleAuthRequest request) {
        GoogleTokenPayload payload = googleTokenVerifier.verify(request.idToken());

        String email = payload.email() != null ? payload.email().trim().toLowerCase() : "";
        String sub = payload.sub();
        String name = payload.name();
        String picture = payload.picture();

        String safeAvatarUrl = null;
        if (StringUtils.hasText(picture) && picture.trim().length() <= 500) {
            safeAvatarUrl = picture.trim();
        }

        final String avatarUrlToUse = safeAvatarUrl;

        User user = userRepository.findByEmailIgnoreCase(email).map(existingUser -> {
            boolean updated = false;
            if (existingUser.getProviderId() == null || !existingUser.getProviderId().equals(sub)) {
                existingUser.setProviderId(sub);
                existingUser.setProvider("google");
                updated = true;
            }
            if ((existingUser.getAvatarUrl() == null || existingUser.getAvatarUrl().isBlank()) && StringUtils.hasText(avatarUrlToUse)) {
                existingUser.setAvatarUrl(avatarUrlToUse);
                updated = true;
            }
            if (updated) {
                return userRepository.save(existingUser);
            }
            return existingUser;
        }).orElseGet(() -> {
            if (!Boolean.TRUE.equals(request.termsAccepted())) {
                throw new ConsentRequiredException();
            }
            String rawDisplayName = StringUtils.hasText(name) ? name.trim() : email.split("@")[0];
            String displayName = rawDisplayName.length() > 100 ? rawDisplayName.substring(0, 100) : rawDisplayName;
            User newUser = User.builder()
                    .email(email)
                    .displayName(displayName)
                    .avatarUrl(avatarUrlToUse)
                    .provider("google")
                    .providerId(sub)
                    .passwordHash(null)
                    .termsAcceptedAt(Instant.now())
                    .termsVersion(CURRENT_TERMS_VERSION)
                    .build();
            User saved = userRepository.save(newUser);
            runAfterCommit(() -> emailService.sendWelcomeEmail(saved.getEmail(), saved.getDisplayName()));
            return saved;
        });

        return buildAuthResponse(user);
    }

    @Transactional
    public void requestPasswordReset(ForgotPasswordRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();
        userRepository.findByEmailIgnoreCase(normalizedEmail).ifPresent(user -> {
            Instant now = Instant.now();
            if (passwordResetTokenRepository.existsByUserIdAndCreatedAtAfter(
                    user.getId(), now.minusSeconds(PASSWORD_RESET_COOLDOWN_SECONDS))) {
                return;
            }

            passwordResetTokenRepository.invalidateAllActiveByUserId(user.getId(), now);

            String rawToken = generateSecureToken();
            PasswordResetToken resetToken = PasswordResetToken.builder()
                    .userId(user.getId())
                    .tokenHash(hashToken(rawToken))
                    .expiresAt(now.plusSeconds(PASSWORD_RESET_TTL_SECONDS))
                    .build();
            passwordResetTokenRepository.save(resetToken);

            runAfterCommit(() -> emailService.sendPasswordResetEmail(
                    user.getEmail(), user.getDisplayName(), rawToken));
        });
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String tokenHash = hashToken(request.token().trim());
        PasswordResetToken resetToken = passwordResetTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Reset link is invalid or has expired"));

        Instant now = Instant.now();
        if (resetToken.getUsedAt() != null || resetToken.getExpiresAt().isBefore(now)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Reset link is invalid or has expired");
        }

        User user = userRepository.findById(resetToken.getUserId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Reset link is invalid or has expired"));

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        resetToken.setUsedAt(now);
        passwordResetTokenRepository.save(resetToken);

        refreshTokenRepository.revokeAllActiveByUserId(user.getId());
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getProfile(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        return toProfileResponse(user);
    }

    @Transactional
    public UserProfileResponse updateProfile(UUID userId, UpdateProfileRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        user.setDisplayName(request.displayName());
        user.setAvatarUrl(request.avatarUrl());
        userRepository.save(user);

        return toProfileResponse(user);
    }

    @Transactional
    public UserProfileResponse updateLanguage(UUID userId, UpdateLanguageRequest request) {
        UiLocale locale = UiLocale.fromCode(request.language());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        user.setPreferredLanguage(locale.code());
        userRepository.save(user);

        return toProfileResponse(user);
    }

    @Transactional
    public PasswordUpdateResult setOrChangePassword(UUID userId, SetPasswordRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        boolean alreadyHasPassword = user.getPasswordHash() != null && !user.getPasswordHash().isBlank();
        if (alreadyHasPassword) {
            if (!StringUtils.hasText(request.currentPassword())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is required");
            }
            if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
            }
            if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "New password must be different from current password");
            }
        }

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        AuthResponse rotatedAuth = null;
        if (alreadyHasPassword) {
            refreshTokenRepository.revokeAllActiveByUserId(userId);
            rotatedAuth = buildAuthResponse(user);
        }

        return new PasswordUpdateResult(toProfileResponse(user), rotatedAuth);
    }

    public record PasswordUpdateResult(UserProfileResponse profile, AuthResponse rotatedAuth) {
    }

    @Transactional
    public UserProfileResponse uploadAvatar(UUID userId, MultipartFile file) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        String extension = StringUtils.getFilenameExtension(file.getOriginalFilename());
        String objectKey = "avatars/" + userId + "/" + UUID.randomUUID() + (extension != null ? "." + extension : "");
        
        storageService.store(objectKey, file);

        String publicUrl = (publicAvatarBaseUrl != null && !publicAvatarBaseUrl.isBlank())
                ? publicAvatarBaseUrl.replaceAll("/+$", "") + "/" + objectKey
                : storageService.createDownloadUrl(objectKey);
        
        user.setAvatarUrl(publicUrl);
        userRepository.save(user);

        return toProfileResponse(user);
    }

    private UserProfileResponse toProfileResponse(User user) {
        boolean hasPassword = user.getPasswordHash() != null && !user.getPasswordHash().isBlank();
        return new UserProfileResponse(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getAvatarUrl(),
                user.getSubscriptionTier(),
                hasPassword,
                user.getPreferredLanguage()
        );
    }

    /**
     * Returns the current subscription tier and storage quota snapshot for a user.
     */
    @Transactional(readOnly = true)
    public UserQuotaSnapshot getQuotaSnapshot(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        return new UserQuotaSnapshot(
                user.getId(),
                user.getSubscriptionTier(),
                user.getStorageQuotaBytes(),
                user.getStorageUsedBytes()
        );
    }

    /**
     * Atomically increments {@code storage_used_bytes} if {@code used + deltaBytes <= quota}.
     */
    @Transactional
    public boolean incrementStorageUsedIfWithinQuota(UUID userId, long deltaBytes) {
        if (deltaBytes < 0) {
            throw new IllegalArgumentException("deltaBytes must be non-negative");
        }
        return userRepository.incrementStorageUsedIfWithinQuota(userId, deltaBytes, Instant.now()) > 0;
    }

    /**
     * Atomically decrements {@code storage_used_bytes}, clamping at 0.
     */
    @Transactional
    public void decrementStorageUsed(UUID userId, long deltaBytes) {
        if (deltaBytes < 0) {
            throw new IllegalArgumentException("deltaBytes must be non-negative");
        }
        if (deltaBytes == 0) {
            return;
        }
        userRepository.decrementStorageUsed(userId, deltaBytes, Instant.now());
    }

    /**
     * Activates the Pro subscription tier and updates the user's storage quota.
     */
    @Transactional
    public void activateProTier(UUID userId, long proStorageQuotaBytes) {
        updateSubscriptionTier(userId, "pro", proStorageQuotaBytes);
    }

    /**
     * Downgrades the user back to the Free tier and updates the storage quota.
     */
    @Transactional
    public void downgradeToFreeTier(UUID userId, long freeStorageQuotaBytes) {
        updateSubscriptionTier(userId, "free", freeStorageQuotaBytes);
    }

    private void updateSubscriptionTier(UUID userId, String tier, long storageQuotaBytes) {
        if (storageQuotaBytes < 0) {
            throw new IllegalArgumentException("storageQuotaBytes must be non-negative");
        }
        int updated = userRepository.updateSubscriptionTier(userId, tier, storageQuotaBytes, Instant.now());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public AuthResponse refresh(String rawRefreshToken) {
        if (!StringUtils.hasText(rawRefreshToken)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token is required");
        }

        String tokenHash = hashToken(rawRefreshToken.trim());
        RefreshToken existingToken = refreshTokenRepository.findByTokenHashForUpdate(tokenHash)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid refresh token"));

        if (Boolean.TRUE.equals(existingToken.getRevoked())) {
            refreshTokenRepository.revokeAllActiveByUserId(existingToken.getUserId());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token has been revoked");
        }

        if (existingToken.getExpiresAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Refresh token has expired");
        }

        User user = userRepository.findById(existingToken.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User account is deactivated");
        }

        existingToken.setRevoked(true);
        refreshTokenRepository.save(existingToken);

        return buildAuthResponse(user);
    }

    @Transactional
    public void deleteAccount(UUID userId, DeleteAccountRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        if (request.confirmationText() == null || !"DELETE".equalsIgnoreCase(request.confirmationText().trim())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Please type DELETE to confirm account deletion");
        }

        boolean hasPassword = user.getPasswordHash() != null && !user.getPasswordHash().isBlank();
        if (hasPassword) {
            if (!StringUtils.hasText(request.currentPassword())
                    || !passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
            }
        } else {
            if (!StringUtils.hasText(request.googleIdToken())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Please verify your Google account to delete this account");
            }
            GoogleTokenPayload payload = googleTokenVerifier.verify(request.googleIdToken().trim());
            boolean subMatches = StringUtils.hasText(user.getProviderId())
                    && user.getProviderId().equals(payload.sub());
            boolean emailMatches = payload.email() != null
                    && user.getEmail().equalsIgnoreCase(payload.email().trim());
            if (!subMatches && !emailMatches) {
                throw new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED, "Google account verification does not match this account");
            }
        }

        refreshTokenRepository.revokeAllActiveByUserId(userId);
        userRepository.deleteById(userId);
        userRepository.flush();

        String userMediaPrefix = "users/" + userId + "/";
        String userAvatarPrefix = "avatars/" + userId + "/";
        runAfterCommit(() -> CompletableFuture.runAsync(() -> {
            try {
                storageService.deleteByPrefix(userMediaPrefix);
            } catch (Exception ex) {
                log.error("Failed to delete S3 media prefix for deleted userId={}: {}", userId, ex.getMessage());
            }
            try {
                storageService.deleteByPrefix(userAvatarPrefix);
            } catch (Exception ex) {
                log.error("Failed to delete S3 avatar prefix for deleted userId={}: {}", userId, ex.getMessage());
            }
        }));
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (!StringUtils.hasText(rawRefreshToken)) {
            return;
        }
        String tokenHash = hashToken(rawRefreshToken.trim());
        refreshTokenRepository.findByTokenHash(tokenHash).ifPresent(token -> {
            if (!Boolean.TRUE.equals(token.getRevoked())) {
                token.setRevoked(true);
                refreshTokenRepository.save(token);
            }
        });
    }

    private AuthResponse buildAuthResponse(User user) {
        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail());

        String rawRefreshToken = generateSecureToken();
        RefreshToken refreshToken = RefreshToken.builder()
                .userId(user.getId())
                .tokenHash(hashToken(rawRefreshToken))
                .expiresAt(Instant.now().plusMillis(refreshTokenExpirationMs))
                .build();
        refreshTokenRepository.save(refreshToken);

        return new AuthResponse(
                accessToken,
                rawRefreshToken,
                user.getId(),
                user.getEmail(),
                user.getDisplayName()
        );
    }

    private String generateSecureToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("Unable to hash refresh token", e);
        }
    }
}
