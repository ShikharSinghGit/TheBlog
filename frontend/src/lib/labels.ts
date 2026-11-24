import type { PostStatus, Role } from "@/lib/types";

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Admin",
  EDITOR: "Editor",
  AUTHOR: "Contributor",
};

export const STATUS_LABEL: Record<PostStatus, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In Review",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  ARCHIVED: "Archived",
};
