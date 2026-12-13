import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-24">
      <p className="label">404</p>
      <h1 className="display mt-2 text-5xl">Not on the team sheet</h1>
      <p className="mt-4 text-muted">That page doesn&apos;t exist, or the player has left the top five leagues.</p>
      <Link prefetch={false} href="/" className="chip mt-6 hover:text-text">Back to Mercato</Link>
    </div>
  );
}
