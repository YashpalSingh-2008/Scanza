import { getSupabaseClient } from '../lib/supabase';
import type { Database } from '../lib/supabaseTypes';
import type {
  BillingCycle,
  PaymentMethod,
  SubscriptionInvoice,
  SubscriptionPlanId,
  TransactionRecord,
} from '../types/scanza';
import { formatBackendError, type BackendResult } from './serviceUtils';

function mapTransactionRow(
  row: Database['public']['Tables']['payment_transactions']['Row']
): TransactionRecord {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    reference: row.reference_code,
    orderNumber: row.order_number,
    customerName: 'Table Guest',
    tableNumber: row.table_number,
    amount: Number(row.amount || 0),
    tax: Number(row.tax_amount || 0),
    discount: 0,
    method: row.payment_method,
    status: row.status === 'refunded' ? 'Refunded' : row.status === 'settled' ? 'Paid' : 'Pending',
    timestamp: new Date(row.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

function mapInvoiceRow(
  row: Database['public']['Tables']['subscription_invoices']['Row'],
  restaurantName = ''
): SubscriptionInvoice {
  const meta = (row.metadata || {}) as Record<string, unknown>;
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    restaurantName: restaurantName || 'Restaurant',
    planId: row.plan_slug,
    invoiceType: row.invoice_type,
    addonId: row.addon_id,
    billingCycle: row.billing_cycle,
    amountInr: Number(row.amount_inr || 0),
    subtotalInr: typeof meta.subtotalInr === 'number' ? meta.subtotalInr : Number(row.amount_inr || 0),
    taxRatePct: typeof meta.taxRatePct === 'number' ? meta.taxRatePct : 0,
    taxAmountInr: typeof meta.taxAmountInr === 'number' ? meta.taxAmountInr : 0,
    paymentMode: meta.paymentMode === 'live' ? 'live' : 'test',
    failureReason: row.failure_reason || undefined,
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
    reference: row.provider_payment_id || row.provider_order_id || row.id.slice(0, 8).toUpperCase(),
  };
}

export interface RazorpayCheckoutOrderResponse {
  configured: boolean;
  orderId?: string;
  amountPaise?: number;
  amountInr?: number;
  subtotalInr?: number;
  taxRatePct?: number;
  taxAmountInr?: number;
  paymentMode?: 'test' | 'live';
  currency?: string;
  keyId?: string;
  invoiceId?: string;
  invoiceType?: 'subscription' | 'upgrade' | 'renewal' | 'addon';
  planName?: string;
  restaurantName?: string;
  prefillEmail?: string;
  code?: string;
  error?: string;
}

export const paymentService = {
  async fetchTransactions(restaurantId: string): Promise<BackendResult<TransactionRecord[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('payment_transactions')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(120);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load payment ledger.') };
      }
      return { ok: true, data: (data || []).map(mapTransactionRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load payment ledger.') };
    }
  },

  async settleOrderBill(input: {
    restaurantId: string;
    orderId: string;
    method: PaymentMethod;
    reference?: string;
  }): Promise<BackendResult<TransactionRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('settle_order_bill', {
        p_restaurant_id: input.restaurantId,
        p_order_id: input.orderId,
        p_payment_method: input.method,
        p_reference: input.reference || null,
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to settle order bill.') };
      }
      return { ok: true, data: mapTransactionRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to settle order bill.') };
    }
  },

  async refundTransaction(input: {
    restaurantId: string;
    transactionId: string;
    reason?: string;
  }): Promise<BackendResult<TransactionRecord>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc('refund_payment_transaction', {
        p_restaurant_id: input.restaurantId,
        p_transaction_id: input.transactionId,
        p_reason: input.reason || '',
      });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to process refund.') };
      }
      return { ok: true, data: mapTransactionRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to process refund.') };
    }
  },

  async fetchInvoices(
    restaurantId: string,
    restaurantName: string
  ): Promise<BackendResult<SubscriptionInvoice[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('subscription_invoices')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load billing invoices.') };
      }
      return { ok: true, data: (data || []).map((row) => mapInvoiceRow(row, restaurantName)) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load billing invoices.') };
    }
  },

  async fetchInvoiceById(
    invoiceId: string,
    restaurantName = ''
  ): Promise<BackendResult<SubscriptionInvoice | null>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('subscription_invoices')
        .select('*')
        .eq('id', invoiceId)
        .maybeSingle();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to fetch invoice status.') };
      }
      return { ok: true, data: data ? mapInvoiceRow(data, restaurantName) : null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to fetch invoice status.') };
    }
  },

  async createRazorpaySubscriptionCheckout(input: {
    restaurantId: string;
    planSlug?: SubscriptionPlanId;
    billingCycle: BillingCycle;
    invoiceType?: 'subscription' | 'upgrade' | 'renewal' | 'addon';
    addonSlug?: string;
    quantity?: number;
  }): Promise<BackendResult<RazorpayCheckoutOrderResponse>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.functions.invoke('create-subscription-checkout', {
        body: {
          restaurantId: input.restaurantId,
          planSlug: input.planSlug,
          billingCycle: input.billingCycle,
          invoiceType: input.invoiceType || 'subscription',
          addonSlug: input.addonSlug,
          quantity: input.quantity,
        },
      });
      if (error) {
        // FunctionsHttpError may embed a 503 JSON body when RAZORPAY secrets are unset
        const context = (error as { context?: Response }).context;
        if (context && typeof context.json === 'function') {
          try {
            const parsed = (await context.json()) as RazorpayCheckoutOrderResponse;
            if (parsed.error) {
              return { ok: false, error: parsed.error, code: parsed.code };
            }
          } catch {
            // fallback below
          }
        }
        return {
          ok: false,
          error: formatBackendError(error, 'Checkout Edge Function unavailable or unconfigured.'),
        };
      }
      const res = data as RazorpayCheckoutOrderResponse;
      if (!res?.configured || !res.orderId) {
        return {
          ok: false,
          code: res?.code,
          error: res?.error || 'Payment gateway is not configured on the server.',
        };
      }
      return { ok: true, data: res };
    } catch (err) {
      return {
        ok: false,
        error: formatBackendError(err, 'Unable to start Razorpay checkout.'),
      };
    }
  },

  async verifyRazorpayPayment(input: {
    restaurantId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<BackendResult<{ verified: boolean; pending?: boolean; status?: string; invoiceId?: string }>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.functions.invoke('verify-razorpay-payment', {
        body: input,
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        if (context && typeof context.json === 'function') {
          try {
            const parsed = (await context.json()) as { error?: string };
            if (parsed.error) {
              return { ok: false, error: parsed.error };
            }
          } catch {
            // fallback below
          }
        }
        return { ok: false, error: formatBackendError(error, 'Server payment verification failed.') };
      }
      const res = data as {
        verified?: boolean;
        pending?: boolean;
        status?: string;
        invoiceId?: string;
        error?: string;
      };
      if (res?.pending) {
        return {
          ok: true,
          data: { verified: false, pending: true, status: res.status || 'created', invoiceId: res.invoiceId },
          info: res.error || 'Payment confirmation pending from bank.',
        };
      }
      if (!res?.verified) {
        return { ok: false, error: res?.error || 'Payment signature could not be verified.' };
      }
      return { ok: true, data: { verified: true, invoiceId: res.invoiceId } };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Server payment verification failed.') };
    }
  },
};
