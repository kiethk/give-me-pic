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
        faqTitle: string;
    };
    chapters: readonly [
        LandingChapterCopy,
        LandingChapterCopy,
        LandingChapterCopy,
    ];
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
                story: "Cách hoạt động",
                pricing: "Bảng giá",
                faq: "FAQ",
            },
            languageLabel: "Ngôn ngữ",
            signIn: "Đăng nhập",
            startFree: "Dùng miễn phí",
            openWorkspace: "Mở không gian học",
        },
        hero: {
            title: "Chụp bảng trắng. Hỏi AI. Ôn thi trong một chạm.",
            subtitle:
                "Chụp ảnh bài giảng hoặc tải PDF, slide — hỏi đáp kèm ảnh gốc và tạo thẻ ôn thi ngay.",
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
                "Thanh toán PayOS VietQR",
            ],
        },
        sections: {
            storyTitle: "Chỉ 3 bước để biến ảnh chụp thành bài ôn",
            faqTitle: "Câu hỏi thường gặp",
        },
        chapters: [
            {
                step: "01",
                shortLabel: "Chụp & lưu",
                title: "Chụp bảng, tự xếp đúng môn",
                description:
                    "Chụp ảnh bảng trắng hoặc tải PDF, slide — app tự phân loại gọn vào từng môn học.",
            },
            {
                step: "02",
                shortLabel: "Hỏi AI",
                title: "Hỏi gì, AI chỉ đúng chỗ trên ảnh",
                description:
                    "Giải thích bài học rõ ràng và đính kèm ngay ảnh gốc để bạn đối chiếu tức thì.",
            },
            {
                step: "03",
                shortLabel: "Ôn thi",
                title: "Tự tạo thẻ nhớ và đề ôn thi",
                description:
                    "Biến tài liệu vừa lưu thành đề cương, thẻ lật 3D và bài trắc nghiệm trong một chạm.",
            },
        ],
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
            subtitle: "Hạn mức rõ ràng từng tháng. Nâng cấp Pro tức thì qua PayOS VietQR.",
            monthlyLabel: "Hàng tháng",
            yearlyLabel: "Hàng năm — tiết kiệm 2 tháng",
            perMonthSuffix: "/ tháng",
            perYearSuffix: "/ năm",
            paymentNote: "Quét mã PayOS VietQR kích hoạt ngay trong vài giây, không tự động gia hạn ẩn.",
            free: {
                name: "Free",
                badge: "Miễn phí",
                priceLabel: "0đ",
                description: "Đủ dùng để chụp bài giảng, hỏi AI và ôn thi cơ bản.",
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
                description: "Cho mùa thi cao điểm với giáo trình dày và ôn tập liên tục.",
                items: [
                    `${BILLING_LIMITS.proPhotos} ảnh bài giảng / tháng`,
                    `${BILLING_LIMITS.proDocs} tài liệu PDF, DOCX, PPTX / tháng (tối đa ${BILLING_LIMITS.proDocPages} trang PDF)`,
                    `${BILLING_LIMITS.proQuestions} câu hỏi Ask AI / tháng`,
                    `${BILLING_LIMITS.proStudio} lượt tạo Study Studio / tháng`,
                    `${BILLING_LIMITS.proStorageLabel} dung lượng lưu trữ`,
                ],
                ctaGuest: "Dùng thử & Nâng cấp Pro",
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
                    "Quét mã PayOS VietQR ngay trong trang Hồ sơ, mở khóa hạn mức Pro sau vài giây và không tự trừ tiền chu kỳ sau.",
            },
        ],
        finalCta: {
            title: "Sẵn sàng học nhàn hơn ngay từ buổi giảng tới?",
            subtitle: "Tạo tài khoản miễn phí trong 30 giây và tải lên ảnh bảng trắng đầu tiên.",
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
                pricing: "Pricing",
                faq: "FAQ",
            },
            languageLabel: "Language",
            signIn: "Sign in",
            startFree: "Start free",
            openWorkspace: "Open Workspace",
        },
        hero: {
            title: "Snap the board. Ask AI. Study in one tap.",
            subtitle:
                "Capture lecture boards or upload PDFs and slides — get answers linked to your notes and instant flashcards.",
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
                "PayOS VietQR",
            ],
        },
        sections: {
            storyTitle: "Three simple steps from class to exam day",
            faqTitle: "Frequently asked questions",
        },
        chapters: [
            {
                step: "01",
                shortLabel: "Capture",
                title: "Snap the board, sorted by subject",
                description:
                    "Take a photo or upload PDFs and slides — everything is organized into the right course automatically.",
            },
            {
                step: "02",
                shortLabel: "Ask AI",
                title: "Ask anything, see the exact source",
                description:
                    "Clear explanations with your original lecture photo attached so you can verify every line.",
            },
            {
                step: "03",
                shortLabel: "Study",
                title: "Turn notes into flashcards & quizzes",
                description:
                    "Generate study guides, 3D flashcards, and practice quizzes straight from your saved notes.",
            },
        ],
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
            subtitle: "Clear monthly limits with instant Pro activation via PayOS VietQR.",
            monthlyLabel: "Monthly",
            yearlyLabel: "Yearly — save 2 months",
            perMonthSuffix: "/ month",
            perYearSuffix: "/ year",
            paymentNote: "Pay via PayOS VietQR for instant activation with no silent auto-renewal.",
            free: {
                name: "Free",
                badge: "Starter",
                priceLabel: "0đ",
                description: "Everything you need to capture lectures, ask AI, and start reviewing.",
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
                    "Scan a PayOS VietQR code right in your Profile page. Pro limits activate in seconds with no automatic recurring charge.",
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
