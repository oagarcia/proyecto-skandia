import { HarvestStoreProvider } from '@/components/HarvestStoreProvider';

/** Sections that need to sign in. The parentheses keep this folder out of the URL. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <HarvestStoreProvider>{children}</HarvestStoreProvider>;
}
