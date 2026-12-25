import { redirect } from "next/navigation";

export const instant = false;

/** The projects are on the home page, in their bubbles. */
export default function WorkPage() {
  redirect("/#depths");
}
