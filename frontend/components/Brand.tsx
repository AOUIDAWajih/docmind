import Link from "next/link";

/** Le pied-de-mouche surligne : un document, et la preuve qu'on y trouve. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] bg-marker font-serif text-[17px] font-bold leading-none text-ink ${className}`}
    >
      ¶
    </span>
  );
}

export default function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 rounded-sm">
      <Mark />
      <span className="font-serif text-[21px] font-semibold tracking-[-0.01em]">DocMind</span>
    </Link>
  );
}
