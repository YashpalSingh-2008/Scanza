import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChefHat,
  ClipboardList,
  Clock,
  Flame,
  Info,
  Leaf,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useScanzaStore } from '../store/scanzaStore';
import { IS_LOCAL_DEV_PRESETS_ENABLED } from '../lib/supabase';
import { orderService } from '../services/orderService';
import {
  buildTableQrPath,
  fetchQrTableSessionStateRemote,
  getOrCreateCustomerSession,
  getStoredGuestSessionToken,
  recordOrderInCustomerSession,
  recordReviewInCustomerSession,
  setStoredGuestSessionToken,
  submitVerifiedReviewRemote,
  validateCustomerQrEntry,
  validateTableQrRemote,
} from '../services/qrService';
import { subscribeToPublicMenuRealtime } from '../services/realtimeService';
import { serviceRequestService } from '../services/serviceRequestService';
import type {
  CartItem,
  DietaryFilter,
  MenuCategory,
  MenuItem,
  PaymentMethod,
  RestaurantProfile,
  ReviewRecord,
  ScanzaOrder,
  SelectedCustomization,
  ServiceRequestOption,
  ServiceRequestRecord,
} from '../types/scanza';
import { DietaryMark, MenuImage } from './components/MenuShared';
import {
  buildCartKey,
  formatMenuPrice,
  getSpiceLabel,
  isMenuItemWithinSchedule,
} from './menuUtils';
import { ItemDetailSheet } from './components/ItemDetailSheet';
import { CartDrawer } from './components/CartDrawer';
import { OrderTrackerDrawer } from './components/OrderTrackerDrawer';
import { ServiceRequestModal } from './components/ServiceRequestModal';
import { RestaurantInfoModal } from './components/RestaurantInfoModal';
import { VerifiedGuestReviewsSection } from './components/VerifiedGuestReviewsSection';
import './Menu.css';

function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface ValidatedMenuProps {
  restaurant: RestaurantProfile;
  tableNumber: string;
  remoteQrData?: {
    token: string;
    guestSessionToken: string;
    categories: MenuCategory[];
    menuItems: MenuItem[];
    reviews: ReviewRecord[];
  };
}

