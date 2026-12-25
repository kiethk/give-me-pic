package com.givemepic.backend.media.storage;

import org.junit.jupiter.api.Test;

import java.net.URI;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AwsS3StorageServiceTests {

    @Test
    void createPresignedPutUrl_UsesPublicEndpointDirectlyForSignature() {
        AwsS3StorageService withPublic = new AwsS3StorageService(
                "http://localhost:9000",
                "us-east-1",
                "http://192.168.1.50:9000/",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );
        AwsS3StorageService directPublic = new AwsS3StorageService(
                "http://192.168.1.50:9000",
                "us-east-1",
                "",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );
        AwsS3StorageService directInternal = new AwsS3StorageService(
                "http://localhost:9000",
                "us-east-1",
                "",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );

        String publicUrl = withPublic.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");
        String directPublicUrl = directPublic.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");
        String internalUrl = directInternal.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");

        // Retry once if signed across a second boundary
        if (!queryParams(publicUrl).get("X-Amz-Date").equals(queryParams(directPublicUrl).get("X-Amz-Date"))) {
            publicUrl = withPublic.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");
            directPublicUrl = directPublic.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");
            internalUrl = directInternal.createPresignedPutUrl("users/u1/k.jpg", "image/jpeg");
        }

        assertThat(publicUrl).startsWith("http://192.168.1.50:9000/givemepic-media/users/u1/k.jpg");
        assertThat(queryParams(publicUrl).get("X-Amz-SignedHeaders")).contains("host");
        assertThat(queryParams(publicUrl).get("X-Amz-Signature"))
                .isEqualTo(queryParams(directPublicUrl).get("X-Amz-Signature"))
                .isNotEqualTo(queryParams(internalUrl).get("X-Amz-Signature"));
    }

    @Test
    void createDownloadUrl_UsesPublicEndpointDirectlyForSignature() {
        AwsS3StorageService withPublic = new AwsS3StorageService(
                "http://localhost:9000",
                "us-east-1",
                "http://192.168.1.50:9000",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );
        AwsS3StorageService directPublic = new AwsS3StorageService(
                "http://192.168.1.50:9000",
                "us-east-1",
                "",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );

        String downloadUrl = withPublic.createDownloadUrl("users/u1/k.jpg");
        String directDownloadUrl = directPublic.createDownloadUrl("users/u1/k.jpg");
        if (!queryParams(downloadUrl).get("X-Amz-Date").equals(queryParams(directDownloadUrl).get("X-Amz-Date"))) {
            downloadUrl = withPublic.createDownloadUrl("users/u1/k.jpg");
            directDownloadUrl = directPublic.createDownloadUrl("users/u1/k.jpg");
        }

        assertThat(downloadUrl).startsWith("http://192.168.1.50:9000/givemepic-media/users/u1/k.jpg");
        assertThat(queryParams(downloadUrl).get("X-Amz-Signature"))
                .isEqualTo(queryParams(directDownloadUrl).get("X-Amz-Signature"));
    }

    @Test
    void constructor_RejectsMalformedPublicEndpoint() {
        assertThatThrownBy(() -> new AwsS3StorageService(
                "http://localhost:9000",
                "us-east-1",
                "not a valid uri",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        )).isInstanceOf(IllegalArgumentException.class);
    }

    private Map<String, String> queryParams(String url) {
        String query = URI.create(url).getRawQuery();
        return Arrays.stream(query.split("&"))
                .map(part -> part.split("=", 2))
                .collect(Collectors.toMap(pair -> pair[0], pair -> pair.length > 1 ? pair[1] : ""));
    }
}
