import type { Database, DbMemberRole, DbOrderStatus, DbServiceRequestType, DbSubscriptionStatus, Json } from '../lib/supabaseTypes';
import type {
  CurrencyCode,
  DiningTable,
  MenuCategory,
  MenuItem,
  OrderLineItem,
  OrderStatus,
  RestaurantProfile,
  RestaurantSubscription,
  ReviewRecord,
  ScanzaOrder,
  ServiceRequestHistoryEntry,
  ServiceRequestRecord,
  ServiceRequestStatus,
  StaffMember,
  StaffRole,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
  TableStatus,
  ActivityLogRecord,
} from '../types/scanza';

export type BackendResult<T> =
  | { ok: true; data: T; info?: string }
  | { ok: false; error: string; code?: string };

interface ErrorLike {
  message?: string;
  code?: string;
  details?: string;
  status?: number;
}

export function formatBackendError(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const e = err as ErrorLike;
  if (import.meta.env.DEV) {
    console.warn('[SCANZA Backend]', e);
  }
  const msg = typeof e.message === 'string' ? e.message : '';
  const lower = msg.toLowerCase();

  if (msg.includes('[WORKSPACE_SUSPENDED]')) {
    return (
      msg.replace(/^\[WORKSPACE_SUSPENDED\]\s*/i, '').trim() ||
      'This restaurant workspace is currently suspended by platform administration.'
    );
  }
  if (msg.includes('[SUBSCRIPTION_INACTIVE]') || msg.includes('[SUBSCRIPTION_REQUIRED]')) {
    return (
      msg.replace(/^\[(SUBSCRIPTION_INACTIVE|SUBSCRIPTION_REQUIRED)\]\s*/i, '').trim() ||
      'Your subscription is inactive or expired. Please renew your plan in Account & Subscription to continue.'
    );
  }
  if (msg.includes('[FEATURE_NOT_INCLUDED:')) {
    return (
      msg.replace(/^\[FEATURE_NOT_INCLUDED:[^\]]+\]\s*/i, '').trim() ||
      'This capability requires upgrading your subscription plan or activating an add-on.'
    );
  }
  if (msg.includes('[RESOURCE_LIMIT_REACHED:')) {
    return (
      msg.replace(/^\[RESOURCE_LIMIT_REACHED:[^\]]+\]\s*/i, '').trim() ||
      'You have reached the resource quota for your current plan. Upgrade or add capacity to continue.'
    );
  }
  if (msg.includes('[PLAN_ARCHIVED]')) {
    return msg.replace(/^\[PLAN_ARCHIVED\]\s*/i, '').trim() || 'The selected subscription plan is no longer active.';
  }

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address from the confirmation link before signing in.';
  }
  if (lower.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (lower.includes('row-level security') || e.code === '42501') {
    return 'Permission denied by restaurant security policy. Check your role or subscription status.';
  }
  if (e.code === '23505' || lower.includes('duplicate key')) {
    return 'A record with this identifier already exists in your restaurant.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network connection interrupted while contacting SCANZA servers. Please try again.';
  }
  if (msg && msg.length < 180 && !lower.includes('postgres') && !lower.includes('syntax error')) {
    return msg;
  }
  return fallback;
}

export function dbRoleToStaffRole(role: DbMemberRole): StaffRole {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'manager':
      return 'Manager';
    case 'waiter':
      return 'Waiter';
    case 'kitchen_staff':
      return 'Kitchen Staff';
    default:
      return 'Waiter';
  }
}

export function staffRoleToDbRole(role: StaffRole): DbMemberRole {
  switch (role) {
    case 'Owner':
      return 'owner';
    case 'Manager':
      return 'manager';
    case 'Kitchen Staff':
    case 'Chef':
      return 'kitchen_staff';
    default:
      return 'waiter';
  }
}

export function dbOrderStatusToApp(status: DbOrderStatus): OrderStatus {
  return status === 'pending' ? 'new' : status;
}

export function appOrderStatusToDb(status: OrderStatus): DbOrderStatus {
  return status === 'new' ? 'pending' : status;
}

export function dbSubscriptionStatusToApp(status: DbSubscriptionStatus): SubscriptionStatus {
  if (status === 'trialing') return 'trial';
  return status;
}

