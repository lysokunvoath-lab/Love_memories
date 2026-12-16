type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne?: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

type Table<Row, Insert, Update, Relationships extends Relationship[] = []> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      galleries: Table<
        { id: string; title: string },
        { id?: string; title: string },
        { id?: string; title?: string },
        []
      >;
      memories: Table<
        {
          id: string;
          gallery_id: string;
          memory_date: string;
          title: string;
          location: string | null;
          note: string | null;
        },
        {
          id?: string;
          gallery_id: string;
          memory_date: string;
          title: string;
          location?: string | null;
          note?: string | null;
        },
        {
          id?: string;
          gallery_id?: string;
          memory_date?: string;
          title?: string;
          location?: string | null;
          note?: string | null;
        },
        [{
          foreignKeyName: "memories_gallery_id_fkey";
          columns: ["gallery_id"];
          isOneToOne: false;
          referencedRelation: "galleries";
          referencedColumns: ["id"];
        }]
      >;
      media: Table<
        {
          id: string;
          memory_id: string;
          storage_path: string;
          media_type: string;
          original_name: string | null;
          sort_order: number;
        },
        {
          id?: string;
          memory_id: string;
          storage_path: string;
          media_type: string;
          original_name?: string | null;
          sort_order?: number;
        },
        {
          id?: string;
          memory_id?: string;
          storage_path?: string;
          media_type?: string;
          original_name?: string | null;
          sort_order?: number;
        },
        [{
          foreignKeyName: "media_memory_id_fkey";
          columns: ["memory_id"];
          isOneToOne: false;
          referencedRelation: "memories";
          referencedColumns: ["id"];
        }]
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
