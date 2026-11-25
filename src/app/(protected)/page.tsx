import Link from "next/link";

export default function Home() {
  return <section aria-labelledby="page-title">
    <p className="eyebrow">Marketing Tracker</p>
    <h1 id="page-title">Campaigns and leads, in one place.</h1>
    <p>Choose a section to manage your records.</p>
    <div className="section-links">
      <Link href="/campaigns">Campaigns</Link>
      <Link href="/leads">Leads</Link>
    </div>
  </section>;
}
