// Plain (non-"use client") module so server components can read these maps.
export type BadgeColor = "green" | "amber" | "red" | "blue" | "violet" | "gray";

export const CARD_STATUS_COLOR: Record<string, BadgeColor> = {
  ACTIVE: "green",
  PENDING_ACTIVATION: "amber",
  SUSPENDED: "red",
  RETIRED: "gray",
  UNASSIGNED: "gray",
};

export const CONTACT_STATUS_COLOR: Record<string, BadgeColor> = {
  NEW: "blue",
  CONTACTED: "violet",
  QUALIFIED: "green",
  FOLLOW_UP: "amber",
  ARCHIVED: "gray",
};
