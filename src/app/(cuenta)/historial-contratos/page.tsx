import type { Metadata } from 'next';
import ContractHistory from '@/components/ContractHistory';

export const metadata: Metadata = { title: 'Historial de contratos - Skandia Intelligence' };

export default function HistoryPage() {
  return <ContractHistory />;
}
