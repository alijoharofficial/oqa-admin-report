import type { Metadata } from 'next';
import { AdminPage } from '@/components/admin/AdminPage';
import { getAdminPage } from '@/lib/data/adminApi';

export const metadata: Metadata = { title: 'Admin · quranacademy.live' };
export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ scenario?: string | string[] }> }) {
  const { scenario } = await searchParams;
  const data = await getAdminPage({ scenario: Array.isArray(scenario) ? scenario[0] : scenario });
  return <AdminPage data={data} />;
}
