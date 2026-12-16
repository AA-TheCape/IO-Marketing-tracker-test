import type { Metadata } from 'next';
import CampaignSubmissionForm from './submission-form';
import { boundedCampaignParameters } from './parameters';

export const metadata: Metadata = {
  title: 'Campaign submission | Marketing Tracker',
  description: 'Submit your contact email for a campaign.',
};

export default async function CampaignSubmissionPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = boundedCampaignParameters(await searchParams);
  return <section aria-labelledby="submission-title">
    <h1 id="submission-title">Campaign submission</h1>
    <p>Share your email and campaign details below. All fields are required.</p>
    <CampaignSubmissionForm parameters={parameters} />
  </section>;
}