export function appServiceTypeToDb(typeId: string): DbServiceRequestType {
  switch (typeId) {
    case 'call-waiter':
    case 'call_waiter':
      return 'call_waiter';
    case 'request-bill':
    case 'request_bill':
      return 'request_bill';
    case 'request-water':
    case 'water':
      return 'water';
    case 'extra-cutlery':
    case 'assistance':
      return 'assistance';
    default:
      return 'other';
  }
}

function asStringArray(val: Json | null | undefined): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((v): v is string => typeof v === 'string');
}

export function mapPlanRowToConfig(
  row: Database['public']['Tables']['plans']['Row'],
  enabledFeatures?: import('../types/scanza').SubscriptionFeatureKey[]
): SubscriptionPlanConfig {
  const limits = (typeof row.limits === 'object' && row.limits && !Array.isArray(row.limits)
    ? row.limits
    : {}) as Record<string, Json | undefined>;
  const numOrNull = (v: Json | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  return {
    dbId: row.id,
    id: row.slug as SubscriptionPlanId,
    name: row.name,
    tagline: row.description,
    monthlyPriceInr: Number(row.monthly_price),
    annualPriceInr: Number(row.yearly_price),
    maxTables: numOrNull(limits.max_tables),
    maxMenuItems: numOrNull(limits.max_menu_items),
    maxStaff: numOrNull(limits.max_staff),
    maxMonthlyOrders: numOrNull(limits.max_monthly_orders),
    maxOutlets: numOrNull(limits.max_outlets),
    maxStorageMb: numOrNull(limits.max_storage_mb),
    maxReservations: numOrNull(limits.max_reservations),
    trialDays: Number(row.trial_days ?? 14),
    trialEnabled: row.trial_enabled ?? true,
    gracePeriodDays: Number(row.grace_period_days ?? 5),
    displayOrder: Number(row.display_order ?? 1),
    isPublic: row.is_public ?? true,
    isCustomPricing: row.is_custom_pricing ?? false,
    archivedAt: row.archived_at ?? null,
    highlighted: row.highlighted,
    active: row.is_active && !row.archived_at,
    features: asStringArray(row.features),
    enabledFeatures,
  };
}

export function mapSubscriptionRow(
  row: Database['public']['Tables']['subscriptions']['Row'],
  planSlug: SubscriptionPlanId
): RestaurantSubscription {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    planId: planSlug,
    planUuid: row.plan_id,
    billingCycle: row.billing_cycle,
    status: dbSubscriptionStatusToApp(row.status),
    trialEndsAt: row.trial_end || undefined,
    gracePeriodEndsAt: row.grace_period_ends_at || undefined,
    graceDaysOverride: row.grace_days_override ?? null,
    scheduledPlanId: row.scheduled_plan_id ?? null,
    scheduledBillingCycle: row.scheduled_billing_cycle ?? null,
    scheduledChangeAt: row.scheduled_change_at ?? null,
    suspendedAt: row.suspended_at ?? null,
    suspensionReason: row.suspension_reason || undefined,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    autoRenew: row.auto_renew,
    amountPaidInr: 0,
    paymentNote: row.payment_note,
    updatedAt: row.updated_at,
  };
}

