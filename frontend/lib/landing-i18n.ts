export type LandingLocale = "vi" | "en";

export const LANDING_LOCALE_STORAGE_KEY = "givemepic_landing_locale";

export const BILLING_LIMITS = {
    freePhotos: 20,
    freeDocs: 5,
    freeDocPages: 30,
    freeQuestions: 30,
    freeStudio: 5,
    freeStorageLabel: "500 MB",
    proMonthlyVnd: 49_000,
    proYearlyVnd: 490_000,
    proPhotos: 500,
    proDocs: 100,
    proDocPages: 200,
    proQuestions: 500,
    proStudio: 100,
    proStorageLabel: "10 GB",
} as const;

export interface LandingChapterCopy {
    step: string;
    shortLabel: string;
    title: string;
    description: string;
}

export interface LandingBentoItem {
    id: "capture" | "ocr" | "askAi" | "studio";
    title: string;
    description: string;
}

export interface LandingPlatformsCopy {
    web: {
        name: string;
        description: string;
        ctaGuest: string;
        ctaAuth: string;
    };
    ios: {
        name: string;
        description: string;
        toggleLabel: string;
        steps: readonly [string, string, string];
    };
    android: {
        name: string;
        description: string;
        downloadLabel: string;
        comingSoonLabel: string;
    };
    privacyBody: string;
}

export interface LandingFaqItem {
    question: string;
    answer: string;
}

export interface LandingPhoneUiCopy {
    stageAriaLabel: string;
    chapterSelectorLabel: string;
    reducedMotionBadge: string;
    cameraBadge: string;
    cameraHint: string;
    ocrScanningBadge: string;
    ocrBboxFormula1: string;
    ocrBboxFormula2: string;
    screenAltUpload: string;
    screenAltAskAi: string;
    screenAltStudio: string;
}

export interface LandingCopy {
    nav: {
        brandName: string;
        links: {
            story: string;
            features: string;
            pricing: string;
            faq: string;
        };
        languageLabel: string;
        signIn: string;
        startFree: string;
        openWorkspace: string;
    };
    hero: {
        title: string;
        subtitle: string;
        primaryCtaGuest: string;
        primaryCtaAuth: string;
        scrollToCaptureCue: string;
        captureStatus: string;
        tapToCapture: string;
        capturedReplay: string;
        capabilities: readonly string[];
    };
    sections: {
        storyTitle: string;
        bentoTitle: string;
        platformsTitle: string;
        faqTitle: string;
    };
    chapters: readonly [
        LandingChapterCopy,
        LandingChapterCopy,
        LandingChapterCopy,
    ];
    bento: readonly [
        LandingBentoItem,
        LandingBentoItem,
        LandingBentoItem,
        LandingBentoItem,
    ];
    platforms: LandingPlatformsCopy;
    phoneUi: LandingPhoneUiCopy;
    pricing: {
        title: string;
        subtitle: string;
        monthlyLabel: string;
        yearlyLabel: string;
        perMonthSuffix: string;
        perYearSuffix: string;
        paymentNote: string;
        free: {
            name: string;
            badge: string;
            priceLabel: string;
            description: string;
            items: readonly string[];
            ctaGuest: string;
            ctaAuth: string;
        };
        pro: {
            name: string;
            badge: string;
            monthlyPriceLabel: string;
            yearlyPriceLabel: string;
            description: string;
            items: readonly string[];
            ctaGuest: string;
            ctaAuth: string;
        };
    };
    faq: readonly [
        LandingFaqItem,
        LandingFaqItem,
        LandingFaqItem,
        LandingFaqItem,
        LandingFaqItem,
    ];
    finalCta: {
        title: string;
        subtitle: string;
        ctaGuest: string;
        ctaAuth: string;
    };
    footer: {
        tagline: string;
        signIn: string;
        register: string;
        openWorkspace: string;
        terms: string;
        privacy: string;
        copyright: string;
    };
}

