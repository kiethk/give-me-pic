import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LandingPageClient } from "@/components/landing/LandingPageClient";

export const metadata: Metadata = {
    title: "Give Me Pic — Không gian ôn thi AI có dẫn nguồn từ ảnh & PDF",
    description:
        "Chụp ảnh bảng trắng, dán Ctrl+V hoặc tải lên PDF, DOCX, PPTX. Hỏi đáp AI kèm khung dẫn nguồn chính xác trên trang gốc, tạo Study Guide, Flashcard 3D và Quiz.",
    openGraph: {
        title: "Give Me Pic — Không gian ôn thi AI có dẫn nguồn từ ảnh & PDF",
        description:
            "Biến ảnh bài giảng & slide thành không gian ôn thi có dẫn nguồn chính xác, kèm Study Guide, Flashcard 3D và Quiz.",
        type: "website",
    },
};

export default async function HomePage() {
    const cookieStore = await cookies();
    const isAuthenticated = Boolean(cookieStore.get("access_token")?.value);

    return <LandingPageClient isAuthenticated={isAuthenticated} />;
}
