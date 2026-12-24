"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  signInWithEmail,
  signInWithSocial,
  useAuthSession,
} from "@/lib/auth/client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { ZodError } from "zod";
import { LoginSchema } from "@/lib/validators/auth";
import type { LoginInput } from "@/lib/validators/auth";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const router = useRouter();
  const { user: sessionUser } = useAuthSession();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/dashboard";
  const { toast } = useToast();

  async function signInWithGoogle() {
    // Social sign-in runs through the authentication service with
    // MailZeno's own OAuth client, so the consent screen shows MailZeno.
    const { error } = await signInWithSocial(
      "google",
      `${window.location.origin}${redirectTo}`,
    );
    if (error) {
      toast({
        title: "Google login failed",
        description: error.message,
        variant: "destructive",
      });
    }
  }

  async function signInWithGithub() {
    const { error } = await signInWithSocial(
      "github",
      `${window.location.origin}${redirectTo}`,
    );
    if (error) {
      toast({
        title: "GitHub login failed",
        description: error.message,
        variant: "destructive",
      });
    }
  }

  useEffect(() => {
    const error = searchParams.get("error");
    if (error?.startsWith("google")) {
      toast({
        title: "Google login failed",
        description: "Please try again.",
        variant: "destructive",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

useEffect(() => {
  if (sessionUser) {
    router.push(redirectTo);
  }
}, [redirectTo, router, sessionUser]);

async function onSubmit(e: React.FormEvent) {
  e.preventDefault();

  try {
    const credentials: LoginInput = { email, password };
    LoginSchema.parse(credentials);

    setIsLoading(true);

    const { user, error } = await signInWithEmail(email, password);

    if (error) throw new Error(error.message);

    const rawName =
      user?.name || user?.email?.split("@")[0] || "there";
    const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);

    toast({
      title: `Welcome back, ${name} 👋`,
      description: "Your dashboard is ready.",
    });

    
  } catch (error) {
    if (error instanceof ZodError) {
      toast({
        title: "Validation Error",
        description: error.errors[0]?.message || "Invalid input",
        variant: "destructive",
      });
    } else {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Login failed",
        variant: "destructive",
      });
    }
  } finally {
    setIsLoading(false);
  }
}

  return (
    <main className="relative min-h-screen bg-background">
      <section className="flex min-h-screen flex-col shadow-xl px-10 py-3">
        {/* Top Left Logo */}
        <Link href={"/"} className="flex items-center gap-1 mb-12">
          <img src="/logo.svg" alt="Mailzeno Logo" className="h-10 w-10" />
          <span className="text-2xl font-bold">mailzeno</span>
        </Link>

        {/* Form */}

        <div className="w-full max-w-sm">
          <h1 className="mb-2 font-semibold text-2xl">Welcome back</h1>

          <p className="mb-6 text-sm text-muted-foreground">
            Sign in to your account
          </p>

          {/* Auth*/}
          <Button
            variant="outline"
            className="w-full gap-2 mb-3"
            onClick={signInWithGoogle}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.1 3.7-8.8z" />
              <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5L1.3 17.3C3.3 21.3 7.3 24 12 24z" />
              <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4L1.3 6.7C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l3.9-2.9z" />
              <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l3.9 2.9c.9-2.8 3.6-4.9 6.8-4.9z" />
            </svg>
            Continue with Google
          </Button>

          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={signInWithGithub}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 .5C5.73.5.99 5.24.99 11.5c0 4.87 3.16 9 7.55 10.46.55.1.75-.24.75-.53v-1.85c-3.07.67-3.72-1.48-3.72-1.48-.5-1.26-1.23-1.6-1.23-1.6-1-.68.08-.67.08-.67 1.1.08 1.68 1.12 1.68 1.12.98 1.68 2.58 1.2 3.2.92.1-.7.38-1.2.68-1.47-2.45-.28-5.02-1.22-5.02-5.42 0-1.2.43-2.17 1.12-2.93-.11-.28-.49-1.4.11-2.92 0 0 .92-.3 3.01 1.12.88-.24 1.82-.36 2.75-.36.93 0 1.87.12 2.75.36 2.09-1.42 3.01-1.12 3.01-1.12.6 1.52.22 2.64.11 2.92.7.76 1.12 1.73 1.12 2.93 0 4.21-2.58 5.13-5.04 5.41.39.33.73.98.73 1.98v2.94c0 .29.2.64.76.53 4.38-1.46 7.54-5.59 7.54-10.46C23.01 5.24 18.27.5 12 .5Z" />
            </svg>
            Continue with GitHub
          </Button>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-sm text-muted-foreground">or</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          {/*Form */}
          <form onSubmit={onSubmit} className="space-y-5">
            <div className="space-y-1">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  href="/reset"
                  className="text-sm text-muted-foreground hover:text-foreground"
                >
                  Forgot password?
                </Link>
              </div>

              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
              />
            </div>

            <Button
              type="submit"
              variant={"main"}
              className="w-full"
              disabled={isLoading}
            >
              {isLoading ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          {/* Footer Links */}
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don’t have an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-foreground underline"
            >
              Sign up
            </Link>
          </p>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            By continuing , you agree to Mailzeno's{" "}
            <Link href="/terms" className="underline hover:text-foreground">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline hover:text-foreground">
              Privacy Policy
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
