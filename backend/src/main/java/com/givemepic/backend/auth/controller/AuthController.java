package com.givemepic.backend.auth.controller;

import com.givemepic.backend.auth.dto.AuthResponse;
import com.givemepic.backend.auth.dto.ForgotPasswordRequest;
import com.givemepic.backend.auth.dto.GoogleAuthRequest;
import com.givemepic.backend.auth.dto.LoginRequest;
import com.givemepic.backend.auth.dto.MessageResponse;
import com.givemepic.backend.auth.dto.RegisterRequest;
import com.givemepic.backend.auth.dto.ResetPasswordRequest;
import com.givemepic.backend.auth.dto.SetPasswordRequest;
import com.givemepic.backend.auth.dto.UpdateProfileRequest;
import com.givemepic.backend.auth.dto.UserProfileResponse;
import com.givemepic.backend.auth.service.AuthService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @Value("${app.cookie-secure:false}")
    private boolean cookieSecure;

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return withAuthCookies(authService.register(request), HttpStatus.CREATED);
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return withAuthCookies(authService.login(request), HttpStatus.OK);
    }

    @PostMapping("/google")
    public ResponseEntity<AuthResponse> googleLogin(@Valid @RequestBody GoogleAuthRequest request) {
        return withAuthCookies(authService.authenticateWithGoogle(request), HttpStatus.OK);
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<MessageResponse> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.requestPasswordReset(request);
        return ResponseEntity.ok(new MessageResponse(
                "If an account exists for that email, a password reset link has been sent."));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<MessageResponse> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request);
        return ResponseEntity.ok(new MessageResponse(
                "Password has been reset successfully. You can now sign in."));
    }

    @GetMapping("/me")
    public ResponseEntity<UserProfileResponse> me(@AuthenticationPrincipal UUID userId) {
        return ResponseEntity.ok(authService.getProfile(userId));
    }

    @PatchMapping("/me")
    public ResponseEntity<UserProfileResponse> updateProfile(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody UpdateProfileRequest request) {
        return ResponseEntity.ok(authService.updateProfile(userId, request));
    }

    @PostMapping("/avatar")
    public ResponseEntity<UserProfileResponse> uploadAvatar(
            @AuthenticationPrincipal UUID userId,
            @RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(authService.uploadAvatar(userId, file));
    }

    @PostMapping("/password")
    public ResponseEntity<UserProfileResponse> setOrChangePassword(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody SetPasswordRequest request) {
        AuthService.PasswordUpdateResult result = authService.setOrChangePassword(userId, request);
        if (result.rotatedAuth() != null) {
            return withAuthCookies(result.rotatedAuth(), result.profile(), HttpStatus.OK);
        }
        return ResponseEntity.ok(result.profile());
    }

        @PostMapping("/logout")
        public ResponseEntity<Void> logout() {
        ResponseCookie accessCookie = ResponseCookie.from("access_token", "")
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/")
            .maxAge(0)
            .build();
        ResponseCookie refreshCookie = ResponseCookie.from("refresh_token", "")
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/api/auth")
            .maxAge(0)
            .build();

        return ResponseEntity.noContent()
            .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
            .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
            .build();
        }

        private ResponseEntity<AuthResponse> withAuthCookies(AuthResponse response, HttpStatus status) {
        return withAuthCookies(response, response, status);
    }

    private <T> ResponseEntity<T> withAuthCookies(AuthResponse auth, T body, HttpStatus status) {
        ResponseCookie accessCookie = ResponseCookie.from("access_token", auth.accessToken())
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/")
            .maxAge(900)
            .build();
        ResponseCookie refreshCookie = ResponseCookie.from("refresh_token", auth.refreshToken())
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/api/auth")
            .maxAge(604800)
            .build();

        return ResponseEntity.status(status)
            .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
            .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
            .body(body);
    }
}