export const LANDING_COPY: Record<LandingLocale, LandingCopy> = {
    vi: {
        nav: {
            brandName: "Give Me Pic",
            links: {
                story: "Cách dùng",
                features: "Tính năng",
                pricing: "Bảng giá",
                faq: "FAQ",
            },
            languageLabel: "Ngôn ngữ",
            signIn: "Đăng nhập",
            startFree: "Dùng miễn phí",
            openWorkspace: "Mở không gian học",
        },
        hero: {
            title: "Chụp bài giảng. Hỏi AI. Ôn thi nhẹ tênh.",
            subtitle:
                "Gom hết ảnh bảng trắng, PDF và slide vào đúng từng môn — hỏi bài kèm ảnh gốc, tạo thẻ ôn tập ngay khi rời lớp.",
            primaryCtaGuest: "Bắt đầu miễn phí",
            primaryCtaAuth: "Mở không gian học",
            scrollToCaptureCue: "Cuộn để chụp",
            captureStatus: "Đang chụp & nhận diện công thức...",
            tapToCapture: "Chạm để chụp thử",
            capturedReplay: "Chụp lại",
            capabilities: [
                "JPG · PNG · PDF · DOCX · PPTX",
                "Công thức Toán rõ nét",
                "Đính kèm ảnh bảng gốc",
                "Lưu tạm khi mạng yếu",
            ],
        },
        sections: {
            storyTitle: "Chỉ 3 bước để biến ảnh chụp thành bài ôn",
            bentoTitle: "Thiết kế cho nhịp học thật",
            platformsTitle: "Một tài khoản, mọi thiết bị",
            faqTitle: "Câu hỏi thường gặp",
        },
        chapters: [
            {
                step: "01",
                shortLabel: "Chụp & lưu",
                title: "Chụp bảng, tự xếp đúng môn",
                description:
                    "Chụp ảnh bảng trắng, dán màn hình hoặc tải PDF, slide — app tự gom gọn vào từng môn học.",
            },
            {
                step: "02",
                shortLabel: "Hỏi AI",
                title: "Hỏi gì, AI chỉ đúng chỗ trên ảnh",
                description:
                    "Giải thích dễ hiểu và đính kèm thẳng ảnh gốc hoặc trang PDF để bạn đối chiếu ngay.",
            },
            {
                step: "03",
                shortLabel: "Ôn thi",
                title: "Tự tạo thẻ nhớ và đề ôn thi",
                description:
                    "Chuyển ghi chú vừa lưu thành đề cương, thẻ lật 3D và đề trắc nghiệm để tự kiểm tra.",
            },
        ],
        bento: [
            {
                id: "capture",
                title: "Chụp nhanh, không sợ mất mạng",
                description:
                    "Chụp ảnh bảng, dán Ctrl+V hoặc tải PDF, DOCX, PPTX — tự xếp đúng môn và tự đồng bộ khi có Wi-Fi.",
            },
            {
                id: "ocr",
                title: "Đọc chữ viết tay & công thức",
                description:
                    "Nhận diện rõ tiếng Việt, slide nhiều cột, bảng biểu và hiển thị lại công thức Toán sắc nét.",
            },
            {
                id: "askAi",
                title: "Hỏi AI, đối chiếu ảnh gốc",
                description:
                    "Hội thoại nhiều lượt theo mạch bài học, mỗi câu trả lời đều mở thẳng đúng vùng ảnh hoặc trang PDF gốc.",
            },
            {
                id: "studio",
                title: "Study Studio 3 trong 1",
                description:
                    "Tạo đề cương tự chỉnh sửa, thẻ lật 3D hẹn lịch ôn thông minh (SM-2) và đề trắc nghiệm làm lại câu sai — hỗ trợ 9 ngôn ngữ xuất.",
            },
        ],
        platforms: {
            web: {
                name: "Trình duyệt Web",
                description: "Kéo thả PDF dày và soạn đề cương màn hình rộng.",
                ctaGuest: "Mở bản Web",
                ctaAuth: "Mở không gian học",
            },
            ios: {
                name: "iPhone & iPad (PWA)",
                description: "Cài từ Safari lên màn hình chính, mở toàn màn hình.",
                toggleLabel: "Xem cách cài trên iOS",
                steps: [
                    "Mở trang này bằng trình duyệt Safari trên iPhone/iPad.",
                    "Chạm biểu tượng Chia sẻ (ô vuông có mũi tên hướng lên).",
                    "Chọn “Thêm vào MH chính” (Add to Home Screen).",
                ],
            },
            android: {
                name: "Android APK",
                description: "Camera chụp bảng mượt, lưu tạm ngoại tuyến và lật thẻ 3D.",
                downloadLabel: "Tải APK Android",
                comingSoonLabel: "APK bản mới sắp mở tải",
            },
            privacyBody:
                "Tài liệu chỉ phục vụ tài khoản của bạn, không dùng để huấn luyện AI và có thể xóa bất cứ lúc nào.",
        },
        phoneUi: {
            stageAriaLabel: "Trải nghiệm chụp bài giảng trên điện thoại theo cuộn trang",
            chapterSelectorLabel: "Chọn bước minh họa",
            reducedMotionBadge: "Chế độ giảm chuyển động",
            cameraBadge: "CHỤP BÀI GIẢNG",
            cameraHint: "Căn khung bảng trắng",
            ocrScanningBadge: "Đã nhận diện 2 công thức",
            ocrBboxFormula1: "Quy tắc tích",
            ocrBboxFormula2: "Đạo hàm hàm hợp",
            screenAltUpload: "Giao diện Upload và tự phân loại môn học trên điện thoại",
            screenAltAskAi: "Giao diện Ask AI kèm thẻ nguồn ảnh bảng gốc trên điện thoại",
            screenAltStudio: "Giao diện thẻ lật Flashcard ôn thi trên điện thoại",
        },
        pricing: {
            title: "Miễn phí để bắt đầu, nâng cấp khi vào mùa thi",
            subtitle: "Hạn mức rõ ràng từng tháng. Chỉ nâng cấp khi bạn thực sự cần thêm dung lượng.",
            monthlyLabel: "Hàng tháng",
            yearlyLabel: "Hàng năm — tiết kiệm 2 tháng",
            perMonthSuffix: "/ tháng",
            perYearSuffix: "/ năm",
            paymentNote: "Chuyển khoản VietQR kích hoạt tức thì, không tự động gia hạn ẩn.",
            free: {
                name: "Free",
                badge: "Miễn phí",
                priceLabel: "0đ",
                description: "Vừa vặn để chụp bài giảng, hỏi AI và ôn thi hằng tuần.",
                items: [
                    `${BILLING_LIMITS.freePhotos} ảnh bài giảng / tháng`,
                    `${BILLING_LIMITS.freeDocs} tài liệu PDF, DOCX, PPTX / tháng (tối đa ${BILLING_LIMITS.freeDocPages} trang PDF)`,
                    `${BILLING_LIMITS.freeQuestions} câu hỏi Ask AI / tháng`,
                    `${BILLING_LIMITS.freeStudio} lượt tạo Study Studio / tháng`,
                    `${BILLING_LIMITS.freeStorageLabel} dung lượng lưu trữ`,
                ],
                ctaGuest: "Bắt đầu miễn phí",
                ctaAuth: "Mở không gian học",
            },
            pro: {
                name: "Pro",
                badge: "PRO",
                monthlyPriceLabel: "49,000đ",
                yearlyPriceLabel: "490,000đ",
                description: "Thoải mái cho mùa thi cao điểm với giáo trình dày và ôn tập mỗi ngày.",
                items: [
                    `${BILLING_LIMITS.proPhotos} ảnh bài giảng / tháng`,
                    `${BILLING_LIMITS.proDocs} tài liệu PDF, DOCX, PPTX / tháng (tối đa ${BILLING_LIMITS.proDocPages} trang PDF)`,
                    `${BILLING_LIMITS.proQuestions} câu hỏi Ask AI / tháng`,
                    `${BILLING_LIMITS.proStudio} lượt tạo Study Studio / tháng`,
                    `${BILLING_LIMITS.proStorageLabel} dung lượng lưu trữ`,
                ],
                ctaGuest: "Bắt đầu & chọn Pro",
                ctaAuth: "Quản lý gói Pro",
            },
        },
        faq: [
            {
                question: "App hỗ trợ những loại file nào?",
                answer:
                    "Bạn có thể chụp hoặc tải ảnh JPG, PNG, WEBP, HEIC, dán nhanh bằng Ctrl+V, hoặc tải thẳng tài liệu PDF, DOCX và PPTX.",
            },
            {
                question: "Có đọc được chữ viết tay Tiếng Việt và công thức Toán không?",
                answer:
                    "Có. App nhận diện tốt cả chữ viết tay trên bảng trắng, slide nhiều cột và hiển thị lại công thức Toán rõ nét.",
            },
            {
                question: "Làm sao biết AI trả lời đúng với bài giảng trên lớp?",
                answer:
                    "Mỗi câu trả lời đều gắn thẻ Sources mở thẳng về bức ảnh hoặc trang PDF gốc bạn đã tải lên để bạn kiểm tra ngay.",
            },
            {
                question: "Thẻ lật ôn tập tự nhắc lịch như thế nào?",
                answer:
                    "Thẻ bạn bấm Chưa nhớ sẽ xuất hiện lại sớm hơn, còn thẻ đã thuộc sẽ được hẹn ôn lại ngay trước khi bạn dễ quên.",
            },
            {
                question: "Thanh toán gói Pro hoạt động ra sao?",
                answer:
                    "Bạn quét mã chuyển khoản VietQR ngay trong trang Hồ sơ. Hạn mức Pro mở khóa sau vài giây và không tự trừ tiền chu kỳ sau.",
            },
        ],
        finalCta: {
            title: "Sẵn sàng học nhàn hơn ngay từ buổi giảng tới?",
            subtitle: "Tạo tài khoản miễn phí trong 30 giây và chụp ngay trang bảng đầu tiên.",
            ctaGuest: "Bắt đầu học miễn phí",
            ctaAuth: "Mở không gian học",
        },
        footer: {
            tagline: "Biến ảnh bài giảng và slide thành không gian ôn thi thông minh.",
            signIn: "Đăng nhập",
            register: "Đăng ký",
            openWorkspace: "Mở không gian học",
            terms: "Điều khoản",
            privacy: "Bảo mật",
            copyright: "© 2026 Give Me Pic",
        },
    },
    en: {
        nav: {
            brandName: "Give Me Pic",
            links: {
                story: "How it works",
                features: "Features",
                pricing: "Pricing",
                faq: "FAQ",
            },
            languageLabel: "Language",
            signIn: "Sign in",
            startFree: "Start free",
            openWorkspace: "Open Workspace",
        },
        hero: {
            title: "Snap your lectures. Ask AI. Ace exams effortlessly.",
            subtitle:
                "Keep whiteboard photos, PDFs, and slides sorted by course — ask questions linked to your original notes and spin up flashcards right after class.",
            primaryCtaGuest: "Start free",
            primaryCtaAuth: "Open Workspace",
            scrollToCaptureCue: "Scroll to capture",
            captureStatus: "Capturing & reading formulas...",
            tapToCapture: "Tap to capture",
            capturedReplay: "Capture again",
            capabilities: [
                "JPG · PNG · PDF · DOCX · PPTX",
                "Crisp Math Formulas",
                "Linked Source Photos",
                "Works on flaky Wi-Fi",
            ],
        },
        sections: {
            storyTitle: "Three simple steps from class to exam day",
            bentoTitle: "Built for real study sessions",
            platformsTitle: "One account, every device",
            faqTitle: "Frequently asked questions",
        },
        chapters: [
            {
                step: "01",
                shortLabel: "Capture",
                title: "Snap the board, sorted by subject",
                description:
                    "Take a photo, paste a screenshot, or drop in PDFs and slides — sorted into the right course automatically.",
            },
            {
                step: "02",
                shortLabel: "Ask AI",
                title: "Ask anything, see the exact source",
                description:
                    "Clear explanations linked right back to your original lecture photo or PDF page so you can double-check fast.",
            },
            {
                step: "03",
                shortLabel: "Study",
                title: "Turn notes into flashcards & quizzes",
                description:
                    "Convert saved lectures into editable study guides, 3D flashcards, and practice quizzes whenever exams approach.",
            },
        ],
        bento: [
            {
                id: "capture",
                title: "Fast capture, even offline",
                description:
                    "Snap boards, paste with Ctrl+V, or upload PDF, DOCX, and PPTX — auto-sorted by subject and synced once Wi-Fi returns.",
            },
            {
                id: "ocr",
                title: "Handwriting & math formulas",
                description:
                    "Reads Vietnamese and English handwriting, multi-column slides, and tables into clean, searchable math.",
            },
            {
                id: "askAi",
                title: "Grounded answers with sources",
                description:
                    "Ask multi-turn follow-ups where every reply jumps straight to the matching whiteboard crop or PDF page.",
            },
            {
                id: "studio",
                title: "3-in-1 Study Studio",
                description:
                    "Generate editable study guides, SM-2 scheduled 3D flashcards, and retry-missed practice quizzes — in 9 output languages.",
            },
        ],
        platforms: {
            web: {
                name: "Web App",
                description: "Drop big PDFs and edit study guides on any browser.",
                ctaGuest: "Open Web app",
                ctaAuth: "Open Workspace",
            },
            ios: {
                name: "iPhone & iPad (PWA)",
                description: "Install from Safari to your Home Screen, full-screen.",
                toggleLabel: "How to install on iOS",
                steps: [
                    "Open this site in Safari on your iPhone or iPad.",
                    "Tap the Share icon (square with the upward arrow).",
                    "Choose “Add to Home Screen”.",
                ],
            },
            android: {
                name: "Android APK",
                description: "Native lecture camera, offline queue, and smooth 3D flashcards.",
                downloadLabel: "Download Android APK",
                comingSoonLabel: "New APK release coming soon",
            },
            privacyBody:
                "Your notes stay private, are never used to train public AI, and can be deleted anytime.",
        },
        phoneUi: {
            stageAriaLabel: "Interactive phone classroom capture walkthrough",
            chapterSelectorLabel: "Select walkthrough step",
            reducedMotionBadge: "Reduced motion mode",
            cameraBadge: "LECTURE CAMERA",
            cameraHint: "Frame the lecture board",
            ocrScanningBadge: "Detected 2 formulas",
            ocrBboxFormula1: "Product Rule",
            ocrBboxFormula2: "Chain Rule",
            screenAltUpload: "Give Me Pic mobile Upload screen showing auto-sorted lecture notes",
            screenAltAskAi: "Give Me Pic mobile Ask AI screen with linked whiteboard source photo",
            screenAltStudio: "Give Me Pic mobile 3D Flashcard study screen",
        },
        pricing: {
            title: "Start free, upgrade when exam season hits",
            subtitle: "Clear monthly limits. Upgrade only when you need more room to study.",
            monthlyLabel: "Monthly",
            yearlyLabel: "Yearly — save 2 months",
            perMonthSuffix: "/ month",
            perYearSuffix: "/ year",
            paymentNote: "Instant VietQR transfer with no silent auto-renewal.",
            free: {
                name: "Free",
                badge: "Starter",
                priceLabel: "0đ",
                description: "Everything you need to capture lectures, ask AI, and review weekly.",
                items: [
                    `${BILLING_LIMITS.freePhotos} lecture photos / month`,
                    `${BILLING_LIMITS.freeDocs} PDF, DOCX, PPTX docs / month (up to ${BILLING_LIMITS.freeDocPages} PDF pages)`,
                    `${BILLING_LIMITS.freeQuestions} Ask AI questions / month`,
                    `${BILLING_LIMITS.freeStudio} Study Studio generations / month`,
                    `${BILLING_LIMITS.freeStorageLabel} cloud storage`,
                ],
                ctaGuest: "Start free",
                ctaAuth: "Open Workspace",
            },
            pro: {
                name: "Pro",
                badge: "PRO",
                monthlyPriceLabel: "49,000đ",
                yearlyPriceLabel: "490,000đ",
                description: "Built for exam weeks with thick textbooks and daily study sets.",
                items: [
                    `${BILLING_LIMITS.proPhotos} lecture photos / month`,
                    `${BILLING_LIMITS.proDocs} PDF, DOCX, PPTX docs / month (up to ${BILLING_LIMITS.proDocPages} PDF pages)`,
                    `${BILLING_LIMITS.proQuestions} Ask AI questions / month`,
                    `${BILLING_LIMITS.proStudio} Study Studio generations / month`,
                    `${BILLING_LIMITS.proStorageLabel} cloud storage`,
                ],
                ctaGuest: "Get started with Pro",
                ctaAuth: "Manage Pro",
            },
        },
        faq: [
            {
                question: "Which file formats are supported?",
                answer:
                    "Capture or upload JPG, PNG, WEBP, and HEIC photos, paste screenshots with Ctrl+V, or upload PDF, DOCX, and PPTX files.",
            },
            {
                question: "Can it read Vietnamese handwriting and math formulas?",
                answer:
                    "Yes. It reads handwritten whiteboards and multi-column slides, rendering clean math formulas you can study easily.",
            },
            {
                question: "How do I know AI answers match my actual class notes?",
                answer:
                    "Every reply includes Sources pills linked directly to your uploaded board photo or PDF page so you can double-check instantly.",
            },
            {
                question: "How does smart flashcard scheduling work?",
                answer:
                    "Cards you are still learning come back sooner, while cards you already know return right before you are likely to forget them.",
            },
            {
                question: "How does Pro billing work?",
                answer:
                    "Scan a VietQR code right in your Profile page. Pro limits activate in seconds with no automatic recurring charge.",
            },
        ],
        finalCta: {
            title: "Ready to study smarter from your very next lecture?",
            subtitle: "Create a free account in 30 seconds and snap your first whiteboard.",
            ctaGuest: "Start studying free",
            ctaAuth: "Open Workspace",
        },
        footer: {
            tagline: "Turn lecture photos and slides into effortless exam prep.",
            signIn: "Sign in",
            register: "Sign up",
            openWorkspace: "Open Workspace",
            terms: "Terms",
            privacy: "Privacy",
            copyright: "© 2026 Give Me Pic",
        },
    },
};

export function parseStoredLocale(raw: string | null): LandingLocale {
    return raw === "en" ? "en" : "vi";
}
