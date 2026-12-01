"use client";

import { useEffect } from "react";

// Shared by every open dialog, so the page is released only when the last one closes.
let locks = 0;
let restore: (() => void) | null = null;

function lockPage(): void {
  const html = document.documentElement;
  const body = document.body;
  const previous = { html: html.style.overflow, body: body.style.overflow, padding: body.style.paddingRight };
  // Keeps the content behind the dialog from jumping sideways when the page scrollbar disappears.
  const scrollbar = window.innerWidth - html.clientWidth;
  if (scrollbar > 0) body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + scrollbar}px`;
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
  restore = () => {
    html.style.overflow = previous.html;
    body.style.overflow = previous.body;
    body.style.paddingRight = previous.padding;
  };
}

/**
 * Stops the page behind a dialog from scrolling while it is open.
 *
 * Usage:
 *   useScrollLock();        // in a component that is mounted only while its dialog is open
 *   useScrollLock(isOpen);  // in a component that stays mounted and has an `isOpen` flag
 */
export function useScrollLock(active = true): void {
  useEffect(() => {
    if (!active) return;
    if (locks++ === 0) lockPage();
    return () => {
      if (--locks === 0) restore?.();
    };
  }, [active]);
}