const ValidatedCustomerMenu: React.FC<ValidatedMenuProps> = ({
  restaurant,
  tableNumber,
  remoteQrData,
}) => {
  const {
    state,
    getCategoriesForRestaurant,
    getMenuItemsForRestaurant,
    getOrdersForRestaurant,
    getReviewsForRestaurant,
    placeCustomerOrder,
    sendServiceRequest,
    submitCustomerReview,
  } = useScanzaStore();

  const isRemoteMode = Boolean(remoteQrData);

  const [sessionState, setSessionState] = useState(() =>
    getOrCreateCustomerSession(restaurant.id, tableNumber)
  );
  const [remoteOrders, setRemoteOrders] = useState<ScanzaOrder[]>([]);
  const [remoteRequests, setRemoteRequests] = useState<ServiceRequestRecord[]>([]);
  const [remoteMenuItems, setRemoteMenuItems] = useState<MenuItem[]>(
    remoteQrData?.menuItems || []
  );
  const [remoteCategories, setRemoteCategories] = useState<MenuCategory[]>(
    remoteQrData?.categories || []
  );
  const [remoteReviews, setRemoteReviews] = useState<ReviewRecord[]>(
    remoteQrData?.reviews || []
  );

  const remoteToken = remoteQrData?.token;
  const remoteGuestSessionToken = remoteQrData?.guestSessionToken;

  // Sync remote order & menu state cleanly via trusted RPC + Realtime
  useEffect(() => {
    if (!remoteToken || !remoteGuestSessionToken) return;
    let active = true;

    const refreshSessionState = () => {
      void fetchQrTableSessionStateRemote({
        slug: restaurant.slug,
        tableNumber,
        token: remoteToken,
        qrSessionId: remoteGuestSessionToken,
      }).then((res) => {
        if (active && res.ok) {
          setRemoteOrders(res.data.orders);
          setRemoteRequests(res.data.serviceRequests);
        }
      });
    };

    refreshSessionState();
    const pollId = window.setInterval(refreshSessionState, 8000);
    const unsubMenu = subscribeToPublicMenuRealtime(restaurant.id, () => {
      void validateTableQrRemote({
        slug: restaurant.slug,
        tableNumber,
        token: remoteToken,
        guestSessionToken: remoteGuestSessionToken,
      }).then((res) => {
        if (active && res.ok && res.data.valid) {
          if (res.data.categories) setRemoteCategories(res.data.categories);
          if (res.data.menuItems) setRemoteMenuItems(res.data.menuItems);
          if (res.data.reviews) setRemoteReviews(res.data.reviews);
        }
      });
    });

    return () => {
      active = false;
      window.clearInterval(pollId);
      unsubMenu();
    };
  }, [remoteToken, remoteGuestSessionToken, restaurant.id, restaurant.slug, tableNumber]);

  const visibleCategories = useMemo(
    () =>
      (isRemoteMode ? remoteCategories : getCategoriesForRestaurant(restaurant.id)).filter(
        (c) => c.visible
      ),
    [isRemoteMode, remoteCategories, getCategoriesForRestaurant, restaurant.id]
  );

  const restaurantItems = useMemo(
    () => (isRemoteMode ? remoteMenuItems : getMenuItemsForRestaurant(restaurant.id)),
    [isRemoteMode, remoteMenuItems, getMenuItemsForRestaurant, restaurant.id]
  );

  // Restrict customer order tracking to orders belonging to this table session
  const sessionOrders = useMemo(() => {
    if (isRemoteMode) return remoteOrders;
    const tableOrders = getOrdersForRestaurant(restaurant.id).filter(
      (o) => o.tableNumber.toUpperCase() === tableNumber.toUpperCase()
    );
    return tableOrders.filter(
      (o) =>
        sessionState.orderIds.includes(o.id) ||
        o.qrSessionId === sessionState.sessionId
    );
  }, [isRemoteMode, remoteOrders, getOrdersForRestaurant, restaurant.id, tableNumber, sessionState]);

  const tableServiceRequests = useMemo(
    () =>
      isRemoteMode
        ? remoteRequests
        : state.serviceRequests.filter(
            (r) =>
              r.restaurantId === restaurant.id &&
              r.tableNumber.toUpperCase() === tableNumber.toUpperCase()
          ),
    [isRemoteMode, remoteRequests, state.serviceRequests, restaurant.id, tableNumber]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilter>('all');
  const [userCategoryId, setUserCategoryId] = useState<string>('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [guestName, setGuestName] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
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
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  const filteredItems: MenuItem[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurantItems.filter((item) => {
      if (dietaryFilter === 'veg' && item.dietary !== 'veg') return false;
      if (dietaryFilter === 'vegan' && !item.isVegan) return false;
      if (dietaryFilter === 'non-veg' && item.dietary !== 'non-veg') return false;
      if (dietaryFilter === 'bestseller' && !item.bestseller) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.ingredients.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [restaurantItems, searchQuery, dietaryFilter]);

  const categorizedSections = useMemo(() => {
    return visibleCategories
      .map((category) => ({
        category,
        items: filteredItems.filter((item) => item.categoryId === category.id),
      }))
      .filter((section) => section.items.length > 0);
  }, [visibleCategories, filteredItems]);

  const activeCategoryId = useMemo(() => {
    if (categorizedSections.some((s) => s.category.id === userCategoryId)) {
      return userCategoryId;
    }
    return categorizedSections[0]?.category.id || '';
  }, [categorizedSections, userCategoryId]);

  const featuredItems = useMemo(() => {
    if (searchQuery.trim() || dietaryFilter !== 'all') return [];
    return restaurantItems
      .filter((item) => (item.featured || item.bestseller) && item.available)
      .slice(0, 6);
  }, [restaurantItems, searchQuery, dietaryFilter]);

  useEffect(() => {
    if (categorizedSections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target) {
          const catId = visible.target.getAttribute('data-category-id');
          if (catId) setUserCategoryId(catId);
        }
      },
      { rootMargin: '-180px 0px -60% 0px', threshold: 0.05 }
    );

    categorizedSections.forEach(({ category }) => {
      const el = sectionRefs.current[category.id];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [categorizedSections]);

  const cartCount = useMemo(() => cart.reduce((sum, c) => sum + c.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((sum, c) => sum + c.unitPrice * c.quantity, 0),
    [cart]
  );
  const taxAmount = Math.round(subtotal * (restaurant.gstRate / 100) * 100) / 100;
  const serviceChargeAmount =
    Math.round(subtotal * (restaurant.serviceChargeRate / 100) * 100) / 100;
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
          entry.cartKey === cartKey ? { ...entry, quantity: entry.quantity + quantity } : entry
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
    if (!item.available || !isMenuItemWithinSchedule(item) || restaurant.status !== 'open') return;
    if (item.customizations && item.customizations.length > 0) {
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

  const handlePlaceOrder = async () => {
    if (cart.length === 0 || isSubmittingOrder || restaurant.status !== 'open') return;
    setIsSubmittingOrder(true);

    if (remoteQrData) {
      const clientRequestId = generateClientRequestId();
      const res = await orderService.placeQrOrder({
        restaurantSlug: restaurant.slug,
        tableNumber,
        qrToken: remoteQrData.token,
        cart,
        notes: orderNotes,
        customerName: guestName,
        paymentMethod,
        qrSessionId: remoteQrData.guestSessionToken,
        clientRequestId,
      });

      setIsSubmittingOrder(false);
      if (!res.ok) {
        showToast(res.error);
        return;
      }

      const nextSession = recordOrderInCustomerSession(restaurant.id, tableNumber, res.data.id);
      setSessionState(nextSession);
      setRemoteOrders((prev) => [res.data, ...prev.filter((o) => o.id !== res.data.id)]);
      setCart([]);
      setOrderNotes('');
      setIsCartOpen(false);
      setIsOrdersOpen(true);
      showToast(`Order ${res.data.orderNumber} sent to kitchen for ${tableNumber}`);
      return;
    }

    const created = placeCustomerOrder({
      restaurantId: restaurant.id,
      tableNumber,
      cart,
      notes: orderNotes,
      customerName: guestName,
      paymentMethod,
      qrSessionId: sessionState.sessionId,
    });

    const nextSession = recordOrderInCustomerSession(restaurant.id, tableNumber, created.id);
    setSessionState(nextSession);

    setCart([]);
    setOrderNotes('');
    setIsCartOpen(false);
    setIsOrdersOpen(true);
    setIsSubmittingOrder(false);
    showToast(`Order ${created.orderNumber} sent to kitchen for ${tableNumber}`);
  };

  const handleSendServiceRequest = async (option: ServiceRequestOption) => {
    if (remoteQrData) {
      const res = await serviceRequestService.createServiceRequest({
        restaurantSlug: restaurant.slug,
        tableNumber,
        qrToken: remoteQrData.token,
        typeId: option.id,
        label: option.label,
        message: serviceNote,
        qrSessionId: remoteQrData.guestSessionToken,
      });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setRemoteRequests((prev) => [res.data, ...prev]);
      setServiceNote('');
      showToast(`${option.label} sent for ${tableNumber}`);
      return;
    }

    sendServiceRequest(restaurant.id, tableNumber, option, serviceNote);
    setServiceNote('');
    showToast(`${option.label} sent for ${tableNumber}`);
  };

  const scrollToCategory = (categoryId: string) => {
    setUserCategoryId(categoryId);
    const el = sectionRefs.current[categoryId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const isOpen = restaurant.status === 'open';

  return (
    <div className="scanza-menu-root sm-layout-premium sm-card-outlined">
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

      {/* Sticky Header (Locked to validated Table QR) */}
      <header className="sm-header">
        <div className="sm-container sm-header-inner">
          <div className="sm-brand">
            <div className="sm-monogram" aria-hidden="true">
              {restaurant.monogram}
            </div>
            <div className="sm-brand-text">
              <h1 className="sm-brand-name">{restaurant.name}</h1>
              <div className="sm-brand-meta">
                <span className="sm-table-pill">Table {tableNumber}</span>
                <span className="sm-status-dot-wrap">
                  <span className={`sm-status-dot ${isOpen ? '' : 'closed'}`} />
                  {isOpen ? 'Open · Kitchen Live' : 'Ordering Paused'}
                </span>
              </div>
            </div>
          </div>

          <div className="sm-header-actions">
            {restaurant.allowTableServiceCalls !== false && (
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
              {sessionOrders.length > 0 && (
                <span className="sm-badge-count">{sessionOrders.length}</span>
              )}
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
          <MenuImage src={restaurant.coverImage} alt={restaurant.name} className="sm-hero-img" />
          <div className="sm-hero-overlay" />
          <div className="sm-hero-content">
            <div className="sm-cuisine-row">
              {restaurant.cuisineTags.map((tag) => (
                <span key={tag} className="sm-cuisine-chip">
                  {tag}
                </span>
              ))}
            </div>
            <h2 className="sm-hero-headline">{restaurant.heroHeadline}</h2>
            <p className="sm-hero-subtext">{restaurant.heroSubtext}</p>
            <div className="sm-hero-stats">
              {restaurant.reviewCount > 0 && (
                <span className="sm-hero-stat">
                  <Star size={15} fill="var(--sm-accent, #EC6745)" color="var(--sm-accent, #EC6745)" />
                  <strong>{restaurant.rating.toFixed(1)}</strong> ({restaurant.reviewCount} reviews)
                </span>
              )}
              <span className="sm-hero-stat">
                <Clock size={15} /> {restaurant.estimatedPrepTime}
              </span>
              <span className="sm-hero-stat">
                <MapPin size={15} /> {restaurant.location}
              </span>
              <button
                type="button"
                className="sm-hero-info-link"
                onClick={() => setIsInfoOpen(true)}
              >
                Hours &amp; Info <ArrowRight size={13} />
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
        {featuredItems.length > 0 && (
          <section className="sm-section" aria-label="Featured dishes">
            <div className="sm-section-header">
              <div className="sm-section-title-group">
                <h2 className="sm-section-title">
                  <ChefHat size={20} color="var(--sm-primary, #234E4B)" />
                  Featured &amp; Bestsellers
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
                      {item.bestseller && (
                        <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>
                      )}
                    </div>
                    <h3 className="sm-featured-title">{item.name}</h3>
                    <div className="sm-featured-footer">
                      <span className="sm-price">{formatMenuPrice(item.price)}</span>
                      {item.rating && (
                        <span className="sm-rating-inline">
                          <Star size={13} fill="var(--sm-accent, #EC6745)" color="var(--sm-accent, #EC6745)" />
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

        {restaurantItems.length === 0 ? (
          <div className="sm-empty-state">
            <ChefHat size={32} color="var(--sm-muted)" />
            <h3>Menu is being prepared</h3>
            <p>{restaurant.name} has not published dishes to this digital menu yet.</p>
          </div>
        ) : categorizedSections.length === 0 ? (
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
                    {category.badge && <span className="sm-section-badge">{category.badge}</span>}
                  </h2>
                  {category.description && <p className="sm-section-desc">{category.description}</p>}
                </div>
              </div>

              <div className="sm-items-grid">
                {items.map((item) => {
                  const qtyInCart = getItemCartQty(item.id);
                  const hasCustomizations = item.customizations.length > 0;
                  const spiceLabel = getSpiceLabel(item.spiceLevel);

                  return (
                    <article
                      key={item.id}
                      className={`sm-item-card ${!item.available ? 'unavailable' : ''}`}
                    >
                      <div className="sm-item-info">
                        <div className="sm-item-badges">
                          <DietaryMark dietary={item.dietary} />
                          {item.bestseller && (
                            <span className="sm-tag-pill sm-tag-bestseller">Bestseller</span>
                          )}
                          {item.isVegan && <span className="sm-tag-pill sm-tag-vegan">Vegan</span>}
                          {spiceLabel && (
                            <span className="sm-tag-pill sm-tag-spice">
                              <Flame size={11} /> {spiceLabel}
                            </span>
                          )}
                          {item.promo && (
                            <span className="sm-tag-pill sm-tag-promo">{item.promo.label}</span>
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
                            {formatMenuPrice(item.price)}
                            {item.promo?.originalPrice && (
                              <span className="sm-price-strike">
                                {formatMenuPrice(item.promo.originalPrice)}
                              </span>
                            )}
                          </span>

                          {item.rating && (
                            <span className="sm-rating-inline">
                              <Star size={12} fill="var(--sm-accent, #EC6745)" color="var(--sm-accent, #EC6745)" />
                              {item.rating.toFixed(1)}
                            </span>
                          )}
                        </div>

                        {hasCustomizations && item.available && (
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
                          {!item.available && (
                            <span className="sm-unavailable-overlay">Unavailable</span>
                          )}
                        </button>

                        {!item.available || !isMenuItemWithinSchedule(item) ? (
                          <button type="button" className="sm-add-btn" disabled>
                            {!item.available
                              ? 'Sold Out'
                              : `${item.availabilitySchedule?.startTime}–${item.availabilitySchedule?.endTime}`}
                          </button>
                        ) : !isOpen ? (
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

        <VerifiedGuestReviewsSection
          restaurant={restaurant}
          reviews={isRemoteMode ? remoteReviews : getReviewsForRestaurant(restaurant.id)}
          sessionOrders={sessionOrders}
          onSubmitReview={(orderId, customerNameInput, ratingVal, commentText) => {
            if (remoteQrData) {
              void submitVerifiedReviewRemote({
                slug: restaurant.slug,
                tableNumber,
                token: remoteQrData.token,
                qrSessionId: remoteQrData.guestSessionToken,
                orderId,
                customerName: customerNameInput,
                overall: ratingVal,
                food: ratingVal,
                service: ratingVal,
                ambience: ratingVal,
                comment: commentText,
              }).then((res) => {
                if (res.ok) {
                  setRemoteReviews((prev) => [res.data, ...prev]);
                  setSessionState(recordReviewInCustomerSession(restaurant.id, tableNumber, orderId));
                  showToast('Thank you! Your verified review is now published.');
                } else {
                  showToast(res.error);
                }
              });
              return true;
            }
            const res = submitCustomerReview({
              restaurantId: restaurant.id,
              orderId,
              customerName: customerNameInput,
              overall: ratingVal,
              food: ratingVal,
              service: ratingVal,
              ambience: ratingVal,
              comment: commentText,
            });
            if (res.ok) {
              setSessionState(recordReviewInCustomerSession(restaurant.id, tableNumber, orderId));
              showToast('Thank you! Your verified review is now published.');
            } else if (res.error) {
              showToast(res.error);
            }
            return res.ok;
          }}
        />

        {restaurant.allergenNotice && (
          <aside className="sm-allergen-footer" aria-label="Allergen notice">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Allergen &amp; Dietary Information</strong>
              <span>{restaurant.allergenNotice}</span>
            </div>
          </aside>
        )}

        <footer className="sm-powered-footer">
          Digital Menu powered by <strong>SCANZA</strong> · {restaurant.name} · Table {tableNumber}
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
                  <span className="sm-floating-cart-total">{formatMenuPrice(grandTotal)}</span>
                  <span className="sm-floating-cart-sub">
                    Incl. {restaurant.gstRate}% GST · Table {tableNumber}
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

      <AnimatePresence>
        {isCartOpen && (
          <CartDrawer
            restaurant={restaurant}
            tableNumber={tableNumber}
            cart={cart}
            guestName={guestName}
            onGuestNameChange={setGuestName}
            orderNotes={orderNotes}
            onOrderNotesChange={setOrderNotes}
            paymentMethod={paymentMethod}
            onPaymentMethodChange={setPaymentMethod}
            subtotal={subtotal}
            taxAmount={taxAmount}
            serviceChargeAmount={serviceChargeAmount}
            grandTotal={grandTotal}
            isSubmitting={isSubmittingOrder}
            onUpdateQuantity={updateCartQuantity}
            onPlaceOrder={handlePlaceOrder}
            onClose={() => setIsCartOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOrdersOpen && (
          <OrderTrackerDrawer
            tableNumber={tableNumber}
            orders={sessionOrders}
            onClose={() => setIsOrdersOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isServiceOpen && (
          <ServiceRequestModal
            restaurant={restaurant}
            tableNumber={tableNumber}
            serviceNote={serviceNote}
            onServiceNoteChange={setServiceNote}
            serviceRequests={tableServiceRequests}
            onSendRequest={handleSendServiceRequest}
            onClose={() => setIsServiceOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isInfoOpen && (
          <RestaurantInfoModal
            restaurant={restaurant}
            todayName={todayName}
            onClose={() => setIsInfoOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export const Menu: React.FC = () => {
  const params = useParams<{
    restaurantSlug?: string;
    tableNumber?: string;
    slug?: string;
    table?: string;
  }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useScanzaStore();

  const [manualTable, setManualTable] = useState('');
  const [manualSlug, setManualSlug] = useState('');
  const [manualQrError, setManualQrError] = useState<string | null>(null);

  const resolvedSlug =
    params.restaurantSlug || params.slug || searchParams.get('restaurant') || undefined;
  const resolvedTable =
    params.tableNumber || params.table || searchParams.get('table') || undefined;
  const token = searchParams.get('tkn');

  const isServerTokenFormat = Boolean(token && /^[a-f0-9]{32}$/i.test(token));
  const shouldUseRemoteQrValidation =
    Boolean(resolvedSlug && resolvedTable) &&
    (!IS_LOCAL_DEV_PRESETS_ENABLED || isServerTokenFormat);

  const remoteQueryKey =
    shouldUseRemoteQrValidation && resolvedSlug && resolvedTable
      ? `${resolvedSlug}:${resolvedTable}:${token || ''}`
      : null;

  const [remoteState, setRemoteState] = useState<{
    key: string;
    valid: boolean;
    title: string;
    message: string;
    reason?: string;
    guestSessionToken?: string;
    restaurant?: RestaurantProfile;
    tableNumber?: string;
    categories?: MenuCategory[];
    menuItems?: MenuItem[];
    reviews?: ReviewRecord[];
  } | null>(null);

  useEffect(() => {
    if (!remoteQueryKey || !resolvedSlug || !resolvedTable) {
      return;
    }
    let active = true;
    const existingGuestSessionToken = getStoredGuestSessionToken(resolvedSlug, resolvedTable);
    void validateTableQrRemote({
      slug: resolvedSlug,
      tableNumber: resolvedTable,
      token,
      guestSessionToken: existingGuestSessionToken,
    }).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setRemoteState({
          key: remoteQueryKey,
          valid: false,
          reason: 'backend-error',
          title: 'Unable to Verify QR Code',
          message: res.error,
        });
        return;
      }
      if (!res.data.valid || !res.data.restaurant || !res.data.table) {
        setRemoteState({
          key: remoteQueryKey,
          valid: false,
          reason: res.data.reason,
          title: res.data.title || 'Invalid QR Code',
          message: res.data.message || 'Please scan the QR standee on your table.',
        });
        return;
      }
      if (res.data.guestSessionToken) {
        setStoredGuestSessionToken(resolvedSlug, resolvedTable, res.data.guestSessionToken);
      }
      setRemoteState({
        key: remoteQueryKey,
        valid: true,
        title: '',
        message: '',
        guestSessionToken: res.data.guestSessionToken,
        restaurant: res.data.restaurant,
        tableNumber: res.data.table.number,
        categories: res.data.categories || [],
        menuItems: res.data.menuItems || [],
        reviews: res.data.reviews || [],
      });
    });
    return () => {
      active = false;
    };
  }, [remoteQueryKey, resolvedSlug, resolvedTable, token]);

  const remoteLoading = Boolean(remoteQueryKey && (!remoteState || remoteState.key !== remoteQueryKey));

  const localValidation = useMemo(
    () =>
      validateCustomerQrEntry({
        restaurants: state.restaurants,
        tables: state.tables,
        subscriptions: state.subscriptions,
        slug: resolvedSlug,
        tableParam: resolvedTable,
        token,
      }),
    [state.restaurants, state.tables, state.subscriptions, resolvedSlug, resolvedTable, token]
  );

  if (remoteLoading) {
    return (
      <div
        className="scanza-menu-root"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          background: 'var(--sm-bg, #E9DFDA)',
          color: 'var(--sm-primary, #234E4B)',
          fontWeight: 600,
        }}
      >
        Verifying table QR menu...
      </div>
    );
  }

  const validation = shouldUseRemoteQrValidation && remoteState
    ? remoteState.valid && remoteState.restaurant && remoteState.tableNumber
      ? {
          valid: true as const,
          restaurant: remoteState.restaurant,
          tableNumber: remoteState.tableNumber,
          tokenVerified: true,
        }
      : {
          valid: false as const,
          reason: (remoteState.reason || 'invalid-token') as 'missing-qr',
          title: remoteState.title,
          message: remoteState.message,
        }
    : localValidation.valid
    ? {
        valid: true as const,
        restaurant: localValidation.restaurant,
        tableNumber: localValidation.table.number,
        tokenVerified: localValidation.tokenVerified,
      }
    : localValidation;

  if (!validation.valid) {
    const isMissingQr = validation.reason === 'missing-qr';
    return (
      <div
        className="scanza-menu-root"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          background: 'var(--sm-bg, #E9DFDA)',
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: '100%',
            background: 'var(--sm-surface, #FAF7F5)',
            border: '1px solid var(--sm-border, #CBBDB6)',
            borderRadius: 18,
            padding: 28,
            boxShadow: '0 14px 34px rgba(35, 78, 75, 0.09)',
          }}
        >
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              background: isMissingQr ? 'var(--sm-soft, #F3ECE8)' : 'var(--color-coral-tint, #F6E4DE)',
              border: `1px solid ${isMissingQr ? 'var(--color-teal-border)' : 'var(--color-coral-border)'}`,
              color: isMissingQr ? 'var(--sm-primary, #234E4B)' : 'var(--color-coral-deep, #9E3419)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}
          >
            {isMissingQr ? <QrCode size={22} /> : <AlertCircle size={22} />}
          </div>

          <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, color: 'var(--sm-text, #234E4B)' }}>
            {validation.title}
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--sm-muted, #355D5A)', lineHeight: 1.55 }}>
            {validation.message}
          </p>

          {isMissingQr && (
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--sm-soft, #F3ECE8)',
                border: '1px solid var(--sm-border, #CBBDB6)',
                marginBottom: 18,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                Enter Table QR Reference
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8, marginBottom: 10 }}>
                <input
                  className="sm-search-input"
                  style={{ paddingLeft: 12, paddingRight: 12, borderRadius: 9, height: 38 }}
                  value={manualSlug}
                  onChange={(e) => {
                    setManualSlug(e.target.value);
                    if (manualQrError) setManualQrError(null);
                  }}
                  placeholder="restaurant-slug"
                  aria-label="Restaurant slug"
                />
                <input
                  className="sm-search-input"
                  style={{ paddingLeft: 12, paddingRight: 12, borderRadius: 9, height: 38 }}
                  value={manualTable}
                  onChange={(e) => {
                    setManualTable(e.target.value);
                    if (manualQrError) setManualQrError(null);
                  }}
                  placeholder="T-05"
                  aria-label="Table number"
                />
              </div>
              {manualQrError && (
                <p
                  role="alert"
                  style={{
                    margin: '0 0 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--color-coral-deep, #9E3419)',
                  }}
                >
                  {manualQrError}
                </p>
              )}
              <button
                type="button"
                className="sm-primary-btn"
                style={{ width: '100%', height: 40 }}
                onClick={() => {
                  const cleanSlug = manualSlug.trim().toLowerCase();
                  const cleanTable = manualTable.trim();
                  if (!cleanSlug || !cleanTable) {
                    setManualQrError('Enter both a restaurant slug and table number (e.g. T-05).');
                    return;
                  }
                  setManualQrError(null);
                  navigate(buildTableQrPath(cleanSlug, cleanTable));
                }}
              >
                Validate &amp; Open Table Menu <ArrowRight size={15} />
              </button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link
              to="/"
              className="sm-secondary-btn"
              style={{ textDecoration: 'none', flex: 1, height: 40 }}
            >
              <ArrowLeft size={15} /> Back to SCANZA
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ValidatedCustomerMenu
      key={`${validation.restaurant.id}:${validation.tableNumber}`}
      restaurant={validation.restaurant}
      tableNumber={validation.tableNumber}
      remoteQrData={
        shouldUseRemoteQrValidation && remoteState?.valid && token && remoteState.guestSessionToken
          ? {
              token,
              guestSessionToken: remoteState.guestSessionToken,
              categories: remoteState.categories || [],
              menuItems: remoteState.menuItems || [],
              reviews: remoteState.reviews || [],
            }
          : undefined
      }
    />
  );
};

export default Menu;
