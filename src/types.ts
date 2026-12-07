export type UserRole = 'user' | 'secondary_admin' | 'superadmin';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: number;
  created_at: string;
  books_read_count?: number;
  favorites_count?: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  display_order: number;
  visits_count: number;
  publication_count?: number;
}

export interface PublicationSummary {
  id: string;
  slug: string;
  title: string;
  author: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  publication_year: number | null;
  short_description: string;
  full_summary?: string | null;
  cover_url: string | null;
  has_pdf: number | boolean;
  pdf_original_name?: string | null;
  pdf_size_bytes?: number | null;
  access_level: 'free' | 'authenticated';
  status: 'draft' | 'published';
  is_featured: number | boolean;
  is_recommended: number | boolean;
  views_count: number;
  reads_count: number;
  published_at: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ReadingHistoryItem {
  id: string;
  slug: string;
  title: string;
  author: string;
  cover_url: string | null;
  category_name: string;
  category_slug: string;
  last_page: number;
  last_read_at: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  publishedAt: string;
}

export interface PlatformSettings {
  library_name?: string;
  library_subtitle?: string;
  hero_headline?: string;
  hero_subheadline?: string;
  institutional_text?: string;
  default_access_level?: string;
  contact_email?: string;
}
