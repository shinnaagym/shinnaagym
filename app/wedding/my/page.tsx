import { redirect } from "next/navigation";

/** 예전 '마이' 탭 주소 — '우리' 탭으로 합쳐졌다. */
export default function WeddingMyPage() {
  redirect("/wedding/us");
}
