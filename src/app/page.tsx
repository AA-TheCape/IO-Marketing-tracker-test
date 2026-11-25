import Link from 'next/link';

export default function HomePage() {
  return <section aria-labelledby="page-title">
    <p className="eyebrow">Marketing Tracker</p>
    <h1 id="page-title">Your workspace</h1>
    <p>Choose a section to manage your records.</p>
    <div className="section-links">
      <Link href="/tickets">Tickets and customer accounts</Link>
      <Link href="/campaigns">Campaigns</Link>
      <Link href="/leads">Leads</Link>
    </div>
  </section>;
}
