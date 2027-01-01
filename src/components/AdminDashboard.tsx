import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Home,
  LogOut,
  MessageSquare,
  Package,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
} from 'lucide-react';
import {
  SUPPORTED_CARRIERS,
  isValidTrackingNumber,
  normalizeTrackingNumberInput,
} from '../../shared/tracking';
import { adminApi, getAdminToken, setAdminToken, storefrontApi } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import { AdminPromoCodesPanel } from './AdminPromoCodesPanel';
import { AdminMessagesPanel, AdminReviewsPanel } from './AdminModerationPanels';
import { AdminCustomersPanel } from './AdminCustomersPanel';
import { AdminBtsAndHomePanel, AdminSeasonalPanel } from './AdminMerchandisingPanels';
import type {
  AdminCustomerRecord,
  AdminOverview,
  AdminReviewRecord,
  AvailabilityStatus,
  BtsMatrixItem,
  CategoryRecord,
  CollectionKind,
  ContactMessageRecord,
  DiscountRule,
  HomeContent,
  NewsletterSubscriberRecord,
  OrderRecord,
  OrderStatus,
  Product,
  ProductCrawlReadiness,
  ProductSeoPreflightReport,
  ProductStatus,
  PromoCode,
  StoreSettings,
  TrackingProviderStatus,
} from '../types/store';

interface AdminDashboardProps {
  onBackToStore: () => void;
  onCatalogChanged: () => void;
}

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'seasonal'
  | 'bts-home'
  | 'inventory'
  | 'discounts'
  | 'orders'
  | 'customers'
  | 'reviews'
  | 'messages'
  | 'settings';

interface VariantDraft {
  id?: string;
  sku: string;
  size: string;
  color: string;
  regularPrice: number;
  salePrice: number | null;
  stock: number;
  lowStockThreshold: number;
  isActive: boolean;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Paid',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Refunded',
];

