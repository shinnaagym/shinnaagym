import { redirect } from "next/navigation";

/** 앱을 열면 첫 탭인 캘린더로. */
export default function WeddingIndexPage() {
  redirect("/wedding/calendar");
}
