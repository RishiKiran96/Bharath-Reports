import { redirect } from "next/navigation";

// Promotional SMS links land on /start; registration mode requires an
// allowlisted number and never creates accounts for unknown phones.
export default function StartPage() {
  redirect("/login?mode=register");
}
