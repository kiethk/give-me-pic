package com.givemepic.backend.media.controller;

import com.givemepic.backend.billing.service.BillingPlan;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import com.givemepic.backend.media.service.OcrProcessingService;
import com.givemepic.backend.media.storage.ObjectStorageService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MediaControllerIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private OcrResultRepository ocrResultRepository;

    @Autowired
    private MediaRepository mediaRepository;

    @Autowired
    private MediaBlockRepository mediaBlockRepository;

    @MockitoSpyBean
    private ObjectStorageService objectStorageService;

    @MockitoBean
    private OcrProcessingService ocrProcessingService;

    @BeforeEach
    void stubObjectStorage() {
        doNothing().when(objectStorageService).store(any(), any());
        doNothing().when(objectStorageService).delete(any());
        doNothing().when(objectStorageService).deleteByPrefix(any());
        doReturn("https://storage.example.test/download").when(objectStorageService).createDownloadUrl(any());
        doReturn("https://storage.example.test/upload").when(objectStorageService).createPresignedPutUrl(any(), any());
        doReturn(2048L).when(objectStorageService).getObjectSize(any());
        doReturn(new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 0, 0, 0, 0})
                .when(objectStorageService).downloadRange(any(), anyLong(), anyLong());
    }

    @Test
    void mediaRequireAuthentication() throws Exception {
        mockMvc.perform(get("/api/media"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void authenticatedUserCanUploadMediaToSubject() throws Exception {
        Cookie accessCookie = registerUserAndGetAccessCookie();
        String subjectId = createSubject(accessCookie);

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "sample.png",
                MediaType.IMAGE_PNG_VALUE,
                "fake-image-content".getBytes());

        mockMvc.perform(multipart("/api/media/upload")
                .file(file)
                .param("subjectId", subjectId)
                .param("caption", "Math homework")
                .cookie(accessCookie))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.subjectId").value(subjectId))
                .andExpect(jsonPath("$.fileName").value("sample.png"))
                .andExpect(jsonPath("$.url").isString());

        mockMvc.perform(get("/api/media")
                .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].subjectId").value(subjectId))
                .andExpect(jsonPath("$[0].fileName").value("sample.png"));

        mockMvc.perform(get("/api/media")
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].subjectId").value(subjectId));
    }

    @Test
    void uploadRejectsNonImageFiles() throws Exception {
        Cookie accessCookie = registerUserAndGetAccessCookie();
        String subjectId = createSubject(accessCookie);

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "notes.txt",
                MediaType.TEXT_PLAIN_VALUE,
                "not an image".getBytes());

        mockMvc.perform(multipart("/api/media/upload")
                .file(file)
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isBadRequest());
    }

    @Test
    void uploadAcceptsOctetStreamOrNullWithImageExtension() throws Exception {
        Cookie accessCookie = registerUserAndGetAccessCookie();
        String subjectId = createSubject(accessCookie);

        MockMultipartFile octetStreamFile = new MockMultipartFile(
                "file",
                "image.jpg",
                MediaType.APPLICATION_OCTET_STREAM_VALUE,
                "fake-image-content".getBytes());

        mockMvc.perform(multipart("/api/media/upload")
                .file(octetStreamFile)
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fileName").value("image.jpg"));

        MockMultipartFile nullContentTypeFile = new MockMultipartFile(
                "file",
                "photo.png",
                null,
                "fake-image-content".getBytes());

        mockMvc.perform(multipart("/api/media/upload")
                .file(nullContentTypeFile)
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fileName").value("photo.png"));
    }

    @Test
    void authenticatedUserCanDeleteMedia() throws Exception {
        Cookie accessCookie = registerUserAndGetAccessCookie();
        String subjectId = createSubject(accessCookie);
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "to-delete.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                "fake-image-content".getBytes());

        String responseBody = mockMvc.perform(multipart("/api/media/upload")
                .file(file)
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String mediaId = responseBody.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");

        mockMvc.perform(delete("/api/media/" + mediaId)
                .cookie(accessCookie))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/media")
                .param("subjectId", subjectId)
                .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void presignedUrlReturns402WhenStorageOrPhotoQuotaExceeded() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());

        // Within limits (with and without sizeBytes)
        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "ok.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").isString())
                .andExpect(jsonPath("$.objectKey").isString())
                .andExpect(jsonPath("$.contentType").value("image/png"));

        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "board.jpg")
                        .param("contentType", "application/octet-stream")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contentType").value("image/jpeg"));

        // Exceed storage quota
        jdbcTemplate.update(
                "UPDATE users SET storage_used_bytes = ? WHERE id = ?",
                BillingPlan.FREE_STORAGE_QUOTA_BYTES - 100L,
                user.userId()
        );

        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "too-big.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"))
                .andExpect(jsonPath("$.quotaType").value("storage"));

        // Reset storage used, exhaust monthly photo quota
        jdbcTemplate.update("UPDATE users SET storage_used_bytes = 0 WHERE id = ?", user.userId());
        seedMonthlyUsage(user.userId(), BillingPlan.FREE_MONTHLY_PHOTOS, 0);

        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "over-photo-limit.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "100"))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"))
                .andExpect(jsonPath("$.quotaType").value("photos"));
    }

    @Test
    void uploadReturns402WithoutCallingStorageOn21stUpload() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());
        seedMonthlyUsage(user.userId(), BillingPlan.FREE_MONTHLY_PHOTOS - 1, 0);

        MockMultipartFile twentiethFile = new MockMultipartFile(
                "file",
                "photo20.png",
                MediaType.IMAGE_PNG_VALUE,
                "fake-image-content-20".getBytes()
        );

        mockMvc.perform(multipart("/api/media/upload")
                        .file(twentiethFile)
                        .param("subjectId", subjectId)
                        .cookie(user.accessCookie()))
                .andExpect(status().isCreated());

        clearInvocations(objectStorageService);

        MockMultipartFile twentyFirstFile = new MockMultipartFile(
                "file",
                "photo21.png",
                MediaType.IMAGE_PNG_VALUE,
                "fake-image-content-21".getBytes()
        );

        mockMvc.perform(multipart("/api/media/upload")
                        .file(twentyFirstFile)
                        .param("subjectId", subjectId)
                        .cookie(user.accessCookie()))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"))
                .andExpect(jsonPath("$.quotaType").value("photos"));

        verify(objectStorageService, never()).store(any(), any());
    }

    @Test
    void confirmUploadIdempotencyDoesNotConsumeExtraQuotaAndDeleteReleasesStorage() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());
        seedMonthlyUsage(user.userId(), BillingPlan.FREE_MONTHLY_PHOTOS - 1, 0);

        UUID clientUploadId = UUID.randomUUID();
        String objectKey = "users/" + user.userId() + "/" + subjectId + "/confirmed.png";

        String confirmBody = mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("clientUploadId", clientUploadId.toString())
                        .param("objectKey", objectKey)
                        .param("fileName", "confirmed.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "2048"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String mediaId = confirmBody.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");

        // Re-sending same clientUploadId succeeds even though user is now at 20/20 photos
        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("clientUploadId", clientUploadId.toString())
                        .param("objectKey", objectKey)
                        .param("fileName", "confirmed.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "2048"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.url").value("/api/media/" + mediaId + "/image"));

        // New clientUploadId fails with 402 QUOTA_EXCEEDED
        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("clientUploadId", UUID.randomUUID().toString())
                        .param("objectKey", "users/" + user.userId() + "/" + subjectId + "/confirmed-21.png")
                        .param("fileName", "confirmed-21.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "2048"))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"))
                .andExpect(jsonPath("$.quotaType").value("photos"));

        // Deleting media releases storage bytes without refunding monthly photo count
        mockMvc.perform(delete("/api/media/" + mediaId)
                        .cookie(user.accessCookie()))
                .andExpect(status().isNoContent());

        Long storageUsed = jdbcTemplate.queryForObject(
                "SELECT storage_used_bytes FROM users WHERE id = ?",
                Long.class,
                user.userId()
        );
        Integer photosUsed = jdbcTemplate.queryForObject(
                "SELECT photos_uploaded_count FROM usage_monthly WHERE user_id = ? AND year_month = ?",
                Integer.class,
                user.userId(),
                YearMonth.now(ZoneOffset.UTC).toString()
        );
        assertEquals(0L, storageUsed);
        assertEquals(BillingPlan.FREE_MONTHLY_PHOTOS, photosUsed);
    }

    @Test
    void negativeSizeBytesReturns400OnPresignedUrlAndConfirmUpload() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());

        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "bad.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "-1"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", "users/" + user.userId() + "/" + subjectId + "/bad.png")
                        .param("fileName", "bad.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "-1"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void confirmUploadAcceptsValidPdfAndConsumesDocumentQuota() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());
        String objectKey = "users/" + user.userId() + "/" + subjectId + "/slides.pdf";

        doReturn(500_000L).when(objectStorageService).getObjectSize(objectKey);
        doReturn("%PDF-1.7\n...".getBytes(StandardCharsets.US_ASCII))
                .when(objectStorageService).downloadRange(eq(objectKey), anyLong(), anyLong());

        String body = mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", objectKey)
                        .param("fileName", "slides.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "500000"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sourceType").value("pdf"))
                .andExpect(jsonPath("$.totalPageCount").value(1))
                .andExpect(jsonPath("$.processedPageCount").value(1))
                .andExpect(jsonPath("$.truncated").value(false))
                .andReturn()
                .getResponse()
                .getContentAsString();

        String mediaId = body.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");
        String fileUrl = body.replaceFirst(".*\\\"fileUrl\\\":\\\"([^\\\"]+)\\\".*", "$1");
        assertEquals("/api/media/" + mediaId + "/file", fileUrl);

        Integer docsUsed = jdbcTemplate.queryForObject(
                "SELECT documents_uploaded_count FROM usage_monthly WHERE user_id = ? AND year_month = ?",
                Integer.class,
                user.userId(),
                YearMonth.now(ZoneOffset.UTC).toString()
        );
        assertEquals(1, docsUsed);
    }

    @Test
    void confirmUploadRejectsTamperedSizeOrMagicBytesAndDeletesS3Object() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());

        String htmlSpoofKey = "users/" + user.userId() + "/" + subjectId + "/spoof.pdf";
        doReturn(1_024L).when(objectStorageService).getObjectSize(htmlSpoofKey);
        doReturn("<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8))
                .when(objectStorageService).downloadRange(eq(htmlSpoofKey), anyLong(), anyLong());

        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", htmlSpoofKey)
                        .param("fileName", "spoof.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isBadRequest());

        verify(objectStorageService).delete(htmlSpoofKey);

        String oversizedKey = "users/" + user.userId() + "/" + subjectId + "/huge.pdf";
        doReturn(30L * 1024 * 1024).when(objectStorageService).getObjectSize(oversizedKey);
        doReturn("%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII))
                .when(objectStorageService).downloadRange(eq(oversizedKey), anyLong(), anyLong());

        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", oversizedKey)
                        .param("fileName", "huge.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isBadRequest());

        verify(objectStorageService).delete(oversizedKey);
    }

    @Test
    void confirmUploadRejectsCrossTenantObjectKeyPrefix() throws Exception {
        RegisteredUser owner = registerUserWithId();
        RegisteredUser attacker = registerUserWithId();
        String attackerSubjectId = createSubject(attacker.accessCookie());

        String foreignKey = "users/" + owner.userId() + "/secret/notes.pdf";
        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(attacker.accessCookie())
                        .param("subjectId", attackerSubjectId)
                        .param("objectKey", foreignKey)
                        .param("fileName", "notes.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isForbidden());

        verify(objectStorageService, never()).delete(foreignKey);

        String traversalKey = "users/" + attacker.userId() + "/../" + owner.userId() + "/notes.pdf";
        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(attacker.accessCookie())
                        .param("subjectId", attackerSubjectId)
                        .param("objectKey", traversalKey)
                        .param("fileName", "notes.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "1024"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void getMediaFileSetsSecurityHeadersForPdfAndAttachmentForDocx() throws Exception {
        RegisteredUser owner = registerUserWithId();
        RegisteredUser other = registerUserWithId();
        String subjectId = createSubject(owner.accessCookie());

        String pdfKey = "users/" + owner.userId() + "/" + subjectId + "/lecture.pdf";
        doReturn(128L).when(objectStorageService).getObjectSize(pdfKey);
        doReturn("%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII))
                .when(objectStorageService).downloadRange(eq(pdfKey), anyLong(), anyLong());
        doReturn(new ByteArrayInputStream("%PDF-1.7\nbody".getBytes(StandardCharsets.US_ASCII)))
                .when(objectStorageService).openStream(pdfKey);

        String pdfResp = mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(owner.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", pdfKey)
                        .param("fileName", "lecture.pdf")
                        .param("contentType", "application/pdf")
                        .param("sourceType", "pdf")
                        .param("sizeBytes", "128"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String pdfId = pdfResp.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");

        mockMvc.perform(get("/api/media/" + pdfId + "/file")
                        .cookie(owner.accessCookie()))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("inline")))
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));

        mockMvc.perform(get("/api/media/" + pdfId + "/file")
                        .cookie(other.accessCookie()))
                .andExpect(status().isForbidden());

        String docxKey = "users/" + owner.userId() + "/" + subjectId + "/notes.docx";
        doReturn(128L).when(objectStorageService).getObjectSize(docxKey);
        doReturn(new byte[]{0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0})
                .when(objectStorageService).downloadRange(eq(docxKey), anyLong(), anyLong());
        doReturn(new ByteArrayInputStream(new byte[]{0x50, 0x4B, 0x03, 0x04}))
                .when(objectStorageService).openStream(docxKey);

        String docxResp = mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(owner.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", docxKey)
                        .param("fileName", "notes.docx")
                        .param("contentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
                        .param("sourceType", "docx")
                        .param("sizeBytes", "128"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String docxId = docxResp.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");

        mockMvc.perform(get("/api/media/" + docxId + "/file")
                        .cookie(owner.accessCookie()))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment")));
    }

    @Test
    void getMediaBlocksAndCropStreamOwnedFigure() throws Exception {
        RegisteredUser owner = registerUserWithId();
        RegisteredUser other = registerUserWithId();
        UUID subjectId = UUID.fromString(createSubject(owner.accessCookie()));

        String pdfKey = "users/" + owner.userId() + "/" + subjectId + "/diagram.pdf";
        Media media = mediaRepository.save(Media.builder()
                .userId(owner.userId())
                .subjectId(subjectId)
                .sourceType("pdf")
                .fileName("diagram.pdf")
                .storedName("diagram.pdf")
                .contentType("application/pdf")
                .sizeBytes(256L)
                .storagePath(pdfKey)
                .url(pdfKey)
                .ocrStatus("completed")
                .build());
        UUID mediaId = media.getId();

        OcrResult ocrResult = ocrResultRepository.save(OcrResult.builder()
                .mediaId(mediaId)
                .rawText("Diagram")
                .ocrEngine("hybrid-yolo-v1")
                .build());

        String cropPath = "users/" + owner.userId() + "/crops/" + mediaId + "/1_0.png";
        MediaBlock block = mediaBlockRepository.save(MediaBlock.builder()
                .mediaId(mediaId)
                .ocrResultId(ocrResult.getId())
                .pageNumber(1)
                .blockIndex(0)
                .blockType("figure")
                .bboxJson(List.of(0.1, 0.2, 0.9, 0.8))
                .croppedStoragePath(cropPath)
                .contentMarkdown("### Flowchart")
                .ocrEngine("gemini-vision")
                .confidenceScore(0.95f)
                .build());

        mockMvc.perform(get("/api/media/" + mediaId + "/blocks")
                        .cookie(owner.accessCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(block.getId().toString()))
                .andExpect(jsonPath("$[0].blockType").value("figure"))
                .andExpect(jsonPath("$[0].croppedImageUrl").value("/api/media/" + mediaId + "/blocks/" + block.getId() + "/crop"));

        doReturn(new ByteArrayInputStream(new byte[]{(byte) 0x89, 'P', 'N', 'G'}))
                .when(objectStorageService).openStream(cropPath);

        mockMvc.perform(get("/api/media/" + mediaId + "/blocks/" + block.getId() + "/crop")
                        .cookie(owner.accessCookie()))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType(MediaType.IMAGE_PNG));

        mockMvc.perform(get("/api/media/" + mediaId + "/blocks/" + block.getId() + "/crop")
                        .cookie(other.accessCookie()))
                .andExpect(status().isForbidden());
    }

    @Test
    void deleteMediaCleansUpCropPrefixAfterCommit() throws Exception {
        RegisteredUser user = registerUserWithId();
        UUID subjectId = UUID.fromString(createSubject(user.accessCookie()));
        String key = "users/" + user.userId() + "/" + subjectId + "/cleanup.png";

        Media media = mediaRepository.save(Media.builder()
                .userId(user.userId())
                .subjectId(subjectId)
                .sourceType("image")
                .fileName("cleanup.png")
                .storedName("cleanup.png")
                .contentType("image/png")
                .sizeBytes(2048L)
                .storagePath(key)
                .url(key)
                .ocrStatus("completed")
                .build());
        UUID mediaId = media.getId();

        mockMvc.perform(delete("/api/media/" + mediaId)
                        .cookie(user.accessCookie()))
                .andExpect(status().isNoContent());

        verify(objectStorageService).deleteByPrefix("users/" + user.userId() + "/crops/" + mediaId + "/");
    }

    @Test
    void presignedUrlAndConfirmUploadEnforceRateLimit() throws Exception {
        RegisteredUser user = registerUserWithId();
        String subjectId = createSubject(user.accessCookie());

        // Bucket4j UPLOAD bucket allows 50 requests/hour across /upload, /presigned-url, /confirm-upload
        for (int i = 0; i < 50; i++) {
            mockMvc.perform(get("/api/media/presigned-url")
                            .cookie(user.accessCookie())
                            .param("subjectId", subjectId)
                            .param("fileName", "rate-" + i + ".png")
                            .param("contentType", "image/png")
                            .param("sizeBytes", "100"))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(get("/api/media/presigned-url")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("fileName", "rate-51.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "100"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));

        mockMvc.perform(post("/api/media/confirm-upload")
                        .cookie(user.accessCookie())
                        .param("subjectId", subjectId)
                        .param("objectKey", "users/" + user.userId() + "/" + subjectId + "/rate.png")
                        .param("fileName", "rate.png")
                        .param("contentType", "image/png")
                        .param("sizeBytes", "100"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
    }

    private RegisteredUser registerUserWithId() throws Exception {
        String email = "media-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse response = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email
                                + "\",\"password\":\"password123\",\"displayName\":\"Media User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        UUID userId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email = ?", UUID.class, email);
        return new RegisteredUser(userId, response.getCookie("access_token"));
    }

    private void seedMonthlyUsage(UUID userId, int photosCount, int questionsCount) {
        String yearMonth = YearMonth.now(ZoneOffset.UTC).toString();
        jdbcTemplate.update(
                """
                INSERT INTO usage_monthly (id, user_id, year_month, photos_uploaded_count, questions_asked_count, updated_at)
                VALUES (?, ?, ?, ?, ?, NOW())
                """,
                UUID.randomUUID(),
                userId,
                yearMonth,
                photosCount,
                questionsCount
        );
    }

    private record RegisteredUser(UUID userId, Cookie accessCookie) {}

    private Cookie registerUserAndGetAccessCookie() throws Exception {
        String email = "media-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse response = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email
                        + "\",\"password\":\"password123\",\"displayName\":\"Media User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        return response.getCookie("access_token");
    }

    private String createSubject(Cookie accessCookie) throws Exception {
        String subjectName = "Media subject " + UUID.randomUUID();
        String responseBody = mockMvc.perform(post("/api/subjects")
                .cookie(accessCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + subjectName + "\",\"colorHex\":\"#1F4D3A\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();

        return responseBody.replaceFirst(".*\\\"id\\\":\\\"([^\\\"]+)\\\".*", "$1");
    }
}
