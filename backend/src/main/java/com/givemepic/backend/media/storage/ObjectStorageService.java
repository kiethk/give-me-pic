package com.givemepic.backend.media.storage;

import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;

public interface ObjectStorageService {

    void store(String objectKey, MultipartFile file);

    void delete(String objectKey);

    void deleteByPrefix(String prefix);

    byte[] download(String objectKey);

    byte[] downloadRange(String objectKey, long startInclusive, long endInclusive);

    long getObjectSize(String objectKey);

    InputStream openStream(String objectKey);

    String createDownloadUrl(String objectKey);

    String createPresignedPutUrl(String objectKey, String contentType);
}