export function mapRestaurantRowToProfile(
  row: Database['public']['Tables']['restaurants']['Row']
): RestaurantProfile {
  const monogram =
    row.name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'SC';

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    monogram,
    logoUrl: row.logo_url || undefined,
    tagline: row.tagline || `${row.cuisine} · Digital QR Ordering`,
    description: row.description || '',
    heroHeadline: `Welcome to ${row.name}.`,
    heroSubtext: 'Browse our live menu, customize dishes, and track your order in real time.',
    coverImage:
      row.cover_image_url ||
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=80',
    location: row.city || row.address || 'Location Pending',
    address: row.address || '',
    phone: row.phone || '',
    email: row.email || '',
    gstin: row.gstin || '',
    cuisine: row.cuisine || 'Contemporary Dining',
    cuisineTags: [row.cuisine || 'Contemporary Dining'],
    managerName: 'Owner',
    status: row.status,
    openingHours: row.opening_hours || '11:00 AM – 11:00 PM',
    schedule: [],
    estimatedPrepTime: `${Math.max(10, row.avg_prep_target_mins - 3)}–${row.avg_prep_target_mins + 5} mins`,
    rating: 0,
    reviewCount: 0,
    foodPolicies: ['Freshly prepared to order.'],
    allergenNotice: 'Please inform kitchen staff of any food allergies.',
    currency: (row.currency as CurrencyCode) || 'INR',
    gstRate: Number(row.gst_rate),
    serviceChargeRate: Number(row.service_charge_rate),
    avgPrepTargetMins: row.avg_prep_target_mins,
    qrBaseUrl: typeof window !== 'undefined' ? window.location.origin : 'https://menu.scanza.app',
    revenueMultiplier: 1,
    defaultTableNumber: 'T-01',
    autoAcceptOrders: row.auto_accept_orders,
    allowTableServiceCalls: row.allow_table_service_calls,
    onboardingCompleted: row.onboarding_completed,
    platformSuspended: row.platform_suspended,
    createdAt: row.created_at,
    notificationPreferences: {
      newOrders: true,
      readyOrders: true,
      serviceCalls: true,
      billRequests: true,
      lowStock: true,
    },
    serviceRequestOptions: [
      { id: 'call-waiter', label: 'Call Waiter', description: 'Request a team member at your table', icon: 'bell' },
      { id: 'request-water', label: 'Request Water', description: 'Still or chilled table water', icon: 'droplets' },
      { id: 'request-bill', label: 'Request Bill', description: 'Ask for your check', icon: 'receipt' },
      { id: 'extra-cutlery', label: 'Cutlery & Napkins', description: 'Fresh plates or cutlery', icon: 'utensils' },
    ],
    kpiSnapshot: {
      revenue: 0,
      revenueDelta: 0,
      orders: 0,
      ordersDelta: 0,
      aov: 0,
      aovDelta: 0,
      prepMins: 0,
      prepDelta: 0,
      satisfaction: 0,
      satisfactionDelta: 0,
    },
  };
}

export function mapCategoryRow(
  row: Database['public']['Tables']['menu_categories']['Row']
): MenuCategory {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    description: row.description,
    visible: row.is_active,
    displayOrder: row.display_order,
    badge: row.badge || undefined,
  };
}

export function mapMenuItemRow(
  row: Database['public']['Tables']['menu_items']['Row']
): MenuItem {
  const customizations = Array.isArray(row.customizations)
    ? (row.customizations as unknown as MenuItem['customizations'])
    : [];
  const availabilitySchedule =
    row.availability_schedule &&
    typeof row.availability_schedule === 'object' &&
    !Array.isArray(row.availability_schedule)
      ? (row.availability_schedule as unknown as MenuItem['availabilitySchedule'])
      : undefined;

  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    image: row.image_url,
    price: Number(row.price),
    dietary: row.dietary_type,
    isVegan: row.is_vegan,
    available: row.is_available,
    bestseller: row.is_bestseller,
    featured: row.is_featured,
    spiceLevel: row.spice_level,
    prepTimeMins: row.preparation_time,
    displayOrder: row.display_order,
    popularity: row.is_bestseller ? 95 : 80,
    ordersThisWeek: 0,
    tags: asStringArray(row.tags),
    ingredients: asStringArray(row.ingredients),
    allergens: asStringArray(row.allergens),
    customizations,
    availabilitySchedule,
  };
}

export function mapTableRow(
  row: Database['public']['Tables']['dining_tables']['Row']
): DiningTable & { qrToken?: string; qrTokenVersion?: number } {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    number: row.table_number,
    zone: row.zone,
    seats: row.capacity,
    status: (row.status as TableStatus) || 'available',
    assignedWaiterId: row.assigned_waiter_id || '',
    guestCount: row.guest_count,
    occupiedMins: 0,
    lastActivityAt: new Date(row.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    currentAmount: Number(row.current_amount),
    customerRequest: row.customer_request || undefined,
    isActive: row.is_active && row.status !== 'disabled',
    qrActive: row.qr_active,
    qrCreatedAt: row.qr_rotated_at.slice(0, 10),
    qrToken: row.qr_token,
    qrTokenVersion: row.qr_token_version,
  };
}

