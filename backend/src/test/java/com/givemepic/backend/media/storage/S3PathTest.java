package com.givemepic.backend.media.storage;

import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;

import java.net.URI;

import static org.junit.jupiter.api.Assertions.assertTrue;

public class S3PathTest {
    @Test
    public void presignedUrlsUsePathStyleAccess() {
        AwsS3StorageService storageService = new AwsS3StorageService(
                "http://localhost:9000",
                "us-east-1",
                "",
                "test-access",
                "test-secret",
                "givemepic-media",
                3600
        );

        String putUrl = storageService.createPresignedPutUrl("users/u1/doc.pdf", "application/pdf");
        String getUrl = storageService.createDownloadUrl("users/u1/doc.pdf");

        assertTrue(putUrl.startsWith("http://localhost:9000/givemepic-media/users/u1/doc.pdf"),
                "Expected path-style presigned PUT URL, got: " + putUrl);
        assertTrue(getUrl.startsWith("http://localhost:9000/givemepic-media/users/u1/doc.pdf"),
                "Expected path-style presigned GET URL, got: " + getUrl);
    }

    @Test
    public void testS3Path() {
        S3Client s3Client = S3Client.builder()
                .endpointOverride(URI.create("https://viloijycgivaptvvzaly.storage.supabase.co/storage/v1/s3"))
                .region(Region.of("ap-northeast-2"))
                .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("967ce5f4ae05a19589f90f58f6f34d7c", "ecbacd096c4c33025246c80fa30441af1fa8e0d59d9c1cc464111f29b0eda1ae")))
                .forcePathStyle(true)
                .build();
        
        try {
            s3Client.putObject(software.amazon.awssdk.services.s3.model.PutObjectRequest.builder()
                    .bucket("givemepic-media")
                    .key("test-upload.txt")
                    .build(), software.amazon.awssdk.core.sync.RequestBody.fromString("hello world"));
            System.out.println("SUCCESS_UPLOAD");
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
