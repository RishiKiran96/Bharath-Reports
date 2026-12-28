// Server wrapper: force-dynamic so /login is never statically prerendered and
// the no-store cache headers in next.config always reach the browser.
import LoginPage from "./login-form";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string; google?: string; expired?: string; logout?: string }> }) {
  const params = await searchParams;
  return <LoginPage initialSignup={params.mode === 'signup'} initialGoogleError={params.google === 'failed'} initialExpired={params.expired === '1'} initialLogoutFailed={params.logout === 'failed'} />;
}
