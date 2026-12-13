export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DbMemberRole = 'owner' | 'manager' | 'waiter' | 'kitchen_staff';
export type DbMemberStatus = 'active' | 'invited' | 'inactive';
export type DbSubscriptionStatus =
  | 'trialing'
  | 'pending_payment'
  | 'active'
  | 'past_due'
  | 'grace_period'
  | 'cancelled'
  | 'expired'
  | 'suspended';
export type DbBillingCycle = 'monthly' | 'annual';
export type DbOrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';
export type DbServiceRequestType =
  | 'call_waiter'
  | 'request_bill'
  | 'water'
  | 'assistance'
  | 'other';
export type DbServiceRequestStatus = 'pending' | 'accepted' | 'in_progress' | 'completed';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          avatar_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      platform_admins: {
        Row: {
          user_id: string;
          granted_by: string | null;
          notes: string | null;
          owner_email: string;
          is_founder_owner: boolean;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          granted_by?: string | null;
          notes?: string | null;
          owner_email?: string;
          is_founder_owner?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          notes?: string | null;
        };
        Relationships: [];
      };
      platform_settings: {
        Row: {
          id: number;
          platform_name: string;
          support_email: string;
          default_trial_days: number;
          maintenance_mode: boolean;
          allow_new_signups: boolean;
          enforce_verified_reviews: boolean;
          require_active_subscription_for_qr: boolean;
          billing_gst_percentage: number;
          default_grace_period_days: number;
          payment_mode: 'test' | 'live';
          updated_at: string;
        };
        Insert: {
          id?: number;
          platform_name?: string;
          support_email?: string;
          default_trial_days?: number;
          maintenance_mode?: boolean;
          allow_new_signups?: boolean;
          enforce_verified_reviews?: boolean;
          require_active_subscription_for_qr?: boolean;
          billing_gst_percentage?: number;
          default_grace_period_days?: number;
          payment_mode?: 'test' | 'live';
          updated_at?: string;
        };
        Update: {
          platform_name?: string;
          support_email?: string;
          default_trial_days?: number;
          maintenance_mode?: boolean;
          allow_new_signups?: boolean;
          enforce_verified_reviews?: boolean;
          require_active_subscription_for_qr?: boolean;
          billing_gst_percentage?: number;
          default_grace_period_days?: number;
          payment_mode?: 'test' | 'live';
          updated_at?: string;
        };
        Relationships: [];
      };
      platform_announcements: {
        Row: {
          id: string;
          title: string;
          message: string;
          severity: 'info' | 'warning' | 'critical' | 'maintenance';
          target_audience: 'all_restaurants' | 'owners_only' | 'trial_restaurants';
          is_active: boolean;
          starts_at: string;
          ends_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          message: string;
          severity?: 'info' | 'warning' | 'critical' | 'maintenance';
          target_audience?: 'all_restaurants' | 'owners_only' | 'trial_restaurants';
          is_active?: boolean;
          starts_at?: string;
          ends_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title?: string;
          message?: string;
          severity?: 'info' | 'warning' | 'critical' | 'maintenance';
          target_audience?: 'all_restaurants' | 'owners_only' | 'trial_restaurants';
          is_active?: boolean;
          starts_at?: string;
          ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      restaurants: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string;
          tagline: string;
          logo_url: string | null;
          cover_image_url: string | null;
          email: string;
          phone: string;
          address: string;
          city: string;
          state: string;
          country: string;
          timezone: string;
          currency: 'INR' | 'USD' | 'EUR' | 'GBP';
          cuisine: string;
          gstin: string;
          gst_rate: number;
          service_charge_rate: number;
          avg_prep_target_mins: number;
          opening_hours: string;
          auto_accept_orders: boolean;
          allow_table_service_calls: boolean;
          onboarding_completed: boolean;
          platform_suspended: boolean;
          owner_id: string;
          status: 'open' | 'paused' | 'closed';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string;
          tagline?: string;
          logo_url?: string | null;
          cover_image_url?: string | null;
          email?: string;
          phone?: string;
          address?: string;
          city?: string;
          state?: string;
          country?: string;
          timezone?: string;
          currency?: 'INR' | 'USD' | 'EUR' | 'GBP';
          cuisine?: string;
          gstin?: string;
          gst_rate?: number;
          service_charge_rate?: number;
          avg_prep_target_mins?: number;
          opening_hours?: string;
          auto_accept_orders?: boolean;
          allow_table_service_calls?: boolean;
          onboarding_completed?: boolean;
          platform_suspended?: boolean;
          owner_id: string;
          status?: 'open' | 'paused' | 'closed';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          description?: string;
          tagline?: string;
          logo_url?: string | null;
          cover_image_url?: string | null;
          email?: string;
          phone?: string;
          address?: string;
          city?: string;
          state?: string;
          country?: string;
          timezone?: string;
          currency?: 'INR' | 'USD' | 'EUR' | 'GBP';
          cuisine?: string;
          gstin?: string;
          gst_rate?: number;
          service_charge_rate?: number;
          avg_prep_target_mins?: number;
          opening_hours?: string;
          auto_accept_orders?: boolean;
          allow_table_service_calls?: boolean;
          onboarding_completed?: boolean;
          platform_suspended?: boolean;
          status?: 'open' | 'paused' | 'closed';
          updated_at?: string;
        };
        Relationships: [];
      };
      restaurant_members: {
        Row: {
          id: string;
          restaurant_id: string;
          user_id: string;
          role: DbMemberRole;
          status: DbMemberStatus;
          display_name: string;
          email: string;
          phone: string;
          employee_code: string;
          zone: string;
          shift: string;
          attendance_pct: number;
          performance_score: number;
          completed_tasks_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          user_id: string;
          role: DbMemberRole;
          status?: DbMemberStatus;
          display_name?: string;
          email?: string;
          phone?: string;
          employee_code?: string;
          zone?: string;
          shift?: string;
          attendance_pct?: number;
          performance_score?: number;
          completed_tasks_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          role?: DbMemberRole;
          status?: DbMemberStatus;
          display_name?: string;
          email?: string;
          phone?: string;
          zone?: string;
          shift?: string;
          attendance_pct?: number;
          performance_score?: number;
          completed_tasks_count?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string;
          monthly_price: number;
          yearly_price: number;
          features: Json;
          limits: Json;
          trial_days: number;
          trial_enabled: boolean;
          grace_period_days: number;
          display_order: number;
          is_public: boolean;
          is_custom_pricing: boolean;
          highlighted: boolean;
          is_active: boolean;
          archived_at: string | null;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string;
          monthly_price: number;
          yearly_price: number;
          features?: Json;
          limits?: Json;
          trial_days?: number;
          trial_enabled?: boolean;
          grace_period_days?: number;
          display_order?: number;
          is_public?: boolean;
          is_custom_pricing?: boolean;
          highlighted?: boolean;
          is_active?: boolean;
          archived_at?: string | null;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          description?: string;
          monthly_price?: number;
          yearly_price?: number;
          features?: Json;
          limits?: Json;
          trial_days?: number;
          trial_enabled?: boolean;
          grace_period_days?: number;
          display_order?: number;
          is_public?: boolean;
          is_custom_pricing?: boolean;
          highlighted?: boolean;
          is_active?: boolean;
          archived_at?: string | null;
          metadata?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          restaurant_id: string;
          plan_id: string;
          status: DbSubscriptionStatus;
          billing_cycle: DbBillingCycle;
          trial_start: string | null;
          trial_end: string | null;
          grace_period_ends_at: string | null;
          grace_days_override: number | null;
          scheduled_plan_id: string | null;
          scheduled_billing_cycle: DbBillingCycle | null;
          scheduled_change_at: string | null;
          suspended_at: string | null;
          suspension_reason: string;
          current_period_start: string;
          current_period_end: string;
          cancelled_at: string | null;
          cancel_at_period_end: boolean;
          auto_renew: boolean;
          payment_note: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          plan_id: string;
          status?: DbSubscriptionStatus;
          billing_cycle?: DbBillingCycle;
          trial_start?: string | null;
          trial_end?: string | null;
          grace_period_ends_at?: string | null;
          grace_days_override?: number | null;
          scheduled_plan_id?: string | null;
          scheduled_billing_cycle?: DbBillingCycle | null;
          scheduled_change_at?: string | null;
          suspended_at?: string | null;
          suspension_reason?: string;
          current_period_start?: string;
          current_period_end?: string;
          cancelled_at?: string | null;
          cancel_at_period_end?: boolean;
          auto_renew?: boolean;
          payment_note?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plan_id?: string;
          status?: DbSubscriptionStatus;
          billing_cycle?: DbBillingCycle;
          trial_start?: string | null;
          trial_end?: string | null;
          grace_period_ends_at?: string | null;
          grace_days_override?: number | null;
          scheduled_plan_id?: string | null;
          scheduled_billing_cycle?: DbBillingCycle | null;
          scheduled_change_at?: string | null;
          suspended_at?: string | null;
          suspension_reason?: string;
          current_period_start?: string;
          current_period_end?: string;
          cancelled_at?: string | null;
          cancel_at_period_end?: boolean;
          auto_renew?: boolean;
          payment_note?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      menu_categories: {
        Row: {
          id: string;
          restaurant_id: string;
          name: string;
          description: string;
          display_order: number;
          is_active: boolean;
          badge: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          name: string;
          description?: string;
          display_order?: number;
          is_active?: boolean;
          badge?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          description?: string;
          display_order?: number;
          is_active?: boolean;
          badge?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      menu_items: {
        Row: {
          id: string;
          restaurant_id: string;
          category_id: string;
          name: string;
          description: string;
          price: number;
          image_url: string;
          is_available: boolean;
          is_vegetarian: boolean;
          is_vegan: boolean;
          dietary_type: 'veg' | 'non-veg' | 'egg';
          is_spicy: boolean;
          spice_level: 'none' | 'mild' | 'medium' | 'hot' | 'extra-hot';
          is_bestseller: boolean;
          is_featured: boolean;
          preparation_time: number;
          display_order: number;
          customizations: Json;
          availability_schedule: Json | null;
          tags: Json;
          ingredients: Json;
          allergens: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          category_id: string;
          name: string;
          description?: string;
          price: number;
          image_url?: string;
          is_available?: boolean;
          is_vegetarian?: boolean;
          is_vegan?: boolean;
          dietary_type?: 'veg' | 'non-veg' | 'egg';
          is_spicy?: boolean;
          spice_level?: 'none' | 'mild' | 'medium' | 'hot' | 'extra-hot';
          is_bestseller?: boolean;
          is_featured?: boolean;
          preparation_time?: number;
          display_order?: number;
          customizations?: Json;
          availability_schedule?: Json | null;
          tags?: Json;
          ingredients?: Json;
          allergens?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          name?: string;
          description?: string;
          price?: number;
          image_url?: string;
          is_available?: boolean;
          is_vegetarian?: boolean;
          is_vegan?: boolean;
          dietary_type?: 'veg' | 'non-veg' | 'egg';
          is_spicy?: boolean;
          spice_level?: 'none' | 'mild' | 'medium' | 'hot' | 'extra-hot';
          is_bestseller?: boolean;
          is_featured?: boolean;
          preparation_time?: number;
          display_order?: number;
          customizations?: Json;
          availability_schedule?: Json | null;
          tags?: Json;
          ingredients?: Json;
          allergens?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      dining_tables: {
        Row: {
          id: string;
          restaurant_id: string;
          table_number: string;
          table_name: string;
          zone: 'Main Dining' | 'Outdoor' | 'Private Dining' | 'Bar';
          capacity: number;
          status: string;
          assigned_waiter_id: string | null;
          qr_token: string;
          qr_token_version: number;
          qr_active: boolean;
          qr_rotated_at: string;
          is_active: boolean;
          guest_count: number;
          current_amount: number;
          customer_request: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          table_number: string;
          table_name?: string;
          zone?: 'Main Dining' | 'Outdoor' | 'Private Dining' | 'Bar';
          capacity?: number;
          status?: string;
          assigned_waiter_id?: string | null;
          qr_token?: string;
          qr_token_version?: number;
          qr_active?: boolean;
          qr_rotated_at?: string;
          is_active?: boolean;
          guest_count?: number;
          current_amount?: number;
          customer_request?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          table_number?: string;
          table_name?: string;
          zone?: 'Main Dining' | 'Outdoor' | 'Private Dining' | 'Bar';
          capacity?: number;
          status?: string;
          assigned_waiter_id?: string | null;
          qr_active?: boolean;
          is_active?: boolean;
          guest_count?: number;
          current_amount?: number;
          customer_request?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          restaurant_id: string;
          table_id: string | null;
          table_number: string;
          order_number: string;
          order_type: 'Dine-In' | 'QR Order' | 'Takeaway';
          customer_name: string;
          customer_phone: string;
          status: DbOrderStatus;
          subtotal: number;
          tax_amount: number;
          service_charge_amount: number;
          discount_amount: number;
          total_amount: number;
          tax_percentage: number;
          special_instructions: string | null;
          payment_status: 'Paid' | 'Pending' | 'Refunded';
          payment_method: 'UPI' | 'Card' | 'Cash' | 'Online';
          priority: 'normal' | 'rush';
          waiter_name: string;
          picked_up_at: string | null;
          picked_up_by: string | null;
          served_at: string | null;
          qr_session_id: string | null;
          client_request_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          table_id?: string | null;
          table_number: string;
          order_number: string;
          order_type?: 'Dine-In' | 'QR Order' | 'Takeaway';
          customer_name?: string;
          customer_phone?: string;
          status?: DbOrderStatus;
          subtotal: number;
          tax_amount?: number;
          service_charge_amount?: number;
          discount_amount?: number;
          total_amount: number;
          tax_percentage?: number;
          special_instructions?: string | null;
          payment_status?: 'Paid' | 'Pending' | 'Refunded';
          payment_method?: 'UPI' | 'Card' | 'Cash' | 'Online';
          priority?: 'normal' | 'rush';
          waiter_name?: string;
          qr_session_id?: string | null;
          client_request_id?: string | null;
        };
        Update: {
          status?: DbOrderStatus;
          payment_status?: 'Paid' | 'Pending' | 'Refunded';
          picked_up_at?: string | null;
          picked_up_by?: string | null;
          served_at?: string | null;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          restaurant_id: string;
          menu_item_id: string | null;
          item_name: string;
          base_price: number;
          unit_price: number;
          quantity: number;
          item_total: number;
          dietary_type: string | null;
          image_url: string | null;
          special_instructions: string | null;
          customization_data: Json;
          kitchen_done: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          restaurant_id: string;
          menu_item_id?: string | null;
          item_name: string;
          base_price: number;
          unit_price: number;
          quantity: number;
          item_total: number;
          dietary_type?: string | null;
          image_url?: string | null;
          special_instructions?: string | null;
          customization_data?: Json;
          kitchen_done?: boolean;
        };
        Update: {
          kitchen_done?: boolean;
        };
        Relationships: [];
      };
      order_status_events: {
        Row: {
          id: string;
          restaurant_id: string;
          order_id: string;
          previous_status: string | null;
          new_status: DbOrderStatus;
          changed_by: string | null;
          changed_by_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          order_id: string;
          previous_status?: string | null;
          new_status: DbOrderStatus;
          changed_by?: string | null;
          changed_by_name?: string;
        };
        Update: {
          changed_by_name?: string;
        };
        Relationships: [];
      };
      service_requests: {
        Row: {
          id: string;
          restaurant_id: string;
          table_id: string | null;
          table_number: string;
          order_id: string | null;
          qr_session_id: string | null;
          request_type: DbServiceRequestType;
          label: string;
          message: string | null;
          status: DbServiceRequestStatus;
          assigned_to: string | null;
          assigned_waiter_name: string | null;
          accepted_at: string | null;
          completed_at: string | null;
          history: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          table_id?: string | null;
          table_number: string;
          order_id?: string | null;
          qr_session_id?: string | null;
          request_type: DbServiceRequestType;
          label?: string;
          message?: string | null;
          status?: DbServiceRequestStatus;
          assigned_to?: string | null;
          assigned_waiter_name?: string | null;
          history?: Json;
        };
        Update: {
          status?: DbServiceRequestStatus;
          assigned_to?: string | null;
          assigned_waiter_name?: string | null;
          accepted_at?: string | null;
          completed_at?: string | null;
          history?: Json;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          id: string;
          restaurant_id: string;
          order_id: string;
          order_number: string;
          customer_name: string;
          overall: number;
          food: number;
          service: number;
          ambience: number;
          comment: string;
          reply: string | null;
          resolved: boolean;
          flagged: boolean;
          verified_purchase: boolean;
          moderation_status: 'published' | 'flagged' | 'hidden';
          report_reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          order_id: string;
          order_number?: string;
          customer_name?: string;
          overall: number;
          food: number;
          service: number;
          ambience: number;
          comment: string;
          reply?: string | null;
          resolved?: boolean;
          flagged?: boolean;
          verified_purchase?: boolean;
          moderation_status?: 'published' | 'flagged' | 'hidden';
          report_reason?: string | null;
        };
        Update: {
          reply?: string | null;
          resolved?: boolean;
          flagged?: boolean;
          moderation_status?: 'published' | 'flagged' | 'hidden';
          report_reason?: string | null;
        };
        Relationships: [];
      };
      activity_logs: {
        Row: {
          id: string;
          restaurant_id: string;
          actor_user_id: string | null;
          actor_name: string;
          action: string;
          module: string;
          details: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          actor_user_id?: string | null;
          actor_name?: string;
          action: string;
          module: string;
          details?: string;
        };
        Update: {
          details?: string;
        };
        Relationships: [];
      };
      payment_transactions: {
        Row: {
          id: string;
          restaurant_id: string;
          order_id: string | null;
          order_number: string;
          table_number: string;
          payment_method: 'UPI' | 'Card' | 'Cash' | 'Online';
          amount: number;
          tax_amount: number;
          reference_code: string;
          status: 'pending' | 'settled' | 'failed' | 'refunded';
          recorded_by: string | null;
          refunded_at: string | null;
          refund_reason: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          order_id?: string | null;
          order_number?: string;
          table_number?: string;
          payment_method: 'UPI' | 'Card' | 'Cash' | 'Online';
          amount: number;
          tax_amount?: number;
          reference_code: string;
          status?: 'pending' | 'settled' | 'failed' | 'refunded';
          recorded_by?: string | null;
          refund_reason?: string;
        };
        Update: {
          status?: 'pending' | 'settled' | 'failed' | 'refunded';
          refunded_at?: string | null;
          refund_reason?: string;
        };
        Relationships: [];
      };
      subscription_invoices: {
        Row: {
          id: string;
          restaurant_id: string;
          subscription_id: string | null;
          plan_id: string;
          plan_slug: string;
          addon_id: string | null;
          invoice_type: 'subscription' | 'upgrade' | 'renewal' | 'addon';
          billing_cycle: DbBillingCycle;
          amount_inr: number;
          currency: 'INR' | 'USD';
          provider: 'razorpay' | 'manual_admin';
          provider_order_id: string | null;
          provider_payment_id: string | null;
          provider_signature_verified: boolean;
          status: 'created' | 'paid' | 'failed' | 'refunded' | 'cancelled';
          initiated_by: string | null;
          paid_at: string | null;
          failure_reason: string;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          subscription_id?: string | null;
          plan_id: string;
          plan_slug: string;
          addon_id?: string | null;
          invoice_type?: 'subscription' | 'upgrade' | 'renewal' | 'addon';
          billing_cycle: DbBillingCycle;
          amount_inr: number;
          currency?: 'INR' | 'USD';
          provider?: 'razorpay' | 'manual_admin';
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          provider_signature_verified?: boolean;
          status?: 'created' | 'paid' | 'failed' | 'refunded' | 'cancelled';
          initiated_by?: string | null;
          paid_at?: string | null;
          failure_reason?: string;
          metadata?: Json;
        };
        Update: {
          status?: 'created' | 'paid' | 'failed' | 'refunded' | 'cancelled';
          provider_payment_id?: string | null;
          provider_signature_verified?: boolean;
          paid_at?: string | null;
          failure_reason?: string;
          metadata?: Json;
        };
        Relationships: [];
      };
      staff_invitations: {
        Row: {
          id: string;
          restaurant_id: string;
          email: string;
          full_name: string;
          phone: string;
          role: 'manager' | 'waiter' | 'kitchen_staff';
          zone: string;
          shift: string;
          status: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          invite_token: string;
          invited_by: string | null;
          invited_by_name: string;
          accepted_by: string | null;
          expires_at: string;
          responded_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          email: string;
          full_name: string;
          phone?: string;
          role: 'manager' | 'waiter' | 'kitchen_staff';
          zone?: string;
          shift?: string;
          status?: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          invited_by?: string | null;
          invited_by_name?: string;
        };
        Update: {
          status?: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';
          responded_at?: string | null;
        };
        Relationships: [];
      };
      staff_shifts: {
        Row: {
          id: string;
          restaurant_id: string;
          member_id: string | null;
          staff_name: string;
          role: string;
          shift_date: string;
          start_time: string;
          end_time: string;
          zone: string;
          status: 'scheduled' | 'active' | 'completed' | 'missed';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          member_id?: string | null;
          staff_name: string;
          role?: string;
          shift_date?: string;
          start_time?: string;
          end_time?: string;
          zone?: string;
          status?: 'scheduled' | 'active' | 'completed' | 'missed';
        };
        Update: {
          member_id?: string | null;
          staff_name?: string;
          role?: string;
          shift_date?: string;
          start_time?: string;
          end_time?: string;
          zone?: string;
          status?: 'scheduled' | 'active' | 'completed' | 'missed';
        };
        Relationships: [];
      };
      suppliers: {
        Row: {
          id: string;
          restaurant_id: string;
          name: string;
          category: string;
          phone: string;
          email: string;
          lead_time_days: number;
          status: 'Active' | 'Preferred' | 'Paused';
          notes: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          name: string;
          category?: string;
          phone?: string;
          email?: string;
          lead_time_days?: number;
          status?: 'Active' | 'Preferred' | 'Paused';
          notes?: string;
        };
        Update: {
          name?: string;
          category?: string;
          phone?: string;
          email?: string;
          lead_time_days?: number;
          status?: 'Active' | 'Preferred' | 'Paused';
          notes?: string;
        };
        Relationships: [];
      };
      inventory_items: {
        Row: {
          id: string;
          restaurant_id: string;
          sku: string;
          name: string;
          category: string;
          unit: string;
          current_qty: number;
          reorder_level: number;
          unit_cost: number;
          supplier_id: string | null;
          supplier_name: string;
          last_restocked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          sku?: string;
          name: string;
          category?: string;
          unit?: string;
          current_qty?: number;
          reorder_level?: number;
          unit_cost?: number;
          supplier_id?: string | null;
          supplier_name?: string;
        };
        Update: {
          sku?: string;
          name?: string;
          category?: string;
          unit?: string;
          reorder_level?: number;
          unit_cost?: number;
          supplier_id?: string | null;
          supplier_name?: string;
        };
        Relationships: [];
      };
      inventory_movements: {
        Row: {
          id: string;
          restaurant_id: string;
          inventory_item_id: string;
          movement_type: 'restock' | 'usage' | 'waste' | 'adjustment' | 'po_receipt';
          qty_delta: number;
          qty_after: number;
          reason: string;
          actor_user_id: string | null;
          actor_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          inventory_item_id: string;
          movement_type: 'restock' | 'usage' | 'waste' | 'adjustment' | 'po_receipt';
          qty_delta: number;
          qty_after: number;
          reason?: string;
          actor_name?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      purchase_orders: {
        Row: {
          id: string;
          restaurant_id: string;
          po_number: string;
          supplier_id: string | null;
          supplier_name: string;
          status: 'draft' | 'ordered' | 'received' | 'cancelled';
          total_cost: number;
          expected_date: string | null;
          received_at: string | null;
          notes: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          po_number: string;
          supplier_id?: string | null;
          supplier_name?: string;
          status?: 'draft' | 'ordered' | 'received' | 'cancelled';
          total_cost?: number;
          expected_date?: string | null;
          notes?: string;
          created_by?: string | null;
        };
        Update: {
          status?: 'draft' | 'ordered' | 'received' | 'cancelled';
          total_cost?: number;
          expected_date?: string | null;
          notes?: string;
        };
        Relationships: [];
      };
      purchase_order_items: {
        Row: {
          id: string;
          restaurant_id: string;
          purchase_order_id: string;
          inventory_item_id: string | null;
          item_name: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          line_total: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          purchase_order_id: string;
          inventory_item_id?: string | null;
          item_name: string;
          quantity: number;
          unit?: string;
          unit_cost?: number;
          line_total?: number;
        };
        Update: {
          quantity?: number;
          unit_cost?: number;
          line_total?: number;
        };
        Relationships: [];
      };
      reservations: {
        Row: {
          id: string;
          restaurant_id: string;
          table_id: string | null;
          table_number: string;
          guest_name: string;
          guest_phone: string;
          party_size: number;
          reservation_time: string;
          duration_mins: number;
          zone: string;
          status: 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
          notes: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          table_id?: string | null;
          table_number?: string;
          guest_name: string;
          guest_phone?: string;
          party_size: number;
          reservation_time: string;
          duration_mins?: number;
          zone?: string;
          status?: 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
          notes?: string;
          created_by?: string | null;
        };
        Update: {
          table_id?: string | null;
          table_number?: string;
          party_size?: number;
          reservation_time?: string;
          duration_mins?: number;
          zone?: string;
          status?: 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
          notes?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          restaurant_id: string;
          name: string;
          phone: string;
          email: string;
          visits_count: number;
          total_spent: number;
          loyalty_points: number;
          segment: 'VIP' | 'Regular' | 'New' | 'At Risk';
          last_visit_at: string;
          notes: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          name: string;
          phone?: string;
          email?: string;
          visits_count?: number;
          total_spent?: number;
          loyalty_points?: number;
          segment?: 'VIP' | 'Regular' | 'New' | 'At Risk';
          notes?: string;
        };
        Update: {
          name?: string;
          phone?: string;
          email?: string;
          visits_count?: number;
          total_spent?: number;
          loyalty_points?: number;
          segment?: 'VIP' | 'Regular' | 'New' | 'At Risk';
          notes?: string;
        };
        Relationships: [];
      };
      marketing_campaigns: {
        Row: {
          id: string;
          restaurant_id: string;
          name: string;
          channel: 'SMS' | 'Email' | 'WhatsApp' | 'QR Banner';
          audience: string;
          message_template: string;
          status: 'Active' | 'Scheduled' | 'Paused';
          reach_count: number;
          redemptions_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          name: string;
          channel: 'SMS' | 'Email' | 'WhatsApp' | 'QR Banner';
          audience?: string;
          message_template?: string;
          status?: 'Active' | 'Scheduled' | 'Paused';
          reach_count?: number;
          redemptions_count?: number;
        };
        Update: {
          name?: string;
          channel?: 'SMS' | 'Email' | 'WhatsApp' | 'QR Banner';
          audience?: string;
          message_template?: string;
          status?: 'Active' | 'Scheduled' | 'Paused';
          reach_count?: number;
          redemptions_count?: number;
        };
        Relationships: [];
      };
      restaurant_integrations: {
        Row: {
          id: string;
          restaurant_id: string;
          integration_key: string;
          name: string;
          category: string;
          description: string;
          connected: boolean;
          config: Json;
          last_synced_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          integration_key: string;
          name: string;
          category?: string;
          description?: string;
          connected?: boolean;
          config?: Json;
          last_synced_at?: string | null;
        };
        Update: {
          connected?: boolean;
          config?: Json;
          last_synced_at?: string | null;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          restaurant_id: string;
          restaurant_name: string;
          owner_user_id: string | null;
          owner_name: string;
          owner_email: string;
          subject: string;
          category: 'Technical' | 'Billing & Subscription' | 'QR & Menu' | 'Onboarding' | 'Moderation';
          priority: 'Low' | 'Medium' | 'High';
          status: 'open' | 'in_progress' | 'resolved';
          message: string;
          admin_reply: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          restaurant_name?: string;
          owner_user_id?: string | null;
          owner_name?: string;
          owner_email?: string;
          subject: string;
          category?: 'Technical' | 'Billing & Subscription' | 'QR & Menu' | 'Onboarding' | 'Moderation';
          priority?: 'Low' | 'Medium' | 'High';
          message: string;
        };
        Update: {
          status?: 'open' | 'in_progress' | 'resolved';
          admin_reply?: string | null;
          resolved_at?: string | null;
        };
        Relationships: [];
      };
      support_ticket_messages: {
        Row: {
          id: string;
          ticket_id: string;
          restaurant_id: string;
          sender_user_id: string | null;
          sender_name: string;
          sender_role: 'restaurant' | 'platform_admin';
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          ticket_id: string;
          restaurant_id: string;
          sender_user_id?: string | null;
          sender_name?: string;
          sender_role?: 'restaurant' | 'platform_admin';
          body: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      subscription_features: {
        Row: {
          key: string;
          name: string;
          category: string;
          description: string;
          display_order: number;
          is_implemented?: boolean;
        };
        Insert: {
          key: string;
          name: string;
          category: string;
          description?: string;
          display_order?: number;
          is_implemented?: boolean;
        };
        Update: {
          name?: string;
          category?: string;
          description?: string;
          display_order?: number;
          is_implemented?: boolean;
        };
        Relationships: [];
      };
      plan_features: {
        Row: {
          plan_id: string;
          feature_key: string;
          enabled: boolean;
          updated_at: string;
        };
        Insert: {
          plan_id: string;
          feature_key: string;
          enabled?: boolean;
        };
        Update: {
          enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      addons: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string;
          addon_type: 'resource_capacity' | 'feature_unlock' | 'service';
          monthly_price: number;
          yearly_price: number;
          is_recurring: boolean;
          applicable_plan_slugs: string[];
          granted_feature_keys: string[];
          resource_deltas: Json;
          max_quantity_per_restaurant: number;
          is_active: boolean;
          is_public: boolean;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string;
          addon_type: 'resource_capacity' | 'feature_unlock' | 'service';
          monthly_price: number;
          yearly_price: number;
          is_recurring?: boolean;
          applicable_plan_slugs?: string[];
          granted_feature_keys?: string[];
          resource_deltas?: Json;
          max_quantity_per_restaurant?: number;
          is_active?: boolean;
          is_public?: boolean;
          display_order?: number;
        };
        Update: {
          name?: string;
          description?: string;
          addon_type?: 'resource_capacity' | 'feature_unlock' | 'service';
          monthly_price?: number;
          yearly_price?: number;
          is_recurring?: boolean;
          applicable_plan_slugs?: string[];
          granted_feature_keys?: string[];
          resource_deltas?: Json;
          max_quantity_per_restaurant?: number;
          is_active?: boolean;
          is_public?: boolean;
          display_order?: number;
        };
        Relationships: [];
      };
      restaurant_addons: {
        Row: {
          id: string;
          restaurant_id: string;
          subscription_id: string | null;
          addon_id: string;
          quantity: number;
          status: 'pending_payment' | 'active' | 'past_due' | 'cancelled' | 'expired';
          billing_cycle: 'monthly' | 'annual' | 'one_time';
          unit_price_inr: number;
          provider_order_id: string | null;
          provider_payment_id: string | null;
          started_at: string | null;
          current_period_end: string | null;
          cancelled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          subscription_id?: string | null;
          addon_id: string;
          quantity?: number;
          status?: 'pending_payment' | 'active' | 'past_due' | 'cancelled' | 'expired';
          billing_cycle?: 'monthly' | 'annual' | 'one_time';
          unit_price_inr?: number;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          started_at?: string | null;
          current_period_end?: string | null;
        };
        Update: {
          quantity?: number;
          status?: 'pending_payment' | 'active' | 'past_due' | 'cancelled' | 'expired';
          current_period_end?: string | null;
          cancelled_at?: string | null;
        };
        Relationships: [];
      };
      subscription_events: {
        Row: {
          id: string;
          restaurant_id: string;
          subscription_id: string | null;
          event_type: string;
          actor_user_id: string | null;
          from_status: string | null;
          to_status: string | null;
          from_plan_slug: string | null;
          to_plan_slug: string | null;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          restaurant_id: string;
          subscription_id?: string | null;
          event_type: string;
          actor_user_id?: string | null;
          from_status?: string | null;
          to_status?: string | null;
          from_plan_slug?: string | null;
          to_plan_slug?: string | null;
          details?: Json;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_platform_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      get_restaurant_role: {
        Args: { p_restaurant_id: string };
        Returns: string | null;
      };
      is_restaurant_subscription_active: {
        Args: { p_restaurant_id: string };
        Returns: boolean;
      };
      create_restaurant_onboarding: {
        Args: {
          p_name: string;
          p_location: string;
          p_cuisine?: string;
          p_plan_slug?: string;
          p_billing_cycle?: string;
        };
        Returns: Json;
      };
      validate_table_qr: {
        Args: {
          p_restaurant_slug: string;
          p_table_number: string;
          p_qr_token?: string | null;
          p_guest_session_token?: string | null;
        };
        Returns: Json;
      };
      regenerate_table_qr: {
        Args: { p_table_id: string };
        Returns: Database['public']['Tables']['dining_tables']['Row'];
      };
      waiter_update_table_status: {
        Args: { p_table_id: string; p_status: string };
        Returns: Database['public']['Tables']['dining_tables']['Row'];
      };
      place_qr_order: {
        Args: {
          p_restaurant_slug: string;
          p_table_number: string;
          p_qr_token: string;
          p_items: Json;
          p_customer_name?: string;
          p_customer_phone?: string;
          p_payment_method?: string;
          p_special_instructions?: string | null;
          p_qr_session_id?: string | null;
          p_client_request_id?: string | null;
        };
        Returns: Json;
      };
      create_manual_order: {
        Args: {
          p_restaurant_id: string;
          p_table_number: string;
          p_menu_item_id: string;
          p_quantity?: number;
          p_order_type?: string;
          p_customer_name?: string;
          p_customer_phone?: string;
          p_priority?: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      transition_order_status: {
        Args: {
          p_order_id: string;
          p_new_status: string;
        };
        Returns: Database['public']['Tables']['orders']['Row'];
      };
      toggle_order_item_kitchen_done: {
        Args: {
          p_order_id: string;
          p_order_item_id: string;
        };
        Returns: Json;
      };
      create_service_request: {
        Args: {
          p_restaurant_slug: string;
          p_table_number: string;
          p_qr_token: string;
          p_request_type: string;
          p_label?: string | null;
          p_message?: string | null;
          p_qr_session_id?: string | null;
        };
        Returns: Json;
      };
      update_service_request_status: {
        Args: {
          p_request_id: string;
          p_status: string;
          p_assigned_member_id?: string | null;
        };
        Returns: Database['public']['Tables']['service_requests']['Row'];
      };
      get_qr_table_session_state: {
        Args: {
          p_restaurant_slug: string;
          p_table_number: string;
          p_qr_token: string;
          p_qr_session_id: string;
        };
        Returns: Json;
      };
      submit_verified_order_review: {
        Args: {
          p_restaurant_slug: string;
          p_table_number: string;
          p_qr_token: string;
          p_qr_session_id: string;
          p_order_id: string;
          p_customer_name: string;
          p_overall: number;
          p_food: number;
          p_service: number;
          p_ambience: number;
          p_comment: string;
        };
        Returns: Database['public']['Tables']['reviews']['Row'];
      };
      cancel_restaurant_subscription: {
        Args: { p_restaurant_id: string };
        Returns: Database['public']['Tables']['subscriptions']['Row'];
      };
      admin_update_subscription: {
        Args: {
          p_restaurant_id: string;
          p_status: string;
          p_plan_slug?: string | null;
          p_extend_days?: number;
        };
        Returns: Database['public']['Tables']['subscriptions']['Row'];
      };
      settle_order_bill: {
        Args: {
          p_restaurant_id: string;
          p_order_id: string;
          p_payment_method?: string;
          p_reference?: string | null;
        };
        Returns: Database['public']['Tables']['payment_transactions']['Row'];
      };
      refund_payment_transaction: {
        Args: {
          p_restaurant_id: string;
          p_transaction_id: string;
          p_reason?: string;
        };
        Returns: Database['public']['Tables']['payment_transactions']['Row'];
      };
      invite_staff_member: {
        Args: {
          p_restaurant_id: string;
          p_email: string;
          p_full_name: string;
          p_role: string;
          p_phone?: string;
          p_zone?: string;
          p_shift?: string;
        };
        Returns: Database['public']['Tables']['staff_invitations']['Row'];
      };
      fetch_my_pending_invitations: {
        Args: Record<string, never>;
        Returns: Json[];
      };
      accept_staff_invitation: {
        Args: { p_invite_id: string };
        Returns: Database['public']['Tables']['restaurant_members']['Row'];
      };
      reject_staff_invitation: {
        Args: { p_invite_id: string };
        Returns: Database['public']['Tables']['staff_invitations']['Row'];
      };
      revoke_staff_invitation: {
        Args: { p_restaurant_id: string; p_invite_id: string };
        Returns: Database['public']['Tables']['staff_invitations']['Row'];
      };
      update_staff_member: {
        Args: {
          p_restaurant_id: string;
          p_member_id: string;
          p_role?: string | null;
          p_status?: string | null;
          p_zone?: string | null;
          p_shift?: string | null;
        };
        Returns: Database['public']['Tables']['restaurant_members']['Row'];
      };
      remove_staff_member: {
        Args: { p_restaurant_id: string; p_member_id: string };
        Returns: undefined;
      };
      adjust_inventory_stock: {
        Args: {
          p_restaurant_id: string;
          p_item_id: string;
          p_delta: number;
          p_movement_type?: string;
          p_reason?: string;
        };
        Returns: Database['public']['Tables']['inventory_items']['Row'];
      };
      receive_purchase_order: {
        Args: { p_restaurant_id: string; p_po_id: string };
        Returns: Database['public']['Tables']['purchase_orders']['Row'];
      };
      create_table_reservation: {
        Args: {
          p_restaurant_id: string;
          p_guest_name: string;
          p_guest_phone: string;
          p_party_size: number;
          p_reservation_time: string;
          p_duration_mins?: number;
          p_table_id?: string | null;
          p_zone?: string;
          p_notes?: string;
        };
        Returns: Database['public']['Tables']['reservations']['Row'];
      };
      update_reservation_status: {
        Args: {
          p_restaurant_id: string;
          p_reservation_id: string;
          p_status: string;
        };
        Returns: Database['public']['Tables']['reservations']['Row'];
      };
      award_customer_loyalty_points: {
        Args: {
          p_restaurant_id: string;
          p_customer_id: string;
          p_points_delta: number;
          p_spend_delta?: number;
        };
        Returns: Database['public']['Tables']['customers']['Row'];
      };
      admin_moderate_review: {
        Args: {
          p_review_id: string;
          p_moderation_status: string;
          p_report_reason?: string | null;
        };
        Returns: Database['public']['Tables']['reviews']['Row'];
      };
      admin_update_support_ticket: {
        Args: {
          p_ticket_id: string;
          p_status: string;
          p_admin_reply?: string | null;
        };
        Returns: Database['public']['Tables']['support_tickets']['Row'];
      };
      get_restaurant_analytics: {
        Args: { p_restaurant_id: string; p_days?: number };
        Returns: Json;
      };
      get_platform_analytics: {
        Args: { p_days?: number };
        Returns: Json;
      };
      get_restaurant_entitlements: {
        Args: { p_restaurant_id: string };
        Returns: Json;
      };
      register_restaurant_storage_upload: {
        Args: {
          p_restaurant_id: string;
          p_object_path: string;
          p_mime_type: string;
          p_size_bytes: number;
          p_bucket_id?: string;
        };
        Returns: Json;
      };
      schedule_subscription_change: {
        Args: {
          p_restaurant_id: string;
          p_plan_slug?: string | null;
          p_billing_cycle?: string | null;
          p_cancel_at_period_end?: boolean;
        };
        Returns: Database['public']['Tables']['subscriptions']['Row'];
      };
      reactivate_restaurant_subscription: {
        Args: { p_restaurant_id: string };
        Returns: Database['public']['Tables']['subscriptions']['Row'];
      };
      admin_upsert_plan: {
        Args: {
          p_slug: string;
          p_name: string;
          p_tagline: string;
          p_monthly_price: number;
          p_yearly_price: number;
          p_limits: Json;
          p_trial_days?: number;
          p_trial_enabled?: boolean;
          p_grace_period_days?: number;
          p_is_popular?: boolean;
          p_is_public?: boolean;
          p_is_active?: boolean;
          p_is_custom_pricing?: boolean;
          p_display_order?: number;
          p_features?: Json | null;
          p_archive?: boolean;
        };
        Returns: Database['public']['Tables']['plans']['Row'];
      };
      admin_set_plan_features: {
        Args: {
          p_plan_id: string;
          p_feature_map: Json;
        };
        Returns: Json;
      };
      admin_upsert_addon: {
        Args: {
          p_slug: string;
          p_name: string;
          p_description: string;
          p_addon_type: string;
          p_monthly_price: number;
          p_yearly_price: number;
          p_is_recurring?: boolean;
          p_applicable_plan_slugs?: string[];
          p_granted_feature_keys?: string[];
          p_resource_deltas?: Json;
          p_max_quantity_per_restaurant?: number;
          p_is_active?: boolean;
          p_is_public?: boolean;
          p_display_order?: number;
        };
        Returns: Database['public']['Tables']['addons']['Row'];
      };
      admin_manage_restaurant_subscription: {
        Args: {
          p_restaurant_id: string;
          p_action: string;
          p_plan_slug?: string | null;
          p_billing_cycle?: string | null;
          p_extend_days?: number;
          p_grace_days_override?: number | null;
          p_reason?: string | null;
          p_addon_slug?: string | null;
          p_addon_quantity?: number;
        };
        Returns: Json;
      };
      admin_get_platform_overview: {
        Args: Record<string, never>;
        Returns: Json;
      };
      admin_manage_announcement: {
        Args: {
          p_id?: string | null;
          p_title?: string;
          p_message?: string;
          p_severity?: string;
          p_target_audience?: string;
          p_is_active?: boolean;
          p_ends_at?: string | null;
        };
        Returns: Json;
      };
      admin_delete_announcement: {
        Args: { p_id: string };
        Returns: boolean;
      };
      admin_update_platform_settings: {
        Args: {
          p_platform_name?: string | null;
          p_support_email?: string | null;
          p_default_trial_days?: number | null;
          p_maintenance_mode?: boolean | null;
          p_allow_new_signups?: boolean | null;
          p_enforce_verified_reviews?: boolean | null;
          p_require_active_subscription_for_qr?: boolean | null;
          p_billing_gst_percentage?: number | null;
          p_default_grace_period_days?: number | null;
          p_payment_mode?: string | null;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