export function mapOrderRow(
  row: Database['public']['Tables']['orders']['Row'],
  restaurantSlug: string,
  items: Database['public']['Tables']['order_items']['Row'][]
): ScanzaOrder {
  const mappedItems: OrderLineItem[] = items.map((it) => {
    const selectedCustomizations = Array.isArray(it.customization_data)
      ? (it.customization_data as unknown as OrderLineItem['selectedCustomizations'])
      : [];
    return {
      id: it.id,
      menuItemId: it.menu_item_id || '',
      name: it.item_name,
      qty: it.quantity,
      basePrice: Number(it.base_price),
      unitPrice: Number(it.unit_price),
      dietary: (it.dietary_type as OrderLineItem['dietary']) || 'veg',
      image: it.image_url || undefined,
      customizations: (selectedCustomizations || []).map((c) => c.optionName),
      selectedCustomizations,
      specialNote: it.special_instructions || undefined,
      kitchenDone: it.kitchen_done,
    };
  });

  const createdDate = new Date(row.created_at);
  const elapsedMins = Math.max(0, Math.round((Date.now() - createdDate.getTime()) / 60000));

  return {
    id: row.id,
    orderNumber: row.order_number,
    restaurantId: row.restaurant_id,
    restaurantSlug,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    tableNumber: row.table_number,
    orderType: row.order_type,
    items: mappedItems,
    subtotal: Number(row.subtotal),
    tax: Number(row.tax_amount),
    taxPercentage: Number(row.tax_percentage),
    serviceCharge: Number(row.service_charge_amount),
    discount: Number(row.discount_amount),
    total: Number(row.total_amount),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    status: dbOrderStatusToApp(row.status),
    createdAt: createdDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    createdAtIso: row.created_at,
    estimatedReadyTime: '15–20 mins',
    elapsedMins,
    priority: row.priority,
    waiterName: row.waiter_name,
    notes: row.special_instructions || undefined,
    pickedUpAt: row.picked_up_at
      ? new Date(row.picked_up_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined,
    pickedUpBy: row.picked_up_by || undefined,
    servedAt: row.served_at
      ? new Date(row.served_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined,
    qrSessionId: row.qr_session_id || undefined,
  };
}

export function mapServiceRequestRow(
  row: Database['public']['Tables']['service_requests']['Row']
): ServiceRequestRecord {
  const history = Array.isArray(row.history)
    ? (row.history as unknown as ServiceRequestHistoryEntry[])
    : [];
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    typeId: row.request_type,
    label: row.label,
    tableNumber: row.table_number,
    note: row.message || undefined,
    createdAt: new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    status: row.status as ServiceRequestStatus,
    assignedWaiterId: row.assigned_to || undefined,
    assignedWaiterName: row.assigned_waiter_name || undefined,
    acceptedAt: row.accepted_at
      ? new Date(row.accepted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined,
    completedAt: row.completed_at
      ? new Date(row.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined,
    history,
  };
}

export function mapMemberRowToStaff(
  row: Database['public']['Tables']['restaurant_members']['Row']
): StaffMember {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    employeeId: row.employee_code || `EMP-${row.id.slice(0, 4).toUpperCase()}`,
    name: row.display_name || row.email.split('@')[0] || 'Team Member',
    role: dbRoleToStaffRole(row.role),
    status: row.status === 'active' ? 'On Duty' : 'Off Duty',
    isActive: row.status === 'active',
    availability: row.status === 'active' ? 'Available' : 'Unavailable',
    shift: row.shift,
    phone: row.phone,
    email: row.email,
    zone: (row.zone as StaffMember['zone']) || 'Main Dining',
    joinedDate: row.created_at.slice(0, 10),
    attendancePct: row.attendance_pct,
    performanceScore: row.performance_score,
    completedTasksCount: row.completed_tasks_count,
  };
}

export function mapReviewRow(
  row: Database['public']['Tables']['reviews']['Row']
): ReviewRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    orderId: row.order_id || undefined,
    customerName: row.customer_name,
    orderNumber: row.order_number,
    date: row.created_at.slice(0, 10),
    overall: row.overall,
    food: row.food,
    service: row.service,
    ambience: row.ambience,
    comment: row.comment,
    reply: row.reply || undefined,
    resolved: row.resolved,
    flagged: row.flagged,
    verifiedPurchase: row.verified_purchase,
    moderationStatus: row.moderation_status,
    reportReason: row.report_reason || undefined,
  };
}

export function mapActivityLogRow(
  row: Database['public']['Tables']['activity_logs']['Row']
): ActivityLogRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    user: row.actor_name,
    action: row.action,
    module: row.module,
    timestamp: new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    details: row.details,
  };
}
