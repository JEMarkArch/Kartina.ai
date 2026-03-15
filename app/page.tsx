import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          Kartina.ai
        </h1>
        <p className="mt-6 text-lg leading-8 text-muted-foreground">
          Upload your datasets, explore them with AI-powered conversations, and
          build stunning interactive dashboards — all in one place.
        </p>
        <div className="mt-10 flex items-center justify-center gap-x-4">
          <Link
            href="/login"
            className="rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity"
          >
            Get Started
          </Link>
          <Link
            href="/signup"
            className="rounded-lg border border-border px-6 py-3 text-sm font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Create Account
          </Link>
        </div>
      </div>
    </div>
  );
}
