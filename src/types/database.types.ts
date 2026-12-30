export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      article_cities: {
        Row: {
          article_id: string
          city_id: number
          matched_at: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          city_id: number
          matched_at?: string
        }
        Update: {
          article_id?: string
          city_id?: number
          matched_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_cities_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_cities_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      article_keywords: {
        Row: {
          article_id: string
          keyword_id: string
          matched_at: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          keyword_id: string
          matched_at?: string
        }
        Update: {
          article_id?: string
          keyword_id?: string
          matched_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_keywords_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_keywords_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
        ]
      }
      articles: {
        Row: {
          category: string | null
          fetched_at: string
          id: string
          image_url: string | null
          published_at: string | null
          search: unknown
          search_prefix: unknown
          source_id: string
          summary: string | null
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          fetched_at?: string
          id?: string
          image_url?: string | null
          published_at?: string | null
          search?: never
          search_prefix?: never
          source_id: string
          summary?: string | null
          title: string
          url: string
        }
        Update: {
          category?: string | null
          fetched_at?: string
          id?: string
          image_url?: string | null
          published_at?: string | null
          search?: never
          search_prefix?: never
          source_id?: string
          summary?: string | null
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          id: number
          is_ambiguous: boolean
          latitude: number
          longitude: number
          name: string
          name_from: string
        }
        ComputedFields: never
        Insert: {
          id: number
          is_ambiguous?: boolean
          latitude: number
          longitude: number
          name: string
          name_from: string
        }
        Update: {
          id?: number
          is_ambiguous?: boolean
          latitude?: number
          longitude?: number
          name?: string
          name_from?: string
        }
        Relationships: []
      }
      city_digests: {
        Row: {
          city_id: number
          created_at: string
          digest_date: string
          id: string
          items: NonNullable<Json>
          model: string | null
        }
        ComputedFields: never
        Insert: {
          city_id: number
          created_at?: string
          digest_date: string
          id?: string
          items?: NonNullable<Json>
          model?: string | null
        }
        Update: {
          city_id?: number
          created_at?: string
          digest_date?: string
          id?: string
          items?: NonNullable<Json>
          model?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "city_digests_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      city_feeds: {
        Row: {
          city_id: number
          etag: string | null
          fail_count: number
          feed_url: string
          id: number
          is_active: boolean
          is_local: boolean
          last_attempt_at: string | null
          last_error: string | null
          last_modified: string | null
          last_success_at: string | null
          source_id: string
        }
        ComputedFields: never
        Insert: {
          city_id: number
          etag?: string | null
          fail_count?: number
          feed_url: string
          id?: never
          is_active?: boolean
          is_local?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          source_id: string
        }
        Update: {
          city_id?: number
          etag?: string | null
          fail_count?: number
          feed_url?: string
          id?: never
          is_active?: boolean
          is_local?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "city_feeds_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_feeds_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      city_weather: {
        Row: {
          city_id: number
          is_day: boolean
          observed_at: string
          temp_max: number
          temp_min: number
          temperature: number
          updated_at: string
          weather_code: number
        }
        ComputedFields: never
        Insert: {
          city_id: number
          is_day: boolean
          observed_at: string
          temp_max: number
          temp_min: number
          temperature: number
          updated_at?: string
          weather_code: number
        }
        Update: {
          city_id?: number
          is_day?: boolean
          observed_at?: string
          temp_max?: number
          temp_min?: number
          temperature?: number
          updated_at?: string
          weather_code?: number
        }
        Relationships: [
          {
            foreignKeyName: "city_weather_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: true
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          created_at: string
          id: string
          last_seen_at: string
          platform: string
          push_token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform: string
          push_token: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          push_token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      headlines: {
        Row: {
          article_id: string
          article_ids: string[]
          channel_count: number
          computed_at: string
          rank: number
        }
        ComputedFields: never
        Insert: {
          article_id: string
          article_ids: string[]
          channel_count: number
          computed_at?: string
          rank: number
        }
        Update: {
          article_id?: string
          article_ids?: string[]
          channel_count?: number
          computed_at?: string
          rank?: number
        }
        Relationships: [
          {
            foreignKeyName: "headlines_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: true
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      home_feed: {
        Row: {
          added_at: string
          article_id: string
          article_ids: string[]
          list: string
          position: number
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          article_id: string
          article_ids?: string[]
          list: string
          position?: never
        }
        Update: {
          added_at?: string
          article_id?: string
          article_ids?: string[]
          list?: string
          position?: never
        }
        Relationships: [
          {
            foreignKeyName: "home_feed_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      keywords: {
        Row: {
          created_at: string
          display_term: string
          id: string
          term: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_term: string
          id?: string
          term: string
        }
        Update: {
          created_at?: string
          display_term?: string
          id?: string
          term?: string
        }
        Relationships: []
      }
      market_rates: {
        Row: {
          buying: number | null
          change_pct: number | null
          code: string
          name: string
          selling: number | null
          source: string
          source_updated_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buying?: number | null
          change_pct?: number | null
          code: string
          name: string
          selling?: number | null
          source: string
          source_updated_at?: string | null
          updated_at?: string
        }
        Update: {
          buying?: number | null
          change_pct?: number | null
          code?: string
          name?: string
          selling?: number | null
          source?: string
          source_updated_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notification_articles: {
        Row: {
          article_id: string
          notification_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          notification_id: string
          user_id: string
        }
        Update: {
          article_id?: string
          notification_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_articles_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_articles_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_articles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_topics: {
        Row: {
          last_at: string | null
          since: string
          started_at: string
          topic_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_at?: string | null
          since: string
          started_at: string
          topic_key: string
          user_id: string
        }
        Update: {
          last_at?: string | null
          since?: string
          started_at?: string
          topic_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_topics_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          article_count: number
          attempts: number
          body: string
          claimed_at: string | null
          covers_until: string
          created_at: string
          error: string | null
          hidden_at: string | null
          id: string
          payload: NonNullable<Json>
          push_id: string | null
          read_at: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          title: string
          topic_key: string
          topic_name: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_count?: number
          attempts?: number
          body: string
          claimed_at?: string | null
          covers_until?: string
          created_at?: string
          error?: string | null
          hidden_at?: string | null
          id?: string
          payload?: NonNullable<Json>
          push_id?: string | null
          read_at?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          title: string
          topic_key: string
          topic_name: string
          type: string
          user_id: string
        }
        Update: {
          article_count?: number
          attempts?: number
          body?: string
          claimed_at?: string | null
          covers_until?: string
          created_at?: string
          error?: string | null
          hidden_at?: string | null
          id?: string
          payload?: NonNullable<Json>
          push_id?: string | null
          read_at?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          title?: string
          topic_key?: string
          topic_name?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          city_id: number | null
          city_mode: string
          created_at: string
          display_name: string | null
          id: string
          onboarding_completed: boolean
          quiet_end: string
          quiet_hours_enabled: boolean
          quiet_start: string
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_id?: number | null
          city_mode?: string
          created_at?: string
          display_name?: string | null
          id: string
          onboarding_completed?: boolean
          quiet_end?: string
          quiet_hours_enabled?: boolean
          quiet_start?: string
          theme?: string
          updated_at?: string
        }
        Update: {
          city_id?: number | null
          city_mode?: string
          created_at?: string
          display_name?: string | null
          id?: string
          onboarding_completed?: boolean
          quiet_end?: string
          quiet_hours_enabled?: boolean
          quiet_start?: string
          theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tickets: {
        Row: {
          created_at: string
          device_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tickets_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      read_articles: {
        Row: {
          article_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          article_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "read_articles_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "read_articles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_articles: {
        Row: {
          article_id: string | null
          id: string
          image_url: string | null
          saved_at: string
          source_name: string | null
          title: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id?: string | null
          id?: string
          image_url?: string | null
          saved_at?: string
          source_name?: string | null
          title: string
          url: string
          user_id: string
        }
        Update: {
          article_id?: string | null
          id?: string
          image_url?: string | null
          saved_at?: string
          source_name?: string | null
          title?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_articles_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_articles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      source_add_attempts: {
        Row: {
          created_at: string
          id: number
          result: string | null
          site_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          result?: string | null
          site_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          result?: string | null
          site_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_add_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          display_order: number | null
          etag: string | null
          fail_count: number
          feed_type: string
          feed_url: string | null
          icon_url: string | null
          id: string
          in_home: boolean
          is_city_source: boolean
          is_featured: boolean
          is_listed: boolean
          last_error: string | null
          last_fetched_at: string | null
          last_modified: string | null
          last_success_at: string | null
          name: string
          next_fetch_at: string
          resumed_at: string | null
          site_key: string
          site_url: string
          status: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number | null
          etag?: string | null
          fail_count?: number
          feed_type?: string
          feed_url?: string | null
          icon_url?: string | null
          id?: string
          in_home?: boolean
          is_city_source?: boolean
          is_featured?: boolean
          is_listed?: boolean
          last_error?: string | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          name: string
          next_fetch_at?: string
          resumed_at?: string | null
          site_key: string
          site_url: string
          status?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number | null
          etag?: string | null
          fail_count?: number
          feed_type?: string
          feed_url?: string | null
          icon_url?: string | null
          id?: string
          in_home?: boolean
          is_city_source?: boolean
          is_featured?: boolean
          is_listed?: boolean
          last_error?: string | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          name?: string
          next_fetch_at?: string
          resumed_at?: string | null
          site_key?: string
          site_url?: string
          status?: string
        }
        Relationships: []
      }
      trending_topics: {
        Row: {
          article_count: number
          computed_at: string
          id: string
          score: number
          term: string
        }
        ComputedFields: never
        Insert: {
          article_count: number
          computed_at?: string
          id?: string
          score: number
          term: string
        }
        Update: {
          article_count?: number
          computed_at?: string
          id?: string
          score?: number
          term?: string
        }
        Relationships: []
      }
      user_keywords: {
        Row: {
          created_at: string
          keyword_id: string
          notify: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          keyword_id: string
          notify?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          keyword_id?: string
          notify?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_keywords_keyword_id_fkey"
            columns: ["keyword_id"]
            isOneToOne: false
            referencedRelation: "keywords"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_keywords_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_sources: {
        Row: {
          created_at: string
          notify: boolean
          source_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          notify?: boolean
          source_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          notify?: boolean
          source_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_sources_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_notification_topics: {
        Args: Record<PropertyKey, never>
        Returns: {
          city_id: number
          followed_at: string
          keyword_id: string
          many_title: string
          name: string
          source_id: string
          topic_key: string
          type: string
          user_id: string
        }[]
      }
      append_home_feed: { Args: { p_items: Json }; Returns: number }
      build_notifications: {
        Args: { p_gap: string; p_schedule: Json }
        Returns: Json
      }
      cities_needing_digest: {
        Args: { p_date: string }
        Returns: {
          id: number
          name: string
        }[]
      }
      claim_city_feeds: {
        Args: { p_limit: number }
        Returns: {
          city_id: number
          etag: string
          fail_count: number
          feed_url: string
          id: number
          is_local: boolean
          last_modified: string
          source_id: string
        }[]
      }
      claim_notifications: {
        Args: { p_schedule: Json; p_users: number }
        Returns: Json
      }
      claim_source_for_fetch: {
        Args: { p_source_id: string }
        Returns: {
          category: string
          etag: string
          feed_type: string
          feed_url: string
          id: string
          is_featured: boolean
          last_modified: string
          name: string
          status: string
        }[]
      }
      claim_sources_for_fetch: {
        Args: { p_limit: number }
        Returns: {
          category: string
          etag: string
          feed_type: string
          feed_url: string
          id: string
          is_featured: boolean
          last_modified: string
          name: string
          status: string
        }[]
      }
      clear_notifications: { Args: { p_until: string }; Returns: undefined }
      cleanup_old_data: { Args: Record<PropertyKey, never>; Returns: undefined }
      consume_add_attempt: {
        Args: { p_site_key: string; p_user_id: string }
        Returns: {
          allowed: boolean
          attempt_id: number
          reason: string
        }[]
      }
      follow_keyword: {
        Args: { p_notify: boolean; p_term: string }
        Returns: {
          already_following: boolean
          display_term: string
          keyword_id: string
          matched_count: number
          notify: boolean
        }[]
      }
      follow_source: {
        Args: { p_notify?: boolean; p_source_id: string }
        Returns: {
          already_following: boolean
          notify: boolean
          source_id: string
        }[]
      }
      get_city_digest: { Args: Record<PropertyKey, never>; Returns: Json }
      get_city_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_limit?: number
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_featured_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_limit?: number
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_following_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_filter?: string
          p_limit?: number
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_home_feed: {
        Args: { p_before?: number; p_category?: string; p_limit?: number }
        Returns: {
          added_at: string
          category: string
          feed_type: string
          id: string
          image_url: string
          in_headlines: boolean
          is_read: boolean
          matched_keywords: string[]
          position: number
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_home_feed_input: {
        Args: { p_events: string; p_pool: string }
        Returns: Json
      }
      get_home_header: { Args: Record<PropertyKey, never>; Returns: Json }
      get_keyword_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_keyword_id: string
          p_limit?: number
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_keyword_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          article_count: number
          articles: Json
          keyword_id: string
          term: string
        }[]
      }
      get_my_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          followed_at: string
          has_problem: boolean
          is_featured: boolean
          name: string
          notify: boolean
          site_url: string
          source_id: string
        }[]
      }
      get_notification_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_limit?: number
          p_notification_id: string
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_notifications: {
        Args: {
          p_before_at?: string
          p_before_id?: string
          p_id?: string
          p_limit?: number
        }
        Returns: {
          article_count: number
          article_id: string
          article_url: string
          at: string
          body: string
          id: string
          is_read: boolean
          title: string
          topic_name: string
          type: string
        }[]
      }
      get_source_feed: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_limit?: number
          p_source_id: string
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      get_unread_notification_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mark_notifications_read: { Args: { p_id?: string }; Returns: undefined }
      match_articles_to_keywords: { Args: { p_since: string }; Returns: number }
      notification_users: { Args: Record<PropertyKey, never>; Returns: Json }
      record_add_attempt_result: {
        Args: { p_attempt_id: number; p_result: string }
        Returns: undefined
      }
      record_push_round: {
        Args: { p_dead: string[]; p_items: Json; p_tickets: Json }
        Returns: undefined
      }
      record_source_result: {
        Args: {
          p_error?: string
          p_etag?: string
          p_last_modified?: string
          p_ok: boolean
          p_source_id: string
        }
        Returns: undefined
      }
      register_device: {
        Args: { p_platform: string; p_push_token: string }
        Returns: undefined
      }
      register_discovered_source: {
        Args: {
          p_created_by?: string
          p_feed_url: string
          p_name: string
          p_site_key: string
          p_site_url: string
        }
        Returns: {
          created: boolean
          source_id: string
          status: string
        }[]
      }
      release_urls_for_featured: {
        Args: { p_source_id: string; p_urls: string[] }
        Returns: number
      }
      replace_headlines: { Args: { p_items: Json }; Returns: number }
      search_articles: {
        Args: {
          p_before_id?: string
          p_before_sort_at?: string
          p_limit?: number
          p_query: string
        }
        Returns: {
          feed_type: string
          id: string
          image_url: string
          is_read: boolean
          matched_keywords: string[]
          sort_at: string
          source_name: string
          summary: string
          title: string
          url: string
        }[]
      }
      tr_normalize: { Args: { input: string }; Returns: string }
      unregister_device: { Args: { p_push_token: string }; Returns: undefined }
      unregister_other_devices: {
        Args: { p_keep_token?: string }
        Returns: undefined
      }
      verify_ingest_secret: { Args: { p_secret: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
