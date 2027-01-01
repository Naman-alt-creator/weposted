import NextAuth, { type DefaultSession } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { eq, sql } from "drizzle-orm";
import { maySignIn, mayUse, owner } from "@/core/access";
import { ownerWith } from "@/core/limits";
import { getDb, schema } from "@/db";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
  }
}

export const devLoginEnabled = process.env.AUTH_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const passwordEnabled = Boolean(owner());

const providers: Provider[] = [];
if (googleEnabled) providers.push(Google);
if (passwordEnabled) {
  providers.push(
    Credentials({
      id: "owner",
      name: "Password",
      credentials: { password: { type: "password" } },
      authorize: ({ password }, request) => ownerWith(password, request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? ""),
    }),
  );
}
if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev user",
      credentials: {},
      authorize: async () => ({ id: "dev", email: "dev@localhost", name: process.env.AUTH_DEV_NAME || "Dev user" }),
    }),
  );
}

async function upsertUser(email: string, name?: string | null, image?: string | null) {
  const db = await getDb();
  const [row] = await db
    .insert(schema.users)
    .values({ email: email.toLowerCase(), name, image })
    .onConflictDoUpdate({ target: schema.users.email, set: { name: sql`coalesce(${schema.users.name}, excluded.name)`, image } }) // a name they changed in setup stays
    .returning();
  return row;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,
  // Counted from the last day someone opened the app: src/ui/remember.tsx renews it.
  session: { strategy: "jwt", maxAge: 90 * 86400 },
  pages: { signIn: "/signin" },
  callbacks: {
    signIn: ({ user, account, profile }) => maySignIn(account?.provider, user.email, profile?.email_verified),
    async jwt({ token, user }) {
      if (user?.email) token.uid = (await upsertUser(user.email, user.name, user.image)).id;
      return token;
    },
    async session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});

/** The signed-in user's row, or null. */
export async function currentUser() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const db = await getDb();
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  // Checked every time, so taking someone off the list signs them out.
  return user && (devLoginEnabled || mayUse(user.email)) ? user : null;
}

export async function currentUserId(): Promise<string | null> {
  return (await currentUser())?.id ?? null;
}
