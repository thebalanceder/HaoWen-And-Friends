/** First letter of a customer's name in a soft circle. Decorative: the name is always written next to it. */
export function Avatar({ name, big = false }: { name: string; big?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-primary ${big ? "size-12 text-lg" : "size-10"}`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
