import React, { useState, useEffect } from 'react';
import * as Icons from 'lucide-react';
import { AttributesManager } from './AttributesManager';
import { TaxonomiesTab } from './TaxonomiesTab';
import MissingImagesPanel from './MissingImagesPanel';
import DescriptionsPanel from './DescriptionsPanel';
import { formatPrice } from '../../utils/format';
import { displayImage } from '../../utils/image';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import type { Product, ProductImage, ProductCompatibilityEntry, Category } from '../../types/admin';

interface ProductsTabProps {
  products: Product[];
  productsLoading: boolean;
  hasMoreProducts: boolean;
  productSearch: string;
  productPage: number;
  productTotal: number;
  productSort: string;
  productOrder: 'ASC' | 'DESC';
  setProductSearch: (v: string) => void;
  setProductPage: (v: number) => void;
  setProductSort: (v: string) => void;
  setProductOrder: (v: 'ASC' | 'DESC') => void;
  setEditingProduct: (p: Product | null) => void;
  setShowProductForm: (v: 'create' | 'edit' | null) => void;
  setShowProductDetail: (v: boolean) => void;
  setSelectedDetailProductId: (id: number | null) => void;
  fetchProductsList: (search: string, page: number, append: boolean, isSilent?: boolean, filters?: Record<string, string>, sort?: string, order?: 'ASC' | 'DESC') => Promise<void>;
  handleDeleteProduct: (id: number) => Promise<void>;
  userId: string;
  adminEmail: string;
  adminToken: string;
  /** Cambia cuando se descargan fotos de un producto desde su ficha. */
  imagesVersion?: number;
}

type ColumnKey = 'image' | 'name' | 'brand' | 'sku' | 'barcode' | 'supplier_code' | 'cost' | 'price' | 'sale_price' | 'stock' | 'dropshipping' | 'ondemand' | 'delivery_plant' | 'category' | 'category2' | 'category3' | 'weight' | 'dimensions' | 'compatibility' | 'status' | 'created_at' | 'actions';

const ALL_COLUMNS: { key: ColumnKey; label: string }[] = [
  { key: 'image', label: 'Imagen' },
  { key: 'name', label: 'Producto' },
  { key: 'brand', label: 'Marca' },
  { key: 'sku', label: 'SKU' },
  { key: 'barcode', label: 'Código Barras' },
  { key: 'supplier_code', label: 'Cód. Proveedor' },
  { key: 'cost', label: 'Coste' },
  { key: 'price', label: 'Precio Base' },
  { key: 'sale_price', label: 'Precio Oferta' },
  { key: 'stock', label: 'Stock' },
  { key: 'dropshipping', label: 'Dropshipping' },
  { key: 'ondemand', label: 'Bajo Demanda' },
  { key: 'delivery_plant', label: 'Planta Entrega' },
  { key: 'category', label: 'Categoría' },
  { key: 'category2', label: 'Subcat 2' },
  { key: 'category3', label: 'Subcat 3' },
  { key: 'weight', label: 'Peso' },
  { key: 'dimensions', label: 'Dimensiones' },
  { key: 'compatibility', label: 'Compat.' },
  { key: 'status', label: 'Estado' },
  { key: 'created_at', label: 'Creado' },
  { key: 'actions', label: 'Acciones' },
];

const DEFAULT_VISIBLE: ColumnKey[] = ['image', 'name', 'brand', 'sku', 'price', 'stock', 'dropshipping', 'compatibility', 'actions'];

