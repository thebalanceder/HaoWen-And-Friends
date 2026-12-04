"use client";
// ?shop= only picks the opening shop (Demo already has it as a prop); drop it so the URL doesn't name a shop after switching.
import { useEffect } from "react";

export function DropShopQuery() {
  useEffect(() => {
    if (location.search) history.replaceState(history.state, "", location.pathname + location.hash);
  }, []);
  return null;
}
