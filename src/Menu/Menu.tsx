import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Circle,
  ClipboardList,
  Clock,
  Droplets,
  ExternalLink,
  Flame,
  Info,
  Leaf,
  MapPin,
  Minus,
  Phone,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { getRestaurantMenuBySlug } from './menuData.ts';
import type {
  BorderRadiusScale,
  ButtonStyle,
  CartItem,
  CustomerMenuProps,
  CustomizationGroup,
  DemoOrder,
  DietaryFilter,
  DietaryType,
  MenuCategory,
  MenuItem,
  OrderStatus,
  RestaurantInfo,
  RestaurantTheme,
  SelectedCustomization,
  ServiceIconType,
  ServiceRequestOption,
  ServiceRequestRecord,
  SpiceLevel,
} from './menuTypes.ts';
import './Menu.css';

/* ============================================================================
   Helpers
   ============================================================================ */

const RADIUS_MAP: Record<BorderRadiusScale, string> = {
  none: '0px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '22px',
};

const BUTTON_RADIUS_MAP: Record<ButtonStyle, string> = {
  pill: '999px',
  rounded: '10px',
  sharp: '4px',
};

const ORDER_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'placed', label: 'Order Received' },
  { status: 'confirmed', label: 'Confirmed by Kitchen' },
  { status: 'preparing', label: 'Being Prepared' },
  { status: 'ready', label: 'Ready to Serve' },
  { status: 'served', label: 'Served at Table' },
];

function formatPrice(amount: number, restaurant: RestaurantInfo): string {
  const { currencySymbol, locale } = restaurant.settings;
  const formatted = new Intl.NumberFormat(locale || 'en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${currencySymbol}${formatted}`;
}

function buildThemeStyle(theme: RestaurantTheme): React.CSSProperties {
  return {
    ['--sm-primary' as string]: theme.primaryColor,
    ['--sm-secondary' as string]: theme.secondaryColor,
    ['--sm-accent' as string]: theme.accentColor,
    ['--sm-bg' as string]: theme.backgroundColor,
    ['--sm-surface' as string]: theme.surfaceColor,
    ['--sm-text' as string]: theme.textColor,
    ['--sm-muted' as string]: theme.mutedTextColor,
    ['--sm-border' as string]: theme.borderColor || '#E5E1D8',
    ['--sm-font' as string]: theme.fontFamily,
    ['--sm-heading-font' as string]: theme.headingFontFamily || theme.fontFamily,
    ['--sm-radius' as string]: RADIUS_MAP[theme.borderRadius] || '16px',
    ['--sm-btn-radius' as string]: BUTTON_RADIUS_MAP[theme.buttonStyle] || '999px',
  };
}

function buildCartKey(
  itemId: string,
  customizations: SelectedCustomization[],
  instructions?: string
): string {
  const optionSignature = customizations
    .map((c) => `${c.groupId}:${c.optionId}`)
    .sort()
    .join('|');
  const noteSignature = (instructions || '').trim().toLowerCase();
  return `${itemId}__${optionSignature}__${noteSignature}`;
}

function getSpiceLabel(level?: SpiceLevel): string | null {
  if (!level || level === 'none') return null;
  if (level === 'mild') return 'Mild';
  if (level === 'medium') return 'Medium Spice';
  if (level === 'hot') return 'Spicy';
  return 'Extra Spicy';
}

function renderServiceIcon(icon: ServiceIconType) {
  switch (icon) {
    case 'droplets':
      return <Droplets size={18} />;
    case 'receipt':
      return <Receipt size={18} />;
    case 'utensils':
      return <Utensils size={18} />;
    case 'sparkles':
      return <Sparkles size={18} />;
    case 'bell':
    default:
      return <Bell size={18} />;
  }
}

/* ============================================================================
   Internal Reusable UI Components
   ============================================================================ */

const MenuImage: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div className="sm-img-fallback" role="img" aria-label={alt}>
        <UtensilsCrossed size={20} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
};

const DietaryMark: React.FC<{ dietary: DietaryType }> = ({ dietary }) => {
  const label =
    dietary === 'veg' ? 'Vegetarian' : dietary === 'egg' ? 'Contains Egg' : 'Non-Vegetarian';
  return (
    <span
      className={`sm-dietary-mark ${dietary}`}
      title={label}
      aria-label={label}
    />
  );
};

/* ============================================================================
   Item Detail & Dynamic Customization Sheet
   ============================================================================ */

interface ItemDetailSheetProps {
  item: MenuItem;
  restaurant: RestaurantInfo;
  onClose: () => void;
  onAddToCart: (
    item: MenuItem,
    quantity: number,
    customizations: SelectedCustomization[],
    specialInstructions: string
  ) => void;
}

