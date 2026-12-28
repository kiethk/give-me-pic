package com.givemepic.backend.media.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.Delete;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectsRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectsResponse;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.ObjectIdentifier;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.List;

@Service
public class AwsS3StorageService implements ObjectStorageService {

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final String bucket;
    private final int presignedUrlExpirySeconds;
    private volatile boolean bucketReady;

    public AwsS3StorageService(
            @Value("${app.storage.endpoint}") String endpoint,
            @Value("${app.storage.region:us-east-1}") String region,
            @Value("${app.storage.public-endpoint:}") String publicEndpoint,
            @Value("${app.storage.access-key}") String accessKey,
            @Value("${app.storage.secret-key}") String secretKey,
            @Value("${app.storage.bucket}") String bucket,
            @Value("${app.storage.presigned-url-expiry-seconds:3600}") int presignedUrlExpirySeconds) {

        AwsBasicCredentials credentials = AwsBasicCredentials.create(accessKey, secretKey);
        Region awsRegion = Region.of(region);
        URI endpointUri = URI.create(endpoint.trim().replaceAll("/+$", ""));
        URI presignerEndpointUri = resolvePresignerEndpoint(endpointUri, publicEndpoint);

        this.s3Client = S3Client.builder()
                .endpointOverride(endpointUri)
                .region(awsRegion)
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .forcePathStyle(true)
                .build();

        this.s3Presigner = S3Presigner.builder()
                .endpointOverride(presignerEndpointUri)
                .region(awsRegion)
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                .build();

        this.bucket = bucket;
        this.presignedUrlExpirySeconds = presignedUrlExpirySeconds;
    }

    private static URI resolvePresignerEndpoint(URI internalEndpointUri, String publicEndpoint) {
        if (publicEndpoint == null || publicEndpoint.isBlank()) {
            return internalEndpointUri;
        }
        String normalized = publicEndpoint.trim().replaceAll("/+$", "");
        URI parsed = URI.create(normalized);
        if (!parsed.isAbsolute() || parsed.getHost() == null || parsed.getHost().isBlank()) {
            throw new IllegalArgumentException("Invalid public endpoint URI: " + publicEndpoint);
        }
        return parsed;
    }

    @Override
    public void store(String objectKey, MultipartFile file) {
        ensureBucket();

        try {
            PutObjectRequest putObjectRequest = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .contentType(file.getContentType() == null ? "application/octet-stream" : file.getContentType())
                    .build();

            s3Client.putObject(putObjectRequest, RequestBody.fromBytes(file.getBytes()));
        } catch (Exception ex) {
            throw new IllegalStateException("Could not upload object to S3 Storage", ex);
        }
    }

    @Override
    public void delete(String objectKey) {
        try {
            DeleteObjectRequest deleteObjectRequest = DeleteObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .build();

            s3Client.deleteObject(deleteObjectRequest);
        } catch (Exception ex) {
            throw new IllegalStateException("Could not delete object from S3 Storage", ex);
        }
    }

    @Override
    public void deleteByPrefix(String prefix) {
        if (prefix == null || prefix.isBlank()) {
            throw new IllegalArgumentException("Prefix must not be blank");
        }
        try {
            ListObjectsV2Request listRequest = ListObjectsV2Request.builder()
                    .bucket(bucket)
                    .prefix(prefix)
                    .build();
            for (ListObjectsV2Response page : s3Client.listObjectsV2Paginator(listRequest)) {
                List<ObjectIdentifier> keys = page.contents().stream()
                        .map(obj -> ObjectIdentifier.builder().key(obj.key()).build())
                        .toList();
                if (!keys.isEmpty()) {
                    DeleteObjectsResponse resp = s3Client.deleteObjects(DeleteObjectsRequest.builder()
                            .bucket(bucket)
                            .delete(Delete.builder().objects(keys).build())
                            .build());
                    if (resp.hasErrors()) {
                        throw new IllegalStateException(
                                "S3 batch delete failed for " + resp.errors().size() + " object(s)");
                    }
                }
            }
        } catch (Exception ex) {
            throw new IllegalStateException("Could not delete objects by prefix from S3 Storage", ex);
        }
    }

    @Override
    public byte[] download(String objectKey) {
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .build();

            return s3Client.getObjectAsBytes(getObjectRequest).asByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Could not download object from S3 Storage", ex);
        }
    }

    @Override
    public byte[] downloadRange(String objectKey, long startInclusive, long endInclusive) {
        if (startInclusive < 0 || endInclusive < startInclusive) {
            throw new IllegalArgumentException("Invalid byte range");
        }
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .range("bytes=" + startInclusive + "-" + endInclusive)
                    .build();

            return s3Client.getObjectAsBytes(getObjectRequest).asByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Could not download object range from S3 Storage", ex);
        }
    }

    @Override
    public long getObjectSize(String objectKey) {
        try {
            HeadObjectResponse head = s3Client.headObject(HeadObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .build());
            return head.contentLength() != null ? head.contentLength() : 0L;
        } catch (Exception ex) {
            throw new IllegalStateException("Could not read object metadata from S3 Storage", ex);
        }
    }

    @Override
    public InputStream openStream(String objectKey) {
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .build();

            return s3Client.getObject(getObjectRequest);
        } catch (Exception ex) {
            throw new IllegalStateException("Could not open object stream from S3 Storage", ex);
        }
    }

    @Override
    public String createDownloadUrl(String objectKey) {
        try {
            GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .build();

            GetObjectPresignRequest getObjectPresignRequest = GetObjectPresignRequest.builder()
                    .signatureDuration(Duration.ofSeconds(presignedUrlExpirySeconds))
                    .getObjectRequest(getObjectRequest)
                    .build();

            PresignedGetObjectRequest presignedGetObjectRequest = s3Presigner.presignGetObject(getObjectPresignRequest);
            return presignedGetObjectRequest.url().toString();
        } catch (Exception ex) {
            throw new IllegalStateException("Could not create download URL from S3 Storage", ex);
        }
    }

    @Override
    public String createPresignedPutUrl(String objectKey, String contentType) {
        ensureBucket();
        try {
            PutObjectRequest putObjectRequest = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(objectKey)
                    .contentType(contentType == null ? "application/octet-stream" : contentType)
                    .build();

            PutObjectPresignRequest putObjectPresignRequest = PutObjectPresignRequest.builder()
                    .signatureDuration(Duration.ofSeconds(presignedUrlExpirySeconds))
                    .putObjectRequest(putObjectRequest)
                    .build();

            PresignedPutObjectRequest presignedPutObjectRequest = s3Presigner.presignPutObject(putObjectPresignRequest);
            return presignedPutObjectRequest.url().toString();
        } catch (Exception ex) {
            throw new IllegalStateException("Could not create upload URL from S3 Storage", ex);
        }
    }

    private void ensureBucket() {
        if (bucketReady) {
            return;
        }

        synchronized (this) {
            if (bucketReady) {
                return;
            }

            try {
                HeadBucketRequest headBucketRequest = HeadBucketRequest.builder().bucket(bucket).build();
                try {
                    s3Client.headBucket(headBucketRequest);
                    bucketReady = true;
                } catch (NoSuchBucketException e) {
                    CreateBucketRequest createBucketRequest = CreateBucketRequest.builder().bucket(bucket).build();
                    s3Client.createBucket(createBucketRequest);
                    bucketReady = true;
                }
            } catch (Exception ex) {
                // If there's an error (e.g. 403) we ignore and let the store operation fail if necessary
                bucketReady = true;
            }
        }
    }
}
