export interface AdminStats {
  totalDesigns: number;
  totalCategories: number;
  totalAppreciations: number;
  totalComments: number;
  totalFeedback: number;
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  coverImageId: string | null;
  createdAt: string;
}

export interface AdminDesignSlide {
  id: string;
  cloudinaryPublicId: string;
  width: number;
  height: number;
  sortOrder: number;
  thumbUrl: string | null;
}

export interface AdminImage {
  id: string;
  cloudinaryPublicId: string;
  width: number;
  height: number;
  title: string;
  description: string;
  categoryId: string;
  tags: string[];
  createdAt: string;
  isFeatured: boolean;
  slideCount: number;
}

export interface AdminBeforeAfter {
  beforePublicId: string | null;
  beforeWidth: number | null;
  beforeHeight: number | null;
  afterImageId: string | null;
  updatedAt: string | null;
}

export interface AdminHeroShowcase {
  slot1Id: string | null;
  slot2Id: string | null;
  slot3Id: string | null;
  updatedAt: string | null;
}

export interface AdminComment {
  id: string;
  imageId: string;
  body: string;
  createdAt: string;
  authorName: string;
  imageTitle: string;
  imagePublicId: string | null;
}

export interface AdminFeedback {
  id: string;
  message: string;
  createdAt: string;
  authorName: string;
}

export interface AdminDashboardData {
  stats: AdminStats;
  categories: AdminCategory[];
  images: AdminImage[];
  beforeAfter: AdminBeforeAfter;
  heroShowcase: AdminHeroShowcase;
  comments: AdminComment[];
  feedback: AdminFeedback[];
  commentsEnabled: boolean;
  cloudinaryConfigured: boolean;
}