const ItemDetailSheet: React.FC<ItemDetailSheetProps> = ({
  item,
  restaurant,
  onClose,
  onAddToCart,
}) => {
  const groups = item.customizationGroups || [];

  const [selections, setSelections] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    groups.forEach((group) => {
      const defaults = group.options
        .filter((opt) => opt.isDefault && opt.isAvailable)
        .map((opt) => opt.id);
      if (defaults.length > 0) {
        initial[group.id] =
          group.selectionType === 'single' ? [defaults[0]] : defaults.slice(0, group.maxSelection);
      } else if (group.required && group.selectionType === 'single') {
        const firstAvailable = group.options.find((opt) => opt.isAvailable);
        initial[group.id] = firstAvailable ? [firstAvailable.id] : [];
      } else {
        initial[group.id] = [];
      }
    });
    return initial;
  });

  const [quantity, setQuantity] = useState(1);
  const [instructions, setInstructions] = useState('');

  const handleToggleOption = (group: CustomizationGroup, optionId: string) => {
    setSelections((prev) => {
      const current = prev[group.id] || [];
      if (group.selectionType === 'single') {
        if (current.includes(optionId) && !group.required && group.minSelection === 0) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [optionId] };
      }

      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) };
      }
      if (group.maxSelection > 0 && current.length >= group.maxSelection) {
        return prev;
      }
      return { ...prev, [group.id]: [...current, optionId] };
    });
  };

  const selectedCustomizations: SelectedCustomization[] = useMemo(() => {
    const list: SelectedCustomization[] = [];
    groups.forEach((group) => {
      const chosenIds = selections[group.id] || [];
      chosenIds.forEach((optId) => {
        const opt = group.options.find((o) => o.id === optId);
        if (opt) {
          list.push({
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            optionName: opt.name,
            priceDelta: opt.priceDelta,
          });
        }
      });
    });
    return list;
  }, [groups, selections]);

  const missingRequiredGroup = useMemo(() => {
    return groups.find((group) => {
      const count = (selections[group.id] || []).length;
      const minReq = group.required ? Math.max(1, group.minSelection) : group.minSelection;
      return count < minReq;
    });
  }, [groups, selections]);

  const unitPrice =
    item.price + selectedCustomizations.reduce((sum, c) => sum + c.priceDelta, 0);
  const totalPrice = unitPrice * quantity;
  const spiceLabel = getSpiceLabel(item.spiceLevel);

  return (
    <motion.div
      className="sm-backdrop centered"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="sm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        initial={{ y: 40, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-detail-hero">
          <MenuImage src={item.image} alt={item.name} />
          <button
            type="button"
            className="sm-detail-close-float"
            onClick={onClose}
            aria-label="Close item details"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sm-sheet-body">
          <div className="sm-item-badges">
            <DietaryMark dietary={item.dietary} />
            {item.isBestseller && (
              <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>
            )}
            {item.isVegan && (
              <span className="sm-tag-pill sm-tag-vegan">
                <Leaf size={11} /> Vegan
              </span>
            )}
            {spiceLabel && (
              <span className="sm-tag-pill sm-tag-spice">
                <Flame size={11} /> {spiceLabel}
              </span>
            )}
          </div>

          <h2 className="sm-detail-title">{item.name}</h2>
          <p className="sm-detail-desc">{item.fullDescription || item.description}</p>

          <div className="sm-meta-chips">
            <span className="sm-meta-chip">
              <strong>{formatPrice(item.price, restaurant)}</strong> base price
            </span>
            {restaurant.settings.showRatings && item.rating && (
              <span className="sm-meta-chip">
                <Star size={13} fill="currentColor" /> {item.rating.toFixed(1)}
              </span>
            )}
            {restaurant.settings.showPreparationTime && item.prepTime && (
              <span className="sm-meta-chip">
                <Clock size={13} /> {item.prepTime}
              </span>
            )}
            {item.calories && (
              <span className="sm-meta-chip">{item.calories} kcal</span>
            )}
          </div>

          {groups.map((group) => {
            const selectedIds = selections[group.id] || [];
            const isSingle = group.selectionType === 'single';
            return (
              <div key={group.id} className="sm-custom-group">
                <div className="sm-custom-group-head">
                  <div>
                    <h3 className="sm-custom-group-name">{group.name}</h3>
                    <p className="sm-custom-group-sub">
                      {group.description ||
                        (isSingle
                          ? 'Choose 1 option'
                          : `Select up to ${group.maxSelection} option${
                              group.maxSelection > 1 ? 's' : ''
                            }`)}
                    </p>
                  </div>
                  <span
                    className={`sm-req-badge ${group.required ? 'required' : 'optional'}`}
                  >
                    {group.required ? 'Required' : 'Optional'}
                  </span>
                </div>

                {group.options.map((opt) => {
                  const isSelected = selectedIds.includes(opt.id);
                  const reachedMax =
                    !isSingle &&
                    !isSelected &&
                    group.maxSelection > 0 &&
                    selectedIds.length >= group.maxSelection;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`sm-custom-option ${isSelected ? 'selected' : ''}`}
                      disabled={!opt.isAvailable || reachedMax}
                      onClick={() => handleToggleOption(group, opt.id)}
                      aria-pressed={isSelected}
                    >
                      <span className="sm-custom-opt-left">
                        {isSelected ? (
                          <CheckCircle2 size={18} color="var(--sm-primary)" />
                        ) : (
                          <Circle size={18} color="var(--sm-muted)" />
                        )}
                        {opt.dietary && <DietaryMark dietary={opt.dietary} />}
                        <span className="sm-custom-opt-name">
                          {opt.name}
                          {!opt.isAvailable ? ' (Sold Out)' : ''}
                        </span>
                      </span>
                      <span className="sm-custom-opt-price">
                        {opt.priceDelta > 0
                          ? `+${formatPrice(opt.priceDelta, restaurant)}`
                          : 'Included'}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {item.ingredients && item.ingredients.length > 0 && (
            <div className="sm-detail-block">
              <h4 className="sm-detail-block-title">Key Ingredients</h4>
              <div className="sm-ingredients-list">
                {item.ingredients.map((ing) => (
                  <span key={ing} className="sm-ingredient-pill">
                    {ing}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.allergens && item.allergens.length > 0 && (
            <div className="sm-detail-block">
              <h4 className="sm-detail-block-title">Allergens</h4>
              <p className="sm-detail-desc" style={{ marginBottom: 0 }}>
                Contains: {item.allergens.join(', ')}
              </p>
            </div>
          )}

          <div className="sm-detail-block">
            <label htmlFor="sm-item-instructions" className="sm-detail-block-title" style={{ display: 'block' }}>
              Cooking Instructions (Optional)
            </label>
            <textarea
              id="sm-item-instructions"
              className="sm-textarea"
              placeholder="e.g., No onions, sauce on the side, mild spice..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              maxLength={180}
            />
          </div>
        </div>

        <div className="sm-sheet-footer">
          {missingRequiredGroup && (
            <p
              style={{
                margin: '0 0 8px',
                fontSize: 12,
                color: '#b91c1c',
                fontWeight: 600,
              }}
            >
              Please complete required selection: {missingRequiredGroup.name}
            </p>
          )}
          <div className="sm-detail-footer-row">
            <div className="sm-qty-box" aria-label="Quantity">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
              >
                <Minus size={16} />
              </button>
              <span>{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Increase quantity"
              >
                <Plus size={16} />
              </button>
            </div>

            <button
              type="button"
              className="sm-primary-btn"
              disabled={
                !item.isAvailable ||
                !restaurant.settings.allowOrdering ||
                Boolean(missingRequiredGroup)
              }
              onClick={() => {
                onAddToCart(item, quantity, selectedCustomizations, instructions.trim());
                onClose();
              }}
            >
              {!item.isAvailable
                ? 'Currently Unavailable'
                : `Add to Order · ${formatPrice(totalPrice, restaurant)}`}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

/* ============================================================================
   Main Customer Menu Engine
   ============================================================================ */

export const Menu: React.FC<CustomerMenuProps> = ({
  restaurantSlug,
  tableNumber: tableNumberProp,
  menuPayload,
  isLoading = false,
  error = null,
  onPlaceOrder,
  onServiceRequest,
}) => {
  const params = useParams<{ slug?: string }>();
  const [searchParams] = useSearchParams();

  const resolvedSlug = restaurantSlug || params.slug;
  const payload = useMemo(
    () => (menuPayload !== undefined ? menuPayload : getRestaurantMenuBySlug(resolvedSlug)),
    [menuPayload, resolvedSlug]
  );

  const restaurant = payload?.restaurant;
  const rawTable = tableNumberProp || searchParams.get('table') || payload?.defaultTableNumber || '01';
  // Note: URL-provided table numbers are display hints only; the backend must validate
  // table tokens/signatures before accepting real production orders.
  const tableNumber = rawTable.trim().slice(0, 12);

  // Interactive UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilter>('all');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [orders, setOrders] = useState<DemoOrder[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequestRecord[]>([]);
  const [serviceNote, setServiceNote] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isServiceOpen, setIsServiceOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Lock background scroll & support Escape key when any overlay is open
  const anyOverlayOpen =
    Boolean(selectedItem) || isCartOpen || isOrdersOpen || isServiceOpen || isInfoOpen;

  useEffect(() => {
    if (!anyOverlayOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedItem(null);
        setIsCartOpen(false);
        setIsOrdersOpen(false);
        setIsServiceOpen(false);
        setIsInfoOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [anyOverlayOpen]);

  // Visible sorted categories
  const visibleCategories: MenuCategory[] = useMemo(() => {
    if (!payload) return [];
    return [...payload.categories]
      .filter((c) => c.isVisible)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [payload]);

  // Filtered menu items
  const filteredItems: MenuItem[] = useMemo(() => {
    if (!payload) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...payload.items]
      .filter((item) => {
        if (dietaryFilter === 'veg' && item.dietary !== 'veg') return false;
        if (dietaryFilter === 'vegan' && !item.isVegan) return false;
        if (dietaryFilter === 'non-veg' && item.dietary !== 'non-veg') return false;
        if (dietaryFilter === 'bestseller' && !item.isBestseller) return false;

        if (!q) return true;
        const inName = item.name.toLowerCase().includes(q);
        const inDesc = item.description.toLowerCase().includes(q);
        const inTags = (item.tags || []).some((t) => t.toLowerCase().includes(q));
        const inIngredients = (item.ingredients || []).some((i) => i.toLowerCase().includes(q));
        return inName || inDesc || inTags || inIngredients;
      })
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [payload, searchQuery, dietaryFilter]);

  // Group filtered items by category
  const categorizedSections = useMemo(() => {
    return visibleCategories
      .map((category) => ({
        category,
        items: filteredItems.filter((item) => item.categoryId === category.id),
      }))
      .filter((section) => section.items.length > 0);
  }, [visibleCategories, filteredItems]);

  // Featured items (shown when no search/filter is active)
  const featuredItems = useMemo(() => {
    if (!payload || searchQuery.trim() || dietaryFilter !== 'all') return [];
    return payload.items
      .filter((item) => (item.isFeatured || item.isBestseller) && item.isAvailable)
      .slice(0, 6);
  }, [payload, searchQuery, dietaryFilter]);

  // Track active category on scroll
  useEffect(() => {
    if (categorizedSections.length === 0) return;
    if (!activeCategoryId || !categorizedSections.some((s) => s.category.id === activeCategoryId)) {
      setActiveCategoryId(categorizedSections[0].category.id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target) {
          const catId = visible.target.getAttribute('data-category-id');
          if (catId) setActiveCategoryId(catId);
        }
      },
      { rootMargin: '-200px 0px -60% 0px', threshold: 0.05 }
    );

    categorizedSections.forEach(({ category }) => {
      const el = sectionRefs.current[category.id];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [categorizedSections]);

  // Cart calculations
  const cartCount = useMemo(() => cart.reduce((sum, c) => sum + c.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((sum, c) => sum + c.unitPrice * c.quantity, 0),
    [cart]
  );
  const gstPercentage = restaurant?.settings.gstPercentage ?? 0;
  const serviceChargePct = restaurant?.settings.serviceChargePercentage ?? 0;
  const taxAmount = Math.round(subtotal * (gstPercentage / 100) * 100) / 100;
  const serviceChargeAmount = Math.round(subtotal * (serviceChargePct / 100) * 100) / 100;
  const grandTotal = subtotal + taxAmount + serviceChargeAmount;

  const getItemCartQty = (menuItemId: string): number =>
    cart
      .filter((entry) => entry.menuItemId === menuItemId)
      .reduce((sum, entry) => sum + entry.quantity, 0);

  const handleAddToCart = (
    item: MenuItem,
    quantity: number,
    selectedCustomizations: SelectedCustomization[],
    specialInstructions: string
  ) => {
    const cartKey = buildCartKey(item.id, selectedCustomizations, specialInstructions);
    const unitPrice =
      item.price + selectedCustomizations.reduce((sum, c) => sum + c.priceDelta, 0);

    setCart((prev) => {
      const existing = prev.find((entry) => entry.cartKey === cartKey);
      if (existing) {
        return prev.map((entry) =>
          entry.cartKey === cartKey
            ? { ...entry, quantity: entry.quantity + quantity }
            : entry
        );
      }
      return [
        ...prev,
        {
          cartKey,
          menuItemId: item.id,
          name: item.name,
          image: item.image,
          dietary: item.dietary,
          basePrice: item.price,
          unitPrice,
          quantity,
          selectedCustomizations,
          specialInstructions: specialInstructions || undefined,
        },
      ];
    });
    showToast(`Added ${item.name} to your order`);
  };

  const handleQuickAdd = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (item.customizationGroups && item.customizationGroups.length > 0) {
      setSelectedItem(item);
      return;
    }
    handleAddToCart(item, 1, [], '');
  };

  const handleQuickDecrement = (menuItemId: string) => {
    setCart((prev) => {
      const idx = [...prev].reverse().findIndex((e) => e.menuItemId === menuItemId);
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      const target = prev[realIdx];
      if (target.quantity <= 1) {
        return prev.filter((_, i) => i !== realIdx);
      }
      return prev.map((entry, i) =>
        i === realIdx ? { ...entry, quantity: entry.quantity - 1 } : entry
      );
    });
  };

  const updateCartQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.cartKey === cartKey ? { ...entry, quantity: entry.quantity + delta } : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const handlePlaceDemoOrder = async () => {
    if (!restaurant || cart.length === 0 || isSubmittingOrder) return;
    setIsSubmittingOrder(true);

    const newOrder: DemoOrder = {
      id: `ord_${Date.now()}`,
      orderNumber: `SCZ-${Math.floor(1000 + Math.random() * 9000)}`,
      restaurantId: restaurant.id,
      restaurantSlug: restaurant.slug,
      tableNumber,
      items: cart,
      notes: orderNotes.trim(),
      subtotal,
      taxAmount,
      taxPercentage: gstPercentage,
      serviceChargeAmount,
      total: grandTotal,
      status: 'placed',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      estimatedReadyTime: restaurant.estimatedPrepTime,
      isDemo: !onPlaceOrder,
    };

    try {
      const result = onPlaceOrder ? await onPlaceOrder(newOrder) : newOrder;
      setOrders((prev) => [result || newOrder, ...prev]);
      setCart([]);
      setOrderNotes('');
      setIsCartOpen(false);
      setIsOrdersOpen(true);
      showToast(`Order ${newOrder.orderNumber} placed for Table ${tableNumber}`);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const advanceDemoOrderStatus = (orderId: string) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const idx = ORDER_STEPS.findIndex((s) => s.status === order.status);
        if (idx === -1 || idx >= ORDER_STEPS.length - 1) return order;
        return { ...order, status: ORDER_STEPS[idx + 1].status };
      })
    );
  };

  const handleSendServiceRequest = async (option: ServiceRequestOption) => {
    const record: ServiceRequestRecord = {
      id: `srv_${Date.now()}`,
      typeId: option.id,
      label: option.label,
      tableNumber,
      note: serviceNote.trim() || undefined,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sent',
    };

    if (onServiceRequest) {
      await onServiceRequest(record);
    }
    setServiceRequests((prev) => [record, ...prev]);
    setServiceNote('');
    showToast(`${option.label} sent for Table ${tableNumber}`);
  };

  const scrollToCategory = (categoryId: string) => {
    setActiveCategoryId(categoryId);
    const el = sectionRefs.current[categoryId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  /* ==========================================================================
     Loading & Not-Found States
     ========================================================================== */

  if (isLoading) {
    return (
      <div className="scanza-menu-root">
        <div className="sm-container" style={{ paddingTop: 24 }}>
          <div className="sm-skeleton" style={{ height: 58, marginBottom: 16 }} />
          <div className="sm-skeleton" style={{ height: 240, marginBottom: 20 }} />
          <div className="sm-items-grid">
            <div className="sm-skeleton" style={{ height: 140 }} />
            <div className="sm-skeleton" style={{ height: 140 }} />
            <div className="sm-skeleton" style={{ height: 140 }} />
            <div className="sm-skeleton" style={{ height: 140 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !restaurant || !payload) {
    return (
      <div className="scanza-menu-root">
        <div className="sm-container" style={{ paddingTop: 48 }}>
          <div className="sm-empty-state">
            <Store size={36} color="var(--sm-muted)" />
            <h3>{error ? 'Unable to load menu' : 'Restaurant menu not found'}</h3>
            <p>
              {error ||
                'This QR code does not match an active SCANZA restaurant menu. Please scan the table code again or ask your server.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const themeStyle = buildThemeStyle(restaurant.theme);
  const rootClasses = [
    'scanza-menu-root',
    `sm-layout-${restaurant.settings.layout}`,
    `sm-card-${restaurant.theme.cardStyle}`,
  ].join(' ');
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });

  return (
    <div className={rootClasses} style={themeStyle}>
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            className="sm-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
          >
            <Check size={16} />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky Header */}
      <header className="sm-header">
        <div className="sm-container sm-header-inner">
          <div className="sm-brand">
            <div className="sm-monogram" aria-hidden="true">
              {restaurant.logoUrl ? (
                <MenuImage src={restaurant.logoUrl} alt={restaurant.name} />
              ) : (
                restaurant.monogram
              )}
            </div>
            <div className="sm-brand-text">
              <h1 className="sm-brand-name">{restaurant.name}</h1>
              <div className="sm-brand-meta">
                <span className="sm-table-pill">Table {tableNumber}</span>
                <span className="sm-status-dot-wrap">
                  <span className={`sm-status-dot ${restaurant.isOpen ? '' : 'closed'}`} />
                  {restaurant.statusLabel || (restaurant.isOpen ? 'Open' : 'Closed')}
                </span>
              </div>
            </div>
          </div>

          <div className="sm-header-actions">
            {restaurant.settings.allowServiceRequests && (
              <button
                type="button"
                className="sm-icon-btn"
                onClick={() => setIsServiceOpen(true)}
                aria-label="Table service requests"
              >
                <Bell size={17} />
                <span className="sm-icon-btn-label">Service</span>
              </button>
            )}

            <button
              type="button"
              className="sm-icon-btn"
              onClick={() => setIsOrdersOpen(true)}
              aria-label="Track orders"
            >
              <ClipboardList size={17} />
              <span className="sm-icon-btn-label">Orders</span>
              {orders.length > 0 && <span className="sm-badge-count">{orders.length}</span>}
            </button>

            <button
              type="button"
              className="sm-icon-btn"
              onClick={() => setIsInfoOpen(true)}
              aria-label="Restaurant information"
            >
              <Info size={17} />
            </button>
          </div>
        </div>
      </header>

      {/* Restaurant Hero */}
      <section className="sm-container sm-hero-wrap" aria-label="Restaurant overview">
        <div className="sm-hero">
          <MenuImage
            src={restaurant.coverImage}
            alt={restaurant.name}
            className="sm-hero-img"
          />
          <div className="sm-hero-overlay" />
          <div className="sm-hero-content">
            <div className="sm-cuisine-row">
              {restaurant.cuisine.map((tag) => (
                <span key={tag} className="sm-cuisine-chip">
                  {tag}
                </span>
              ))}
            </div>
            <h2 className="sm-hero-headline">{restaurant.heroHeadline}</h2>
            <p className="sm-hero-subtext">{restaurant.heroSubtext}</p>
            <div className="sm-hero-stats">
              {restaurant.settings.showRatings && (
                <span className="sm-hero-stat">
                  <Star size={15} fill="#FBBF24" color="#FBBF24" />
                  <strong>{restaurant.rating.toFixed(1)}</strong> ({restaurant.reviewCount} reviews)
                </span>
              )}
              {restaurant.settings.showPreparationTime && (
                <span className="sm-hero-stat">
                  <Clock size={15} /> {restaurant.estimatedPrepTime}
                </span>
              )}
              <span className="sm-hero-stat">
                <MapPin size={15} /> {restaurant.location}
              </span>
              <button
                type="button"
                className="sm-hero-info-link"
                onClick={() => setIsInfoOpen(true)}
              >
                Hours & Info <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Search, Dietary Filters & Dynamic Category Nav */}
      <div className="sm-controls-sticky">
        <div className="sm-container">
          <div className="sm-search-filter-row">
            <div className="sm-search-box">
              <Search size={17} className="sm-search-icon" />
              <input
                type="search"
                className="sm-search-input"
                placeholder={`Search ${restaurant.name} menu...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search menu items"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="sm-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {restaurant.settings.showDietaryFilters && (
              <div className="sm-filter-pills" role="group" aria-label="Dietary filters">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'veg', label: 'Veg' },
                    { id: 'vegan', label: 'Vegan' },
                    { id: 'non-veg', label: 'Non-Veg' },
                    { id: 'bestseller', label: 'Bestsellers' },
                  ] as { id: DietaryFilter; label: string }[]
                ).map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    className={`sm-filter-pill ${dietaryFilter === filter.id ? 'active' : ''}`}
                    aria-pressed={dietaryFilter === filter.id}
                    onClick={() => setDietaryFilter(filter.id)}
                  >
                    {filter.id === 'veg' && <DietaryMark dietary="veg" />}
                    {filter.id === 'non-veg' && <DietaryMark dietary="non-veg" />}
                    {filter.id === 'vegan' && <Leaf size={13} />}
                    {filter.id === 'bestseller' && <Sparkles size={13} />}
                    {filter.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {categorizedSections.length > 0 && (
            <nav className="sm-category-nav" aria-label="Menu categories">
              {categorizedSections.map(({ category, items }) => (
                <button
                  key={category.id}
                  type="button"
                  className={`sm-cat-tab ${activeCategoryId === category.id ? 'active' : ''}`}
                  onClick={() => scrollToCategory(category.id)}
                >
                  <span>{category.name}</span>
                  <span className="sm-cat-count">{items.length}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="sm-container">
        {/* Featured Dishes Strip */}
        {featuredItems.length > 0 && (
          <section className="sm-section" aria-label="Featured dishes">
            <div className="sm-section-header">
              <div className="sm-section-title-group">
                <h2 className="sm-section-title">
                  <ChefHat size={20} color="var(--sm-primary)" />
                  Featured & Bestsellers
                </h2>
                <p className="sm-section-desc">Most ordered dishes from our kitchen</p>
              </div>
            </div>

            <div className="sm-featured-rail">
              {featuredItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="sm-featured-card"
                  onClick={() => setSelectedItem(item)}
                >
                  <div className="sm-featured-img-wrap">
                    <MenuImage src={item.image} alt={item.name} />
                  </div>
                  <div className="sm-featured-body">
                    <div className="sm-item-badges">
                      <DietaryMark dietary={item.dietary} />
                      {item.isBestseller && (
                        <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>
                      )}
                    </div>
                    <h3 className="sm-featured-title">{item.name}</h3>
                    <div className="sm-featured-footer">
                      <span className="sm-price">{formatPrice(item.price, restaurant)}</span>
                      {restaurant.settings.showRatings && item.rating && (
                        <span className="sm-rating-inline">
                          <Star size={13} fill="#F59E0B" color="#F59E0B" />
                          {item.rating.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Dynamic Category Sections */}
        {categorizedSections.length === 0 ? (
          <div className="sm-empty-state">
            <Search size={32} color="var(--sm-muted)" />
            <h3>No matching dishes found</h3>
            <p>Try clearing your search or switching dietary filters.</p>
            <button
              type="button"
              className="sm-secondary-btn"
              onClick={() => {
                setSearchQuery('');
                setDietaryFilter('all');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          categorizedSections.map(({ category, items }) => (
            <section
              key={category.id}
              className="sm-section"
              data-category-id={category.id}
              ref={(el) => {
                sectionRefs.current[category.id] = el;
              }}
            >
              <div className="sm-section-header">
                <div className="sm-section-title-group">
                  <h2 className="sm-section-title">
                    {category.name}
                    {category.badge && (
                      <span className="sm-section-badge">{category.badge}</span>
                    )}
                  </h2>
                  {category.description && (
                    <p className="sm-section-desc">{category.description}</p>
                  )}
                </div>
              </div>

              <div className="sm-items-grid">
                {items.map((item) => {
                  const qtyInCart = getItemCartQty(item.id);
                  const hasCustomizations = Boolean(
                    item.customizationGroups && item.customizationGroups.length > 0
                  );
                  const spiceLabel = getSpiceLabel(item.spiceLevel);

                  return (
                    <article
                      key={item.id}
                      className={`sm-item-card ${!item.isAvailable ? 'unavailable' : ''}`}
                    >
                      <div className="sm-item-info">
                        <div className="sm-item-badges">
                          <DietaryMark dietary={item.dietary} />
                          {item.isBestseller && (
                            <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>
                          )}
                          {item.isVegan && (
                            <span className="sm-tag-pill sm-tag-vegan">Vegan</span>
                          )}
                          {spiceLabel && (
                            <span className="sm-tag-pill sm-tag-spice">
                              <Flame size={11} /> {spiceLabel}
                            </span>
                          )}
                          {item.promo && (
                            <span className="sm-tag-pill sm-tag-promo">
                              {item.promo.label}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          className="sm-item-name-btn"
                          onClick={() => setSelectedItem(item)}
                        >
                          {item.name}
                        </button>

                        <p className="sm-item-desc">{item.description}</p>

                        <div className="sm-item-meta-row">
                          <span className="sm-price">
                            {formatPrice(item.price, restaurant)}
                            {item.promo?.originalPrice && (
                              <span className="sm-price-strike">
                                {formatPrice(item.promo.originalPrice, restaurant)}
                              </span>
                            )}
                          </span>

                          {restaurant.settings.showRatings && item.rating && (
                            <span className="sm-rating-inline">
                              <Star size={12} fill="#F59E0B" color="#F59E0B" />
                              {item.rating.toFixed(1)}
                            </span>
                          )}
                        </div>

                        {hasCustomizations && item.isAvailable && (
                          <span className="sm-customizable-hint">Customisable</span>
                        )}
                      </div>

                      <div className="sm-item-media">
                        <button
                          type="button"
                          className="sm-item-img-btn"
                          onClick={() => setSelectedItem(item)}
                          aria-label={`View details for ${item.name}`}
                        >
                          <MenuImage src={item.image} alt={item.name} />
                          {!item.isAvailable && (
                            <span className="sm-unavailable-overlay">Unavailable</span>
                          )}
                        </button>

                        {!item.isAvailable ? (
                          <button type="button" className="sm-add-btn" disabled>
                            Sold Out
                          </button>
                        ) : !restaurant.settings.allowOrdering ? (
                          <button
                            type="button"
                            className="sm-add-btn"
                            onClick={() => setSelectedItem(item)}
                          >
                            Details
                          </button>
                        ) : qtyInCart > 0 && !hasCustomizations ? (
                          <div className="sm-stepper" aria-label={`Quantity of ${item.name}`}>
                            <button
                              type="button"
                              onClick={() => handleQuickDecrement(item.id)}
                              aria-label={`Decrease quantity of ${item.name}`}
                            >
                              <Minus size={14} />
                            </button>
                            <span>{qtyInCart}</span>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(item)}
                              aria-label={`Increase quantity of ${item.name}`}
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="sm-add-btn"
                            onClick={() => handleQuickAdd(item)}
                          >
                            <Plus size={14} />
                            {qtyInCart > 0 ? `Add (${qtyInCart})` : 'Add'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}

        {/* Allergen & Dining Notice */}
        {restaurant.settings.showAllergenNotice && restaurant.allergenNotice && (
          <aside className="sm-allergen-footer" aria-label="Allergen notice">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Allergen & Dietary Information</strong>
              <span>{restaurant.allergenNotice}</span>
            </div>
          </aside>
        )}

        <footer className="sm-powered-footer">
          Digital Menu powered by <strong>SCANZA</strong> · Table {tableNumber}
        </footer>
      </main>

      {/* Floating Cart Bar */}
      <AnimatePresence>
        {cartCount > 0 && (
          <motion.div
            className="sm-floating-cart-wrap"
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
          >
            <button
              type="button"
              className="sm-floating-cart"
              onClick={() => setIsCartOpen(true)}
            >
              <span className="sm-floating-cart-left">
                <span className="sm-cart-pill-count">{cartCount}</span>
                <span>
                  <span className="sm-floating-cart-total">
                    {formatPrice(grandTotal, restaurant)}
                  </span>
                  <span className="sm-floating-cart-sub">
                    Incl. {gstPercentage}% GST · Table {tableNumber}
                  </span>
                </span>
              </span>
              <span className="sm-floating-cart-cta">
                View Cart <ShoppingBag size={17} />
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Item Detail & Customization Modal */}
      <AnimatePresence>
        {selectedItem && (
          <ItemDetailSheet
            item={selectedItem}
            restaurant={restaurant}
            onClose={() => setSelectedItem(null)}
            onAddToCart={handleAddToCart}
          />
        )}
      </AnimatePresence>

      {/* Cart & Checkout Drawer */}
      <AnimatePresence>
        {isCartOpen && (
          <motion.div
            className="sm-backdrop drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsCartOpen(false)}
          >
            <motion.div
              className="sm-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Your Order Cart"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'tween', duration: 0.24 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm-sheet-header">
                <div>
                  <h2 className="sm-sheet-title">Your Order</h2>
                  <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                    {restaurant.name} · Table {tableNumber}
                  </span>
                </div>
                <button
                  type="button"
                  className="sm-close-btn"
                  onClick={() => setIsCartOpen(false)}
                  aria-label="Close cart"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="sm-sheet-body">
                {cart.length === 0 ? (
                  <div className="sm-empty-state" style={{ marginTop: 0 }}>
                    <ShoppingBag size={32} color="var(--sm-muted)" />
                    <h3>Your plate is empty</h3>
                    <p>Explore the menu and add dishes to start your table order.</p>
                    <button
                      type="button"
                      className="sm-secondary-btn"
                      onClick={() => setIsCartOpen(false)}
                    >
                      Browse Menu
                    </button>
                  </div>
                ) : (
                  <>
                    {cart.map((entry) => (
                      <div key={entry.cartKey} className="sm-cart-item">
                        <div className="sm-cart-thumb">
                          <MenuImage src={entry.image} alt={entry.name} />
                        </div>
                        <div className="sm-cart-item-main">
                          <div className="sm-cart-item-top">
                            <h3 className="sm-cart-item-name">
                              <DietaryMark dietary={entry.dietary} />
                              {entry.name}
                            </h3>
                            <strong style={{ fontSize: 14 }}>
                              {formatPrice(entry.unitPrice * entry.quantity, restaurant)}
                            </strong>
                          </div>

                          {entry.selectedCustomizations.length > 0 && (
                            <p className="sm-cart-customs">
                              {entry.selectedCustomizations
                                .map((c) => c.optionName)
                                .join(' · ')}
                            </p>
                          )}

                          {entry.specialInstructions && (
                            <p className="sm-cart-note">“{entry.specialInstructions}”</p>
                          )}

                          <div className="sm-cart-item-bottom">
                            <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                              {formatPrice(entry.unitPrice, restaurant)} each
                            </span>
                            <div className="sm-mini-stepper">
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(entry.cartKey, -1)}
                                aria-label={`Decrease quantity of ${entry.name}`}
                              >
                                <Minus size={13} />
                              </button>
                              <span>{entry.quantity}</span>
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(entry.cartKey, 1)}
                                aria-label={`Increase quantity of ${entry.name}`}
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}

                    <div style={{ marginTop: 16 }}>
                      <label
                        htmlFor="sm-order-notes"
                        className="sm-detail-block-title"
                        style={{ display: 'block' }}
                      >
                        Kitchen / Table Notes
                      </label>
                      <textarea
                        id="sm-order-notes"
                        className="sm-textarea"
                        placeholder="Add allergy notes, serving order, or special requests..."
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        maxLength={240}
                      />
                    </div>

                    <div className="sm-bill-box">
                      <div className="sm-bill-row">
                        <span>Item Subtotal</span>
                        <span>{formatPrice(subtotal, restaurant)}</span>
                      </div>
                      <div className="sm-bill-row">
                        <span>GST ({gstPercentage}%)</span>
                        <span>{formatPrice(taxAmount, restaurant)}</span>
                      </div>
                      {serviceChargePct > 0 && (
                        <div className="sm-bill-row">
                          <span>Service Charge ({serviceChargePct}%)</span>
                          <span>{formatPrice(serviceChargeAmount, restaurant)}</span>
                        </div>
                      )}
                      <div className="sm-bill-row total">
                        <span>Total Payable</span>
                        <span>{formatPrice(grandTotal, restaurant)}</span>
                      </div>
                    </div>

                    {!onPlaceOrder && (
                      <div className="sm-demo-banner">
                        <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>
                          <strong>Demo Preview Mode:</strong> Orders placed here simulate the
                          customer dining flow locally until connected to the SCANZA backend.
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="sm-sheet-footer">
                  <button
                    type="button"
                    className="sm-primary-btn"
                    style={{ width: '100%' }}
                    disabled={isSubmittingOrder}
                    onClick={handlePlaceDemoOrder}
                  >
                    {isSubmittingOrder
                      ? 'Placing Order...'
                      : `Place Order · ${formatPrice(grandTotal, restaurant)}`}
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Order Tracking Drawer */}
      <AnimatePresence>
        {isOrdersOpen && (
          <motion.div
            className="sm-backdrop drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOrdersOpen(false)}
          >
            <motion.div
              className="sm-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Order Tracking"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'tween', duration: 0.24 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm-sheet-header">
                <div>
                  <h2 className="sm-sheet-title">Table {tableNumber} Orders</h2>
                  <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                    Live status for this session
                  </span>
                </div>
                <button
                  type="button"
                  className="sm-close-btn"
                  onClick={() => setIsOrdersOpen(false)}
                  aria-label="Close order tracker"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="sm-sheet-body">
                {orders.length === 0 ? (
                  <div className="sm-empty-state" style={{ marginTop: 0 }}>
                    <ClipboardList size={32} color="var(--sm-muted)" />
                    <h3>No orders placed yet</h3>
                    <p>Once you place an order, you can follow kitchen progress right here.</p>
                  </div>
                ) : (
                  orders.map((order) => {
                    const currentIdx = ORDER_STEPS.findIndex(
                      (step) => step.status === order.status
                    );
                    const isServed = order.status === 'served';

                    return (
                      <div key={order.id} className="sm-order-card">
                        <div className="sm-order-head">
                          <div>
                            <strong>{order.orderNumber}</strong>
                            <div style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                              Placed at {order.createdAt} · Est. {order.estimatedReadyTime}
                            </div>
                          </div>
                          <span className="sm-table-pill">
                            {ORDER_STEPS[currentIdx]?.label}
                          </span>
                        </div>

                        <div className="sm-timeline">
                          {ORDER_STEPS.map((step, idx) => {
                            const completed = idx <= currentIdx;
                            return (
                              <div
                                key={step.status}
                                className={`sm-timeline-step ${completed ? 'done' : ''}`}
                              >
                                {completed ? (
                                  <CheckCircle2 size={16} />
                                ) : (
                                  <Circle size={16} />
                                )}
                                <span>{step.label}</span>
                              </div>
                            );
                          })}
                        </div>

                        <div
                          style={{
                            borderTop: '1px solid var(--sm-border)',
                            paddingTop: 10,
                            fontSize: 13,
                          }}
                        >
                          {order.items.map((item) => (
                            <div
                              key={item.cartKey}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                marginBottom: 4,
                              }}
                            >
                              <span>
                                {item.quantity} × {item.name}
                              </span>
                              <span>
                                {formatPrice(item.unitPrice * item.quantity, restaurant)}
                              </span>
                            </div>
                          ))}
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontWeight: 700,
                              marginTop: 8,
                            }}
                          >
                            <span>Total (incl. GST)</span>
                            <span>{formatPrice(order.total, restaurant)}</span>
                          </div>
                        </div>

                        {order.isDemo && !isServed && (
                          <button
                            type="button"
                            className="sm-secondary-btn"
                            style={{ width: '100%', marginTop: 12 }}
                            onClick={() => advanceDemoOrderStatus(order.id)}
                          >
                            Simulate Next Kitchen Stage (Demo)
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Service Request Modal */}
      <AnimatePresence>
        {isServiceOpen && (
          <motion.div
            className="sm-backdrop centered"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsServiceOpen(false)}
          >
            <motion.div
              className="sm-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Table Service Requests"
              initial={{ y: 40, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm-sheet-header">
                <div>
                  <h2 className="sm-sheet-title">Table {tableNumber} Service</h2>
                  <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                    Tap a quick request to alert our floor team
                  </span>
                </div>
                <button
                  type="button"
                  className="sm-close-btn"
                  onClick={() => setIsServiceOpen(false)}
                  aria-label="Close service requests"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="sm-sheet-body">
                <div className="sm-service-grid">
                  {restaurant.settings.serviceRequestOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className="sm-service-tile"
                      onClick={() => handleSendServiceRequest(opt)}
                    >
                      <span className="sm-service-tile-icon">
                        {renderServiceIcon(opt.icon)}
                      </span>
                      <strong style={{ fontSize: 14 }}>{opt.label}</strong>
                      <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                        {opt.description}
                      </span>
                    </button>
                  ))}
                </div>

                <div style={{ marginTop: 16 }}>
                  <label
                    htmlFor="sm-service-note"
                    className="sm-detail-block-title"
                    style={{ display: 'block' }}
                  >
                    Optional Note for Server
                  </label>
                  <input
                    id="sm-service-note"
                    type="text"
                    className="sm-search-input"
                    style={{ paddingLeft: 14, paddingRight: 14, borderRadius: 10 }}
                    placeholder="e.g., 2 glasses of warm water, baby chair..."
                    value={serviceNote}
                    onChange={(e) => setServiceNote(e.target.value)}
                    maxLength={120}
                  />
                </div>

                {serviceRequests.length > 0 && (
                  <div className="sm-detail-block" style={{ marginTop: 18 }}>
                    <h4 className="sm-detail-block-title">Recent Requests</h4>
                    {serviceRequests.slice(0, 4).map((req) => (
                      <div
                        key={req.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 13,
                          padding: '6px 0',
                          borderBottom: '1px solid var(--sm-border)',
                        }}
                      >
                        <span>
                          <strong>{req.label}</strong>
                          {req.note ? ` — ${req.note}` : ''}
                        </span>
                        <span style={{ color: 'var(--sm-muted)' }}>{req.createdAt}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Restaurant Info Modal */}
      <AnimatePresence>
        {isInfoOpen && (
          <motion.div
            className="sm-backdrop centered"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsInfoOpen(false)}
          >
            <motion.div
              className="sm-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={`About ${restaurant.name}`}
              initial={{ y: 40, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sm-sheet-header">
                <div>
                  <h2 className="sm-sheet-title">{restaurant.name}</h2>
                  <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
                    {restaurant.tagline}
                  </span>
                </div>
                <button
                  type="button"
                  className="sm-close-btn"
                  onClick={() => setIsInfoOpen(false)}
                  aria-label="Close restaurant info"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="sm-sheet-body">
                <p style={{ marginTop: 0, fontSize: 14, color: 'var(--sm-muted)' }}>
                  {restaurant.description}
                </p>

                <div className="sm-detail-block">
                  <h4 className="sm-detail-block-title">Location & Contact</h4>
                  <p style={{ margin: '0 0 8px', fontSize: 14, display: 'flex', gap: 8 }}>
                    <MapPin size={16} style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{restaurant.address}</span>
                  </p>
                  <p style={{ margin: 0, fontSize: 14, display: 'flex', gap: 8 }}>
                    <Phone size={16} style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{restaurant.phone}</span>
                  </p>
                </div>

                <div className="sm-detail-block">
                  <h4 className="sm-detail-block-title">Opening Hours</h4>
                  {restaurant.openingHours.map((slot) => (
                    <div
                      key={slot.day}
                      className={`sm-hours-row ${slot.day === todayName ? 'today' : ''}`}
                    >
                      <span>{slot.day}</span>
                      <span>
                        {slot.isClosed ? 'Closed' : `${slot.open} – ${slot.close}`}
                      </span>
                    </div>
                  ))}
                </div>

                {restaurant.foodPolicies.length > 0 && (
                  <div className="sm-detail-block">
                    <h4 className="sm-detail-block-title">Kitchen Policies</h4>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--sm-muted)' }}>
                      {restaurant.foodPolicies.map((policy) => (
                        <li key={policy} style={{ marginBottom: 6 }}>
                          {policy}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {restaurant.socialLinks && (
                  <div className="sm-detail-block" style={{ display: 'flex', gap: 10 }}>
                    {restaurant.socialLinks.instagram && (
                      <a
                        href={restaurant.socialLinks.instagram}
                        target="_blank"
                        rel="noreferrer"
                        className="sm-secondary-btn"
                        style={{ textDecoration: 'none' }}
                      >
                        Instagram <ExternalLink size={13} />
                      </a>
                    )}
                    {restaurant.socialLinks.website && (
                      <a
                        href={restaurant.socialLinks.website}
                        target="_blank"
                        rel="noreferrer"
                        className="sm-secondary-btn"
                        style={{ textDecoration: 'none' }}
                      >
                        Website <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Menu;