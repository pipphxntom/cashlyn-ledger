import { createServerFn } from "@tanstack/react-start";

/** The old server upload. Closed. The file is not accepted here. */
export const PAYWALL = false;

export const previewBook = createServerFn({ method: "POST" })
  .validator(() => {
    throw new Error("This upload path is closed.");
  })
  .handler(async () => {
    throw new Error("This upload path is closed.");
  });
