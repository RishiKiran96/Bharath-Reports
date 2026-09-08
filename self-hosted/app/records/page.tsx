// Server wrapper: force-dynamic so /records is never statically prerendered and
// the no-store cache headers in next.config always reach the browser.
import RecordsView from "./records-view";

export const dynamic = "force-dynamic";

export default function Page() {
  return <RecordsView />;
}
