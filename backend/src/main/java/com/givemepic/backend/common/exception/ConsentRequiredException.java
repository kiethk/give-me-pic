package com.givemepic.backend.common.exception;

public class ConsentRequiredException extends RuntimeException {

    public ConsentRequiredException() {
        super("Please accept the Terms of Service and Privacy Policy to create your account.");
    }

    public ConsentRequiredException(String message) {
        super(message);
    }
}
