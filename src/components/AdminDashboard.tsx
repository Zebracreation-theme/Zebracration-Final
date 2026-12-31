import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Edit3,
  Eye,
  EyeOff,
  LogOut,
  Package,
  Percent,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Tag,
  Trash2,
} from 'lucide-react';
import { adminApi, getAdminToken, setAdminToken } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import type {
  AdminOverview,
  CategoryRecord,
  DiscountRule,
  OrderRecord,
  OrderStatus,
  Product,
  ProductStatus,
  StoreSettings,
  PaymentReconciliationCase,
  PaymentReconciliationStatus,
} from '../types/store';

interface AdminDashboardProps {
  onBackToStore: () => void;
  onCatalogChanged: () => void;
}

type AdminTab = 'overview' | 'products' | 'categories' | 'inventory' | 'discounts' | 'orders' | 'payments' | 'settings';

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
  const [adminUser, setAdminUser] = useState<{ email: string; name: string } | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginName, setLoginName] = useState('Store Administrator');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [paymentCases, setPaymentCases] = useState<PaymentReconciliationCase[]>([]);
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, { status: Exclude<PaymentReconciliationStatus, 'needs_review'>; notes: string }>>({});
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  // Product editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pSubject, setPSubject] = useState('Science');
  const [pShortDesc, setPShortDesc] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pRegularPrice, setPRegularPrice] = useState('68');
  const [pSalePrice, setPSalePrice] = useState('');
  const [pBadge, setPBadge] = useState('');
  const [pFabric, setPFabric] = useState('');
  const [pFit, setPFit] = useState('');
  const [pColorsText, setPColorsText] = useState('Warm Ivory');
  const [pSizesText, setPSizesText] = useState('XS, S, M, L, XL, 2XL');
  const [pGalleryText, setPGalleryText] = useState('/media/product_science_dress_1798357960404.jpg');
  const [pImageAlt, setPImageAlt] = useState('');
  const [pStatus, setPStatus] = useState<ProductStatus>('published');
  const [pSeoTitle, setPSeoTitle] = useState('');
  const [pMetaDesc, setPMetaDesc] = useState('');
  const [pVariants, setPVariants] = useState<VariantDraft[]>([]);

  // Category editor state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cSlug, setCSlug] = useState('');
  const [cEyebrow, setCEyebrow] = useState('Collection');
  const [cDesc, setCDesc] = useState('');
  const [cImg, setCImg] = useState('');
  const [cAlt, setCAlt] = useState('');
  const [cSeoTitle, setCSeoTitle] = useState('');
  const [cMetaDesc, setCMetaDesc] = useState('');
  const [cStatus, setCStatus] = useState<ProductStatus>('published');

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
  // Order tracking edits
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [trackingDraft, setTrackingDraft] = useState('');

  useEffect(() => {
    let active = true;
    adminApi
      .getAuthStatus()
      .then((status) => {
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (getAdminToken()) {
          return adminApi.me().then((me) => {
            if (active) setAdminUser(me.admin);
          });
        }
      })
      .catch(() => undefined)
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

  const handleProductMediaUpload = async (file: File) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
    if (!allowedTypes.includes(file.type as typeof allowedTypes[number])) {
      flash('error', 'Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 1_400_000) {
      flash('error', 'Product images must be smaller than 1.4 MB.');
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : '';
          if (!base64) reject(new Error('Unable to read the selected image.'));
          else resolve(base64);
        };
        reader.onerror = () => reject(new Error('Unable to read the selected image.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await adminApi.uploadProductMedia({
        fileName: file.name,
        contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        data,
      });
      setPGalleryText((current) => [uploaded.url, ...current.split(/\\r?\\n/).map((url) => url.trim()).filter(Boolean)]
        .filter((url, index, all) => all.indexOf(url) === index)
        .join('\\n'));
      flash('ok', 'Product image uploaded and added to the gallery.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to upload product image.');
    } finally {
      setBusy(false);
    }
  };

  const loadAll = async () => {
    setBusy(true);
    try {
      const [ov, pr, ca, di, or, pc, st] = await Promise.all([
        adminApi.getOverview(),
        adminApi.getProducts(),
        adminApi.getCategories(),
        adminApi.getDiscounts(),
        adminApi.getOrders(),
        adminApi.getPaymentReconciliations(),
        adminApi.getSettings(),
      ]);
      setOverview(ov);
      setProducts(pr.products);
      setCategories(ca.categories);
      setDiscounts(di.discounts);
      setOrders(or.orders);
      setPaymentCases(pc.cases);
      setSettings(st.settings);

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
      flash('error', err instanceof Error ? err.message : 'Unable to load admin data.');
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

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = needsSetup
        ? await adminApi.setupAdmin({
            email: loginEmail.trim(),
            fullName: loginName.trim(),
            password: loginPassword,
          })
        : await adminApi.login(loginEmail.trim(), loginPassword);
      setAdminToken(res.token);
      setAdminUser(res.admin);
      setNeedsSetup(false);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminUser(null);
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

  const openNewProduct = () => {
    setEditingProductId(null);
    setPTitle('');
    setPSlug('');
    setPSku(`ZC-NEW-${Math.floor(100 + Math.random() * 899)}`);
    setPCategoryId(categories[0]?.id ?? '');
    setPSubject('Science');
    setPShortDesc('');
    setPDesc('');
    setPRegularPrice('68');
    setPSalePrice('');
    setPBadge('');
    setPFabric('');
    setPFit('');
    setPColorsText('Warm Ivory');
    setPSizesText('XS, S, M, L, XL');
    setPGalleryText('/media/product_science_dress_1798357960404.jpg');
    setPImageAlt('');
    setPStatus('published');
    setPSeoTitle('');
    setPMetaDesc('');
    setPVariants([
      { sku: `ZC-NEW-IVR-S`, size: 'S', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 8, lowStockThreshold: 5, isActive: true },
      { sku: `ZC-NEW-IVR-M`, size: 'M', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 12, lowStockThreshold: 5, isActive: true },
      { sku: `ZC-NEW-IVR-L`, size: 'L', color: 'Warm Ivory', regularPrice: 68, salePrice: null, stock: 6, lowStockThreshold: 5, isActive: true },
    ]);
    setShowProductForm(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProductId(p.id);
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

    try {
      await adminApi.saveProduct({
        id: editingProductId ?? undefined,
        title: pTitle.trim(),
        slug: pSlug.trim() || undefined,
        sku: pSku.trim(),
        categoryId: pCategoryId,
        subject: pSubject.trim(),
        shortDescription: pShortDesc.trim(),
        description: pDesc.trim(),
        regularPrice: Number(pRegularPrice),
        salePrice: pSalePrice.trim() ? Number(pSalePrice) : null,
        badge: pBadge.trim() || null,
        fabric: pFabric.trim(),
        fitNotes: pFit.trim(),
        colors: pColorsText.split(',').map((s) => s.trim()).filter(Boolean),
        sizes: pSizesText.split(',').map((s) => s.trim()).filter(Boolean),
        status: pStatus,
        seoTitle: pSeoTitle.trim(),
        metaDescription: pMetaDesc.trim(),
        imageAlt: pImageAlt.trim() || pTitle.trim(),
        images: gallery.map((url, idx) => ({
          url,
          altText: pImageAlt.trim() || pTitle.trim(),
          isPrimary: idx === 0,
        })),
        variants: pVariants,
      });
      flash('ok', editingProductId ? 'Product updated and synced.' : 'Product created successfully.');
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
      await adminApi.setProductStatus(p.id, next);
      flash('ok', next === 'published' ? `"${p.title}" is now live.` : `"${p.title}" moved to draft.`);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      await adminApi.deleteProduct(p.id);
      flash('ok', `Deleted "${p.title}".`);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  // ---------------- Category Form ----------------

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
        sortOrder: categories.length + 1,
      });
      flash('ok', editingCatId ? 'Category updated.' : 'Category created.');
      setEditingCatId(null);
      setCName('');
      setCSlug('');
      setCDesc('');
      setCImg('');
      setCAlt('');
      setCSeoTitle('');
      setCMetaDesc('');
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
    const variant = products.flatMap((product) => product.variants).find((item) => item.id === variantId);
    const reserved = Number(variant?.reserved ?? 0);
    const desiredAvailable = Math.max(0, Number(draft.qty) || 0);
    try {
      // The editor controls sellable stock; keep active reservations on top of it.
      await adminApi.updateInventory(
        variantId,
        desiredAvailable + reserved,
        Math.max(0, Number(draft.threshold) || 5),
      );
      flash('ok', 'Inventory updated.');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update inventory.');
    }
  };

  // ---------------- Order Updates ----------------

  const handleUpdateOrderStatus = async (orderId: string, orderStatus: OrderStatus) => {
    try {
      await adminApi.updateOrder(orderId, { orderStatus });
      flash('ok', `Order status updated to ${orderStatus}.`);
      await loadAll();
      if (selectedOrder?.id === orderId) {
        setSelectedOrder({ ...selectedOrder, orderStatus });
      }
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to update order.');
    }
  };

  const handleSaveTracking = async (orderId: string) => {
    try {
      await adminApi.updateOrder(orderId, { trackingNumber: trackingDraft.trim() || null });
      flash('ok', 'Tracking number saved.');
      await loadAll();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Unable to save tracking number.');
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
        enforceUsGeoRestriction: settings.enforceUsGeoRestriction,
        supportEmail: settings.supportEmail,
      });
      flash('ok', 'Store settings saved.');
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
    return (
      <section className="zc-section zc-scheme-lilac" style={{ minHeight: '76vh' }}>
        <div className="zc-container" style={{ maxWidth: 480 }}>
          <button
            type="button"
            className="zc-btn zc-btn--text"
            style={{ marginBottom: 20 }}
            onClick={onBackToStore}
          >
            <ArrowLeft size={16} /> Back to Storefront
          </button>

          <div className="zc-card-panel">
            <p className="zc-eyebrow">{needsSetup ? 'First-Run Admin Setup' : 'Store Administration'}</p>
            <h1 className="zc-heading" style={{ fontSize: '2rem', marginTop: 8, marginBottom: 10 }}>
              {needsSetup ? 'Claim Admin Account' : 'Admin Sign In'}
            </h1>
            <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem', marginBottom: 22 }}>
              {needsSetup
                ? 'Create your administrator password to protect product publishing, inventory, discounts, and order records.'
                : 'Sign in to manage Zebra Creation products, categories, stock, discounts, and US orders.'}
            </p>

            {authError && <div className="zc-alert zc-alert--error">{authError}</div>}

            <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {needsSetup && (
                <div className="zc-field">
                  <label className="zc-label" htmlFor="adm-name">
                    Full Name
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    required
                    className="zc-input"
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value)}
                  />
                </div>
              )}

              <div className="zc-field">
                <label className="zc-label" htmlFor="adm-email">
                  Email Address
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  className="zc-input"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@zebracreation.us"
                />
              </div>

              <div className="zc-field">
                <label className="zc-label" htmlFor="adm-pass">
                  Password
                </label>
                <input
                  id="adm-pass"
                  type="password"
                  required
                  minLength={needsSetup ? 8 : 1}
                  className="zc-input"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={needsSetup ? 'At least 8 characters' : 'Enter your password'}
                />
              </div>

              <button type="submit" className="zc-btn zc-btn--full" disabled={authBusy}>
                {authBusy
                  ? 'Verifying...'
                  : needsSetup
                    ? 'Create Admin Account'
                    : 'Sign In to Dashboard'}
              </button>
            </form>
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
              ['inventory', 'Inventory', AlertTriangle],
              ['discounts', `Discounts (${discounts.length})`, Percent],
              ['orders', `Orders (${orders.length})`, ShoppingBag],
              ['payments', `Payment Reviews (${paymentCases.filter((item) => item.status === 'needs_review').length})`, AlertTriangle],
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
        {tab === 'products' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <h2 className="zc-heading" style={{ fontSize: '1.5rem' }}>
                Product Catalog
              </h2>
              <button type="button" className="zc-btn zc-btn--sm" onClick={openNewProduct}>
                <Plus size={15} /> Add Product
              </button>
            </div>

            {showProductForm && (
              <form onSubmit={handleSaveProduct} className="zc-card-panel" style={{ marginBottom: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h3 className="zc-heading" style={{ fontSize: '1.3rem' }}>
                    {editingProductId ? 'Edit Product' : 'New Product'}
                  </h3>
                  <button type="button" className="zc-btn zc-btn--text" onClick={() => setShowProductForm(false)}>
                    Cancel
                  </button>
                </div>

                <div className="zc-form-grid">
                  <div className="zc-field">
                    <label className="zc-label">Product Title *</label>
                    <input className="zc-input" required value={pTitle} onChange={(e) => setPTitle(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">URL Slug</label>
                    <input className="zc-input" value={pSlug} onChange={(e) => setPSlug(e.target.value)} placeholder="auto-generated-from-title" />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Base SKU (Unique) *</label>
                    <input className="zc-input" required value={pSku} onChange={(e) => setPSku(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Category *</label>
                    <select className="zc-input" required value={pCategoryId} onChange={(e) => setPCategoryId(e.target.value)}>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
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
                      <option value="draft">Draft (Hidden)</option>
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
                    <textarea className="zc-textarea" required value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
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
                    <label className="zc-label">Upload Product Image (JPEG, PNG, WebP · max 1.4 MB)</label>
                    <input
                      className="zc-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busy}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleProductMediaUpload(file);
                        e.currentTarget.value = '';
                      }}
                    />
                    <small style={{ color: 'var(--zc-muted)' }}>Uploads securely to Supabase Storage and inserts the public URL into the gallery below.</small>
                  </div>
                  <div className="zc-field zc-field--full">
                    <label className="zc-label">Image Gallery URLs (one per line — first is primary)</label>
                    <textarea className="zc-textarea" style={{ minHeight: 74 }} required value={pGalleryText} onChange={(e) => setPGalleryText(e.target.value)} />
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
                    <label className="zc-label">SEO Title</label>
                    <input className="zc-input" value={pSeoTitle} onChange={(e) => setPSeoTitle(e.target.value)} />
                  </div>
                  <div className="zc-field">
                    <label className="zc-label">Meta Description</label>
                    <input className="zc-input" value={pMetaDesc} onChange={(e) => setPMetaDesc(e.target.value)} />
                  </div>
                </div>

                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--zc-line)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h4 className="zc-heading" style={{ fontSize: '1.15rem' }}>
                      Size &amp; Color Variants ({pVariants.length})
                    </h4>
                    <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={generateVariantMatrix}>
                      Generate Matrix from Colors/Sizes
                    </button>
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
                        </tr>
                      </thead>
                      <tbody>
                        {pVariants.map((v, idx) => (
                          <tr key={`${v.color}-${v.size}-${idx}`}>
                            <td>{v.color}</td>
                            <td>{v.size}</td>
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
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ marginTop: 20, display: 'flex', gap: 12 }}>
                  <button type="submit" className="zc-btn">
                    {editingProductId ? 'Save Changes' : 'Create Product'}
                  </button>
                </div>
              </form>
            )}

            <div className="zc-card-panel">
              <div className="zc-table-wrap">
                <table className="zc-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>SKU</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <img src={p.image} alt={p.imageAlt} className="zc-admin-thumb" />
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
                          <strong>{formatUsd(p.price)}</strong>
                          {p.discountSavings > 0 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--zc-primary)' }}>
                              Was {formatUsd(p.regularPrice)}
                            </div>
                          )}
                        </td>
                        <td>{p.totalStock} units</td>
                        <td>
                          <span className={`zc-status-pill ${p.status === 'published' ? 'zc-status-pill--ok' : ''}`}>
                            {p.status}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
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
                              onClick={() => handleToggleProductStatus(p)}
                            >
                              {p.status === 'published' ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              title="Delete"
                              onClick={() => handleDeleteProduct(p)}
                            >
                              <Trash2 size={16} />
                            </button>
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
                <input className="zc-input" placeholder="Category image URL (optional)" value={cImg} onChange={(e) => setCImg(e.target.value)} />
                <input className="zc-input" placeholder="Image ALT text" value={cAlt} onChange={(e) => setCAlt(e.target.value)} />
                <input className="zc-input" placeholder="SEO title" value={cSeoTitle} onChange={(e) => setCSeoTitle(e.target.value)} />
                <input className="zc-input" placeholder="Meta description" value={cMetaDesc} onChange={(e) => setCMetaDesc(e.target.value)} />
                <select className="zc-input" value={cStatus} onChange={(e) => setCStatus(e.target.value as ProductStatus)}>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="zc-btn zc-btn--sm">
                    {editingCatId ? 'Update Category' : 'Save Category'}
                  </button>
                  {editingCatId && (
                    <button type="button" className="zc-btn zc-btn--text" onClick={() => { setEditingCatId(null); setCName(''); setCSlug(''); }}>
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
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              onClick={() => {
                                setEditingCatId(c.id);
                                setCName(c.name);
                                setCSlug(c.slug);
                                setCEyebrow(c.eyebrow);
                                setCDesc(c.description);
                                setCImg(c.imageUrl ?? '');
                                setCAlt(c.imageAlt);
                                setCSeoTitle(c.seoTitle);
                                setCMetaDesc(c.metaDescription);
                                setCStatus(c.status);
                              }}
                            >
                              <Edit3 size={15} />
                            </button>
                            <button
                              type="button"
                              className="zc-icon-btn"
                              onClick={async () => {
                                await adminApi.deleteCategory(c.id);
                                await loadAll();
                                onCatalogChanged();
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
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
            <p className="zc-track-note" style={{ marginBottom: 12 }}>
              Available quantity excludes units currently held by active checkouts. Edits change physical on-hand stock and preserve those reservations.
            </p>
            <div className="zc-table-wrap">
              <table className="zc-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Variant</th>
                    <th>SKU</th>
                    <th>Available</th>
                    <th>Reserved</th>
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
                          <td className="zc-tabular">{v.reserved ?? 0}</td>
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
                              await adminApi.deleteDiscount(d.id);
                              await loadAll();
                              onCatalogChanged();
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
          </div>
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
                    <label className="zc-label">Update Order Status</label>
                    <select
                      className="zc-input"
                      value={selectedOrder.orderStatus}
                      onChange={(e) => handleUpdateOrderStatus(selectedOrder.id, e.target.value as OrderStatus)}
                    >
                      {ORDER_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="zc-input"
                      placeholder="Tracking number (USPS / UPS / FedEx)"
                      value={trackingDraft}
                      onChange={(e) => setTrackingDraft(e.target.value)}
                    />
                    <button type="button" className="zc-btn zc-btn--secondary zc-btn--sm" onClick={() => handleSaveTracking(selectedOrder.id)}>
                      Save
                    </button>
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

        {/* PAYMENT RECONCILIATION */}
        {tab === 'payments' && (
          <div className="zc-card-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <h2 className="zc-heading" style={{ fontSize: '1.4rem', marginBottom: 6 }}>Payment Reconciliation</h2>
                <p style={{ color: 'var(--zc-muted)', margin: 0 }}>Provider-confirmed payments that need an inventory or fulfillment decision.</p>
              </div>
              <button type="button" className="zc-btn zc-btn--secondary" onClick={() => void loadAll()}>
                <RefreshCw size={15} /> Refresh queue
              </button>
            </div>
            {paymentCases.length === 0 ? (
              <p style={{ color: 'var(--zc-muted)', marginTop: 20 }}>No payment reconciliation cases recorded.</p>
            ) : (
              <div className="zc-table-wrap" style={{ marginTop: 18 }}>
                <table className="zc-table">
                  <thead>
                    <tr><th>Order</th><th>Provider</th><th>Amount</th><th>Reason</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {paymentCases.map((item) => (
                      <tr key={item.id}>
                        <td><strong>{item.orderNumber}</strong><br /><small>{new Date(item.createdAt).toLocaleString()}</small></td>
                        <td>{item.provider.toUpperCase()}<br /><small>{item.providerTransactionId || item.providerOrderId || 'Provider reference unavailable'}</small></td>
                        <td>{formatUsd(item.amount)}</td>
                        <td style={{ minWidth: 220, whiteSpace: 'normal' }}>{item.reason}</td>
                        <td>
                          <span className="zc-status-pill">{item.status.replaceAll('_', ' ')}</span>
                          {item.status === 'needs_review' ? (
                            <div style={{ minWidth: 220, marginTop: 10, display: 'grid', gap: 8 }}>
                              <select
                                className="zc-input"
                                value={resolutionDrafts[item.id]?.status || 'refund_required'}
                                onChange={(e) => setResolutionDrafts((current) => ({
                                  ...current,
                                  [item.id]: { status: e.target.value as Exclude<PaymentReconciliationStatus, 'needs_review'>, notes: current[item.id]?.notes || '' },
                                }))}
                              >
                                <option value="resolved_fulfilled">Fulfilled / stock reconciled</option>
                                <option value="refund_required">Refund required</option>
                                <option value="refunded">Refund completed</option>
                                <option value="dismissed">Dismissed after verification</option>
                              </select>
                              <input
                                className="zc-input"
                                placeholder="Resolution notes (required)"
                                value={resolutionDrafts[item.id]?.notes || ''}
                                onChange={(e) => setResolutionDrafts((current) => ({
                                  ...current,
                                  [item.id]: { status: current[item.id]?.status || 'refund_required', notes: e.target.value },
                                }))}
                              />
                              <button
                                type="button"
                                className="zc-btn"
                                disabled={(resolutionDrafts[item.id]?.notes || '').trim().length < 3}
                                onClick={async () => {
                                  const draft = resolutionDrafts[item.id];
                                  if (!draft || draft.notes.trim().length < 3) return;
                                  setBusy(true);
                                  try {
                                    await adminApi.resolvePaymentReconciliation(item.id, draft.status, draft.notes.trim());
                                    flash('ok', 'Payment reconciliation case updated.');
                                    await loadAll();
                                  } catch (err) {
                                    flash('error', err instanceof Error ? err.message : 'Unable to update payment case.');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                Save resolution
                              </button>
                            </div>
                          ) : item.resolutionNotes ? (
                            <small style={{ display: 'block', marginTop: 6, whiteSpace: 'normal' }}>{item.resolutionNotes}</small>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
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
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.94rem' }}>
                  <input
                    type="checkbox"
                    checked={settings.enforceUsGeoRestriction}
                    onChange={(e) => setSettings({ ...settings, enforceUsGeoRestriction: e.target.checked })}
                  />
                  Restrict non-US visitors (search engine crawlers remain allowed for SEO indexing)
                </label>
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
