// Types mirroring docs/API.md (the FastAPI contract).

export type Role = "ADMIN" | "EDITOR" | "AUTHOR";
export type PostStatus = "DRAFT" | "IN_REVIEW" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";

export const POST_STATUSES: PostStatus[] = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
export const ROLES: Role[] = ["ADMIN", "EDITOR", "AUTHOR"];

export interface AuthorRef {
  id: string;
  display_name: string;
  role: Role;
  bio: string | null;
  avatar_url: string | null;
}

export interface TagRef {
  id: string;
  name: string;
  slug: string;
}

export interface TagOut extends TagRef {
  post_count: number;
}

export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  user: UserOut;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface PostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  cover_image_url: string | null;
  published_at: string;
  updated_at: string;
  featured: boolean;
  reading_time_minutes: number;
  author: AuthorRef;
  tags: TagRef[];
}

export interface PostPublic extends PostSummary {
  content_html: string;
  seo_title: string | null;
  seo_description: string | null;
  status?: PostStatus;
}

export interface StudioPostSummary {
  id: string;
  slug: string;
  title: string;
  status: PostStatus;
  version: number;
  author: AuthorRef;
  tags: TagRef[];
  updated_at: string;
  published_at: string | null;
  scheduled_at: string | null;
  cover_image_url: string | null;
  featured: boolean;
  word_count: number;
}

export interface StudioPost extends StudioPostSummary {
  excerpt: string | null;
  content_html: string;
  seo_title: string | null;
  seo_description: string | null;
  created_at: string;
}

export interface RevisionSummary {
  id: string;
  post_id: string;
  version: number;
  title: string;
  reason: string;
  created_at: string;
  created_by: AuthorRef | null;
}

export interface Revision extends RevisionSummary {
  slug: string;
  excerpt: string | null;
  content_html: string;
}

export interface AuditLogOut {
  id: string;
  actor: AuthorRef | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
}

export interface PresignResponse {
  upload_url: string;
  public_url: string;
  key: string;
  expires_in: number;
  headers: Record<string, string>;
}

export interface PreviewTokenResponse {
  token: string;
  expires_at: string;
  path: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
  request_id?: string;
}
