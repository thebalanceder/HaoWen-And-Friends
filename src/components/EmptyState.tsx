import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

type Props = {
  icon: IconName;
  /** Action-led, e.g. "Tampal chat pertama anda". */
  title: ReactNode;
  /** One line of why. */
  why: ReactNode;
  /** At most two: the main one first. */
  actions?: [ReactNode] | [ReactNode, ReactNode];
  /** `alert` for errors (role="alert", chili icon). */
  tone?: "plain" | "alert";
};

/** Shown instead of an empty section or a failed load. */
export function EmptyState({ icon, title, why, actions, tone = "plain" }: Props) {
  const alert = tone === "alert";
  return (
    <div
      role={alert ? "alert" : undefined}
      className="grid justify-items-center gap-3 rounded-card border border-dashed border-hairline-2 px-6 py-10 text-center"
    >
      <span
        className={`grid size-12 place-items-center rounded-full ${alert ? "bg-alert-soft text-bad" : "bg-primary-soft text-primary"}`}
      >
        <Icon name={icon} className="size-6" />
      </span>
      <h3 className="max-w-[28ch] text-xl font-semibold">{title}</h3>
      <p className="max-w-[44ch] text-muted">{why}</p>
      {actions ? <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  );
}
