"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";

/** Phone and tablet: the list, or one pushed thread. From 1024 px: a 360 px list beside the thread. */
export function InboxSplit({ list, children }: { list: ReactNode; children: ReactNode }) {
  const open = Boolean(useParams<{ customerId?: string }>().customerId);
  return (
    <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)]">
      <div
        className={`${open ? "max-lg:hidden" : ""} px-4 py-6 sm:px-6 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-r lg:border-hairline lg:px-5`}
      >
        <div className="mx-auto grid max-w-160 gap-4 lg:max-w-none">{list}</div>
      </div>
      <div className={open ? "" : "max-lg:hidden"}>{children}</div>
    </div>
  );
}
