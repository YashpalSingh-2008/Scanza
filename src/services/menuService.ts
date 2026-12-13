import { getSupabaseClient } from '../lib/supabase';
import type { Database, Json } from '../lib/supabaseTypes';
import type { MenuCategory, MenuItem } from '../types/scanza';
import {
  formatBackendError,
  mapCategoryRow,
  mapMenuItemRow,
  type BackendResult,
} from './serviceUtils';

export const menuService = {
  async fetchCategories(restaurantId: string): Promise<BackendResult<MenuCategory[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('menu_categories')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('display_order', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load menu categories.') };
      }
      return { ok: true, data: (data || []).map(mapCategoryRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load menu categories.') };
    }
  },

  async createCategory(input: {
    restaurantId: string;
    name: string;
    description: string;
    displayOrder: number;
  }): Promise<BackendResult<MenuCategory>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('menu_categories')
        .insert({
          restaurant_id: input.restaurantId,
          name: input.name.trim(),
          description: input.description.trim(),
          display_order: input.displayOrder,
          is_active: true,
        })
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create category.') };
      }
      return { ok: true, data: mapCategoryRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create category.') };
    }
  },

  async updateCategory(
    categoryId: string,
    patch: Partial<MenuCategory>
  ): Promise<BackendResult<MenuCategory>> {
    try {
      const client = getSupabaseClient();
      const dbPatch: Database['public']['Tables']['menu_categories']['Update'] = {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
        ...(patch.visible !== undefined ? { is_active: patch.visible } : {}),
        ...(patch.displayOrder !== undefined ? { display_order: patch.displayOrder } : {}),
        ...(patch.badge !== undefined ? { badge: patch.badge || null } : {}),
      };
      const { data, error } = await client
        .from('menu_categories')
        .update(dbPatch)
        .eq('id', categoryId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update category.') };
      }
      return { ok: true, data: mapCategoryRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update category.') };
    }
  },

  async deleteCategory(categoryId: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.from('menu_categories').delete().eq('id', categoryId);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to delete category.') };
      }
      return { ok: true, data: null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to delete category.') };
    }
  },

  async fetchMenuItems(restaurantId: string): Promise<BackendResult<MenuItem[]>> {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('menu_items')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('display_order', { ascending: true });
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to load menu items.') };
      }
      return { ok: true, data: (data || []).map(mapMenuItemRow) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to load menu items.') };
    }
  },

  async createMenuItem(
    item: Omit<MenuItem, 'id' | 'displayOrder' | 'popularity' | 'ordersThisWeek'> & {
      displayOrder: number;
    }
  ): Promise<BackendResult<MenuItem>> {
    try {
      const client = getSupabaseClient();
      let resolvedCategoryId = item.categoryId;
      if (!resolvedCategoryId) {
        const existingCats = await client
          .from('menu_categories')
          .select('id')
          .eq('restaurant_id', item.restaurantId)
          .order('display_order', { ascending: true })
          .limit(1);
        if (existingCats.data && existingCats.data.length > 0) {
          resolvedCategoryId = existingCats.data[0].id;
        } else {
          const catRes = await client
            .from('menu_categories')
            .insert({
              restaurant_id: item.restaurantId,
              name: 'Signature Dishes',
              description: 'Prepared fresh to order',
              display_order: 1,
              is_active: true,
            })
            .select('id')
            .single();
          if (catRes.error || !catRes.data) {
            return {
              ok: false,
              error: formatBackendError(catRes.error, 'Create a category before adding menu items.'),
            };
          }
          resolvedCategoryId = catRes.data.id;
        }
      }

      const { data, error } = await client
        .from('menu_items')
        .insert({
          restaurant_id: item.restaurantId,
          category_id: resolvedCategoryId,
          name: item.name.trim(),
          description: item.description.trim(),
          price: item.price,
          image_url: item.image,
          is_available: item.available,
          is_vegetarian: item.dietary === 'veg',
          is_vegan: Boolean(item.isVegan),
          dietary_type: item.dietary,
          is_spicy: item.spiceLevel ? item.spiceLevel !== 'none' : false,
          spice_level: item.spiceLevel || 'none',
          is_bestseller: item.bestseller,
          is_featured: item.featured,
          preparation_time: item.prepTimeMins,
          display_order: item.displayOrder,
          customizations: (item.customizations || []) as unknown as Json,
          availability_schedule: (item.availabilitySchedule || null) as unknown as Json,
          tags: (item.tags || []) as unknown as Json,
          ingredients: (item.ingredients || []) as unknown as Json,
          allergens: (item.allergens || []) as unknown as Json,
        })
        .select('*')
        .single();

      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to create menu item.') };
      }
      return { ok: true, data: mapMenuItemRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to create menu item.') };
    }
  },

  async updateMenuItem(itemId: string, patch: Partial<MenuItem>): Promise<BackendResult<MenuItem>> {
    try {
      const client = getSupabaseClient();
      const dbPatch: Database['public']['Tables']['menu_items']['Update'] = {
        ...(patch.categoryId !== undefined ? { category_id: patch.categoryId } : {}),
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
        ...(patch.price !== undefined ? { price: patch.price } : {}),
        ...(patch.image !== undefined ? { image_url: patch.image } : {}),
        ...(patch.available !== undefined ? { is_available: patch.available } : {}),
        ...(patch.dietary !== undefined
          ? { dietary_type: patch.dietary, is_vegetarian: patch.dietary === 'veg' }
          : {}),
        ...(patch.isVegan !== undefined ? { is_vegan: patch.isVegan } : {}),
        ...(patch.prepTimeMins !== undefined ? { preparation_time: patch.prepTimeMins } : {}),
        ...(patch.displayOrder !== undefined ? { display_order: patch.displayOrder } : {}),
        ...(patch.bestseller !== undefined ? { is_bestseller: patch.bestseller } : {}),
        ...(patch.featured !== undefined ? { is_featured: patch.featured } : {}),
        ...(patch.availabilitySchedule !== undefined
          ? { availability_schedule: (patch.availabilitySchedule || null) as unknown as Json }
          : {}),
        ...(patch.customizations !== undefined
          ? { customizations: patch.customizations as unknown as Json }
          : {}),
      };

      const { data, error } = await client
        .from('menu_items')
        .update(dbPatch)
        .eq('id', itemId)
        .select('*')
        .single();
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to update menu item.') };
      }
      return { ok: true, data: mapMenuItemRow(data) };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to update menu item.') };
    }
  },

  async deleteMenuItem(itemId: string): Promise<BackendResult<null>> {
    try {
      const client = getSupabaseClient();
      const { error } = await client.from('menu_items').delete().eq('id', itemId);
      if (error) {
        return { ok: false, error: formatBackendError(error, 'Failed to delete menu item.') };
      }
      return { ok: true, data: null };
    } catch (err) {
      return { ok: false, error: formatBackendError(err, 'Failed to delete menu item.') };
    }
  },
};
