import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "../register-form";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">Create account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Start tracking real profit across your stores.
      </p>
      <RegisterForm />
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent">
          Sign in
        </Link>
      </p>
    </div>
  );
}
