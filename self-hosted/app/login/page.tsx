// Server wrapper: force-dynamic so /login is never statically prerendered and
// the no-store cache headers in next.config always reach the browser.
import LoginPage from "./login-form";

export const dynamic = "force-dynamic";

export default function Page() {
  return <LoginPage />;
}
