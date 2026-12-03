// Shared zod schemas for games: the admin create/update form (mirrors the
// `Game` type) and the game id the player routes accept.

import { z } from "zod";
import type { Game } from "@/types";
import { httpsUrlSchema } from "./https-url-schema";

/** A game id sent by a player route: the admin form's slug rule, bounded. */
export const gameIdSchema = z
  .string({ error: "gameId is required" })
  .trim()
  .min(1, "gameId is required")
  .max(64, "This game isn't available.")
  .regex(/^[a-z0-9-]+$/, "This game isn't available.");

export const gameSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, "id is required")
    .max(64)
    .regex(/^[a-z0-9-]+$/, "id must be a lowercase slug (letters, numbers, dashes)"),
  title: z.string().trim().min(1, "title is required").max(120),
  tagline: z.string().trim().max(160).default(""),
  description: z.string().trim().max(4000).default(""),
  shortDescription: z.string().trim().max(160, "Keep it under 160 characters").default(""),
  category: z.enum(["Action", "Puzzle", "Sports", "Arcade", "Adventure", "Party"]),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  players: z.enum(["single", "multi", "both"]),
  minPlayers: z.number().int().min(1).max(100).default(1),
  maxPlayers: z.number().int().min(1).max(100).default(1),
  cover: z.string().trim().max(200).default(""),
  coverImage: httpsUrlSchema.optional().or(z.literal("")),
  thumbnail: httpsUrlSchema.optional().or(z.literal("")),
  accent: z.string().trim().max(64).default(""),
  rating: z.number().min(0).max(5).default(0),
  releaseYear: z.number().int().min(1970).max(2100).default(new Date().getFullYear()),
  durationMinutes: z.number().int().min(0).max(600).default(0),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  ageGroup: z.enum(["3-5", "6-8", "9-12", "13+"]).default("6-8"),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  featured: z.boolean().default(false),
});

/** Normalize a validated payload into a `Game` (empty optional strings → undefined). */
export function toGameInput(data: z.infer<typeof gameSchema>): Game {
  return {
    ...data,
    coverImage: data.coverImage ? data.coverImage : undefined,
    thumbnail: data.thumbnail ? data.thumbnail : undefined,
    categoryId: data.categoryId ? data.categoryId : undefined,
  };
}
