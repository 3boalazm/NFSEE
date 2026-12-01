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

export const ORDER_STATUS_COLOR: Record<string, BadgeColor> = {
  PENDING: "amber",
  CONFIRMED: "blue",
  IN_PRODUCTION: "violet",
  SHIPPED: "blue",
  DELIVERED: "green",
  CANCELLED: "gray",
};

export const PAYMENT_STATUS_COLOR: Record<string, BadgeColor> = {
  UNPAID: "amber",
  PAID: "green",
  REFUNDED: "gray",
};
