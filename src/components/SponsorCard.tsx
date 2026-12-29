import { ArrowUpRight } from 'lucide-react';

export interface SponsorItem {
  id: string;
  active: boolean;
  label?: string;
  title: string;
  description: string;
  url: string;
  cta?: string;
  fields?: string[];
}

interface SponsorCardProps {
  sponsor: SponsorItem;
}

export function SponsorCard({ sponsor }: SponsorCardProps) {
  return (
    <li className="-mx-2 rounded-xl border border-stone-200/80 bg-white px-4 py-3.5 my-2 shadow-xs dark:border-stone-800 dark:bg-stone-900">
      <div className="mb-1 flex items-center gap-2 text-[11px]">
        <span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold tracking-wider text-stone-500 uppercase dark:bg-stone-800 dark:text-stone-400">
          Sponsored
        </span>
        {sponsor.label && (
          <span className="font-medium text-stone-600 dark:text-stone-300">{sponsor.label}</span>
        )}
      </div>

      <a
        href={sponsor.url}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="group block"
      >
        <div className="text-[15.5px] leading-snug font-semibold tracking-[-0.01em] text-stone-900 decoration-stone-300 underline-offset-4 group-hover:underline dark:text-stone-100 dark:decoration-stone-600">
          {sponsor.title}
        </div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-stone-600 dark:text-stone-400">
          {sponsor.description}
        </p>
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
          {sponsor.cta || 'Learn more'}
          <ArrowUpRight className="h-3 w-3" />
        </span>
      </a>
    </li>
  );
}
