export type MenuLayoutVariant = 'classic' | 'visual' | 'compact' | 'premium';
export type BorderRadiusScale = 'none' | 'sm' | 'md' | 'lg' | 'xl';
export type ButtonStyle = 'pill' | 'rounded' | 'sharp';
export type CardStyle = 'elevated' | 'outlined' | 'flat';
export type DietaryType = 'veg' | 'non-veg' | 'egg';
export type SpiceLevel = 'none' | 'mild' | 'medium' | 'hot' | 'extra-hot';
export type ServiceIconType = 'bell' | 'droplets' | 'receipt' | 'utensils' | 'sparkles';
export type OrderStatus = 'placed' | 'confirmed' | 'preparing' | 'ready' | 'served';
export type DietaryFilter = 'all' | 'veg' | 'vegan' | 'non-veg' | 'bestseller';

export interface RestaurantTheme {
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  borderColor?: string;
  fontFamily: string;
  headingFontFamily?: string;
  borderRadius: BorderRadiusScale;
  buttonStyle: ButtonStyle;
  cardStyle: CardStyle;
}

export interface OpeningHour {
  day: string;
  open: string;
  close: string;
  isClosed?: boolean;
}

export interface SocialLinks {
  instagram?: string;
  facebook?: string;
  website?: string;
  twitter?: string;
}

export interface ServiceRequestOption {
  id: string;
  label: string;
  description: string;
  icon: ServiceIconType;
}

export interface RestaurantSettings {
  currencySymbol: string;
  currencyCode: string;
  locale: string;
  gstPercentage: number;
  serviceChargePercentage?: number;
  allowOrdering: boolean;
  allowServiceRequests: boolean;
  showRatings: boolean;
  showPreparationTime: boolean;
  showDietaryFilters: boolean;
  showAllergenNotice: boolean;
  layout: MenuLayoutVariant;
  serviceRequestOptions: ServiceRequestOption[];
}

export interface RestaurantInfo {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string;
  monogram: string;
  tagline: string;
  description: string;
  heroHeadline: string;
  heroSubtext: string;
  coverImage: string;
  cuisine: string[];
  phone: string;
  address: string;
  location: string;
  openingHours: OpeningHour[];
  isOpen: boolean;
  statusLabel?: string;
  estimatedPrepTime: string;
  rating: number;
  reviewCount: number;
  foodPolicies: string[];
  allergenNotice: string;
  socialLinks?: SocialLinks;
  theme: RestaurantTheme;
  settings: RestaurantSettings;
}

export interface MenuCategory {
  id: string;
  name: string;
  description?: string;
  displayOrder: number;
  isVisible: boolean;
  image?: string;
  badge?: string;
}

export interface CustomizationOption {
  id: string;
  name: string;
  priceDelta: number;
  isAvailable: boolean;
  isDefault?: boolean;
  dietary?: DietaryType;
  description?: string;
}

export interface CustomizationGroup {
  id: string;
  name: string;
  description?: string;
  required: boolean;
  selectionType: 'single' | 'multiple';
  minSelection: number;
  maxSelection: number;
  options: CustomizationOption[];
}

export interface MenuItemPromo {
  label: string;
  originalPrice?: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  fullDescription?: string;
  image: string;
  price: number;
  dietary: DietaryType;
  isVegan?: boolean;
  isBestseller?: boolean;
  isFeatured?: boolean;
  rating?: number;
  spiceLevel?: SpiceLevel;
  ingredients?: string[];
  allergens?: string[];
  isAvailable: boolean;
  tags?: string[];
  displayOrder: number;
  prepTime?: string;
  calories?: number;
  customizationGroups?: CustomizationGroup[];
  promo?: MenuItemPromo;
}

export interface RestaurantMenuPayload {
  restaurant: RestaurantInfo;
  categories: MenuCategory[];
  items: MenuItem[];
  defaultTableNumber?: string;
}

export interface SelectedCustomization {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDelta: number;
}

export interface CartItem {
  cartKey: string;
  menuItemId: string;
  name: string;
  image: string;
  dietary: DietaryType;
  basePrice: number;
  unitPrice: number;
  quantity: number;
  selectedCustomizations: SelectedCustomization[];
  specialInstructions?: string;
}

export interface DemoOrder {
  id: string;
  orderNumber: string;
  restaurantId: string;
  restaurantSlug: string;
  tableNumber: string;
  items: CartItem[];
  notes: string;
  subtotal: number;
  taxAmount: number;
  taxPercentage: number;
  serviceChargeAmount: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
  estimatedReadyTime: string;
  isDemo: boolean;
}

export interface ServiceRequestRecord {
  id: string;
  typeId: string;
  label: string;
  tableNumber: string;
  note?: string;
  createdAt: string;
  status: 'sent' | 'acknowledged';
}

export interface CustomerMenuProps {
  /** Optional slug override when not reading from React Router `:slug` param */
  restaurantSlug?: string;
  /** Optional table override when not reading from `?table=` query param */
  tableNumber?: string;
  /** Backend-ready payload injection; replaces mock lookup when provided */
  menuPayload?: RestaurantMenuPayload | null;
  /** Loading state controlled by a future API data hook */
  isLoading?: boolean;
  /** Error state controlled by a future API data hook */
  error?: string | null;
  /** Future backend hook for order submission (tableNumber must be validated server-side) */
  onPlaceOrder?: (order: DemoOrder) => Promise<DemoOrder | void> | void;
  /** Future backend hook for table service requests */
  onServiceRequest?: (request: ServiceRequestRecord) => Promise<void> | void;
}