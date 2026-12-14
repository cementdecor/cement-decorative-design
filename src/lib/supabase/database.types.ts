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
          id: number;
          updated_at: string;
        };
        Insert: {
          comments_enabled?: boolean;
          id?: number;
          updated_at?: string;
        };
        Update: {
          comments_enabled?: boolean;
          id?: number;
          updated_at?: string;
        };
        Relationships: [];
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
      get_site_stats: {
        Args: Record<PropertyKey, never>;
        Returns: {
          total_appreciations: number;
          total_categories: number;
          total_designs: number;
        }[];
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
