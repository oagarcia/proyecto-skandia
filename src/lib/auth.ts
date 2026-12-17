import { getServerSession, type NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { routes } from '@/config/navigation';

const normalizeEmail = (email: string) => email.trim().toLowerCase();

// 🛡️ SENTINEL: Fails closed. Without HARVEST_ALLOWED_EMAIL nobody can sign in.
export function isAllowedEmail(email: unknown): boolean {
  const allowed = normalizeEmail(process.env.HARVEST_ALLOWED_EMAIL ?? '');
  return allowed !== '' && typeof email === 'string' && normalizeEmail(email) === allowed;
}

/** The only user of the app, for work that runs without a session (daily alerts) */
export const getOwnerEmail = () => normalizeEmail(process.env.HARVEST_ALLOWED_EMAIL ?? '') || null;

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    }),
  ],
  session: { strategy: 'jwt', maxAge: 7 * 24 * 60 * 60 },
  // The home page is public: this section shows the sign-in button and any error.
  pages: { signIn: routes.harvest, error: routes.harvest },
  callbacks: {
    signIn: async ({ profile }) => {
      const isVerified = (profile as { email_verified?: boolean } | undefined)?.email_verified === true;
      return isVerified && isAllowedEmail(profile?.email);
    },
  },
};

// 🛡️ SENTINEL: Re-checks the allowlist on every request, so changing it revokes sessions already open.
export async function getAuthorizedEmail(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  return email && isAllowedEmail(email) ? normalizeEmail(email) : null;
}
