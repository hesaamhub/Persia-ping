import { PhaseWorkbench } from '@/components/PhaseWorkbench';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ autostart?: string; view?: string }>;
}) {
  const params = await searchParams;
  const initialView = params?.view === 'admin' ? 'admin' : 'app';
  return (
    <PhaseWorkbench
      initialView={initialView}
      initialAutostart={params?.autostart === '1'}
    />
  );
}
