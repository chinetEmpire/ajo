import Link from "next/link";
import { InstallApp } from "@/components/install-app";
import { Brand } from "@/components/app-shell";
import { LoginForm } from "@/features/auth/forms";
import { supabaseConfig } from "@/lib/supabase/config";
export const metadata = { title: "Sign in" };
export default function Login() {
  const configured = Boolean(supabaseConfig());
  return <main className="auth-page"><Brand /><InstallApp /><section className="panel auth-card"><p className="eyebrow">A LITTLE EVERY DAY</p><h1>Welcome back.</h1><p className="muted">Sign in to your contribution workspace.</p>{!configured && <p className="setup-notice">Your workspace is not available yet. Contact your administrator for sign-in access.</p>}<LoginForm configured={configured} /></section>{!configured && <Link href="/" className="text-link">← View sample workspace</Link>}</main>;
}
