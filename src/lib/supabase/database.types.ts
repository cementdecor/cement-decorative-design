export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      before_after: {
        Row: {
          after_image_id: string | null;
          before_height: number | null;
          before_public_id: string | null;
          before_width: number | null;
          id: number;
          updated_at: string;
        };
        Insert: {
          after_image_id?: string | null;
          before_height?: number | null;
          before_public_id?: string | null;
          before_width?: number | null;
          id?: number;
          updated_at?: string;
        };
        Update: {
          after_image_id?: string | null;
          before_height?: number | null;
          before_public_id?: string | null;
          before_width?: number | null;
          id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "before_after_after_image_id_fkey";
            columns: ["after_image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          cover_image_id: string | null;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          sort_order: number;
        };
        Insert: {
          cover_image_id?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          sort_order?: number;
        };
        Update: {
          cover_image_id?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "categories_cover_image_id_fkey";
            columns: ["cover_image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          image_id: string;
          user_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          image_id: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          image_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_image_id_fkey";
            columns: ["image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      design_images: {
        Row: {
          cloudinary_public_id: string;
          created_at: string;
          height: number;
          id: string;
          image_id: string;
          sort_order: number;
          width: number;
        };
        Insert: {
          cloudinary_public_id: string;
          created_at?: string;
          height: number;
          id?: string;
          image_id: string;
          sort_order: number;
          width: number;
        };
        Update: {
          cloudinary_public_id?: string;
          created_at?: string;
          height?: number;
          id?: string;
          image_id?: string;
          sort_order?: number;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "design_images_image_id_fkey";
            columns: ["image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
        ];
      };
      favorites: {
        Row: {
          created_at: string;
          image_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          image_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          image_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_image_id_fkey";
            columns: ["image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      feedback: {
        Row: {
          created_at: string;
          id: string;
          message: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          message: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feedback_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      images: {
        Row: {
          category_id: string;
          cloudinary_public_id: string;
          created_at: string;
          description: string;
          height: number;
          id: string;
          is_featured: boolean;
          tags: string[];
          title: string;
          width: number;
        };
        Insert: {
          category_id: string;
          cloudinary_public_id: string;
          created_at?: string;
          description?: string;
          height: number;
          id?: string;
          is_featured?: boolean;
          tags?: string[];
          title?: string;
          width: number;
        };
        Update: {
          category_id?: string;
          cloudinary_public_id?: string;
          created_at?: string;
          description?: string;
          height?: number;
          id?: string;
          is_featured?: boolean;
          tags?: string[];
          title?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "images_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      inquiries: {
        Row: {
          created_at: string;
          image_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          image_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          image_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inquiries_image_id_fkey";
            columns: ["image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inquiries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          role: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string;
          id: string;
          role?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          role?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      site_settings: {
        Row: {
          comments_enabled: boolean;
          hero_image_1_id: string | null;
          hero_image_2_id: string | null;
          hero_image_3_id: string | null;
          id: number;
          updated_at: string;
        };
        Insert: {
          comments_enabled?: boolean;
          hero_image_1_id?: string | null;
          hero_image_2_id?: string | null;
          hero_image_3_id?: string | null;
          id?: number;
          updated_at?: string;
        };
        Update: {
          comments_enabled?: boolean;
          hero_image_1_id?: string | null;
          hero_image_2_id?: string | null;
          hero_image_3_id?: string | null;
          id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_settings_hero_image_1_id_fkey";
            columns: ["hero_image_1_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_settings_hero_image_2_id_fkey";
            columns: ["hero_image_2_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_settings_hero_image_3_id_fkey";
            columns: ["hero_image_3_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      public_comments: {
        Row: {
          body: string | null;
          created_at: string | null;
          display_name: string | null;
          id: string | null;
          image_id: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      add_design_slides: {
        Args: {
          p_image_id: string;
          p_slides: Json;
        };
        Returns: {
          cloudinary_public_id: string;
          created_at: string;
          height: number;
          id: string;
          image_id: string;
          sort_order: number;
          width: number;
        }[];
      };
      create_design_with_slides: {
        Args: {
          p_category_id: string;
          p_description: string;
          p_is_featured: boolean;
          p_slides: Json;
          p_tags: string[];
          p_title: string;
        };
        Returns: string;
      };
      delete_design_slide: {
        Args: {
          p_slide_id: string;
        };
        Returns: {
          deleted_public_id: string;
          new_primary_height: number;
          new_primary_public_id: string;
          new_primary_width: number;
        }[];
      };
      get_guest_home_feed: {
        Args: {
          p_exclude?: string[];
          p_limit?: number;
        };
        Returns: {
          category_id: string;
          category_name: string;
          category_slug: string;
          cloudinary_public_id: string;
          created_at: string;
          description: string;
          height: number;
          id: string;
          is_featured: boolean;
          slide_count: number;
          tags: string[];
          title: string;
          width: number;
        }[];
      };
      get_similar_designs: {
        Args: {
          p_exclude?: string[];
          p_image_id: string;
          p_limit?: number;
        };
        Returns: {
          category_id: string;
          category_name: string;
          category_slug: string;
          cloudinary_public_id: string;
          created_at: string;
          description: string;
          height: number;
          id: string;
          is_featured: boolean;
          slide_count: number;
          tags: string[];
          title: string;
          width: number;
        }[];
      };
      get_personalized_home_feed: {
        Args: {
          p_exclude?: string[];
          p_limit?: number;
        };
        Returns: {
          category_id: string;
          category_name: string;
          category_slug: string;
          cloudinary_public_id: string;
          created_at: string;
          description: string;
          height: number;
          id: string;
          is_featured: boolean;
          is_personalized: boolean;
          slide_count: number;
          tags: string[];
          title: string;
          width: number;
        }[];
      };
      get_popular_image_ids: {
        Args: {
          p_limit?: number;
        };
        Returns: {
          image_id: string;
          score: number;
        }[];
      };
      get_site_stats: {
        Args: Record<PropertyKey, never>;
        Returns: {
          total_appreciations: number;
          total_categories: number;
          total_designs: number;
        }[];
      };
      reorder_design_slides: {
        Args: {
          p_image_id: string;
          p_ordered_slide_ids: string[];
        };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
