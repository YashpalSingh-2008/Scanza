import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  ActivityLogRecord,
  PlatformAnnouncement,
  PlatformOverviewSnapshot,
  PlatformSettings,
  RestaurantSubscription,
  ReviewRecord,
  SubscriptionInvoice,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SupportTicket,
} from '../types/scanza';
import {
  formatBackendError,
  mapActivityLogRow,
  mapPlanRowToConfig,
  mapReviewRow,
  mapSubscriptionRow,
  type BackendResult,
} from './serviceUtils';

function mapTicketRow(row: Database['public']['Tables']['support_tickets']['Row']): SupportTicket {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    subject: row.subject,
    category: row.category,
    priority: row.priority,
    status: row.status,
    message: row.message,
    adminReply: row.admin_reply || undefined,
    createdAt: row.created_at.slice(0, 10),
    updatedAt: row.updated_at.slice(0, 10),
  };
}

export const supportService = {
  async fetchTicketsForRestaurant(restaurantId: string): Promise<BackendResult<SupportTicket[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('support_tickets')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load support tickets.') };
      }
      return { ok: true, data: (data || []).map(mapTicketRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load support tickets.') };
    }
  },

  async createSupportTicket(input: {
    restaurantId: string;
    restaurantName: string;
    ownerUserId?: string;
    ownerName: string;
    ownerEmail: string;
    subject: string;
    category: SupportTicket['category'];
    priority: SupportTicket['priority'];
    message: string;
  }): Promise<BackendResult<SupportTicket>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('support_tickets')
        .insert({
          restaurant_id: input.restaurantId,
          restaurant_name: input.restaurantName,
          owner_user_id: input.ownerUserId || null,
          owner_name: input.ownerName,
          owner_email: input.ownerEmail,
          subject: input.subject.trim(),
          category: input.category,
          priority: input.priority,
          message: input.message.trim(),
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to submit support ticket.') };
      }
      return { ok: true, data: mapTicketRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to submit support ticket.') };
    }
  },

  async fetchPlatformAdminWorkspace(plans: SubscriptionPlanConfig[]): Promise<
    BackendResult<{
      subscriptions: RestaurantSubscription[];
      tickets: SupportTicket[];
      reviews: ReviewRecord[];
      invoices: SubscriptionInvoice[];
      activityLogs: ActivityLogRecord[];
      platformSettings: PlatformSettings | null;
    }>
  > {
    try {
      const client = getSupabaseClient();
      const [subsRes, plansRes, tktRes, revRes, invRes, logRes, cfgRes] = await Promise.all([
        client.from('subscriptions').select('*').order('updated_at', { ascending: false }),
        client.from('plans').select('*'),
        client.from('support_tickets').select('*').order('created_at', { ascending: false }),
        client.from('reviews').select('*').order('created_at', { ascending: false }),
        client.from('subscription_invoices').select('*').order('created_at', { ascending: false }),
        client.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(150),
        client.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      const planSlugByUuid = new Map<string, SubscriptionPlanId>();
      (plansRes.data || []).forEach((p) => {
        if (['starter', 'growth', 'enterprise'].includes(p.slug)) {
          planSlugByUuid.set(p.id, p.slug as SubscriptionPlanId);
        }
      });

      const subscriptions = (subsRes.data || []).map((row) =>
        mapSubscriptionRow(row, planSlugByUuid.get(row.plan_id) || plans[0]?.id || 'growth')
      );

      const invoices: SubscriptionInvoice[] = (invRes.data || []).map((row) => ({
        id: row.id,
        restaurantId: row.restaurant_id,
        restaurantName: 'Tenant',
        planId: row.plan_slug,
        billingCycle: row.billing_cycle,
        amountInr: Number(row.amount_inr || 0),
        status:
          row.status === 'paid'
            ? 'Paid'
            : row.status === 'failed' || row.status === 'cancelled'
              ? 'Failed'
              : row.status === 'refunded'
                ? 'Refunded'
                : 'Pending',
        issuedAt: row.created_at.slice(0, 10),
        periodLabel: row.billing_cycle === 'annual' ? 'Annual Billing' : 'Monthly Billing',
        reference: row.provider_payment_id || row.provider_order_id || row.id.slice(0, 8),
      }));

      const cfg = cfgRes.data;
      const platformSettings: PlatformSettings | null = cfg
        ? {
            platformName: cfg.platform_name,
            supportEmail: cfg.support_email,
            defaultTrialDays: cfg.default_trial_days,
            maintenanceMode: cfg.maintenance_mode,
            allowNewSignups: cfg.allow_new_signups,
            enforceVerifiedReviews: cfg.enforce_verified_reviews,
            requireActiveSubscriptionForQr: cfg.require_active_subscription_for_qr,
            billingGstPercentage: Number(cfg.billing_gst_percentage ?? 0),
            defaultGracePeriodDays: Number(cfg.default_grace_period_days ?? 5),
            paymentMode: cfg.payment_mode === 'live' ? 'live' : 'test',
          }
        : null;

      return {
        ok: true,
        data: {
          subscriptions,
          tickets: (tktRes.data || []).map(mapTicketRow),
          reviews: (revRes.data || []).map(mapReviewRow),
          invoices,
          activityLogs: (logRes.data || []).map(mapActivityLogRow),
          platformSettings,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Failed to load Platform Admin console data.'),
      };
    }
  },

  async adminUpdateSupportTicket(input: {
    ticketId: string;
    status: SupportTicket['status'];
    adminReply?: string;
  }): Promise<BackendResult<SupportTicket>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_update_support_ticket', {
        p_ticket_id: input.ticketId,
        p_status: input.status,
        p_admin_reply: input.adminReply || null,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update support ticket.') };
      }
      return { ok: true, data: mapTicketRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update support ticket.') };
    }
  },

  async adminModerateReview(input: {
    reviewId: string;
    moderationStatus: 'published' | 'flagged' | 'hidden';
    reportReason?: string;
  }): Promise<BackendResult<ReviewRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_moderate_review', {
        p_review_id: input.reviewId,
        p_moderation_status: input.moderationStatus,
        p_report_reason: input.reportReason || null,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to moderate review.') };
      }
      return { ok: true, data: mapReviewRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to moderate review.') };
    }
  },

  async adminUpdatePlan(plan: SubscriptionPlanConfig): Promise<BackendResult<SubscriptionPlanConfig>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_upsert_plan', {
        p_slug: plan.id,
        p_name: plan.name,
        p_tagline: plan.tagline,
        p_monthly_price: plan.monthlyPriceInr,
        p_yearly_price: plan.annualPriceInr,
        p_limits: {
          max_tables: plan.maxTables,
          max_menu_items: plan.maxMenuItems,
          max_staff: plan.maxStaff,
          max_monthly_orders: plan.maxMonthlyOrders,
          max_outlets: plan.maxOutlets,
          max_storage_mb: plan.maxStorageMb,
          max_reservations: plan.maxReservations,
        },
        p_trial_days: plan.trialDays,
        p_trial_enabled: plan.trialEnabled,
        p_grace_period_days: plan.gracePeriodDays,
        p_is_popular: Boolean(plan.highlighted),
        p_is_public: plan.isPublic,
        p_is_active: plan.active,
        p_is_custom_pricing: plan.isCustomPricing,
        p_display_order: plan.displayOrder,
        p_archive: Boolean(plan.archivedAt),
      });
      if (error || !data) {
        return { ok: false, error: formatBackendError(error, 'Failed to update plan configuration.') };
      }
      return { ok: true, data: mapPlanRowToConfig(data, plan.enabledFeatures) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update plan configuration.') };
    }
  },

  async adminUpdatePlatformSettings(
    patch: Partial<PlatformSettings>
  ): Promise<BackendResult<PlatformSettings>> {
    try {
      const client = getSupabaseClient();
      const { data: rpcData, error: rpcErr } = await client.rpc('admin_update_platform_settings', {
        p_platform_name: patch.platformName ?? null,
        p_support_email: patch.supportEmail ?? null,
        p_default_trial_days: patch.defaultTrialDays ?? null,
        p_maintenance_mode: patch.maintenanceMode ?? null,
        p_allow_new_signups: patch.allowNewSignups ?? null,
        p_enforce_verified_reviews: patch.enforceVerifiedReviews ?? null,
        p_require_active_subscription_for_qr: patch.requireActiveSubscriptionForQr ?? null,
        p_billing_gst_percentage: patch.billingGstPercentage ?? null,
        p_default_grace_period_days: patch.defaultGracePeriodDays ?? null,
        p_payment_mode: patch.paymentMode ?? null,
      });
      if (!rpcErr && rpcData) {
        return { ok: true, data: rpcData as unknown as PlatformSettings };
      }

      const { data, error } = await client
        .from('platform_settings')
        .update({
          ...(patch.platformName !== undefined ? { platform_name: patch.platformName } : {}),
          ...(patch.supportEmail !== undefined ? { support_email: patch.supportEmail } : {}),
          ...(patch.defaultTrialDays !== undefined ? { default_trial_days: patch.defaultTrialDays } : {}),
          ...(patch.maintenanceMode !== undefined ? { maintenance_mode: patch.maintenanceMode } : {}),
          ...(patch.allowNewSignups !== undefined ? { allow_new_signups: patch.allowNewSignups } : {}),
          ...(patch.enforceVerifiedReviews !== undefined
            ? { enforce_verified_reviews: patch.enforceVerifiedReviews }
            : {}),
          ...(patch.requireActiveSubscriptionForQr !== undefined
            ? { require_active_subscription_for_qr: patch.requireActiveSubscriptionForQr }
            : {}),
          ...(patch.billingGstPercentage !== undefined
            ? { billing_gst_percentage: patch.billingGstPercentage }
            : {}),
          ...(patch.defaultGracePeriodDays !== undefined
            ? { default_grace_period_days: patch.defaultGracePeriodDays }
            : {}),
          ...(patch.paymentMode !== undefined ? { payment_mode: patch.paymentMode } : {}),
        })
        .eq('id', 1)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update platform settings.') };
      }
      return {
        ok: true,
        data: {
          platformName: data.platform_name,
          supportEmail: data.support_email,
          defaultTrialDays: data.default_trial_days,
          maintenanceMode: data.maintenance_mode,
          allowNewSignups: data.allow_new_signups,
          enforceVerifiedReviews: data.enforce_verified_reviews,
          requireActiveSubscriptionForQr: data.require_active_subscription_for_qr,
          billingGstPercentage: Number(data.billing_gst_percentage ?? 0),
          defaultGracePeriodDays: Number(data.default_grace_period_days ?? 5),
          paymentMode: data.payment_mode === 'live' ? 'live' : 'test',
        },
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update platform settings.') };
    }
  },

  async fetchPlatformOverview(): Promise<BackendResult<PlatformOverviewSnapshot>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_get_platform_overview');
      if (error || !data) {
        return {
          ok: false,
          error: formatBackendError(error, 'Access denied or platform overview unavailable.'),
        };
      }
      const raw = data as Record<string, unknown>;
      const rawInvoices = Array.isArray(raw.invoices) ? (raw.invoices as Array<Record<string, unknown>>) : [];
      const mappedInvoices: SubscriptionInvoice[] = rawInvoices.map((inv) => ({
        id: String(inv.id || ''),
        restaurantId: String(inv.restaurantId || ''),
        restaurantName: String(inv.restaurantName || 'Tenant'),
        restaurantSlug: String(inv.restaurantSlug || ''),
        planId: String(inv.planSlug || 'starter') as SubscriptionPlanId,
        invoiceType: (inv.invoiceType as SubscriptionInvoice['invoiceType']) || 'subscription',
        billingCycle: (inv.billingCycle as SubscriptionInvoice['billingCycle']) || 'monthly',
        amountInr: Number(inv.amountInr || 0),
        status:
          inv.status === 'paid'
            ? 'Paid'
            : inv.status === 'failed' || inv.status === 'cancelled'
              ? 'Failed'
              : inv.status === 'refunded'
                ? 'Refunded'
                : 'Pending',
        issuedAt: String(inv.createdAt || '').slice(0, 10),
        periodLabel: inv.billingCycle === 'annual' ? 'Annual Billing' : 'Monthly Billing',
        reference: String(inv.providerPaymentId || inv.providerOrderId || String(inv.id || '').slice(0, 8)),
        failureReason: String(inv.failureReason || '') || undefined,
      }));
      const rawLogs = Array.isArray(raw.activityLogs)
        ? (raw.activityLogs as Array<Record<string, unknown>>)
        : [];
      const mappedLogs: ActivityLogRecord[] = rawLogs.map((l) => ({
        id: String(l.id || ''),
        restaurantId: String(l.restaurantId || ''),
        user: String(l.actorName || 'System'),
        action: String(l.action || ''),
        module: String(l.module || ''),
        timestamp: String(l.createdAt || '').slice(0, 19).replace('T', ' '),
        details: String(l.details || ''),
      }));

      return {
        ok: true,
        data: {
          ...(raw as unknown as PlatformOverviewSnapshot),
          invoices: mappedInvoices,
          activityLogs: mappedLogs,
        },
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load platform overview.') };
    }
  },

  async fetchActiveAnnouncements(): Promise<BackendResult<PlatformAnnouncement[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('platform_announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load announcements.') };
      }
      return {
        ok: true,
        data: (data || []).map((row) => ({
          id: row.id,
          title: row.title,
          message: row.message,
          severity: row.severity,
          targetAudience: row.target_audience,
          isActive: row.is_active,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load announcements.') };
    }
  },

  async adminManageAnnouncement(input: {
    id?: string | null;
    title: string;
    message: string;
    severity: PlatformAnnouncement['severity'];
    targetAudience: PlatformAnnouncement['targetAudience'];
    isActive: boolean;
    endsAt?: string | null;
  }): Promise<BackendResult<PlatformAnnouncement>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_manage_announcement', {
        p_id: input.id || null,
        p_title: input.title,
        p_message: input.message,
        p_severity: input.severity,
        p_target_audience: input.targetAudience,
        p_is_active: input.isActive,
        p_ends_at: input.endsAt || null,
      });
      if (error || !data) {
        return { ok: false, error: formatBackendError(error, 'Failed to publish announcement.') };
      }
      return { ok: true, data: data as unknown as PlatformAnnouncement };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to publish announcement.') };
    }
  },

  async adminDeleteAnnouncement(id: string): Promise<BackendResult<boolean>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('admin_delete_announcement', { p_id: id });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to delete announcement.') };
      }
      return { ok: true, data: Boolean(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to delete announcement.') };
    }
  },
};
