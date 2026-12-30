"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

interface ChangelogEntryProps {
  /** Release label shown on the timeline, for example "v0.11.5". */
  version: string;
  /** Release date shown next to the version. */
  date?: string;
  /** Marks the current release with a "Latest" badge and opens it by default. */
  latest?: boolean;
  children: ReactNode;
}

/**
 * One release on the changelog timeline. The version row toggles the
 * release details open and closed with a slide animation.
 *
 * To publish a new release, add a ChangelogEntry at the top of
 * content/docs/changelog.mdx and move the `latest` prop to it.
 */
export function ChangelogEntry({
  version,
  date,
  latest = false,
  children,
}: ChangelogEntryProps) {
  const [open, setOpen] = useState(latest);

  return (
    <div className="relative border-l border-border-primary pb-8 pl-8 last:border-transparent last:pb-2 sm:pl-10">
      <span
        aria-hidden="true"
        className={`absolute top-[0.45rem] -left-[5px] h-[9px] w-[9px] rounded-full border-2 border-bg-primary ${
          latest
            ? "bg-accent-primary ring-4 ring-accent-muted"
            : "bg-border-secondary"
        }`}
      />
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="group flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
      >
        <span className="text-lg font-semibold tracking-tight text-text-heading group-hover:text-accent-secondary">
          {version}
        </span>
        {latest && (
          <span className="rounded-full border border-border-accent bg-accent-muted px-[0.5em] py-[0.15em] font-mono text-[0.65rem] font-semibold text-accent-secondary">
            Latest
          </span>
        )}
        {date && (
          <span className="text-sm text-text-tertiary">{date}</span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={`ml-auto h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-300 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-1 [&>h3:first-child]:mt-3 [&>ul]:mb-0">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