export function AdminDashboard({ onBackToStore, onCatalogChanged }: AdminDashboardProps) {
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [missingAuthSecrets, setMissingAuthSecrets] = useState<string[]>([]);
  const [adminUser, setAdminUser] = useState<{ email: string; name: string } | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginName, setLoginName] = useState('Store Administrator');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authStatusNotice, setAuthStatusNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRecord[]>([]);
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [customers, setCustomers] = useState<AdminCustomerRecord[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriberRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [btsMatrix, setBtsMatrix] = useState<BtsMatrixItem[]>([]);
  const [homeContent, setHomeContent] = useState<HomeContent | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState<'product' | 'category' | null>(null);

  // Product editor & catalog state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editingProductCollections, setEditingProductCollections] = useState<string[] | undefined>(undefined);
  const [showProductForm, setShowProductForm] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [productFilter, setProductFilter] = useState<'all' | 'index_ready' | 'draft' | 'blocked'>('all');
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [inspectedSeo, setInspectedSeo] = useState<{
    productTitle: string;
    report: ProductCrawlReadiness;
  } | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [preflightReport, setPreflightReport] = useState<ProductSeoPreflightReport | null>(null);
  const [preflightBusy, setPreflightBusy] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pSubject, setPSubject] = useState('Teacher Edit');
  const [pShortDesc, setPShortDesc] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pRegularPrice, setPRegularPrice] = useState('68');
  const [pSalePrice, setPSalePrice] = useState('');
  const [pBadge, setPBadge] = useState('');
  const [pFabric, setPFabric] = useState('');
  const [pFit, setPFit] = useState('');
  const [pColorsText, setPColorsText] = useState('Warm Ivory');
  const [pSizesText, setPSizesText] = useState('S, M, L');
  const [pGalleryText, setPGalleryText] = useState('');
  const [productStorageMode, setProductStorageMode] = useState<'supabase' | 'local'>('local');
  const [productDemoSummary, setProductDemoSummary] = useState<{
    explicitDemoCount: number;
    unflaggedSeedMatchCount: number;
    genuineProductCount: number;
  } | null>(null);
  const [pImageAlt, setPImageAlt] = useState('');
  const [pStatus, setPStatus] = useState<ProductStatus>('published');
  const [pSeoTitle, setPSeoTitle] = useState('');
  const [pMetaDesc, setPMetaDesc] = useState('');
  const [pDepartment, setPDepartment] = useState('dresses');
  const [pProductType, setPProductType] = useState('Skater Dress');
  const [pPodProvider, setPPodProvider] = useState('Printify');
  const [pPrintMethod, setPPrintMethod] = useState('AOP Sublimation');
  const [pDesignStatus, setPDesignStatus] = useState<'ready' | 'in_design' | 'planned' | 'hold'>('ready');
  const [pAvailabilityStatus, setPAvailabilityStatus] = useState<AvailabilityStatus>('verified_available');
  const [pAestheticTags, setPAestheticTags] = useState('');
  const [pSeasonTags, setPSeasonTags] = useState('');
  const [pCampaignTags, setPCampaignTags] = useState('');
  const [pAudienceTags, setPAudienceTags] = useState('');
  const [pBtsSkuCode, setPBtsSkuCode] = useState('');
  const [pVariants, setPVariants] = useState<VariantDraft[]>([]);

  // Category editor state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatSortOrder, setEditingCatSortOrder] = useState<number | null>(null);
  const [cName, setCName] = useState('');
  const [cSlug, setCSlug] = useState('');
  const [cEyebrow, setCEyebrow] = useState('Collection');
  const [cDesc, setCDesc] = useState('');
  const [cImg, setCImg] = useState('');
  const [cAlt, setCAlt] = useState('');
  const [cSeoTitle, setCSeoTitle] = useState('');
  const [cMetaDesc, setCMetaDesc] = useState('');
  const [cStatus, setCStatus] = useState<ProductStatus>('published');
  const [cKind, setCKind] = useState<CollectionKind>('style');
  const [cParentId, setCParentId] = useState<string>('');
  const [cH1Heading, setCH1Heading] = useState('');
  const [cLongSeo, setCLongSeo] = useState('');
  const [cIndexable, setCIndexable] = useState(true);

  // Discount editor state
  const [dName, setDName] = useState('');
  const [dScope, setDScope] = useState<'product' | 'category'>('category');
  const [dTargetId, setDTargetId] = useState('');
  const [dType, setDType] = useState<'percentage' | 'fixed'>('percentage');
  const [dValue, setDValue] = useState('10');
  const [dStartsAt, setDStartsAt] = useState('');
  const [dExpiresAt, setDExpiresAt] = useState('');
  const [dEnabled, setDEnabled] = useState(true);
  const [dCombinable, setDCombinable] = useState(false);

  // Inventory inline edits
  const [invDrafts, setInvDrafts] = useState<Record<string, { qty: string; threshold: string }>>({});
  // Order tracking & notes edits
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [trackingDraft, setTrackingDraft] = useState('');
  const [trackingCarrierDraft, setTrackingCarrierDraft] = useState('');
  const [trackingSyncBusy, setTrackingSyncBusy] = useState(false);
  const [trackingSaveBusy, setTrackingSaveBusy] = useState(false);
  const [trackingFeedback, setTrackingFeedback] = useState<{ type: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [trackingProvider, setTrackingProvider] = useState<TrackingProviderStatus | null>(null);
  const [notesDraft, setNotesDraft] = useState('');

  useEffect(() => {
    let active = true;
    adminApi
      .getAuthStatus()
      .then((status) => {
        if (!active) return;
        const envActive = Boolean(status.envAdminConfigured);
        setEnvAdminConfigured(envActive);
        setMissingAuthSecrets(Array.isArray(status.missingSecrets) ? status.missingSecrets : []);
        // Never advertise first-run setup when environment-based admin credentials are configured
        setNeedsSetup(envActive ? false : Boolean(status.needsSetup));
        if (getAdminToken()) {
          return adminApi
            .me()
            .then((me) => {
              if (active) setAdminUser(me.admin);
            })
            .catch((err) => {
              if (!active) return;
              setAdminToken(null);
              setAdminUser(null);
              setAuthStatusNotice('Your administrator session has expired. Please sign in again.');
              if (err instanceof Error && err.message) {
                setAuthError(err.message);
              }
            });
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthError('Unable to reach the administrator authentication service. Please check your connection and try again.');
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const flash = (type: 'ok' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => setBanner(null), 5000);
  };

  const loadAll = async () => {
    setBusy(true);
    try {
      const [ov, pr, ca, di, pm, rv, ms, cu, or, st, pubCat] = await Promise.all([
        adminApi.getOverview(),
        adminApi.getProducts(),
        adminApi.getCategories(),
        adminApi.getDiscounts(),
        adminApi.getPromos(),
        adminApi.getReviews(),
        adminApi.getMessages(),
        adminApi.getCustomers(),
        adminApi.getOrders(),
        adminApi.getSettings(),
        storefrontApi.getCatalog(),
      ]);
      setOverview(ov);
      setProducts(pr.products);
      if (pr.storageMode) setProductStorageMode(pr.storageMode);
      if (pr.demoSummary) setProductDemoSummary(pr.demoSummary);
      setCategories(ca.categories);
      setDiscounts(di.discounts);
      setPromos(pm.promos);
      setReviews(rv.reviews);
      setMessages(ms.messages);
      setCustomers(cu.customers);
      setSubscribers(cu.subscribers);
      setOrders(or.orders);
      if (or.trackingProvider) setTrackingProvider(or.trackingProvider);
      setSettings(st.settings);
      if (pubCat.btsMatrix) setBtsMatrix(pubCat.btsMatrix);
      if (pubCat.homeContent) setHomeContent(pubCat.homeContent);

      setSelectedOrder((prev) => {
        if (!prev) return null;
        const fresh = or.orders.find((o) => o.id === prev.id) ?? null;
        if (fresh) {
          setTrackingDraft(fresh.trackingNumber ?? '');
          setTrackingCarrierDraft(fresh.trackingCarrier ?? '');
          setNotesDraft(fresh.notes ?? '');
        }
        return fresh;
      });

      const drafts: Record<string, { qty: string; threshold: string }> = {};
      for (const p of pr.products) {
        for (const v of p.variants) {
          drafts[v.id] = {
            qty: String(v.stock),
            threshold: String(v.lowStockThreshold),
          };
        }
      }
      setInvDrafts(drafts);
      if (!pCategoryId && ca.categories[0]) {
        setPCategoryId(ca.categories[0].id);
      }
      if (!dTargetId && ca.categories[0]) {
        setDTargetId(ca.categories[0].id);
      }
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err
          ? (err as { status?: number }).status
          : undefined;
      const msg = err instanceof Error ? err.message : 'Unable to load admin data.';
      if (status === 401 || status === 403) {
        setAdminToken(null);
        setAdminUser(null);
        setAuthError(msg);
      } else {
        flash('error', msg);
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (adminUser) {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser]);

  const buildPreflightPayload = () => ({
    id: editingProductId ?? undefined,
    title: pTitle.trim(),
    slug: pSlug.trim(),
    sku: pSku.trim(),
    categoryId: pCategoryId,
    status: pStatus,
    regularPrice: Number(pRegularPrice) || 0,
    shortDescription: pShortDesc.trim(),
    description: pDesc.trim(),
    seoTitle: pSeoTitle.trim(),
    metaDescription: pMetaDesc.trim(),
    imageAlt: pImageAlt.trim(),
    imageUrls: pGalleryText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
    activeVariantCount: pVariants.filter((v) => v.isActive).length,
  });

  const runProductSeoPreflight = async () => {
    setPreflightBusy(true);
    try {
      const res = await adminApi.preflightProductSeo(buildPreflightPayload());
      setPreflightReport(res.preflight);
    } catch {
      // Keep prior report if transient network error occurs during typing
    } finally {
      setPreflightBusy(false);
    }
  };

  useEffect(() => {
    if (!adminUser || !showProductForm) return;
    let cancelled = false;
    setPreflightBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await adminApi.preflightProductSeo(buildPreflightPayload());
        if (!cancelled) {
          setPreflightReport(res.preflight);
        }
      } catch {
        // Ignore transient typing-debounce errors
      } finally {
        if (!cancelled) {
          setPreflightBusy(false);
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    adminUser,
    showProductForm,
    editingProductId,
    pTitle,
    pSlug,
    pSku,
    pCategoryId,
    pStatus,
    pRegularPrice,
    pShortDesc,
    pDesc,
    pSeoTitle,
    pMetaDesc,
    pImageAlt,
    pGalleryText,
    pVariants,
  ]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter a valid administrator email address.');
      return;
    }
    if (!loginPassword) {
      setAuthError('Please enter your administrator password.');
      return;
    }
    setAuthError(null);
    setAuthStatusNotice(null);
    setAuthBusy(true);
    try {
      const canSetup = needsSetup && !envAdminConfigured;
      const res = canSetup
        ? await adminApi.setupAdmin({
            email: cleanEmail,
            fullName: loginName.trim(),
            password: loginPassword,
          })
        : await adminApi.login(cleanEmail, loginPassword);
      setAdminToken(res.token);
      setAdminUser(res.admin);
      setNeedsSetup(false);
      setLoginPassword('');
      setShowLoginPassword(false);
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? (err as { status?: number }).status
          : undefined;
      if (err instanceof TypeError) {
        setAuthError('Network error. Unable to reach the authentication server. Please try again.');
      } else if (status === 403) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Administrator access is restricted to the authorized store administrator account.',
        );
      } else if (status === 401) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Invalid administrator password. Please check your credentials and try again.',
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.');
      }
      setLoginPassword('');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminUser(null);
    setLoginPassword('');
    setAuthError(null);
    setAuthStatusNotice(null);
    setShowLoginPassword(false);
    setSelectedOrder(null);
    setTrackingFeedback(null);
  };

  // ---------------- Product Form Helpers ----------------

  const generateVariantMatrix = () => {
    const colors = pColorsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const sizes = pSizesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const baseSku = (pSku || 'ZC-NEW').toUpperCase();
    const reg = Number(pRegularPrice) || 68;
    const sale = pSalePrice.trim() ? Number(pSalePrice) : null;
    const existingByKey = new Map(pVariants.map((v) => [`${v.color}__${v.size}`, v]));
    const next: VariantDraft[] = [];

    for (const color of colors.length ? colors : ['Default']) {
      const cCode = color.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'STD';
      for (const size of sizes.length ? sizes : ['M']) {
        const key = `${color}__${size}`;
        const prev = existingByKey.get(key);
        next.push(
          prev ?? {
            sku: `${baseSku}-${cCode}-${size.toUpperCase()}`,
            size,
            color,
            regularPrice: reg,
            salePrice: sale,
            stock: 10,
            lowStockThreshold: 5,
            isActive: true,
          },
        );
      }
    }
    setPVariants(next);
  };

  const toSlugPreview = (raw: string) =>
    raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

  const autoFillProductSeo = () => {
    const cleanTitle = pTitle.trim();
    if (!cleanTitle) {
      flash('error', 'Enter a Product Title first to generate SEO fields.');
      return;
    }
    const generatedSlug = toSlugPreview(cleanTitle);
    if (!pSlug.trim() && generatedSlug) {
      setPSlug(generatedSlug);
    }
    const seoSuffix = ' | Zebra Creation';
    const maxTitleLen = 60 - seoSuffix.length;
    const trimmedForSeo =
      cleanTitle.length > maxTitleLen ? `${cleanTitle.slice(0, maxTitleLen - 1).trim()}…` : cleanTitle;
    setPSeoTitle(`${trimmedForSeo}${seoSuffix}`);

    const sourceSummary = (pShortDesc.trim() || pDesc.trim() || `Shop ${cleanTitle} in sizes XS–2XL with made-to-order prints and fast US shipping from Zebra Creation.`)
      .replace(/\s+/g, ' ')
      .trim();
    const metaSnippet = sourceSummary.length > 155 ? `${sourceSummary.slice(0, 152).trim()}...` : sourceSummary;
    setPMetaDesc(metaSnippet);
    if (!pImageAlt.trim()) {
      setPImageAlt(`${cleanTitle}${pProductType ? ` — ${pProductType}` : ''} by Zebra Creation`);
    }
    flash('ok', 'Generated slug, SEO title, meta description, and ALT text.');
  };

  const openNewProduct = () => {
    const newSku = `ZC-NEW-${Math.floor(100 + Math.random() * 899)}`;
    const defaultCat = categories.find((c) => c.status === 'published') ?? categories[0];
    setEditingProductId(null);
    setEditingProductCollections(undefined);
    setPTitle('');
    setPSlug('');
    setPSku(newSku);
    setPCategoryId(defaultCat?.id ?? '');
    setPSubject('Teacher Edit');
    setPShortDesc('');
    setPDesc('');
    setPRegularPrice('68');
    setPSalePrice('');
    setPBadge('');
    setPFabric('');
    setPFit('');
    setPColorsText('Warm Ivory');
    setPSizesText('S, M, L');
    setPGalleryText('');
    setPImageAlt('');
    setPStatus('published');
    setPSeoTitle('');
    setPMetaDesc('');
    setPDepartment('dresses');
    setPProductType('Skater Dress');
    setPPodProvider('Printify');
    setPPrintMethod('AOP Sublimation');
    setPDesignStatus('ready');
    setPAvailabilityStatus('verified_available');
    setPAestheticTags('');
    setPSeasonTags('');
    setPCampaignTags('');
    setPAudienceTags('');
    setPBtsSkuCode('');
    setPVariants([
      { sku: `${newSku}-WAR-S`, size: 'S', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 10, lowStockThreshold: 5, isActive: true },
      { sku: `${newSku}-WAR-M`, size: 'M', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 10, lowStockThreshold: 5, isActive: true },
      { sku: `${newSku}-WAR-L`, size: 'L', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 10, lowStockThreshold: 5, isActive: true },
    ]);
    setPreflightReport(null);
    setShowProductForm(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setEditingProductCollections(p.collections);
    setPTitle(p.title);
    setPSlug(p.handle);
    setPSku(p.sku);
    setPCategoryId(p.categoryId);
    setPSubject(p.subject);
    setPShortDesc(p.shortDescription);
    setPDesc(p.description);
    setPRegularPrice(String(p.regularPrice));
    setPSalePrice(p.salePrice !== null ? String(p.salePrice) : '');
    setPBadge(p.badge ?? '');
    setPFabric(p.fabric);
    setPFit(p.fit);
    setPColorsText(p.colors.join(', '));
    setPSizesText(p.sizes.join(', '));
    setPGalleryText(p.images.map((i) => i.url).join('\n'));
    setPImageAlt(p.imageAlt);
    setPStatus(p.status);
    setPSeoTitle(p.seoTitle);
    setPMetaDesc(p.metaDescription);
    setPDepartment(p.department ?? 'dresses');
    setPProductType(p.productType ?? '');
    setPPodProvider(p.podProvider ?? 'Printify');
    setPPrintMethod(p.printMethod ?? 'AOP Sublimation');
    setPDesignStatus(p.designStatus ?? 'ready');
    setPAvailabilityStatus(p.availabilityStatus ?? 'verified_available');
    setPAestheticTags((p.aestheticTags ?? []).join(', '));
    setPSeasonTags((p.seasonTags ?? []).join(', '));
    setPCampaignTags((p.campaignTags ?? []).join(', '));
    setPAudienceTags((p.targetAudience ?? []).join(', '));
    setPBtsSkuCode(p.btsSkuCode ?? '');
    setPVariants(
      p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        regularPrice: v.regularPrice,
        salePrice: v.salePrice,
        stock: v.stock,
        lowStockThreshold: v.lowStockThreshold,
        isActive: v.isActive,
      })),
    );
    setPreflightReport(null);
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    const gallery = pGalleryText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (gallery.length === 0) {
      flash('error', 'Please add at least one product image URL.');
      return;
    }
    if (pVariants.length === 0) {
      flash('error', 'Please generate or add at least one size/color variant.');
      return;
    }
    const regNum = Number(pRegularPrice);
    const saleNum = pSalePrice.trim() ? Number(pSalePrice) : null;
    if (!Number.isFinite(regNum) || regNum <= 0) {
      flash('error', 'Regular price must be greater than $0.00.');
      return;
    }
    if (saleNum !== null && saleNum > regNum) {
      flash('error', 'Sale price cannot exceed regular price.');
      return;
    }
    const candidateSlug = toSlugPreview(pSlug || pTitle) || toSlugPreview(pSku);
    const localSlugConflict = candidateSlug
      ? products.find((p) => p.handle === candidateSlug && p.id !== editingProductId)
      : undefined;
    const currentSlugConflict =
      preflightReport?.slug === candidateSlug && !preflightReport.checks.slugUnique;
    if (localSlugConflict || currentSlugConflict) {
      flash(
        'error',
        `URL slug "/products/${candidateSlug}" conflicts with "${localSlugConflict?.title || preflightReport?.conflictingSlugProductTitle || 'another product'}". Apply the suggested unique slug in the SEO preflight panel before saving.`,
      );
      return;
    }
    const localSkuConflict = products.find(
      (p) => p.sku.toLowerCase() === pSku.trim().toLowerCase() && p.id !== editingProductId,
    );
    if (localSkuConflict) {
      flash('error', `Base SKU "${pSku.trim().toUpperCase()}" is already used by "${localSkuConflict.title}".`);
      return;
    }
    const seenSkus = new Set<string>();
    for (const v of pVariants) {
      const normalizedSku = v.sku.trim().toUpperCase();
      if (!normalizedSku) {
        flash('error', 'Every variant row must have a SKU.');
        return;
      }
      if (seenSkus.has(normalizedSku)) {
        flash('error', `Duplicate variant SKU detected: ${normalizedSku}. Please make each variant SKU unique.`);
        return;
      }
      seenSkus.add(normalizedSku);
      if (v.salePrice !== null && v.salePrice > v.regularPrice) {
        flash('error', `Variant ${normalizedSku} sale price cannot exceed its regular price.`);
        return;
      }
    }

    const derivedColors = Array.from(
      new Set([
        ...pColorsText.split(',').map((s) => s.trim()).filter(Boolean),
        ...pVariants.map((v) => v.color.trim()).filter(Boolean),
      ]),
    );
    const derivedSizes = Array.from(
      new Set([
        ...pSizesText.split(',').map((s) => s.trim()).filter(Boolean),
        ...pVariants.map((v) => v.size.trim()).filter(Boolean),
      ]),
    );

    try {
      const saved = await adminApi.saveProduct({
        id: editingProductId ?? undefined,
        title: pTitle.trim(),
        slug: pSlug.trim() || undefined,
        sku: pSku.trim(),
        categoryId: pCategoryId,
        collections: editingProductCollections,
        subject: pSubject.trim() || 'Teacher Edit',
        shortDescription: pShortDesc.trim(),
        description: pDesc.trim(),
        regularPrice: regNum,
        salePrice: saleNum,
        badge: pBadge.trim() || null,
        fabric: pFabric.trim(),
        fitNotes: pFit.trim(),
        colors: derivedColors.length ? derivedColors : ['Default'],
        sizes: derivedSizes.length ? derivedSizes : ['M'],
        status: pStatus,
        seoTitle: pSeoTitle.trim(),
        metaDescription: pMetaDesc.trim(),
        imageAlt: pImageAlt.trim() || pTitle.trim(),
        department: pDepartment.trim() || undefined,
        productType: pProductType.trim() || undefined,
        podProvider: pPodProvider.trim() || undefined,
        printMethod: pPrintMethod.trim() || undefined,
        designStatus: pDesignStatus,
        availabilityStatus: pAvailabilityStatus,
        aestheticTags: pAestheticTags.split(',').map((s) => s.trim()).filter(Boolean),
        seasonTags: pSeasonTags.split(',').map((s) => s.trim()).filter(Boolean),
        campaignTags: pCampaignTags.split(',').map((s) => s.trim()).filter(Boolean),
        targetAudience: pAudienceTags.split(',').map((s) => s.trim()).filter(Boolean),
        btsSkuCode: pBtsSkuCode.trim() || undefined,
        images: gallery.map((url, idx) => ({
          url,
          altText: pImageAlt.trim() || pTitle.trim(),
          isPrimary: idx === 0,
        })),
        variants: pVariants,
      });

      if (saved.crawlReadiness) {
        setInspectedSeo({ productTitle: pTitle.trim(), report: saved.crawlReadiness });
        const iv = saved.crawlReadiness.indexingVerification;
        if (saved.status === 'published' && saved.crawlReadiness.crawlReady) {
          const sitemapDetail = iv?.sitemapVerified
            ? `Verified in /sitemap.xml (${iv.sitemapUrlCount} URLs) & SSR ${iv.ssrStatusCode}`
            : 'In /sitemap.xml & SSR HTML';
          const pingDetail =
            iv?.indexNow.status === 'submitted'
              ? ` · IndexNow ping submitted (HTTP ${iv.indexNow.httpStatus ?? 200})`
              : '';
          flash(
            'ok',
            `Published & crawl-ready at /products/${saved.slug} (${sitemapDetail}${pingDetail}). Google controls crawl and indexing timing, so inclusion in search results is not immediate or guaranteed.`,
          );
        } else if (saved.status === 'published' && saved.crawlReadiness.blockingReasons.length > 0) {
          flash('error', `Saved, but indexing is blocked: ${saved.crawlReadiness.blockingReasons[0]}`);
        } else {
          flash('ok', editingProductId ? 'Draft saved.' : 'Product created as draft.');
        }
      } else {
        flash('ok', editingProductId ? 'Product updated and synced.' : 'Product created successfully.');
      }

      setShowProductForm(false);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save product.');
    }
  };

  const handleToggleProductStatus = async (p: Product) => {
    const next: ProductStatus = p.status === 'published' ? 'draft' : 'published';
    try {
      const res = await adminApi.setProductStatus(p.id, next);
      if (res.crawlReadiness) {
        setInspectedSeo({ productTitle: p.title, report: res.crawlReadiness });
        if (next === 'published' && !res.crawlReadiness.crawlReady) {
          flash(
            'error',
            `"${p.title}" set to published, but indexing is blocked: ${res.crawlReadiness.blockingReasons[0] ?? 'Check SEO Inspector below.'}`,
          );
        } else if (next === 'published') {
          flash(
            'ok',
            `"${p.title}" is live, in /sitemap.xml, and crawl-ready. Google controls crawl and indexing timing, so inclusion in search results is not immediate or guaranteed.`,
          );
        } else {
          flash('ok', `"${p.title}" moved to draft (noindex).`);
        }
      } else {
        flash('ok', next === 'published' ? `"${p.title}" is now live.` : `"${p.title}" moved to draft.`);
      }
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleInspectSeo = async (p: Product) => {
    try {
      const res = await adminApi.checkProductSeo(p.id);
      setInspectedSeo({ productTitle: p.title, report: res.crawlReadiness });
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to check SEO readiness.');
    }
  };

  const handleTriggerIndexPing = async (productId: string, productTitle: string) => {
    setPingBusy(true);
    try {
      const res = await adminApi.triggerIndexPing(productId);
      setInspectedSeo({ productTitle, report: res.crawlReadiness });
      const iv = res.crawlReadiness.indexingVerification;
      if (res.crawlReadiness.crawlReady && iv?.sitemapVerified && iv?.ssrVerified) {
        if (iv.indexNow.status === 'submitted') {
          flash(
            'ok',
            `Verified in /sitemap.xml (${iv.sitemapUrlCount} URLs), SSR ${iv.ssrStatusCode}, and IndexNow ping accepted (HTTP ${iv.indexNow.httpStatus ?? 200}).`,
          );
        } else {
          flash(
            'ok',
            `Verified in /sitemap.xml (${iv.sitemapUrlCount} URLs) and live SSR ${iv.ssrStatusCode} HTML with JSON-LD.`,
          );
        }
      } else if (res.crawlReadiness.blockingReasons.length > 0) {
        flash('error', res.crawlReadiness.blockingReasons[0]);
      } else {
        flash('ok', 'Indexing verification refreshed.');
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to run indexing verification.');
    } finally {
      setPingBusy(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      await adminApi.deleteProduct(p.id);
      setConfirmDeleteProductId(null);
      if (inspectedSeo?.report.productId === p.id) {
        setInspectedSeo(null);
      }
      flash('ok', `Deleted "${p.title}".`);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  // ---------------- Category Form ----------------

  const resetCategoryForm = () => {
    setEditingCatId(null);
    setEditingCatSortOrder(null);
    setCName('');
    setCSlug('');
    setCEyebrow('Collection');
    setCDesc('');
    setCImg('');
    setCAlt('');
    setCSeoTitle('');
    setCMetaDesc('');
    setCStatus('published');
    setCKind('style');
    setCParentId('');
    setCH1Heading('');
    setCLongSeo('');
    setCIndexable(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.saveCategory({
        id: editingCatId ?? undefined,
        name: cName.trim(),
        slug: cSlug.trim() || undefined,
        eyebrow: cEyebrow.trim() || 'Collection',
        description: cDesc.trim(),
        imageUrl: cImg.trim() || null,
        imageAlt: cAlt.trim() || cName.trim(),
        seoTitle: cSeoTitle.trim(),
        metaDescription: cMetaDesc.trim(),
        status: cStatus,
        sortOrder: editingCatSortOrder ?? categories.length + 1,
        kind: cKind,
        parentId: cParentId || null,
        h1Heading: cH1Heading.trim() || cName.trim(),
        longSeoDescription: cLongSeo.trim(),
        indexable: cIndexable,
      });
      flash('ok', editingCatId ? 'Category updated and sitemap synced.' : 'Category created.');
      resetCategoryForm();
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save category.');
    }
  };

  // ---------------- Discounts ----------------

  const handleSaveDiscount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.saveDiscount({
        name: dName.trim(),
        scope: dScope,
        targetId: dTargetId,
        discountType: dType,
        value: Number(dValue),
        startsAt: dStartsAt || null,
        expiresAt: dExpiresAt || null,
        isEnabled: dEnabled,
        combinable: dCombinable,
      });
      flash('ok', 'Discount rule saved and active on server pricing.');
      setDName('');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save discount.');
    }
  };

  const handleToggleDiscount = async (rule: DiscountRule) => {
    try {
      await adminApi.saveDiscount({
        id: rule.id,
        name: rule.name,
        scope: rule.scope,
        targetId: rule.targetId,
        discountType: rule.discountType,
        value: rule.value,
        startsAt: rule.startsAt,
        expiresAt: rule.expiresAt,
        isEnabled: !rule.isEnabled,
        combinable: rule.combinable,
      });
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to toggle discount.');
    }
  };

  // ---------------- Inventory Save ----------------

  const handleSaveStock = async (variantId: string) => {
    const draft = invDrafts[variantId];
    if (!draft) return;
    try {
      await adminApi.updateInventory(
        variantId,
        Math.max(0, Number(draft.qty) || 0),
        Math.max(0, Number(draft.threshold) || 5),
      );
      flash('ok', 'Inventory updated.');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update inventory.');
    }
  };

  const handleUploadImageFile = async (file: File | undefined, target: 'product' | 'category') => {
    if (!file) return;
    setUploadingMedia(target);
    try {
      const res = await adminApi.uploadMedia(file);
      if (target === 'product') {
        setPGalleryText((prev) => {
          const lines = prev
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
          lines.push(res.url);
          return lines.join('\n');
        });
      } else {
        setCImg(res.url);
      }
      flash('ok', `Image uploaded (${res.storage === 'supabase' ? 'Supabase Storage' : 'Store Media'}).`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingMedia(null);
    }
  };

  // ---------------- Order Updates ----------------

  const handleUpdateOrderStatus = async (orderId: string, orderStatus: OrderStatus) => {
    try {
      const res = await adminApi.updateOrder(orderId, { orderStatus });
      flash('ok', `Order status updated to ${orderStatus}.`);
      await loadAll();
      if (selectedOrder?.id === orderId) {
        setSelectedOrder({
          ...selectedOrder,
          orderStatus,
          paymentStatus: (res.paymentStatus as OrderRecord['paymentStatus']) ?? selectedOrder.paymentStatus,
        });
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to update order.');
    }
  };

  const handleSaveTracking = async (orderId: string) => {
    const rawTracking = trackingDraft.trim();
    if (!rawTracking) {
      setTrackingFeedback({ type: 'error', text: 'Please enter a Tracking ID, or click Clear Tracking to remove it.' });
      return;
    }
    const cleanTracking = normalizeTrackingNumberInput(rawTracking);
    if (!isValidTrackingNumber(cleanTracking)) {
      setTrackingFeedback({
        type: 'error',
        text: 'Tracking ID must be 6–80 characters using only letters, numbers, or hyphens.',
      });
      return;
    }
    if (!trackingCarrierDraft) {
      setTrackingFeedback({ type: 'error', text: 'Please select a shipping carrier before saving.' });
      return;
    }
    setTrackingSaveBusy(true);
    setTrackingFeedback(null);
    try {
      const res = await adminApi.updateOrder(orderId, {
        trackingNumber: cleanTracking,
        trackingCarrier: trackingCarrierDraft,
      });
      if (res.migrationRequired) {
        setTrackingFeedback({
          type: 'warn',
          text: 'Tracking number saved, but extended carrier tracking columns require applying the latest Supabase migration.',
        });
      } else if (res.syncStatus === 'unavailable' && res.syncMessage) {
        setTrackingFeedback({ type: 'warn', text: res.syncMessage });
      } else if (res.syncMessage) {
        setTrackingFeedback({ type: 'ok', text: res.syncMessage });
      } else {
        setTrackingFeedback({ type: 'ok', text: 'Tracking information saved.' });
      }
      flash('ok', 'Tracking details saved.');
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save tracking details.';
      setTrackingFeedback({ type: 'error', text: msg });
      flash('error', msg);
    } finally {
      setTrackingSaveBusy(false);
    }
  };

  const handleClearTracking = async (orderId: string) => {
    setTrackingSaveBusy(true);
    setTrackingFeedback(null);
    try {
      await adminApi.updateOrder(orderId, {
        trackingNumber: null,
        trackingCarrier: null,
      });
      setTrackingDraft('');
      setTrackingCarrierDraft('');
      setTrackingFeedback({ type: 'ok', text: 'Tracking ID removed from this order.' });
      flash('ok', 'Tracking ID removed.');
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to clear tracking ID.';
      setTrackingFeedback({ type: 'error', text: msg });
      flash('error', msg);
    } finally {
      setTrackingSaveBusy(false);
    }
  };

  const handleSyncTracking = async (orderId: string) => {
    setTrackingSyncBusy(true);
    setTrackingFeedback(null);
    try {
      const res = await adminApi.syncOrderTracking(orderId);
      if (res.migrationRequired) {
        setTrackingFeedback({
          type: 'warn',
          text: 'Live carrier data fetched, but apply the latest Supabase migration to persist full event history.',
        });
      } else if (res.cached && res.message) {
        setTrackingFeedback({ type: 'ok', text: res.message });
      } else {
        setTrackingFeedback({
          type: 'ok',
          text: res.trackingStatusLabel
            ? `Synced with carrier — current status: ${res.trackingStatusLabel}.`
            : 'Carrier tracking synced.',
        });
      }
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live tracking sync failed.';
      setTrackingFeedback({ type: 'error', text: msg });
    } finally {
      setTrackingSyncBusy(false);
    }
  };

  const handleSaveOrderNotes = async (orderId: string) => {
    try {
      await adminApi.updateOrder(orderId, { notes: notesDraft.trim() });
      flash('ok', 'Order notes saved.');
      await loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save order notes.');
    }
  };

  // ---------------- Settings Save ----------------

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await adminApi.saveSettings({
        storeName: settings.storeName,
        flatShippingRate: Number(settings.flatShippingRate),
        freeShippingThreshold: Number(settings.freeShippingThreshold),
        defaultTaxRate: Number(settings.defaultTaxRate),
        lowStockThreshold: Number(settings.lowStockThreshold),
        enforceUsGeoRestriction: false,
        supportEmail: settings.supportEmail,
      });
      flash('ok', 'Store settings saved.');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  // ---------------- Auth Gate ----------------

  if (!authReady) {
    return (
      <section className="zc-section zc-scheme-paper">
        <div className="zc-container" style={{ maxWidth: 460, textAlign: 'center' }}>
          <p style={{ color: 'var(--zc-muted)' }}>Checking administrator session...</p>
        </div>
      </section>
    );
  }

  if (!adminUser) {
    const showSetupForm = needsSetup && !envAdminConfigured;
    return (
      <section className="zc-section zc-scheme-lilac zc-admin-login-section">
        <div className="zc-container zc-admin-login-wrap">
          <button
            type="button"
            className="zc-btn zc-btn--text"
            style={{ marginBottom: 20 }}
            onClick={onBackToStore}
          >
            <ArrowLeft size={16} /> Back to Storefront
          </button>

          <div className="zc-card-panel zc-admin-login-card">
            <div className="zc-admin-login-brand">
              <span className="zc-admin-login-badge" aria-hidden="true">
                <Shield size={20} strokeWidth={1.9} />
              </span>
              <div>
                <p className="zc-eyebrow" style={{ margin: 0 }}>
                  {showSetupForm ? 'First-Run Admin Setup' : 'Authorized Administrator Only'}
                </p>
                <p className="zc-admin-login-store">Zebra Creation Administration</p>
              </div>
            </div>

            <h1 className="zc-heading" style={{ fontSize: '1.9rem', marginTop: 14, marginBottom: 8 }}>
              {showSetupForm ? 'Initialize Admin Account' : 'Admin Sign In'}
            </h1>
            <p className="zc-admin-login-desc">
              {showSetupForm
                ? 'Set the authorized administrator password to protect catalog, inventory, and order management.'
                : 'Restricted portal for the authorized store administrator. Customer accounts cannot sign in here.'}
            </p>

            {missingAuthSecrets.length > 0 && (
              <div className="zc-alert zc-alert--error" role="alert">
                Required Cloudflare secret(s) missing at runtime:{' '}
                <strong>{missingAuthSecrets.join(', ')}</strong>. Add them under Cloudflare Pages
                Production variables before signing in.
              </div>
            )}

            {authStatusNotice && !authError && (
              <div className="zc-alert zc-alert--info" role="status">
                {authStatusNotice}
              </div>
            )}

            {authError && (
              <div id="adm-login-error" className="zc-alert zc-alert--error" role="alert">
                {authError}
              </div>
            )}

            <form
              onSubmit={handleAuthSubmit}
              className="zc-admin-login-form"
              noValidate
              aria-describedby={authError ? 'adm-login-error' : undefined}
            >
              {showSetupForm && (
                <div className="zc-field">
                  <label className="zc-label" htmlFor="adm-name">
                    Administrator Name
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    required
                    autoComplete="name"
                    className="zc-input"
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value)}
                    disabled={authBusy}
                  />
                </div>
              )}

              <div className="zc-field">
                <label className="zc-label" htmlFor="adm-email">
                  Administrator Email
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  autoComplete="username"
                  inputMode="email"
                  className="zc-input"
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="Enter authorized administrator email"
                  aria-invalid={Boolean(authError)}
                  disabled={authBusy}
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="adm-pass">
                  Password
                </label>
                <div className="zc-pw-wrap">
                  <input
                    id="adm-pass"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    autoComplete={showSetupForm ? 'new-password' : 'current-password'}
                    minLength={showSetupForm ? 8 : 1}
                    className="zc-input zc-pw-input"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder={showSetupForm ? 'At least 8 characters' : 'Enter administrator password'}
                    aria-invalid={Boolean(authError)}
                    disabled={authBusy}
                  />
                  <button
                    type="button"
                    className="zc-pw-toggle"
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showLoginPassword}
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    disabled={authBusy}
                  >
                    {showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="zc-btn zc-btn--full" disabled={authBusy}>
                {authBusy ? (
                  <>
                    <RefreshCw size={15} className="zc-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : showSetupForm ? (
                  'Create Admin Account'
                ) : (
                  'Sign In to Admin Dashboard'
                )}
              </button>
            </form>

            <p className="zc-admin-login-footnote">
              Protected session · Admin tokens stay in memory only and expire after 12 hours.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // ---------------- Authenticated Dashboard ----------------

  return (
    <section className="zc-section zc-scheme-paper" style={{ paddingTop: 32 }}>
      <div className="zc-container">
        <div className="zc-admin-header">
          <div>
            <p className="zc-eyebrow">Zebra Creation Admin</p>
            <h1 className="zc-heading" style={{ fontSize: 'clamp(1.8rem, 3vw, 2.5rem)', marginTop: 6 }}>
              Store Management
            </h1>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={loadAll}>
              <RefreshCw size={14} /> {busy ? 'Syncing...' : 'Refresh'}
            </button>
            <button type="button" className="zc-btn zc-btn--outline zc-btn--sm" onClick={onBackToStore}>
              View Storefront
            </button>
            <button type="button" className="zc-btn zc-btn--text" onClick={handleLogout}>
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        </div>

        {banner && (
          <div className={`zc-alert ${banner.type === 'ok' ? 'zc-alert--ok' : 'zc-alert--error'}`}>
            {banner.text}
          </div>
        )}

        <div className="zc-admin-tabs" role="tablist">
          {(
            [
              ['overview', 'Overview', Package],
              ['products', `Products (${products.length})`, Tag],
              ['categories', `Categories (${categories.length})`, Package],
              ['seasonal', 'Seasonal & Campaigns', Calendar],
              ['bts-home', 'BTS & Home CMS', Home],
              ['inventory', 'Inventory', AlertTriangle],
              ['discounts', `Discounts (${discounts.length + promos.length})`, Percent],
              ['orders', `Orders (${orders.length})`, ShoppingBag],
              ['customers', `Customers (${customers.length})`, Users],
              ['reviews', `Reviews (${reviews.length})`, Star],
              ['messages', `Messages (${messages.length})`, MessageSquare],
              ['settings', 'Settings', Settings],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={`zc-chip ${tab === id ? 'zc-chip--active' : ''}`}
              onClick={() => setTab(id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        {/* OVERVIEW */}
        {tab === 'overview' && overview && (
          <div>
            <div className="zc-kpi-grid">
              <div className="zc-kpi-card">
                <span className="zc-caption">Total Products</span>
                <strong className="zc-kpi-val">{overview.totalProducts}</strong>
                <span className="zc-kpi-sub">{overview.publishedProducts} published live</span>
              </div>
              <div className="zc-kpi-card">
                <span className="zc-caption">Categories</span>
                <strong className="zc-kpi-val">{overview.totalCategories}</strong>
                <span className="zc-kpi-sub">SEO sitemap synced</span>
              </div>
              <div className="zc-kpi-card">
                <span className="zc-caption">Total Orders</span>
                <strong className="zc-kpi-val">{overview.totalOrders}</strong>
                <span className="zc-kpi-sub">{overview.paidOrders} paid / fulfilled</span>
              </div>
              <div className="zc-kpi-card">
                <span className="zc-caption">Total Revenue (USD)</span>
                <strong className="zc-kpi-val">{formatUsd(overview.totalRevenue)}</strong>
                <span className="zc-kpi-sub">Verified payments only</span>
              </div>
              <div className="zc-kpi-card">
                <span className="zc-caption">Low-Stock Variants</span>
                <strong className="zc-kpi-val" style={{ color: overview.lowStockCount > 0 ? 'var(--zc-primary)' : undefined }}>
                  {overview.lowStockCount}
                </strong>
                <span className="zc-kpi-sub">At or below threshold</span>
              </div>
              <div className="zc-kpi-card">
                <span className="zc-caption">Active Discounts</span>
                <strong className="zc-kpi-val">{overview.activeDiscounts}</strong>
                <span className="zc-kpi-sub">Server-validated rules</span>
              </div>
            </div>

            <div className="zc-admin-two-col">
              <div className="zc-card-panel">
                <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                  Recent Orders
                </h2>
                {overview.recentOrders.length === 0 ? (
                  <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
                    No customer orders recorded yet. Orders appear here immediately after checkout.
                  </p>
                ) : (
                  <div className="zc-table-wrap">
                    <table className="zc-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Customer</th>
                          <th>Status</th>
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.recentOrders.map((o) => (
                          <tr key={o.id}>
                            <td><strong>{o.orderNumber}</strong></td>
                            <td>{o.customerName}</td>
                            <td><span className="zc-status-pill">{o.orderStatus}</span></td>
                            <td>{formatUsd(o.totalAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="zc-card-panel">
                <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                  Low-Stock Attention
                </h2>
                {overview.lowStockVariants.length === 0 ? (
                  <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
                    All product variants are currently above their low-stock threshold.
                  </p>
                ) : (
                  <div className="zc-table-wrap">
                    <table className="zc-table">
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Variant</th>
                          <th>Left</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.lowStockVariants.slice(0, 10).map((lv) => (
                          <tr key={lv.variantId}>
                            <td><code>{lv.sku}</code></td>
                            <td>
                              {lv.productTitle} <br />
                              <small style={{ color: 'var(--zc-muted)' }}>
                                {lv.color} · {lv.size}
                              </small>
                            </td>
                            <td>
                              <strong style={{ color: 'var(--zc-primary)' }}>{lv.stock}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PRODUCTS */}
        {tab === 'products' && (() => {
          const selectedCategory = categories.find((c) => c.id === pCategoryId);
          const categoryIsDraft = selectedCategory && selectedCategory.status !== 'published';
          const effectivePreviewSlug = toSlugPreview(pSlug || pTitle || pSku) || 'product-url';
          const effectiveSeoTitleLen = (pSeoTitle.trim() || (pTitle.trim() ? `${pTitle.trim()} | Zebra Creation USA` : '')).length;
          const effectiveMetaLen = (pMetaDesc.trim() || pShortDesc.trim() || pDesc.trim()).length;
          const galleryList = pGalleryText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);

          const queryLower = productSearch.trim().toLowerCase();
          const filteredProducts = products.filter((p) => {
            if (productFilter === 'index_ready' && !p.crawlReadiness?.crawlReady) return false;
            if (productFilter === 'draft' && p.status !== 'draft') return false;
            if (
              productFilter === 'blocked' &&
              !(p.status === 'published' && p.crawlReadiness && !p.crawlReadiness.crawlReady)
            ) {
              return false;
            }
            if (!queryLower) return true;
            return (
              p.title.toLowerCase().includes(queryLower) ||
              p.sku.toLowerCase().includes(queryLower) ||
              p.handle.toLowerCase().includes(queryLower)
            );
          });

          const indexReadyCount = products.filter((p) => p.crawlReadiness?.crawlReady).length;
          const blockedCount = products.filter(
            (p) => p.status === 'published' && p.crawlReadiness && !p.crawlReadiness.crawlReady,
          ).length;

          return (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
              <div>
                <h2 className="zc-heading" style={{ fontSize: '1.5rem' }}>
                  Product Catalog
                </h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--zc-muted)', marginTop: 2 }}>
                  Publishing a product immediately activates SSR HTML, canonical meta, JSON-LD schema, internal collection links, and <code>/sitemap.xml</code>.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zc-btn zc-btn--outline zc-btn--sm"
                >
                  <Globe size={14} /> View Sitemap XML
                </a>
                <button type="button" className="zc-btn zc-btn--sm" onClick={openNewProduct}>
                  <Plus size={15} /> Add Product
                </button>
              </div>
            </div>

            {showProductForm && (
              <form onSubmit={handleSaveProduct} className="zc-card-panel" style={{ marginBottom: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
                  <h3 className="zc-heading" style={{ fontSize: '1.3rem' }}>
                    {editingProductId ? 'Edit Product' : 'New Product'}
                  </h3>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="zc-btn zc-btn--secondary zc-btn--sm"
                      onClick={autoFillProductSeo}
                    >
                      <Sparkles size={14} /> Auto-Fill SEO &amp; Slug
                    </button>
                    <button type="button" className="zc-btn zc-btn--text" onClick={() => setShowProductForm(false)}>
                      Cancel
                    </button>
                  </div>
                </div>

                {pStatus === 'published' && categoryIsDraft && (
                  <div className="zc-alert zc-alert--error" style={{ marginBottom: 16 }}>
                    Assigned category <strong>{selectedCategory?.name}</strong> is currently <strong>Draft</strong>. Publish that category or pick a published category so this product is immediately crawl &amp; index ready.
                  </div>
                )}

                <div className="zc-form-grid">
                  <div className="zc-field">
                    <label className="zc-label">Product Title *</label>
                    <input className="zc-input" required value={pTitle} onChange={(e) => setPTitle(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">URL Slug (Canonical: /products/{effectivePreviewSlug})</label>
                    <input className="zc-input" value={pSlug} onChange={(e) => setPSlug(e.target.value)} placeholder="auto-generated-from-title" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Base SKU (Unique) *</label>
                    <input className="zc-input" required value={pSku} onChange={(e) => setPSku(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Category *</label>
                    <select className="zc-input" required value={pCategoryId} onChange={(e) => setPCategoryId(e.target.value)}>
                      <option value="">-- Select Category --</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.status === 'draft' ? ' (Draft — Hidden)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Subject / Line</label>
                    <input className="zc-input" value={pSubject} onChange={(e) => setPSubject(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Status</label>
                    <select className="zc-input" value={pStatus} onChange={(e) => setPStatus(e.target.value as ProductStatus)}>
                      <option value="published">Published (Live &amp; SEO Indexed)</option>
                      <option value="draft">Draft (Hidden / Noindex)</option>
                    </select>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Regular Price (USD) *</label>
                    <input type="number" step="0.01" min="0.01" required className="zc-input" value={pRegularPrice} onChange={(e) => setPRegularPrice(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Sale Price (USD, optional)</label>
                    <input type="number" step="0.01" min="0" className="zc-input" value={pSalePrice} onChange={(e) => setPSalePrice(e.target.value)} />
                  </div>
                  <div className="zc-field zc-field--full">
                    <label className="zc-label">Short Description</label>
                    <input className="zc-input" value={pShortDesc} onChange={(e) => setPShortDesc(e.target.value)} />
                  </div>
                  <div className="zc-field zc-field--full">
                    <label className="zc-label">Full Description *</label>
                    <textarea className="zc-textarea" required minLength={5} value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Fabric &amp; Feel</label>
                    <input className="zc-input" value={pFabric} onChange={(e) => setPFabric(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Fit Notes</label>
                    <input className="zc-input" value={pFit} onChange={(e) => setPFit(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Badge (optional)</label>
                    <input className="zc-input" value={pBadge} onChange={(e) => setPBadge(e.target.value)} placeholder="Bestseller / New Print" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Primary Image ALT Text</label>
                    <input className="zc-input" value={pImageAlt} onChange={(e) => setPImageAlt(e.target.value)} />
                  </div>
                  <div className="zc-field zc-field--full">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                      <label className="zc-label" style={{ marginBottom: 0 }}>
                        Image Gallery URLs (one per line — first is primary) *
                      </label>
                      <label className="zc-btn zc-btn--secondary zc-btn--sm" style={{ cursor: 'pointer' }}>
                        <Upload size={14} />
                        <span>{uploadingMedia === 'product' ? 'Uploading...' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          style={{ display: 'none' }}
                          disabled={uploadingMedia !== null}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.currentTarget.value = '';
                            void handleUploadImageFile(f, 'product');
                          }}
                        />
                      </label>
                    </div>
                    <textarea className="zc-textarea" style={{ minHeight: 74 }} required value={pGalleryText} onChange={(e) => setPGalleryText(e.target.value)} />
                    {galleryList.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                        {galleryList.slice(0, 8).map((url, idx) => (
                          <div key={`${url}-${idx}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                            <img
                              src={url}
                              alt={`Preview ${idx + 1}`}
                              className="zc-admin-thumb"
                              style={{
                                width: 58,
                                height: 70,
                                objectFit: 'cover',
                                borderRadius: 8,
                                border: idx === 0 ? '2px solid var(--zc-primary)' : '1px solid var(--zc-line)',
                              }}
                            />
                            <div style={{ display: 'flex', gap: 4, fontSize: '0.7rem' }}>
                              {idx > 0 && (
                                <button
                                  type="button"
                                  className="zc-btn zc-btn--text"
                                  style={{ padding: '2px 4px', fontSize: '0.7rem' }}
                                  onClick={() => {
                                    const reordered = [url, ...galleryList.filter((_, i) => i !== idx)];
                                    setPGalleryText(reordered.join('\n'));
                                  }}
                                >
                                  Primary
                                </button>
                              )}
                              <button
                                type="button"
                                className="zc-btn zc-btn--text"
                                style={{ padding: '2px 4px', fontSize: '0.7rem', color: 'var(--zc-primary)' }}
                                onClick={() => {
                                  const next = galleryList.filter((_, i) => i !== idx);
                                  setPGalleryText(next.join('\n'));
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Colors (comma-separated)</label>
                    <input className="zc-input" value={pColorsText} onChange={(e) => setPColorsText(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Sizes (comma-separated)</label>
                    <input className="zc-input" value={pSizesText} onChange={(e) => setPSizesText(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Department</label>
                    <select className="zc-input" value={pDepartment} onChange={(e) => setPDepartment(e.target.value)}>
                      <option value="dresses">Dresses</option>
                      <option value="tops">Tops</option>
                      <option value="leggings">Leggings</option>
                      <option value="bottoms">Bottoms</option>
                    </select>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Product Type</label>
                    <input className="zc-input" value={pProductType} onChange={(e) => setPProductType(e.target.value)} placeholder="Skater Dress, Crewneck Sweatshirt..." />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">POD Provider</label>
                    <input className="zc-input" value={pPodProvider} onChange={(e) => setPPodProvider(e.target.value)} placeholder="Printify / Printful" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Print Method</label>
                    <input className="zc-input" value={pPrintMethod} onChange={(e) => setPPrintMethod(e.target.value)} placeholder="AOP Sublimation / DTG" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Design Status</label>
                    <select className="zc-input" value={pDesignStatus} onChange={(e) => setPDesignStatus(e.target.value as 'ready' | 'in_design' | 'planned' | 'hold')}>
                      <option value="ready">Ready</option>
                      <option value="in_design">In Design</option>
                      <option value="planned">Planned</option>
                      <option value="hold">Hold</option>
                    </select>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Availability Status</label>
                    <select className="zc-input" value={pAvailabilityStatus} onChange={(e) => setPAvailabilityStatus(e.target.value as AvailabilityStatus)}>
                      <option value="verified_available">Verified Available</option>
                      <option value="alternative_available">Alternative Available</option>
                      <option value="awaiting_verification">Awaiting Verification</option>
                      <option value="unavailable">Unavailable</option>
                    </select>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Aesthetic Tags (comma-separated)</label>
                    <input className="zc-input" value={pAestheticTags} onChange={(e) => setPAestheticTags(e.target.value)} placeholder="dark-academia, cottagecore" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Season Tags (comma-separated)</label>
                    <input className="zc-input" value={pSeasonTags} onChange={(e) => setPSeasonTags(e.target.value)} placeholder="spring, summer, fall, winter" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Campaign Tags (comma-separated)</label>
                    <input className="zc-input" value={pCampaignTags} onChange={(e) => setPCampaignTags(e.target.value)} placeholder="back-to-school, halloween" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">BTS SKU Code (optional)</label>
                    <input className="zc-input" value={pBtsSkuCode} onChange={(e) => setPBtsSkuCode(e.target.value)} placeholder="BTS-DR-03" />
                  </div>
                  <div className="zc-field zc-field--full">
                    <label className="zc-label">Target Audience (comma-separated)</label>
                    <input className="zc-input" value={pAudienceTags} onChange={(e) => setPAudienceTags(e.target.value)} placeholder="Teachers, Librarians, College Students" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">
                      SEO Title <span style={{ color: 'var(--zc-muted)', fontWeight: 400 }}>({effectiveSeoTitleLen}/60 chars)</span>
                    </label>
                    <input className="zc-input" value={pSeoTitle} onChange={(e) => setPSeoTitle(e.target.value)} placeholder="Defaults cleanly from product title" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">
                      Meta Description <span style={{ color: 'var(--zc-muted)', fontWeight: 400 }}>({effectiveMetaLen}/160 chars)</span>
                    </label>
                    <input className="zc-input" value={pMetaDesc} onChange={(e) => setPMetaDesc(e.target.value)} placeholder="Defaults cleanly from short/full description" />
                  </div>
                </div>

                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--zc-line)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                    <h4 className="zc-heading" style={{ fontSize: '1.15rem' }}>
                      Size &amp; Color Variants ({pVariants.length})
                    </h4>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                        onClick={() => {
                          const base = (pSku || 'ZC-NEW').trim().toUpperCase();
                          setPVariants((prev) => [
                            ...prev,
                            {
                              sku: `${base}-V${prev.length + 1}`,
                              size: 'M',
                              color: pColorsText.split(',')[0]?.trim() || 'Default',
                              regularPrice: Number(pRegularPrice) || 68,
                              salePrice: pSalePrice.trim() ? Number(pSalePrice) : null,
                              stock: 10,
                              lowStockThreshold: 5,
                              isActive: true,
                            },
                          ]);
                        }}
                      >
                        <Plus size={14} /> Add Variant Row
                      </button>
                      <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={generateVariantMatrix}>
                        Generate Matrix from Colors/Sizes
                      </button>
                    </div>
                  </div>

                  <div className="zc-table-wrap">
                    <table className="zc-table">
                      <thead>
                        <tr>
                          <th>Color</th>
                          <th>Size</th>
                          <th>Variant SKU</th>
                          <th>Regular ($)</th>
                          <th>Sale ($)</th>
                          <th>Stock</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {pVariants.map((v, idx) => (
                          <tr key={`${v.color}-${v.size}-${idx}`}>
                            <td>
                              <input
                                className="zc-input zc-input--sm"
                                value={v.color}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, color: e.target.value };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                className="zc-input zc-input--sm"
                                style={{ width: 68 }}
                                value={v.size}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, size: e.target.value };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                className="zc-input zc-input--sm"
                                value={v.sku}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, sku: e.target.value };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="zc-input zc-input--sm"
                                value={v.regularPrice}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, regularPrice: Number(e.target.value) };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="zc-input zc-input--sm"
                                value={v.salePrice ?? ''}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, salePrice: e.target.value ? Number(e.target.value) : null };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                className="zc-input zc-input--sm"
                                value={v.stock}
                                onChange={(e) => {
                                  const next = [...pVariants];
                                  next[idx] = { ...v, stock: Math.max(0, Number(e.target.value)) };
                                  setPVariants(next);
                                }}
                              />
                            </td>
                            <td>
                              {pVariants.length > 1 && (
                                <button
                                  type="button"
                                  className="zc-icon-btn"
                                  title="Remove variant row"
                                  onClick={() => setPVariants((prev) => prev.filter((_, i) => i !== idx))}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Automated SEO Metadata & Crawl-Readiness Preflight Check */}
                <div
                  style={{
                    marginTop: 22,
                    padding: 16,
                    borderRadius: 12,
                    background: 'var(--zc-lilac)',
                    border: preflightReport?.crawlReady
                      ? '1px solid #16a34a'
                      : preflightReport && !preflightReport.checks.slugUnique
                        ? '1px solid var(--zc-primary)'
                        : '1px solid var(--zc-line)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {preflightReport?.crawlReady ? (
                        <CheckCircle2 size={17} style={{ color: '#16a34a' }} />
                      ) : (
                        <AlertTriangle size={17} style={{ color: 'var(--zc-primary)' }} />
                      )}
                      <strong style={{ fontSize: '0.94rem' }}>
                        Pre-Publish SEO Metadata &amp; Crawl-Readiness Check
                      </strong>
                      <span
                        className={`zc-status-pill ${preflightReport?.crawlReady ? 'zc-status-pill--ok' : ''}`}
                      >
                        {preflightBusy && !preflightReport
                          ? 'Checking...'
                          : preflightReport?.crawlReady
                            ? `Crawl Ready (${preflightReport.robots})`
                            : pStatus === 'draft'
                              ? 'Draft (noindex, follow)'
                              : 'Needs Fixes Before Publish'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {preflightReport && !preflightReport.checks.slugUnique && preflightReport.suggestedSlug && (
                        <button
                          type="button"
                          className="zc-btn zc-btn--secondary zc-btn--sm"
                          onClick={() => setPSlug(preflightReport.suggestedSlug)}
                        >
                          Use Unique Slug: /{preflightReport.suggestedSlug}
                        </button>
                      )}
                      <button
                        type="button"
                        className="zc-btn zc-btn--outline zc-btn--sm"
                        disabled={preflightBusy}
                        onClick={() => void runProductSeoPreflight()}
                      >
                        <RefreshCw size={13} /> {preflightBusy ? 'Checking...' : 'Re-Check SEO'}
                      </button>
                    </div>
                  </div>

                  {preflightReport && (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.checks.slugUnique
                              ? 'zc-state-tag--ready'
                              : 'zc-state-tag--hold'
                          }`}
                        >
                          {preflightReport.checks.slugUnique
                            ? `Slug Unique (/products/${preflightReport.slug})`
                            : !preflightReport.checks.slugValid
                              ? 'Slug Invalid/Empty'
                              : `Duplicate Slug (${preflightReport.conflictingSlugProductTitle || 'Conflict'})`}
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.checks.skuUnique
                              ? 'zc-state-tag--ready'
                              : 'zc-state-tag--hold'
                          }`}
                        >
                          {preflightReport.checks.skuUnique ? 'SKU Unique' : 'SKU Conflict/Missing'}
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.titleLengthStatus === 'optimal'
                              ? 'zc-state-tag--ready'
                              : preflightReport.titleLengthStatus === 'missing'
                                ? 'zc-state-tag--hold'
                                : 'zc-state-tag--in_design'
                          }`}
                        >
                          Title: {preflightReport.seoTitleLength}/60 chars (
                          {preflightReport.titleLengthStatus === 'optimal'
                            ? 'Optimal'
                            : preflightReport.titleLengthStatus === 'short'
                              ? 'Short <30'
                              : preflightReport.titleLengthStatus === 'long'
                                ? 'Long >60'
                                : 'Missing'}
                          )
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.metaLengthStatus === 'optimal'
                              ? 'zc-state-tag--ready'
                              : preflightReport.metaLengthStatus === 'missing'
                                ? 'zc-state-tag--hold'
                                : 'zc-state-tag--in_design'
                          }`}
                        >
                          Meta: {preflightReport.metaDescriptionLength}/160 chars (
                          {preflightReport.metaLengthStatus === 'optimal'
                            ? 'Optimal'
                            : preflightReport.metaLengthStatus === 'short'
                              ? 'Short <120'
                              : preflightReport.metaLengthStatus === 'long'
                                ? 'Long >160'
                                : 'Missing'}
                          )
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.indexReady ? 'zc-state-tag--ready' : 'zc-state-tag--hold'
                          }`}
                        >
                          Robots: {preflightReport.robots}
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.inSitemap ? 'zc-state-tag--ready' : 'zc-state-tag--hold'
                          }`}
                        >
                          {preflightReport.inSitemap ? 'Sitemap: Included' : 'Sitemap: Excluded'}
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.checks.categoryPublished
                              ? 'zc-state-tag--ready'
                              : 'zc-state-tag--hold'
                          }`}
                        >
                          {preflightReport.checks.categoryPublished
                            ? 'Category: Published'
                            : 'Category: Draft/Missing'}
                        </span>
                        <span
                          className={`zc-state-tag ${
                            preflightReport.jsonLdReady ? 'zc-state-tag--ready' : 'zc-state-tag--planned'
                          }`}
                        >
                          Schema: {preflightReport.jsonLdType} {preflightReport.jsonLdReady ? 'Ready' : 'Paused'}
                        </span>
                      </div>

                      {preflightReport.effectiveSeoTitle && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: 12,
                            borderRadius: 8,
                            background: 'var(--zc-bg, #ffffff)',
                            border: '1px solid var(--zc-line)',
                          }}
                        >
                          <div style={{ fontSize: '0.74rem', color: 'var(--zc-muted)', marginBottom: 4 }}>
                            Search Snippet Preview · <code>{preflightReport.canonicalUrl}</code>
                          </div>
                          <div style={{ fontSize: '0.96rem', fontWeight: 600, color: '#1a0dab' }}>
                            {preflightReport.effectiveSeoTitle}
                          </div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--zc-muted)', marginTop: 2 }}>
                            {preflightReport.effectiveMetaDescription || 'Add a short description or meta description to preview your search snippet.'}
                          </div>
                        </div>
                      )}

                      {preflightReport.blockingReasons.length > 0 && (
                        <div style={{ marginTop: 10, fontSize: '0.84rem', color: 'var(--zc-primary)' }}>
                          <strong>Index blockers:</strong> {preflightReport.blockingReasons.join(' ')}
                        </div>
                      )}
                      {preflightReport.warnings.length > 0 && (
                        <div style={{ marginTop: 6, fontSize: '0.82rem', color: 'var(--zc-muted)' }}>
                          <strong>Metadata recommendations:</strong> {preflightReport.warnings.join(' · ')}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div style={{ marginTop: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button type="submit" className="zc-btn">
                    {editingProductId ? 'Save Changes' : pStatus === 'published' ? 'Create & Publish Live' : 'Save as Draft'}
                  </button>
                  <button type="button" className="zc-btn zc-btn--text" onClick={() => setShowProductForm(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {productDemoSummary && (
              <div
                className="zc-card-panel"
                style={{
                  marginBottom: 18,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  background: 'var(--zc-lilac)',
                }}
              >
                <div style={{ fontSize: '0.88rem', color: 'var(--zc-ink)' }}>
                  <strong>Catalog Source:</strong>{' '}
                  {productStorageMode === 'supabase' ? 'Supabase Live Database' : 'Local JSON Store (data/zebra-store.json)'}
                  <span style={{ color: 'var(--zc-muted)', marginLeft: 10 }}>
                    No records are deleted automatically.
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <span className="zc-state-tag zc-state-tag--ready">
                    Genuine: {productDemoSummary.genuineProductCount}
                  </span>
                  <span className="zc-state-tag zc-state-tag--hold">
                    Flagged Demo/Seed: {productDemoSummary.explicitDemoCount}
                  </span>
                  {productDemoSummary.unflaggedSeedMatchCount > 0 && (
                    <span className="zc-state-tag zc-state-tag--in_design">
                      Unflagged Seed Match: {productDemoSummary.unflaggedSeedMatchCount}
                    </span>
                  )}
                </div>
              </div>
            )}

            {inspectedSeo && (
              <div
                className="zc-card-panel"
                style={{
                  marginBottom: 18,
                  border: inspectedSeo.report.crawlReady
                    ? '1px solid #16a34a'
                    : '1px solid var(--zc-primary)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {inspectedSeo.report.crawlReady ? (
                        <CheckCircle2 size={18} style={{ color: '#16a34a' }} />
                      ) : (
                        <AlertTriangle size={18} style={{ color: 'var(--zc-primary)' }} />
                      )}
                      <h3 className="zc-heading" style={{ fontSize: '1.15rem' }}>
                        Crawl &amp; Index Readiness: {inspectedSeo.productTitle}
                      </h3>
                      <span className={`zc-status-pill ${inspectedSeo.report.crawlReady ? 'zc-status-pill--ok' : ''}`}>
                        {inspectedSeo.report.crawlReady ? 'Index & Crawl Ready' : 'Not Indexable'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--zc-muted)', marginTop: 6 }}>
                      Robots: <code>{inspectedSeo.report.robots}</code> · Canonical:{' '}
                      <a href={`/products/${encodeURIComponent(inspectedSeo.report.slug)}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
                        {inspectedSeo.report.canonicalUrl}
                      </a>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="zc-btn zc-btn--outline zc-btn--sm"
                      disabled={pingBusy}
                      onClick={() =>
                        void handleTriggerIndexPing(
                          inspectedSeo.report.productId,
                          inspectedSeo.productTitle,
                        )
                      }
                    >
                      <RefreshCw size={13} />{' '}
                      {pingBusy ? 'Verifying...' : 'Re-Verify Sitemap & Ping Crawlers'}
                    </button>
                    {inspectedSeo.report.crawlReady && (
                      <a
                        href={`/products/${encodeURIComponent(inspectedSeo.report.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zc-btn zc-btn--secondary zc-btn--sm"
                      >
                        <ExternalLink size={13} /> Open Live Page
                      </a>
                    )}
                    <button type="button" className="zc-btn zc-btn--text" onClick={() => setInspectedSeo(null)}>
                      Close
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  <span className={`zc-state-tag ${inspectedSeo.report.checks.published ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                    {inspectedSeo.report.checks.published ? 'Published' : 'Draft'}
                  </span>
                  <span className={`zc-state-tag ${inspectedSeo.report.checks.categoryPublished ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                    {inspectedSeo.report.checks.categoryPublished ? 'Category Live' : 'Category Draft/Missing'}
                  </span>
                  <span className={`zc-state-tag ${inspectedSeo.report.checks.inSitemap ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                    {inspectedSeo.report.checks.inSitemap ? 'In /sitemap.xml' : 'Excluded from Sitemap'}
                  </span>
                  <span className={`zc-state-tag ${inspectedSeo.report.checks.internalLinksReady ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                    {inspectedSeo.report.checks.internalLinksReady ? 'SSR Links Active' : 'No SSR Links'}
                  </span>
                  <span className={`zc-state-tag ${inspectedSeo.report.jsonLdReady ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                    {inspectedSeo.report.jsonLdReady ? 'JSON-LD Schema Ready' : 'JSON-LD Inactive'}
                  </span>
                  <span className={`zc-state-tag ${inspectedSeo.report.checks.hasImage ? 'zc-state-tag--ready' : 'zc-state-tag--in_design'}`}>
                    {inspectedSeo.report.checks.hasImage ? 'Image Ready' : 'Missing Image'}
                  </span>
                </div>

                {inspectedSeo.report.indexingVerification && (() => {
                  const iv = inspectedSeo.report.indexingVerification;
                  const pingStatusLabel: Record<typeof iv.indexNow.status, string> = {
                    submitted: `IndexNow Ping Submitted (HTTP ${iv.indexNow.httpStatus ?? 200})`,
                    ready: 'IndexNow Key Ready',
                    not_configured: 'IndexNow Key Not Configured',
                    skipped_localhost: 'IndexNow Localhost Skipped',
                    blocked_draft: 'IndexNow Ping Skipped (Not Live)',
                    failed: `IndexNow Ping Failed${iv.indexNow.httpStatus ? ` (HTTP ${iv.indexNow.httpStatus})` : ''}`,
                  };
                  const pingTagClass =
                    iv.indexNow.status === 'submitted' || iv.indexNow.status === 'ready'
                      ? 'zc-state-tag--ready'
                      : iv.indexNow.status === 'blocked_draft' || iv.indexNow.status === 'failed'
                        ? 'zc-state-tag--hold'
                        : 'zc-state-tag--in_design';

                  return (
                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTop: '1px solid var(--zc-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <span className={`zc-state-tag ${iv.sitemapVerified ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                          {iv.sitemapVerified
                            ? `Sitemap Verified (${iv.sitemapUrlCount} URLs)`
                            : 'Missing from Sitemap XML'}
                        </span>
                        <span className={`zc-state-tag ${iv.ssrVerified ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                          {iv.ssrVerified
                            ? `Live SSR HTTP ${iv.ssrStatusCode} Verified`
                            : `SSR HTTP ${iv.ssrStatusCode}`}
                        </span>
                        <span className={`zc-state-tag ${iv.robotsAllowsUrl ? 'zc-state-tag--ready' : 'zc-state-tag--hold'}`}>
                          {iv.robotsAllowsUrl ? 'robots.txt Allows Crawl' : 'robots.txt Excluded'}
                        </span>
                        <span className={`zc-state-tag ${pingTagClass}`}>
                          {pingStatusLabel[iv.indexNow.status]}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--zc-muted)' }}>
                        {iv.indexNow.message}
                        {iv.matchedUrls.length > 0 && (
                          <span style={{ display: 'block', marginTop: 4 }}>
                            Verified URLs ({iv.matchedUrls.length}):{' '}
                            <code>{iv.matchedUrls.join(' · ')}</code>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {inspectedSeo.report.blockingReasons.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: '0.86rem', color: 'var(--zc-primary)' }}>
                    <strong>Blocking issues:</strong> {inspectedSeo.report.blockingReasons.join(' ')}
                  </div>
                )}
                {inspectedSeo.report.warnings.length > 0 && (
                  <div style={{ marginTop: 6, fontSize: '0.84rem', color: 'var(--zc-muted)' }}>
                    <strong>SEO tips:</strong> {inspectedSeo.report.warnings.join(' · ')}
                  </div>
                )}
              </div>
            )}

            <div className="zc-card-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
                  <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--zc-muted)' }} />
                  <input
                    className="zc-input"
                    style={{ paddingLeft: 34 }}
                    placeholder="Filter by title, SKU, or handle..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(
                    [
                      ['all', `All (${products.length})`],
                      ['index_ready', `Index Ready (${indexReadyCount})`],
                      ['draft', `Draft (${products.filter((p) => p.status === 'draft').length})`],
                      ['blocked', `Needs Attention (${blockedCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`zc-chip ${productFilter === key ? 'zc-chip--active' : ''}`}
                      onClick={() => setProductFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="zc-table-wrap">
                <table className="zc-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>SKU</th>
                      <th>Source</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Status &amp; Index Readiness</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--zc-muted)' }}>
                          No matching products found.
                        </td>
                      </tr>
                    ) : filteredProducts.map((p) => {
                      const readiness = p.crawlReadiness;
                      const isIndexReady = Boolean(readiness?.crawlReady);
                      const isBlocked = p.status === 'published' && readiness && !readiness.crawlReady;
                      return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {p.image ? (
                              <img src={p.image} alt={p.imageAlt} className="zc-admin-thumb" />
                            ) : (
                              <div
                                className="zc-admin-thumb"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  background: 'var(--zc-surface-card)',
                                  color: 'var(--zc-muted)',
                                  fontSize: '0.65rem',
                                }}
                              >
                                N/A
                              </div>
                            )}
                            <div>
                              <strong>{p.title}</strong>
                              <div style={{ fontSize: '0.78rem', color: 'var(--zc-muted)' }}>
                                /products/{p.handle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td><code>{p.sku}</code></td>
                        <td>
                          {p.isDemo ? (
                            <span className="zc-state-tag zc-state-tag--hold">Demo / Seed</span>
                          ) : p.seedAuditMatch ? (
                            <span className="zc-state-tag zc-state-tag--in_design" title="Matches an ID from server/seedData.ts without an explicit flag">
                              Seed Match
                            </span>
                          ) : p.dataSource === 'provider' ? (
                            <span className="zc-state-tag zc-state-tag--ready">Provider</span>
                          ) : p.dataSource === 'admin' ? (
                            <span className="zc-state-tag zc-state-tag--ready">Admin</span>
                          ) : (
                            <span className="zc-state-tag zc-state-tag--planned">Database</span>
                          )}
                        </td>
                        <td>
                          <strong>{formatUsd(p.price)}</strong>
                          {p.discountSavings > 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--zc-primary)' }}>
                              Was {formatUsd(p.regularPrice)}
                            </div>
                          )}
                        </td>
                        <td>{p.totalStock} units</td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                            <span className={`zc-status-pill ${p.status === 'published' ? 'zc-status-pill--ok' : ''}`}>
                              {p.status}
                            </span>
                            {isIndexReady ? (
                              <span className="zc-state-tag zc-state-tag--ready" title="In sitemap.xml, SSR links, JSON-LD, index, follow">
                                Index &amp; Crawl Ready
                              </span>
                            ) : isBlocked ? (
                              <span
                                className="zc-state-tag zc-state-tag--hold"
                                title={readiness?.blockingReasons.join(' ') || 'Blocked from indexing'}
                              >
                                Blocked ({readiness?.blockingReasons[0]?.split('—')[0]?.trim() || 'Check SEO'})
                              </span>
                            ) : (
                              <span className="zc-state-tag zc-state-tag--planned">
                                Noindex (Draft)
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              title="Inspect SEO & Crawl Readiness"
                              onClick={() => void handleInspectSeo(p)}
                            >
                              <Globe size={15} />
                            </button>
                            {isIndexReady && (
                              <a
                                href={`/products/${encodeURIComponent(p.handle)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="zc-icon-btn"
                                title="Open live product page"
                              >
                                <ExternalLink size={15} />
                              </a>
                            )}
                            <button
                              type="button"
                              className="zc-icon-btn"
                              title="Edit"
                              onClick={() => openEditProduct(p)}
                            >
                              <Edit3 size={16} />
                            </button>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              title={p.status === 'published' ? 'Unpublish' : 'Publish'}
                              onClick={() => void handleToggleProductStatus(p)}
                            >
                              {p.status === 'published' ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                            {confirmDeleteProductId === p.id ? (
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="zc-btn zc-btn--sm"
                                  style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                                  onClick={() => void handleDeleteProduct(p)}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  className="zc-btn zc-btn--text"
                                  style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                                  onClick={() => setConfirmDeleteProductId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="zc-icon-btn"
                                title="Delete"
                                onClick={() => setConfirmDeleteProductId(p.id)}
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          );
        })()}

        {/* CATEGORIES */}
        {tab === 'categories' && (
          <div className="zc-admin-two-col">
            <form onSubmit={handleSaveCategory} className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                {editingCatId ? 'Edit Category' : 'Add Category'}
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <input className="zc-input" required placeholder="Category name" value={cName} onChange={(e) => setCName(e.target.value)} />
                <input className="zc-input" placeholder="URL slug (optional)" value={cSlug} onChange={(e) => setCSlug(e.target.value)} />
                <input className="zc-input" placeholder="Eyebrow label" value={cEyebrow} onChange={(e) => setCEyebrow(e.target.value)} />
                <textarea className="zc-textarea" style={{ minHeight: 74 }} placeholder="Category description" value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="zc-input" placeholder="Category image URL (optional)" value={cImg} onChange={(e) => setCImg(e.target.value)} />
                  <label className="zc-btn zc-btn--secondary zc-btn--sm" style={{ cursor: 'pointer', flexShrink: 0 }}>
                    <Upload size={14} />
                    <span>{uploadingMedia === 'category' ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      style={{ display: 'none' }}
                      disabled={uploadingMedia !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = '';
                        void handleUploadImageFile(f, 'category');
                      }}
                    />
                  </label>
                </div>
                <input className="zc-input" placeholder="Image ALT text" value={cAlt} onChange={(e) => setCAlt(e.target.value)} />
                <input className="zc-input" placeholder="SEO title" value={cSeoTitle} onChange={(e) => setCSeoTitle(e.target.value)} />
                <input className="zc-input" placeholder="Meta description" value={cMetaDesc} onChange={(e) => setCMetaDesc(e.target.value)} />
                <select className="zc-input" value={cKind} onChange={(e) => setCKind(e.target.value as CollectionKind)}>
                  <option value="department">Department</option>
                  <option value="product_type">Product Type</option>
                  <option value="style">Style / Aesthetic</option>
                  <option value="audience">Audience</option>
                  <option value="season">Season (Evergreen)</option>
                  <option value="campaign">Campaign (Temporary)</option>
                  <option value="occasion">Occasion</option>
                </select>
                <select className="zc-input" value={cParentId} onChange={(e) => setCParentId(e.target.value)}>
                  <option value="">No Parent (Top Level)</option>
                  {categories.filter((x) => x.kind === 'department').map((d) => (
                    <option key={d.id} value={d.id}>Parent: {d.name}</option>
                  ))}
                </select>
                <input className="zc-input" placeholder="H1 Heading (optional)" value={cH1Heading} onChange={(e) => setCH1Heading(e.target.value)} />
                <textarea className="zc-textarea" style={{ minHeight: 74 }} placeholder="Long SEO description (shown below product grid)" value={cLongSeo} onChange={(e) => setCLongSeo(e.target.value)} />
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.88rem' }}>
                  <input type="checkbox" checked={cIndexable} onChange={(e) => setCIndexable(e.target.checked)} />
                  Allow search indexing (when active &amp; has products)
                </label>
                <select className="zc-input" value={cStatus} onChange={(e) => setCStatus(e.target.value as ProductStatus)}>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="zc-btn zc-btn--sm">
                    {editingCatId ? 'Update Category' : 'Save Category'}
                  </button>
                  {editingCatId && (
                    <button type="button" className="zc-btn zc-btn--text" onClick={resetCategoryForm}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Existing Categories
              </h2>
              <div className="zc-table-wrap">
                <table className="zc-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Products</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.name}</strong>
                          <div style={{ fontSize: '0.76rem', color: 'var(--zc-muted)' }}>
                            /collections/{c.slug}
                          </div>
                        </td>
                        <td>{c.productCount ?? 0}</td>
                        <td><span className={`zc-status-pill ${c.status === 'published' ? 'zc-status-pill--ok' : ''}`}>{c.status}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              title="Edit category"
                              onClick={() => {
                                setEditingCatId(c.id);
                                setEditingCatSortOrder(c.sortOrder);
                                setCName(c.name);
                                setCSlug(c.slug);
                                setCEyebrow(c.eyebrow);
                                setCDesc(c.description);
                                setCImg(c.imageUrl ?? '');
                                setCAlt(c.imageAlt);
                                setCSeoTitle(c.seoTitle);
                                setCMetaDesc(c.metaDescription);
                                setCStatus(c.status);
                                setCKind(c.kind ?? 'style');
                                setCParentId(c.parentId ?? '');
                                setCH1Heading(c.h1Heading ?? '');
                                setCLongSeo(c.longSeoDescription ?? '');
                                setCIndexable(c.indexable !== false);
                              }}
                            >
                              <Edit3 size={15} />
                            </button>
                            {confirmDeleteCategoryId === c.id ? (
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className="zc-btn zc-btn--sm"
                                  style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                                  onClick={async () => {
                                    try {
                                      await adminApi.deleteCategory(c.id);
                                      setConfirmDeleteCategoryId(null);
                                      flash('ok', `Deleted category "${c.name}".`);
                                      await loadAll();
                                      onCatalogChanged();
                                    } catch (err) {
                                      flash('error', err instanceof Error ? err.message : 'Unable to delete category.');
                                    }
                                  }}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  className="zc-btn zc-btn--text"
                                  style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                                  onClick={() => setConfirmDeleteCategoryId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="zc-icon-btn"
                                title="Delete category"
                                onClick={() => setConfirmDeleteCategoryId(c.id)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* INVENTORY */}
        {tab === 'inventory' && (
          <div className="zc-card-panel">
            <h2 className="zc-heading" style={{ fontSize: '1.45rem', marginBottom: 14 }}>
              Live Variant Inventory
            </h2>
            <div className="zc-table-wrap">
              <table className="zc-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Variant</th>
                    <th>SKU</th>
                    <th>Quantity</th>
                    <th>Low Threshold</th>
                    <th>Save</th>
                  </tr>
                </thead>
                <tbody>
                  {products.flatMap((p) =>
                    p.variants.map((v) => {
                      const d = invDrafts[v.id] ?? {
                        qty: String(v.stock),
                        threshold: String(v.lowStockThreshold),
                      };
                      return (
                        <tr key={v.id}>
                          <td><strong>{p.title}</strong></td>
                          <td>{v.color} · {v.size}</td>
                          <td><code>{v.sku}</code></td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="zc-input zc-input--sm"
                              style={{ width: 84 }}
                              value={d.qty}
                              onChange={(e) =>
                                setInvDrafts((prev) => ({
                                  ...prev,
                                  [v.id]: { ...d, qty: e.target.value },
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="zc-input zc-input--sm"
                              style={{ width: 84 }}
                              value={d.threshold}
                              onChange={(e) =>
                                setInvDrafts((prev) => ({
                                  ...prev,
                                  [v.id]: { ...d, threshold: e.target.value },
                                }))
                              }
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="zc-btn zc-btn--secondary zc-btn--sm"
                              onClick={() => handleSaveStock(v.id)}
                            >
                              <Check size={14} /> Update
                            </button>
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DISCOUNTS */}
        {tab === 'discounts' && (
          <div className="zc-admin-two-col">
            <form onSubmit={handleSaveDiscount} className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Create Discount Rule
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <input className="zc-input" required placeholder="Discount name (e.g., Back to School 15%)" value={dName} onChange={(e) => setDName(e.target.value)} />
                <select className="zc-input" value={dScope} onChange={(e) => {
                  const s = e.target.value as 'product' | 'category';
                  setDScope(s);
                  setDTargetId(s === 'category' ? categories[0]?.id ?? '' : products[0]?.id ?? '');
                }}>
                  <option value="category">Entire Category</option>
                  <option value="product">Single Product</option>
                </select>
                <select className="zc-input" required value={dTargetId} onChange={(e) => setDTargetId(e.target.value)}>
                  {dScope === 'category'
                    ? categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)
                    : products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <select className="zc-input" value={dType} onChange={(e) => setDType(e.target.value as 'percentage' | 'fixed')}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed USD ($)</option>
                  </select>
                  <input type="number" step="0.01" min="0.01" className="zc-input" required value={dValue} onChange={(e) => setDValue(e.target.value)} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="zc-label">Start Date</label>
                    <input type="datetime-local" className="zc-input" value={dStartsAt} onChange={(e) => setDStartsAt(e.target.value)} />
                  </div>
                  <div>
                    <label className="zc-label">Expiration Date</label>
                    <input type="datetime-local" className="zc-input" value={dExpiresAt} onChange={(e) => setDExpiresAt(e.target.value)} />
                  </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
                  <input type="checkbox" checked={dEnabled} onChange={(e) => setDEnabled(e.target.checked)} />
                  Enabled immediately
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
                  <input type="checkbox" checked={dCombinable} onChange={(e) => setDCombinable(e.target.checked)} />
                  Allow combining with other discounts
                </label>
                <button type="submit" className="zc-btn zc-btn--sm">Save Discount Rule</button>
              </div>
            </form>

            <div className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Discount Rules
              </h2>
              <div className="zc-table-wrap">
                <table className="zc-table">
                  <thead>
                    <tr>
                      <th>Rule</th>
                      <th>Scope</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {discounts.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <strong>{d.name}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--zc-muted)' }}>
                            {d.combinable ? 'Combinable' : 'Exclusive'}
                          </div>
                        </td>
                        <td>{d.scope}</td>
                        <td>{d.discountType === 'percentage' ? `${d.value}%` : formatUsd(d.value)}</td>
                        <td>
                          <button
                            type="button"
                            className={`zc-status-pill ${d.isEnabled ? 'zc-status-pill--ok' : ''}`}
                            style={{ cursor: 'pointer', border: 0 }}
                            onClick={() => handleToggleDiscount(d)}
                          >
                            {d.isEnabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="zc-icon-btn"
                            onClick={async () => {
                              try {
                                await adminApi.deleteDiscount(d.id);
                                flash('ok', `Deleted discount "${d.name}".`);
                                await loadAll();
                                onCatalogChanged();
                              } catch (err) {
                                flash('error', err instanceof Error ? err.message : 'Unable to delete discount.');
                              }
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <AdminPromoCodesPanel promos={promos} onReload={loadAll} onFlash={flash} />
            </div>
          </div>
        )}

        {/* CUSTOMERS & SUBSCRIBERS */}
        {tab === 'customers' && (
          <AdminCustomersPanel
            customers={customers}
            subscribers={subscribers}
            onReload={loadAll}
            onFlash={flash}
          />
        )}

        {/* REVIEWS MODERATION */}
        {tab === 'reviews' && (
          <AdminReviewsPanel reviews={reviews} onReload={loadAll} onFlash={flash} />
        )}

        {/* CONTACT MESSAGES INBOX */}
        {tab === 'messages' && (
          <AdminMessagesPanel messages={messages} onReload={loadAll} onFlash={flash} />
        )}

        {/* ORDERS */}
        {tab === 'orders' && (
          <div className="zc-admin-two-col">
            <div className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Customer Orders (USD)
              </h2>
              {orders.length === 0 ? (
                <p style={{ color: 'var(--zc-muted)' }}>No orders placed yet.</p>
              ) : (
                <div className="zc-table-wrap">
                  <table className="zc-table">
                    <thead>
                      <tr>
                        <th>Order #</th>
                        <th>Customer</th>
                        <th>Payment</th>
                        <th>Status</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr
                          key={o.id}
                          style={{ cursor: 'pointer', background: selectedOrder?.id === o.id ? 'var(--zc-lilac)' : undefined }}
                          onClick={() => {
                            setSelectedOrder(o);
                            setTrackingDraft(o.trackingNumber ?? '');
                            setTrackingCarrierDraft(o.trackingCarrier ?? '');
                            setTrackingFeedback(null);
                            setNotesDraft(o.notes ?? '');
                          }}
                        >
                          <td><strong>{o.orderNumber}</strong></td>
                          <td>{o.customerName}<br /><small style={{ color: 'var(--zc-muted)' }}>{o.shippingCity}, {o.shippingState}</small></td>
                          <td>{o.paymentMethod.toUpperCase()} · {o.paymentStatus}</td>
                          <td><span className="zc-status-pill">{o.orderStatus}</span></td>
                          <td><strong>{formatUsd(o.totalAmount)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="zc-card-panel">
              <h2 className="zc-heading" style={{ fontSize: '1.35rem', marginBottom: 14 }}>
                Order Details
              </h2>
              {!selectedOrder ? (
                <p style={{ color: 'var(--zc-muted)' }}>Select an order to view full US shipping details, line items, and fulfillment status.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: '0.92rem' }}>
                  <div>
                    <strong>{selectedOrder.orderNumber}</strong> · {new Date(selectedOrder.createdAt).toLocaleString()}
                  </div>
                  <div>
                    <strong>Customer:</strong> {selectedOrder.customerName}<br />
                    {selectedOrder.customerEmail} · {selectedOrder.customerPhone}
                  </div>
                  <div>
                    <strong>US Shipping Address:</strong><br />
                    {selectedOrder.shippingAddress}<br />
                    {selectedOrder.shippingCity}, {selectedOrder.shippingState} {selectedOrder.shippingZip}, US
                  </div>
                  <div>
                    <strong>Payment:</strong> {selectedOrder.paymentMethod.toUpperCase()} ({selectedOrder.paymentStatus})
                    {selectedOrder.paymentReferenceId && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                        Ref: {selectedOrder.paymentReferenceId}
                      </div>
                    )}
                  </div>
                  <div className="zc-field">
                    <label className="zc-label" htmlFor="adm-order-status">Update Order Status</label>
                    <select
                      id="adm-order-status"
                      className="zc-input"
                      value={selectedOrder.orderStatus}
                      onChange={(e) => handleUpdateOrderStatus(selectedOrder.id, e.target.value as OrderStatus)}
                    >
                      {ORDER_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>

                  {/* Shipment Tracking Management */}
                  <div className="zc-admin-tracking-box">
                    <div className="zc-admin-tracking-box__head">
                      <strong>
                        <Truck size={15} aria-hidden="true" />
                        <span>Shipment Tracking</span>
                      </strong>
                      {selectedOrder.trackingStatusLabel && (
                        <span className="zc-status-pill">{selectedOrder.trackingStatusLabel}</span>
                      )}
                    </div>

                    {trackingProvider && !trackingProvider.configured && (
                      <div className="zc-alert zc-alert--error" role="status" style={{ marginBottom: 0 }}>
                        Live tracking sync is inactive: missing{' '}
                        <strong>{trackingProvider.missingSecrets.join(', ') || 'EASYPOST_API_KEY'}</strong>{' '}
                        in server environment secrets. Tracking IDs can still be saved.
                      </div>
                    )}

                    {selectedOrder.trackingNumber && (
                      <div className="zc-admin-tracking-summary">
                        <div>
                          <strong>{selectedOrder.trackingCarrierLabel || selectedOrder.trackingCarrier || 'Carrier'}:</strong>{' '}
                          <span className="zc-tabular">{selectedOrder.trackingNumber}</span>
                        </div>
                        {selectedOrder.trackingLatestEvent ? (
                          <div style={{ fontSize: '0.82rem', color: 'var(--zc-muted)' }}>
                            Latest event: {selectedOrder.trackingLatestEvent.description}
                            {selectedOrder.trackingLatestEvent.location
                              ? ` · ${selectedOrder.trackingLatestEvent.location}`
                              : ''}
                          </div>
                        ) : null}
                        {selectedOrder.trackingLastSyncedAt && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--zc-muted)' }}>
                            Last synced: {new Date(selectedOrder.trackingLastSyncedAt).toLocaleString()}
                            {selectedOrder.trackingSource ? ` · ${selectedOrder.trackingSource}` : ''}
                          </div>
                        )}
                        {selectedOrder.trackingError && (
                          <div style={{ fontSize: '0.8rem', color: '#991b1b' }}>
                            Last sync notice: {selectedOrder.trackingError}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="zc-field">
                      <label className="zc-label" htmlFor="adm-tracking-carrier">Shipping Carrier</label>
                      <select
                        id="adm-tracking-carrier"
                        className="zc-input"
                        value={trackingCarrierDraft}
                        onChange={(e) => {
                          setTrackingCarrierDraft(e.target.value);
                          if (trackingFeedback) setTrackingFeedback(null);
                        }}
                      >
                        <option value="">Select carrier...</option>
                        {SUPPORTED_CARRIERS.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="zc-field">
                      <label className="zc-label" htmlFor="adm-tracking-number">Tracking ID</label>
                      <input
                        id="adm-tracking-number"
                        className="zc-input"
                        placeholder="Enter real carrier Tracking ID"
                        value={trackingDraft}
                        onChange={(e) => {
                          setTrackingDraft(e.target.value.toUpperCase());
                          if (trackingFeedback) setTrackingFeedback(null);
                        }}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </div>

                    {trackingFeedback && (
                      <div
                        className={`zc-alert ${
                          trackingFeedback.type === 'ok'
                            ? 'zc-alert--ok'
                            : trackingFeedback.type === 'warn'
                              ? 'zc-alert--info'
                              : 'zc-alert--error'
                        }`}
                        role="status"
                        style={{ marginBottom: 0 }}
                      >
                        {trackingFeedback.text}
                      </div>
                    )}

                    <div className="zc-admin-tracking-actions">
                      <button
                        type="button"
                        className="zc-btn zc-btn--sm"
                        disabled={trackingSaveBusy}
                        onClick={() => void handleSaveTracking(selectedOrder.id)}
                      >
                        {trackingSaveBusy ? 'Saving...' : 'Save Tracking'}
                      </button>
                      {selectedOrder.trackingNumber && (
                        <button
                          type="button"
                          className="zc-btn zc-btn--secondary zc-btn--sm"
                          disabled={trackingSyncBusy}
                          onClick={() => void handleSyncTracking(selectedOrder.id)}
                        >
                          <RefreshCw size={13} className={trackingSyncBusy ? 'zc-spin' : undefined} />
                          <span>{trackingSyncBusy ? 'Syncing...' : 'Sync Carrier'}</span>
                        </button>
                      )}
                      {selectedOrder.trackingNumber && (
                        <button
                          type="button"
                          className="zc-btn zc-btn--text zc-btn--sm"
                          disabled={trackingSaveBusy}
                          onClick={() => void handleClearTracking(selectedOrder.id)}
                        >
                          Clear Tracking
                        </button>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--zc-muted)' }}>
                      Saving a Tracking ID does not automatically mark the order as Shipped or Delivered.
                    </p>
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Order Notes</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="zc-input"
                        placeholder="Internal studio notes or promo log"
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                      />
                      <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={() => handleSaveOrderNotes(selectedOrder.id)}>
                        Save
                      </button>
                    </div>
                  </div>
                  <div style={{ borderTop: '1px solid var(--zc-line)', paddingTop: 12 }}>
                    {selectedOrder.items.map((i) => (
                      <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span>
                          {i.quantity}× {i.productTitle} ({i.color} / {i.size}) · <code>{i.sku}</code>
                        </span>
                        <strong>{formatUsd(i.lineTotal)}</strong>
                      </div>
                    ))}
                    <div className="zc-summary-totals" style={{ marginTop: 10 }}>
                      <div className="zc-summary-row"><span>Subtotal</span><span>{formatUsd(selectedOrder.subtotal)}</span></div>
                      <div className="zc-summary-row"><span>Discounts</span><span>−{formatUsd(selectedOrder.discountTotal)}</span></div>
                      <div className="zc-summary-row"><span>Shipping</span><span>{formatUsd(selectedOrder.shippingAmount)}</span></div>
                      <div className="zc-summary-row"><span>Tax</span><span>{formatUsd(selectedOrder.taxAmount)}</span></div>
                      <div className="zc-summary-row zc-summary-row--total"><span>Final Total</span><span>{formatUsd(selectedOrder.totalAmount)}</span></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SEASONAL & CAMPAIGNS */}
        {tab === 'seasonal' && (
          <AdminSeasonalPanel
            categories={categories}
            activeRegion={settings?.activeSeasonRegion || 'US'}
            onChangeRegion={async (region) => {
              if (!settings) return;
              try {
                await adminApi.saveSettings({
                  storeName: settings.storeName,
                  flatShippingRate: Number(settings.flatShippingRate),
                  freeShippingThreshold: Number(settings.freeShippingThreshold),
                  defaultTaxRate: Number(settings.defaultTaxRate),
                  lowStockThreshold: Number(settings.lowStockThreshold),
                  enforceUsGeoRestriction: false,
                  supportEmail: settings.supportEmail,
                  activeSeasonRegion: region,
                });
                flash('ok', `Active seasonal calendar set to ${region}.`);
                await loadAll();
                onCatalogChanged();
              } catch (err) {
                flash('error', err instanceof Error ? err.message : 'Unable to update region.');
              }
            }}
            onRefresh={async () => {
              await loadAll();
              onCatalogChanged();
            }}
            onFlash={flash}
          />
        )}

        {/* BTS MATRIX & HOMEPAGE CMS */}
        {tab === 'bts-home' && homeContent && (
          <AdminBtsAndHomePanel
            btsMatrix={btsMatrix}
            homeContent={homeContent}
            onRefresh={async () => {
              await loadAll();
              onCatalogChanged();
            }}
            onFlash={flash}
          />
        )}

        {/* SETTINGS */}
        {tab === 'settings' && settings && (
          <form onSubmit={handleSaveSettings} className="zc-card-panel" style={{ maxWidth: 680 }}>
            <h2 className="zc-heading" style={{ fontSize: '1.4rem', marginBottom: 16 }}>
              US Store Settings
            </h2>
            <div className="zc-form-grid">
              <div className="zc-field">
                <label className="zc-label">Store Name</label>
                <input className="zc-input" value={settings.storeName} onChange={(e) => setSettings({ ...settings, storeName: e.target.value })} />
              </div>
              <div className="zc-field">
                <label className="zc-label">Support Email</label>
                <input className="zc-input" type="email" value={settings.supportEmail} onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })} />
              </div>
              <div className="zc-field">
                <label className="zc-label">Flat US Shipping Rate (USD)</label>
                <input className="zc-input" type="number" step="0.01" min="0" value={settings.flatShippingRate} onChange={(e) => setSettings({ ...settings, flatShippingRate: Number(e.target.value) })} />
              </div>
              <div className="zc-field">
                <label className="zc-label">Free Shipping Threshold (USD)</label>
                <input className="zc-input" type="number" step="0.01" min="0" value={settings.freeShippingThreshold} onChange={(e) => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) })} />
              </div>
              <div className="zc-field">
                <label className="zc-label">Fallback Sales Tax Rate (e.g. 0.06)</label>
                <input className="zc-input" type="number" step="0.0001" min="0" max="0.25" value={settings.defaultTaxRate} onChange={(e) => setSettings({ ...settings, defaultTaxRate: Number(e.target.value) })} />
              </div>
              <div className="zc-field">
                <label className="zc-label">Low-Stock Warning Threshold</label>
                <input className="zc-input" type="number" min="0" value={settings.lowStockThreshold} onChange={(e) => setSettings({ ...settings, lowStockThreshold: Number(e.target.value) })} />
              </div>
              <div className="zc-field zc-field--full">
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: 12,
                    background: 'var(--zc-lilac)',
                    color: 'var(--zc-ink)',
                    fontSize: '0.88rem',
                    lineHeight: 1.55,
                  }}
                >
                  <strong>US SEO &amp; Audience Mode Active:</strong> Storefront browsing is open globally (no visitor geo-blocking). Search metadata, <code>hreflang=&quot;en-US&quot;</code>, <code>geo.region=&quot;US&quot;</code>, and Schema.org target US shoppers, and checkout remains restricted to US shipping addresses in USD ($).
                </div>
              </div>
            </div>
            <button type="submit" className="zc-btn" style={{ marginTop: 20 }}>
              Save Settings
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