const ProductsTab: React.FC<ProductsTabProps> = ({
  products,
  productsLoading,
  hasMoreProducts,
  productSearch,
  productPage,
  productTotal,
  productSort,
  productOrder,
  setProductSearch,
  setProductPage,
  setProductSort,
  setProductOrder,
  setEditingProduct,
  setShowProductForm,
  setShowProductDetail,
  setSelectedDetailProductId,
  fetchProductsList,
  handleDeleteProduct,
  userId,
  adminEmail,
  adminToken,
  imagesVersion = 0,
}) => {
  const [subTab, setSubTab] = useState<'catalog' | 'attributes' | 'taxonomies' | 'images' | 'descriptions'>('catalog');
  const [visibleColumns, setVisibleColumns] = useState<Set<ColumnKey>>(new Set(DEFAULT_VISIBLE));
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [categoryMap, setCategoryMap] = useState<Record<number, string>>({});

  const debouncedSearch = useDebouncedValue(productSearch, 300);
  const [isSearchStale, setIsSearchStale] = useState(false);
  useEffect(() => {
    if (debouncedSearch !== productSearch) {
      setIsSearchStale(true);
      return;
    }
    setIsSearchStale(false);
    setProductPage(1);
    fetchProductsList(debouncedSearch, 1, false, true, undefined, productSort, productOrder);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, productSort, productOrder]);

  useEffect(() => {
    if (!adminToken) return;
    fetch(`/api/admin?action=get-categories`, { headers: { 'Authorization': `Bearer ${adminToken}` } })
      .then(r => r.json())
      .then(data => {
        const map: Record<number, string> = {};
        (Array.isArray(data) ? data : []).forEach((c: Category) => { map[c.id] = c.name; });
        setCategoryMap(map);
      })
      .catch(() => {});
  }, [adminToken]);

  const [filters, setFilters] = useState<Record<string, string>>({
    brand: '', category_id: '', category2_id: '', category3_id: '',
    stock_min: '', stock_max: '', price_min: '', price_max: '',
    dropshipping: '', ondemand: '', status: '', barcode: '', supplier_code: '',
    // Productos con reseñas sin moderar (se moderan en la ficha del producto).
    has_pending_reviews: ''
  });

  const toggleColumn = (key: ColumnKey) => {
    const next = new Set(visibleColumns);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    setVisibleColumns(next);
  };

  const updateFilter = (key: string, val: string) => {
    setFilters(prev => ({ ...prev, [key]: val }));
  };

  const applyFilters = () => {
    setProductPage(1);
    const active = Object.fromEntries(Object.entries(filters).filter(([_, v]) => v !== ''));
    fetchProductsList(productSearch, 1, false, false, active, productSort, productOrder);
  };

  const clearFilters = () => {
    const cleared = Object.fromEntries(Object.keys(filters).map(k => [k, '']));
    setFilters(cleared);
    setProductPage(1);
    fetchProductsList(productSearch, 1, false, false, undefined, productSort, productOrder);
  };

  const handleSelectCategoryFromTaxonomies = (cat: Category) => {
    const clearedFilters = Object.fromEntries(Object.keys(filters).map(k => [k, '']));
    if (!cat.parent_id) {
      clearedFilters.category_id = cat.id.toString();
    } else {
      clearedFilters.category2_id = cat.id.toString();
    }
    setFilters(clearedFilters);
    setSubTab('catalog');
    setShowFilters(true);
    setProductPage(1);
    fetchProductsList(productSearch, 1, false, false, clearedFilters, productSort, productOrder);
  };

  const renderCell = (key: ColumnKey, p: Product): React.ReactNode => {
    let imgs: ProductImage[] = [];
    try { imgs = p.images ? (typeof p.images === 'string' ? JSON.parse(p.images) : p.images) : []; } catch { }
    let compat: ProductCompatibilityEntry[] = [];
    try { compat = p.compatibility ? (typeof p.compatibility === 'string' ? JSON.parse(p.compatibility) : p.compatibility) : []; } catch { }
    const imageUrl = (imgs[0] as any)?.src || (typeof imgs[0] === 'string' ? imgs[0] : '') || '';

    switch (key) {
      case 'image':
        return (
          <button
            type="button"
            onClick={() => { setSelectedDetailProductId(p.id); setShowProductDetail(true); }}
            className="w-12 h-12 bg-[#1a1b1e] border border-tech-border rounded-lg overflow-hidden flex items-center justify-center shrink-0 hover:border-tech-yellow hover:ring-1 hover:ring-tech-yellow/30 transition-all"
            title="Ver detalle del producto"
          >
            {imageUrl ? (
              <img src={displayImage(imageUrl, 200)} className="w-full h-full object-cover" alt={p.name} loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.display = 'none')} />
            ) : (
              <Icons.Package className="w-5 h-5 text-zinc-700" />
            )}
          </button>
        );
      case 'name':
        return (
          <button
            type="button"
            onClick={() => { setSelectedDetailProductId(p.id); setShowProductDetail(true); }}
            className="flex flex-col text-left hover:text-tech-yellow transition-colors group"
            title="Ver detalle del producto"
          >
            <span className="text-xs font-bold text-tech-text group-hover:text-tech-yellow">{p.name}</span>
            <span className="text-[10px] text-tech-muted truncate max-w-[180px]">{p.description}</span>
          </button>
        );
      case 'brand':
        return <span className="text-xs font-bold text-[#cbd5e1]">{p.brand || '-'}</span>;
      case 'sku':
        return <span className="font-mono text-xs text-tech-muted">{p.sku}</span>;
      case 'barcode':
        return <span className="font-mono text-[10px] text-tech-muted">{p.barcode || '-'}</span>;
      case 'supplier_code':
        return <span className="font-mono text-[10px] text-tech-muted">{p.supplier_code || '-'}</span>;
      case 'cost':
        return <span className="font-mono text-xs text-tech-muted">{p.cost ? formatPrice(p.cost) : '-'}</span>;
      case 'price':
        return (
          <div className="font-black italic text-zinc-300 text-sm">
            {formatPrice(p.price)}
            {p.sale_price && (
              <span className="block text-[9px] text-green-500 not-italic font-bold line-through">
                {formatPrice(p.sale_price)}
              </span>
            )}
          </div>
        );
      case 'sale_price':
        return <span className="font-mono text-xs text-green-500">{p.sale_price ? formatPrice(p.sale_price) : '-'}</span>;
      case 'stock': {
        // Sin stock pero con fecha prevista de Bihr: en reaprovisionamiento (products.restock_date).
        const restockDate = p.stock <= 0 && p.restock_date ? String(p.restock_date).slice(0, 10).split('-').reverse().join('/') : '';
        return (
          <span className={`px-2.5 py-0.5 rounded text-[10px] font-black uppercase italic ${p.stock > 0 ? 'bg-green-950/20 text-green-500 border border-green-900/30' : restockDate ? 'bg-amber-950/20 text-amber-400 border border-amber-900/30' : 'bg-red-950/20 text-red-500 border border-red-900/30'}`}
            title={restockDate ? `Bihr lo reaprovisiona: previsto el ${restockDate}` : undefined}>
            {p.stock > 0 ? `${p.stock} Uds` : restockDate ? `Reaprov. ${restockDate.slice(0, 5)}` : 'Agotado'}
          </span>
        );
      }
      case 'dropshipping':
        return p.dropshipping ? (
          <span className="text-[10px] bg-blue-950/20 text-blue-400 border border-blue-900/30 px-2 py-0.5 rounded font-bold">Sí</span>
        ) : (
          <span className="text-[10px] text-zinc-600">No</span>
        );
      case 'ondemand':
        return p.ondemand ? (
          <span className="text-[10px] bg-yellow-950/20 text-yellow-400 border border-yellow-900/30 px-2 py-0.5 rounded font-bold">Sí</span>
        ) : (
          <span className="text-[10px] text-zinc-600">No</span>
        );
      case 'delivery_plant':
        return <span className="text-[10px] text-tech-muted">{p.delivery_plant || '-'}</span>;
      case 'category': {
        return <span className="text-[10px] text-[#cbd5e1]">{categoryMap[p.category_id!] || p.category_id || '-'}</span>;
      }
      case 'category2': {
        const cat2Id = p.category2_id ? Number(p.category2_id) : (p.category2 && !isNaN(Number(p.category2)) ? Number(p.category2) : null);
        return <span className="text-[10px] text-tech-muted">{(cat2Id && categoryMap[cat2Id]) || p.category2 || '-'}</span>;
      }
      case 'category3': {
        const cat3Id = p.category3_id ? Number(p.category3_id) : (p.category3 && !isNaN(Number(p.category3)) ? Number(p.category3) : null);
        return <span className="text-[10px] text-tech-muted">{(cat3Id && categoryMap[cat3Id]) || p.category3 || '-'}</span>;
      }
      case 'weight':
        return <span className="text-[10px] text-tech-muted">{p.weight_g ? `${(p.weight_g / 1000).toFixed(2)} kg` : '-'}</span>;
      case 'dimensions':
        if (p.length_mm && p.width_mm && p.height_mm) {
          return <span className="text-[10px] text-tech-muted">{p.length_mm}×{p.width_mm}×{p.height_mm} mm</span>;
        }
        return <span className="text-[10px] text-tech-muted">-</span>;
      case 'compatibility':
        return (
          <span className="text-[10px] bg-[#1a1b1e] border border-tech-border text-[#cbd5e1] px-2 py-0.5 rounded font-bold">
            {compat.length} Motos
          </span>
        );
      case 'status': {
        const statusColors: Record<string, string> = {
          published: 'bg-green-950/20 text-green-400 border-green-900/30',
          draft: 'bg-[#1a1b1e] text-tech-muted border-tech-border',
          out_of_stock: 'bg-red-950/20 text-red-400 border-red-900/30',
          // Bihr lo descatalogó y ya no tiene stock: oculto en la tienda hasta que Bihr lo reactive.
          descatalogado: 'bg-amber-950/20 text-amber-400 border-amber-900/30'
        };
        return (
          <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase border ${statusColors[p.status] || 'bg-[#1a1b1e] text-tech-muted'}`}>
            {p.status || 'draft'}
          </span>
        );
      }
      case 'created_at':
        return <span className="text-[10px] text-tech-muted">{p.created_at ? new Date(p.created_at).toLocaleDateString() : '-'}</span>;
      case 'actions':
        return (
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => { setEditingProduct(p); setShowProductForm('edit'); }}
              className="text-[#cbd5e1] hover:text-tech-text p-1"
              title="Editar"
            >
              <Icons.Edit3 size={14} />
            </button>
            <button
              onClick={() => handleDeleteProduct(p.id)}
              className="text-red-500 hover:text-red-400 p-1"
              title="Eliminar"
            >
              <Icons.Trash2 size={14} />
            </button>
          </div>
        );
      default:
        return null;
    }
  };

  const filterInputCls = "w-full bg-[#1a1b1e] border border-tech-border rounded-lg px-3 py-2 text-[11px] text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow";
  const filterLabelCls = "text-[9px] uppercase font-black tracking-widest text-tech-muted block mb-1";

  return (
    <div className="space-y-6">
      {/* Sub-tabs Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-tech-border pb-4">
        <button onClick={() => setSubTab('catalog')} className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all ${subTab === 'catalog' ? 'bg-tech-yellow text-black' : 'text-tech-muted hover:text-tech-text'}`}>
          <Icons.Package className="w-4 h-4 inline mr-2"/> Catálogo General
        </button>
        <button onClick={() => setSubTab('attributes')} className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all ${subTab === 'attributes' ? 'bg-tech-yellow text-black' : 'text-tech-muted hover:text-tech-text'}`}>
          <Icons.Sliders className="w-4 h-4 inline mr-2"/> Atributos (Tallas/Colores)
        </button>
        <button onClick={() => setSubTab('taxonomies')} className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all ${subTab === 'taxonomies' ? 'bg-tech-yellow text-black' : 'text-tech-muted hover:text-tech-text'}`}>
          <Icons.Tags className="w-4 h-4 inline mr-2"/> Taxonomías (Categorías/Motos)
        </button>
        <button onClick={() => setSubTab('images')} className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all ${subTab === 'images' ? 'bg-tech-yellow text-black' : 'text-tech-muted hover:text-tech-text'}`}>
          <Icons.ImageOff className="w-4 h-4 inline mr-2"/> Sin imagen
        </button>
        <button onClick={() => setSubTab('descriptions')} className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-lg transition-all ${subTab === 'descriptions' ? 'bg-tech-yellow text-black' : 'text-tech-muted hover:text-tech-text'}`}>
          <Icons.FileText className="w-4 h-4 inline mr-2"/> Descripciones
        </button>
      </div>

      {subTab === 'images' && (
        <MissingImagesPanel
          adminToken={adminToken}
          refreshKey={imagesVersion}
          onOpenProduct={(id) => { setSelectedDetailProductId(id); setShowProductDetail(true); }}
        />
      )}

      {subTab === 'descriptions' && <DescriptionsPanel adminToken={adminToken} />}

      {subTab === 'attributes' && <AttributesManager userId={userId} adminEmail={adminEmail} adminToken={adminToken} />}
      {subTab === 'taxonomies' && (
        <TaxonomiesTab
          userId={userId}
          adminEmail={adminEmail}
          adminToken={adminToken}
          onSelectCategory={handleSelectCategoryFromTaxonomies}
        />
      )}

      {subTab === 'catalog' && (
        <>
          {/* Search, Columns, Filters Toolbar */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Icons.Search className="absolute left-4 top-3.5 w-4 h-4 text-tech-muted" />
          <input
            type="text"
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder="Buscar por nombre, SKU o descripción… (búsqueda automática)"
            className="w-full bg-tech-card border border-tech-border rounded-xl pl-11 pr-10 py-3 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow transition-all shadow-inner"
          />
          {isSearchStale && (
            <Icons.Loader2 className="absolute right-4 top-3.5 w-4 h-4 text-tech-yellow animate-spin" />
          )}
        </div>

        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${showFilters ? 'bg-tech-yellow text-tech-text border-tech-yellow' : 'bg-tech-card text-[#cbd5e1] border-tech-border hover:border-zinc-700'}`}
        >
          <Icons.Filter size={14} />
          Filtros
          {Object.values(filters).some(v => v !== '') && (
            <span className="w-2 h-2 rounded-full bg-tech-yellow animate-pulse" />
          )}
        </button>

        <div className="flex items-center gap-1 bg-tech-card border border-tech-border rounded-xl px-3 py-2">
          <Icons.ArrowDownUp size={14} className="text-tech-muted" />
          <select
            value={productSort}
            onChange={(e) => setProductSort(e.target.value)}
            className="bg-transparent text-[10px] font-black uppercase tracking-widest text-tech-text outline-none cursor-pointer pr-1"
            aria-label="Ordenar por"
          >
            <option value="created_at">Recientes</option>
            <option value="name">Nombre</option>
            <option value="brand">Marca</option>
            <option value="sku">SKU</option>
            <option value="price">Precio</option>
            <option value="stock">Stock</option>
            <option value="barcode">Cód. Barras</option>
            <option value="supplier_code">Cód. Proveedor</option>
          </select>
          <button
            onClick={() => setProductOrder(productOrder === 'ASC' ? 'DESC' : 'ASC')}
            className="ml-1 px-2 py-1 rounded-lg text-[10px] font-black text-tech-yellow hover:bg-tech-yellow/10"
            title={productOrder === 'ASC' ? 'Ascendente' : 'Descendente'}
            aria-label="Cambiar dirección"
          >
            {productOrder === 'ASC' ? '↑' : '↓'}
          </button>
        </div>

        <div className="relative">
          <button
            onClick={() => setShowColumnMenu(!showColumnMenu)}
            className="flex items-center gap-2 px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all bg-tech-card text-[#cbd5e1] border border-tech-border hover:border-zinc-700"
          >
            <Icons.Columns size={14} />
            Columnas
          </button>

          {showColumnMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowColumnMenu(false)} />
              <div className="absolute right-0 top-full mt-2 z-50 bg-tech-card border border-tech-border rounded-xl p-3 shadow-2xl min-w-[180px] max-h-80 overflow-y-auto">
                {ALL_COLUMNS.map(col => (
                  <label key={col.key} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#1a1b1e] cursor-pointer text-[11px] text-[#cbd5e1] hover:text-tech-text transition-colors">
                    <input
                      type="checkbox"
                      checked={visibleColumns.has(col.key)}
                      onChange={() => toggleColumn(col.key)}
                      className="accent-tech-yellow"
                    />
                    {col.label}
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="text-[10px] text-tech-muted font-bold uppercase tracking-widest bg-tech-card border border-tech-border px-4 py-3.5 rounded-xl whitespace-nowrap">
          <strong className="text-zinc-300 font-mono">{products.length}</strong> productos
        </div>
      </div>

      {/* Advanced Filters Panel */}
      {showFilters && (
        <div className="bg-tech-card border border-tech-border rounded-2xl p-5 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <div>
              <label className={filterLabelCls}>Marca</label>
              <input className={filterInputCls} placeholder="Ej. NGK" value={filters.brand} onChange={e => updateFilter('brand', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Categoría</label>
              <select className={filterInputCls} value={filters.category_id} onChange={e => updateFilter('category_id', e.target.value)}>
                <option value="">Todas</option>
                <option value="1">Escape</option><option value="2">Frenos</option><option value="3">Ciclista</option>
                <option value="4">Electrónica</option><option value="5">Transmisión</option><option value="6">Mantenimiento</option>
                <option value="7">Neumáticos</option><option value="8">Cascos</option><option value="9">Equipación</option><option value="10">Accesorios</option>
              </select>
            </div>
            <div>
              <label className={filterLabelCls}>Estado</label>
              <select className={filterInputCls} value={filters.status} onChange={e => updateFilter('status', e.target.value)}>
                <option value="">Todos</option>
                <option value="published">Publicado</option>
                <option value="draft">Borrador</option>
                <option value="out_of_stock">Sin stock</option>
                <option value="descatalogado">Descatalogado (Bihr)</option>
              </select>
            </div>
            <div>
              <label className={filterLabelCls}>Dropshipping</label>
              <select className={filterInputCls} value={filters.dropshipping} onChange={e => updateFilter('dropshipping', e.target.value)}>
                <option value="">Todos</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            </div>
            <div>
              <label className={filterLabelCls}>Bajo Demanda</label>
              <select className={filterInputCls} value={filters.ondemand} onChange={e => updateFilter('ondemand', e.target.value)}>
                <option value="">Todos</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            </div>
            <div>
              <label className={filterLabelCls}>Reseñas</label>
              <select className={filterInputCls} value={filters.has_pending_reviews} onChange={e => updateFilter('has_pending_reviews', e.target.value)}>
                <option value="">Todas</option>
                <option value="1">Solo con reseñas sin moderar</option>
              </select>
            </div>
            <div>
              <label className={filterLabelCls}>Stock Mín</label>
              <input type="number" className={filterInputCls} placeholder="0" value={filters.stock_min} onChange={e => updateFilter('stock_min', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Stock Máx</label>
              <input type="number" className={filterInputCls} placeholder="9999" value={filters.stock_max} onChange={e => updateFilter('stock_max', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Precio Mín (€)</label>
              <input type="number" step="0.01" className={filterInputCls} placeholder="0" value={filters.price_min} onChange={e => updateFilter('price_min', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Precio Máx (€)</label>
              <input type="number" step="0.01" className={filterInputCls} placeholder="9999" value={filters.price_max} onChange={e => updateFilter('price_max', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Código Barras</label>
              <input className={filterInputCls} placeholder="Ej. 843..." value={filters.barcode} onChange={e => updateFilter('barcode', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Cód. Proveedor</label>
              <input className={filterInputCls} placeholder="Ej. BIH-" value={filters.supplier_code} onChange={e => updateFilter('supplier_code', e.target.value)} />
            </div>
            <div>
              <label className={filterLabelCls}>Subcat 2 ID</label>
              <input type="number" className={filterInputCls} placeholder="101-1004" value={filters.category2_id} onChange={e => updateFilter('category2_id', e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-tech-border">
            <button onClick={clearFilters} className="text-tech-muted hover:text-tech-text text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-tech-border hover:border-zinc-700 transition-all">
              Limpiar Filtros
            </button>
            <button onClick={applyFilters} className="bg-tech-yellow hover:bg-yellow-500 text-tech-text px-6 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider transition-all shadow-lg shadow-yellow-950/20">
              <Icons.Filter size={12} className="inline mr-1" />
              Aplicar Filtros
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-tech-card border border-tech-border rounded-2xl p-6 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-tech-border text-[10px] text-tech-muted uppercase tracking-widest font-black">
                {ALL_COLUMNS.filter(col => visibleColumns.has(col.key)).map(col => (
                  <th key={col.key} className={`pb-4 ${col.key === 'actions' ? 'text-right' : ''}`}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900/50">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={ALL_COLUMNS.filter(col => visibleColumns.has(col.key)).length} className="py-8 text-center text-tech-muted italic">
                    {productsLoading ? 'Buscando recambios...' : 'No hay productos en el catálogo nativo.'}
                  </td>
                </tr>
              ) : products.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.01]">
                  {ALL_COLUMNS.filter(col => visibleColumns.has(col.key)).map(col => (
                    <td key={col.key} className={`py-4 ${col.key === 'actions' ? 'text-right' : ''}`}>
                      {renderCell(col.key, p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {productTotal > 0 && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 px-2">
          <div className="text-[10px] font-black uppercase tracking-widest text-tech-muted">
            Mostrando <span className="text-tech-text">{products.length}</span> de <span className="text-tech-text">{productTotal || '…'}</span> productos
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                const prevPage = Math.max(1, productPage - 1);
                setProductPage(prevPage);
                const active = Object.fromEntries(Object.entries(filters).filter(([_, v]) => v !== ''));
                await fetchProductsList(productSearch, prevPage, false, false, active, productSort, productOrder);
              }}
              disabled={productPage <= 1 || productsLoading}
              className="bg-tech-card hover:bg-[#1a1b1e] border border-tech-border text-zinc-300 px-3 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-1 disabled:opacity-30"
              aria-label="Página anterior"
            >
              <Icons.ChevronLeft size={14} />
              Anterior
            </button>
            <span className="text-[10px] font-black uppercase tracking-widest text-tech-muted px-2">
              Página <span className="text-tech-text">{productPage}</span>
              {productTotal > 0 && (
                <> / <span className="text-tech-text">{Math.max(1, Math.ceil(productTotal / 50))}</span></>
              )}
            </span>
            <button
              onClick={async () => {
                const nextPage = productPage + 1;
                setProductPage(nextPage);
                const active = Object.fromEntries(Object.entries(filters).filter(([_, v]) => v !== ''));
                await fetchProductsList(productSearch, nextPage, false, false, active, productSort, productOrder);
              }}
              disabled={!hasMoreProducts || productsLoading}
              className="bg-tech-card hover:bg-[#1a1b1e] border border-tech-border text-zinc-300 px-3 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-1 disabled:opacity-30"
              aria-label="Página siguiente"
            >
              Siguiente
              <Icons.ChevronRight size={14} />
            </button>
          </div>
        </div>
          )}
        </>
      )}
    </div>
  );
};

export default ProductsTab;