import type { Metadata } from 'next';
import HarvestPanel from '@/components/HarvestPanel';

export const metadata: Metadata = { title: 'Asegurar ganancias - Skandia Intelligence' };

export default function HarvestPage() {
  return <HarvestPanel />;
}
