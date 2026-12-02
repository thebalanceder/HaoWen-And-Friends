import type { ComponentProps } from "react";

/** The one surface. Never nest a Card inside a Card. */
export function Card({ className = "", ...rest }: ComponentProps<"article">) {
  return (
    <article
      className={`grid min-w-0 gap-3 rounded-card border border-hairline bg-surface p-4 text-text ${className}`}
      {...rest}
    />
  );
}

export function CardHead({ title, meta, aside }: { title: React.ReactNode; meta?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {meta ? <p className="text-sm text-muted">{meta}</p> : null}
      </div>
      {aside}
    </div>
  );
}

/** A customer's message as written. Never translated. */
export function Bubble({ children, draft = false }: { children: React.ReactNode; draft?: boolean }) {
  return draft ? (
    <p className="max-w-[92%] justify-self-end rounded-card rounded-br-sm border border-wait/40 bg-wait/14 px-4 py-3">
      {children}
    </p>
  ) : (
    <p className="max-w-[92%] rounded-card rounded-bl-sm bg-raised px-4 py-3">{children}</p>
  );
}
