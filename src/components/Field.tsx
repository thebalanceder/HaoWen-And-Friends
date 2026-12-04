import { useId, type ComponentProps, type ReactNode } from "react";

type Common = { label: ReactNode; hint?: ReactNode; error?: ReactNode };
type Props = Common &
  (
    | ({ as?: "input" } & ComponentProps<"input">)
    | ({ as: "textarea" } & ComponentProps<"textarea">)
    | ({ as: "select" } & ComponentProps<"select">)
  );

// 16 px text so iOS doesn't zoom; 44 px tall; chili border and message when there is an error.
const control = (error: boolean) =>
  [
    "w-full min-h-11 rounded-control border bg-surface px-3 py-2 text-base text-text placeholder:text-muted",
    "transition-colors duration-[120ms] hover:border-text-2",
    error ? "border-alert" : "border-hairline-2",
  ].join(" ");

/** Label, control (input, select or textarea), hint and error, wired for screen readers. */
export function Field(props: Props) {
  const id = useId();
  const { label, hint, error, className = "" } = props;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const aria = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
    className: `${control(Boolean(error))} ${className}`,
  };

  let field: ReactNode;
  if (props.as === "textarea") {
    const { as: _, label: _l, hint: _h, error: _e, className: _c, ...rest } = props;
    field = <textarea rows={3} {...rest} {...aria} />;
  } else if (props.as === "select") {
    const { as: _, label: _l, hint: _h, error: _e, className: _c, ...rest } = props;
    field = <select {...rest} {...aria} />;
  } else {
    const { as: _, label: _l, hint: _h, error: _e, className: _c, ...rest } = props;
    field = <input {...rest} {...aria} />;
  }

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {field}
      {hint ? <p id={hintId} className="text-sm text-muted">{hint}</p> : null}
      {error ? <p id={errorId} className="text-sm font-semibold text-bad">{error}</p> : null}
    </div>
  );
}
