// An image address entered by an admin: a bounded https URL, or empty.

import { z } from "zod";

export const MAX_URL_LENGTH = 2048;

export const httpsUrlSchema = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH)
  .url()
  .startsWith("https://", "must be an https:// URL");
