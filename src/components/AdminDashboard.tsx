import React, { useState, useEffect, useRef } from 'react';
import * as Icons from 'lucide-react';
import AccountingTab from './AccountingTab';
import { direccionEntrega } from '../utils/shipping';
import SyncTab from './tabs/SyncTab';
import UsersTab from './tabs/UsersTab';
import ProductsTab from './tabs/ProductsTab';
import OrdersTab from './tabs/OrdersTab';
import TasksTab from './tabs/TasksTab';
import BihrOrdersTab from './tabs/BihrOrdersTab';
import ShippingTab from './tabs/ShippingTab';
import CouponsTab from './tabs/CouponsTab';
import ProductReviewsPanel from './modals/ProductReviewsPanel';
import { CustomerMailTab } from './tabs/CustomerMailTab';
import MarginsTab from './tabs/MarginsTab';
import CartsTab from './tabs/CartsTab';
import { AccountSecurity } from './security/AccountSecurity';
import ChatTab from './tabs/ChatTab';
import { AgentNotifications } from './chat/AgentNotifications';
import { AgentLegalGate } from './chat/AgentLegalGate';
import { AdminLayout } from './layout/AdminLayout';
import { DashboardTab } from './tabs/DashboardTab';
import { AnalyticsTab } from './tabs/AnalyticsTab';
import OrderCreationModal from './OrderCreationModal';
import RefundRequestsSection from './RefundRequestsSection';
import { getUnreadCount, refreshSubscription } from '../utils/pushNotificationManager';
import ProductFormModal from './modals/ProductFormModal';
import ProductDetailModal from './modals/ProductDetailModal';
import ConfirmModal from './modals/ConfirmModal';
import OrderInsightPanel from './orders/OrderInsightPanel';
import { useOrderInsight } from '../hooks/useOrderInsight';
import { singleChangeConfirm, STATUS_LABELS, type ChangeConfirm } from '../utils/orderGuard';
import ErrorBoundary from './ErrorBoundary';
import { useToast } from './ToastContext';
import { formatPrice, formatEuros } from '../utils/format';
import { NotificationHistory } from './NotificationPanels';
import { SettingsTab } from './tabs/SettingsTab';
import type { Order, Product, User, Cart, CartItem, OrderNote, OrderItem, AdminSession } from '../types/admin';

/** Último módulo abierto: al recargar (o reabrir la app de inicio del iPhone) se vuelve a él, no al Dashboard. */
const TAB_KEY = 'escapes-admin-tab';
// La pestaña «seo» (Auto-Linking) se retiró el 19/12/2026: la tabla estaba vacía y
// nadie leía lo que se guardaba (ni la tienda ni el panel). El SEO real son las
// páginas /escapes/marca/modelo, los sitemaps y el feed de Google.
const KNOWN_TABS = ['stats', 'analytics', 'orders', 'products', 'users', 'carts', 'coupons', 'shipping', 'sync', 'margins',
  'notifications', 'chat', 'accounting', 'settings', 'account-security', 'tasks', 'bihr-orders', 'reviews', 'mail'];
const savedTab = (isAdvisor: boolean): string => {
  let tab: string | null = null;
  try { tab = localStorage.getItem(TAB_KEY); } catch { /* sin almacenamiento: Dashboard */ }
  if (isAdvisor) return tab === 'account-security' ? tab : 'chat';
  return tab && KNOWN_TABS.includes(tab) ? tab : 'stats';
};

interface AdminDashboardProps {
  session: AdminSession;
  onLogout: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ session, onLogout }) => {
  // Los asesores solo tienen el chat (sesiones antiguas sin rol: administrador).
  const isAdvisor = (session?.role || session?.user?.role) === 'asesor';
  const [activeTab, setActiveTab] = useState(() => savedTab(isAdvisor));
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [chatPending, setChatPending] = useState(0);
  const [onlineUsersCount, setOnlineUsersCount] = useState(0);
  const [pendingChatId, setPendingChatId] = useState<number | null>(null);
  // Pedido a abrir cuando lleguen los pedidos (enlace de un aviso: /?tab=orders&order=123).
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  // Contadores del menú (19/12/2026): antes el panel pedía las listas enteras de
  // pedidos, usuarios y carritos cada 5 s solo para poner un número en una
  // insignia. Ahora solo hay COUNTs y las listas se piden al abrir su pestaña.
  const [counters, setCounters] = useState({ pendingOrders: 0, activeCarts: 0, pendingReviews: 0, unreadMail: 0 });
  const [sendingEmailId, setSendingEmailId] = useState<number | null>(null);

  // Products Search & Pagination
  const [productSearch, setProductSearch] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [productTotal, setProductTotal] = useState(0);
  const [productSort, setProductSort] = useState('created_at');
  const [productOrder, setProductOrder] = useState<'ASC' | 'DESC'>('DESC');
  const [hasMoreProducts, setHasMoreProducts] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);

  // Modals / Form States
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  // «Enviar a Bihr» espera hasta ~1 min a que Bihr calcule el envío: el botón enseña que está trabajando.
  const [enviandoBihr, setEnviandoBihr] = useState(false);
  useEffect(() => {
    if (pendingOrderId === null || !orders.length) return;
    const found = orders.find((o) => o.id === pendingOrderId);
    if (found) setSelectedOrder(found);
    setPendingOrderId(null);
  }, [pendingOrderId, orders]);
  const [showProductForm, setShowProductForm] = useState<'create' | 'edit' | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductDetail, setShowProductDetail] = useState(false);
  const [selectedDetailProductId, setSelectedDetailProductId] = useState<number | null>(null);
  // Sube cada vez que se descargan fotos desde la ficha: la pestaña «Sin imagen» vuelve a pedir su listado.
  const [productImagesVersion, setProductImagesVersion] = useState(0);
  const [showOrderCreationModal, setShowOrderCreationModal] = useState(false);
  const [initialUserForOrder, setInitialUserForOrder] = useState<User | null>(null);

  // Orders Search & Filtering
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState('all');

  // Orders Extra States (Notes & Refunds)
  const [orderNotes, setOrderNotes] = useState<OrderNote[]>([]);
  /** Margen del pedido y disponibilidad de dropshipping por línea (26/12/2026). */
  const [orderMargin, setOrderMargin] = useState<any | null>(null);
  const [marginLoading, setMarginLoading] = useState(false);  const [newNote, setNewNote] = useState('');
  const [isCustomerNote, setIsCustomerNote] = useState(false);
  const [sendingTracking, setSendingTracking] = useState(false);
  const [askingReview, setAskingReview] = useState(false);
  /** Mensajes predefinidos para las notas (con {{nombre}} y {{pedido}}). */
  const [noteTemplates, setNoteTemplates] = useState<Array<{ id: number; title: string; body: string }>>([]);
  const [savingTemplate, setSavingTemplate] = useState(false);
  /** Borrador de aviso al cliente cuando se cambian los productos de un pedido ya pagado (o null). */
  const [avisoCambio, setAvisoCambio] = useState<string | null>(null);

  // Ese aviso es de un pedido concreto: se borra al abrir otro.
  useEffect(() => { setAvisoCambio(null); }, [selectedOrder?.id]);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);

  // States for modifying order items inside modal
  const [isEditingOrderItems, setIsEditingOrderItems] = useState(false);
  const [editingOrderItems, setEditingOrderItems] = useState<any[]>([]);
  const [orderProductSearch, setOrderProductSearch] = useState('');
  const [orderSearchResults, setOrderSearchResults] = useState<Product[]>([]);
  const [isSavingOrderItems, setIsSavingOrderItems] = useState(false);

  // React State-Based Confirmations (Bypasses Native Browser Dialog Blocks)
  const [orderDeletingId, setOrderDeletingId] = useState<number | null>(null);
  const [cartDeletingId, setCartDeletingId] = useState<number | null>(null);
  const [productDeletingId, setProductDeletingId] = useState<number | null>(null);
  const [showModalDeleteConfirm, setShowModalDeleteConfirm] = useState(false);
  const showToast = useToast().showToast;

  const productsFetchControllerRef = useRef<AbortController | null>(null);

  const adminWpId = session?.user_id || session?.user?.id || session?.user?.publicMetadata?.wp_id || session?.wp_id || '';
  const adminEmail = session?.user_email || session?.user?.emailAddresses?.[0]?.emailAddress || '';
  const adminToken = session?.token || session?.jwt || '';

  useEffect(() => {
    if (isAdvisor || !adminToken) return;
    let mounted = true;
    const fetchOnline = async () => {
      try {
        const res = await fetch('/api/admin/analytics/online-count', {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (mounted && typeof data.online5m === 'number') {
            setOnlineUsersCount(data.online5m);
          }
        }
      } catch {
        /* silencioso si hay micro-cortes */
      }
    };
    fetchOnline();
    const interval = setInterval(() => {
      if (!document.hidden) fetchOnline();
    }, 5000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [adminToken, isAdvisor]);

  /** Abre una pestaña (y un pedido) a partir del enlace de un aviso. */
  const openAdminLink = (url: string) => {
    try {
      const u = new URL(url, window.location.origin);
      const tab = u.searchParams.get('tab');
      const order = parseInt(u.searchParams.get('order') || '');
      const chat = parseInt(u.searchParams.get('chat') || '');
      if (tab && (!isAdvisor || tab === 'chat' || tab === 'account-security')) setActiveTab(tab);
      if (Number.isFinite(order)) setPendingOrderId(order);
      if (Number.isFinite(chat)) setPendingChatId(chat);
    } catch { /* enlace no válido: se ignora */ }
  };

  useEffect(() => {
    try { localStorage.setItem(TAB_KEY, activeTab); } catch { /* sin almacenamiento */ }
  }, [activeTab]);

  // Enlace de entrada (al abrir el panel desde un aviso) y avisos pulsados con el panel abierto.
  useEffect(() => {
    if (window.location.search.includes('tab=')) {
      openAdminLink(window.location.href);
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'open-url' && typeof e.data.url === 'string') openAdminLink(e.data.url);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Contador de avisos sin leer (cada 5 s y al volver a la app) y registro del dispositivo.
  useEffect(() => {
    if (!adminToken) return;
    refreshSubscription(adminToken);
    if (isAdvisor) return;
    const tick = () => getUnreadCount(adminToken).then(setUnreadNotifications);
    tick();
    const id = setInterval(() => { if (!document.hidden) tick(); }, 5000);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [adminToken]);

  // Clientes esperando o con mensajes sin leer en el chat (cada 5 s).
  useEffect(() => {
    if (!adminToken) return;
    const tick = () => fetch('/api/admin/chats/summary', { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setChatPending(d.pending || 0); })
      .catch(() => {});
    tick();
    const id = setInterval(() => { if (!document.hidden) tick(); }, 5000);
    return () => clearInterval(id);
  }, [adminToken]);

  const authHeaders = () => ({ 'Authorization': `Bearer ${adminToken}` });

  // Mensajes predefinidos de las notas: se cargan una vez al entrar al panel.
  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin?action=order-note-templates', { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setNoteTemplates(d); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  /** Inserta un mensaje predefinido con el nombre del cliente y su número de pedido. */
  const insertarPlantilla = (body: string) => {
    const nombre = (selectedOrder?.shippingData?.firstName || '').trim();
    // Mismo formato que usa el correo: mes + año + día + id de 6 cifras (p. ej. 12202625000153).
    const fecha = selectedOrder?.createdAt ? new Date(selectedOrder.createdAt) : new Date();
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = String(fecha.getFullYear());
    const pedido = `${mm}${yyyy}${dd}${String(selectedOrder?.id ?? '').padStart(6, '0')}`;
    const texto = body
      .replace(/\{\{\s*nombre\s*\}\}/gi, nombre)
      .replace(/\{\{\s*pedido\s*\}\}/gi, pedido);
    setNewNote(texto);
    setIsCustomerNote(true);
  };

  /** Guarda el texto del recuadro como mensaje predefinido nuevo. */
  const guardarPlantilla = async () => {
    const body = newNote.trim();
    if (!body || savingTemplate) return;
    const title = window.prompt('Nombre para este mensaje predefinido:', 'Aviso al cliente');
    if (!title || !title.trim()) return;
    setSavingTemplate(true);
    try {
      const res = await fetch('/api/admin?action=order-note-templates', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(data.error || 'No se pudo guardar', 'error'); return; }
      const lista = await fetch('/api/admin?action=order-note-templates', { headers: authHeaders() }).then((r) => r.json());
      if (Array.isArray(lista)) setNoteTemplates(lista);
      showToast('Mensaje predefinido guardado.');
    } catch {
      showToast('Error de red', 'error');
    } finally {
      setSavingTemplate(false);
    }
  };

  const borrarPlantilla = async (id: number, title: string) => {
    if (!window.confirm(`¿Borrar el mensaje predefinido «${title}»?`)) return;
    try {
      const res = await fetch('/api/admin?action=order-note-templates', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, borrar: true }),
      });
      if (res.ok) setNoteTemplates((l) => l.filter((t) => t.id !== id));
    } catch {
      showToast('Error de red', 'error');
    }
  };

  // Detalle ampliado del pedido abierto (estado REAL del pago en Stripe, línea de tiempo…) y confirmación de cambios de estado.
  const { insight: orderInsight, loading: insightLoading, error: insightError, reload: reloadInsight } = useOrderInsight(selectedOrder?.id ?? null, adminToken);
  const [pendingStatus, setPendingStatus] = useState<{ orderId: number; status: string; confirm: ChangeConfirm } | null>(null);

  const fetchProductsList = async (
    searchVal = '',
    pageVal = 1,
    append = false,
    isSilent = false,
    filters: Record<string, string> = {},
    sortField = productSort,
    sortDirection = productOrder,
  ) => {
    if (productsFetchControllerRef.current) {
      productsFetchControllerRef.current.abort();
    }
    const controller = new AbortController();
    productsFetchControllerRef.current = controller;

    if (!isSilent) setProductsLoading(true);
    try {
      let url = `/api/admin?action=products-list&search=${encodeURIComponent(searchVal)}&page=${pageVal}&limit=50&sort=${encodeURIComponent(sortField)}&order=${encodeURIComponent(sortDirection)}`;
      for (const [key, val] of Object.entries(filters)) {
        if (val !== '' && val !== undefined && val !== null) {
          url += `&${encodeURIComponent(key)}=${encodeURIComponent(val)}`;
        }
      }
      const res = await fetch(url, { headers: authHeaders(), signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.products)
            ? data.products
            : [];
        const total = data?.total ?? null;
        if (total !== null) {
          setProductTotal(total);
          setHasMoreProducts(pageVal * 50 < total);
        } else {
          setHasMoreProducts(list.length >= 50);
        }
        if (append) {
          setProducts(prev => [...prev, ...list]);
        } else {
          setProducts(list);
        }
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        console.error('[FETCH PRODUCTS ERROR]:', e);
      }
    } finally {
      if (!isSilent && productsFetchControllerRef.current === controller) {
        setProductsLoading(false);
      }
    }
  };

  /**
   * Contadores del menú: solo COUNTs. Antes esto pedía las listas enteras de
   * pedidos, usuarios y carritos cada 5 s (440.000 llamadas en 24 días) para
   * pintar tres insignias.
   */
  const fetchCounters = async () => {
    try {
      const res = await fetch(`/api/admin?action=dashboard-counters`, { headers: authHeaders() });
      if (res.status === 401) { onLogout(); return; }
      if (res.ok) {
        const d = await res.json();
        setCounters({
          pendingOrders: Number(d.pendingOrders) || 0,
          activeCarts: Number(d.activeCarts) || 0,
          pendingReviews: Number(d.pendingReviews) || 0,
          unreadMail: Number(d.unreadMail) || 0,
        });
      }
    } catch { /* se reintenta al siguiente */ }
  };

  /** La lista de pedidos: solo cuando su pestaña está abierta (o hay un pedido que abrir). */
  const fetchOrders = async () => {
    try {
      const res = await fetch(`/api/admin?action=orders-list`, { headers: authHeaders() });
      if (res.status === 401) { onLogout(); return; }
      if (res.ok) {
        const d = await res.json();
        setOrders(Array.isArray(d) ? d : (d.orders || []));
      }
    } catch { /* se reintenta al siguiente */ }
  };

  /** Abre el detalle de un pedido por su número: el tablero solo trae la tarjeta, no el pedido entero. */
  const abrirPedidoPorId = async (id: number) => {
    try {
      const res = await fetch(`/api/admin?action=orders-list&orderId=${id}`, { headers: authHeaders() });
      if (!res.ok) return;
      const d = await res.json();
      const pedido = (Array.isArray(d) ? d : (d.orders || []))[0];
      if (pedido) setSelectedOrder(pedido);
    } catch { /* si falla, no se abre nada */ }
  };

  /** La lista de clientes: solo cuando su pestaña está abierta. */
  const fetchUsers = async () => {
    try {
      const res = await fetch(`/api/admin?action=users-list`, { headers: authHeaders() });
      if (res.status === 401) { onLogout(); return; }
      if (res.ok) {
        const d = await res.json();
        setUsers(Array.isArray(d) ? d : []);
      }
    } catch { /* se reintenta al siguiente */ }
  };

  const fetchInFlightRef = React.useRef(false);

  useEffect(() => {
    if (isAdvisor) return;
    fetchCounters();

    const interval = setInterval(async () => {
      if (document.hidden || fetchInFlightRef.current) return;
      fetchInFlightRef.current = true;
      try {
        await fetchCounters();
      } finally {
        fetchInFlightRef.current = false;
      }
    }, 15_000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminWpId, adminEmail, isAdvisor]);

  /**
   * Las listas se piden al abrir su pestaña (antes venían cada 5 s junto a los
   * contadores: 440.000 llamadas al día para pintar tres insignias).
   * Sin esto, «Usuarios» y «Pedidos» se quedaban vacíos.
   */
  useEffect(() => {
    if (isAdvisor) return;
    if (activeTab === 'users') fetchUsers();
    else if (activeTab === 'orders') fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isAdvisor]);

  // Con la pestaña abierta, la lista se refresca cada 30 s (no cada 5).
  useEffect(() => {
    if (isAdvisor) return;
    if (activeTab !== 'users' && activeTab !== 'orders') return;
    const id = setInterval(() => {
      if (document.hidden) return;
      if (activeTab === 'users') fetchUsers();
      else fetchOrders();
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isAdvisor]);

  useEffect(() => {
    if (selectedOrder) {
      setEditingOrderItems(
        selectedOrder.items.map(it => ({
          id: it.id,
          product_id: it.product_id,
          product_name: it.product_name || 'Producto N/D',
          quantity: it.quantity,
          price: it.price
        }))
      );
      setIsEditingOrderItems(false);
      setOrderProductSearch('');
      setOrderSearchResults([]);

      fetch(`/api/admin?action=get-order-notes&orderId=${selectedOrder.id}`, { headers: authHeaders() })
        .then(res => res.json())
        .then(data => { if(Array.isArray(data)) setOrderNotes(data); });

      setMarginLoading(true);
      setOrderMargin(null);
      fetch(`/api/admin?action=order-margin&orderId=${selectedOrder.id}`, { headers: authHeaders() })
        .then(res => res.json())
        .then(data => { setOrderMargin(data && data.success ? data : null); })
        .catch(() => setOrderMargin(null))
        .finally(() => setMarginLoading(false));
    } else {
      setOrderNotes([]);
      setOrderMargin(null);
      setNewNote('');
      setRefundAmount('');
      setRefundReason('');
      setIsEditingOrderItems(false);
      setEditingOrderItems([]);
    }
  }, [selectedOrder]);

  useEffect(() => {
    if (orderProductSearch.trim().length < 3) {
      setOrderSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin?action=products-list&search=${encodeURIComponent(orderProductSearch)}&limit=10`, {
          headers: authHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data.products || []);
          setOrderSearchResults(list);
        }
      } catch (err) {
        console.error("Error buscando productos para el pedido", err);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [orderProductSearch]);

  useEffect(() => {
    if (activeTab === 'products') {
      setProductPage(1);
      fetchProductsList(productSearch, 1, false);
    }
  }, [activeTab]);

  // Also load products on initial mount (when stats tab is default, products might not load until user clicks tab)
  useEffect(() => {
    fetchProductsList('', 1, false, true);
  }, []);

  const handleUpdateOrderStatus = async (orderId: number, status: string) => {
    try {
      const response = await fetch(`/api/admin?action=update-order-status`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, status })
      });
      if (response.ok) {
        setSelectedOrder(null);
        fetchOrders();
        fetchCounters();
        showToast(`Pedido #${orderId} cambiado a «${STATUS_LABELS[status] || status}».`, 'success');
      } else {
        showToast('No se pudo cambiar el estado del pedido.', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de red al cambiar el estado.', 'error');
    }
  };

  const handleBulkUpdate = async (orderIds: number[], status: string) => {
    try {
      const response = await fetch(`/api/admin?action=bulk-update-orders`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds, status })
      });
      if (response.ok) {
        showToast(`Se han actualizado ${orderIds.length} pedidos.`, 'success');
        fetchOrders();
        fetchCounters();
      } else {
        const errText = await response.text();
        showToast(`Fallo: ${errText}`, 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error al actualizar en lote', 'error');
    }
  };

  const handleDeleteOrder = async (orderId: number) => {
    try {
      const response = await fetch(`/api/admin?action=delete-order`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId })
      });
      if (response.ok) {
        showToast('¡Pedido eliminado con éxito!', 'success');
        setSelectedOrder(null);
        fetchOrders();
        fetchCounters();
      } else {
        const errText = await response.text();
        let errMsg = errText;
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.error || errJson.message || errText;
        } catch {}
        showToast(`Fallo: ${errMsg}`, 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de red al borrar pedido', 'error');
    }
  };

  const handleDeleteCart = async (cartId: number) => {
    try {
      const response = await fetch(`/api/admin?action=delete-cart`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ cartId })
      });
      if (response.ok) {
        showToast('¡Carrito archivado en abandonados con éxito!', 'success');
        fetchCounters();
      } else {
        const errText = await response.text();
        let errMsg = errText;
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.error || errJson.message || errText;
        } catch {}
        showToast(`Fallo: ${errMsg}`, 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de red al archivar carrito', 'error');
    }
  };

  const handleSendAbandonedEmail = async (cart: Cart) => {
    if (!cart.userEmail || cart.userEmail === 'Invitado') {
      showToast('No se puede enviar email: Cliente invitado sin correo registrado.', 'error');
      return;
    }
    setSendingEmailId(cart.id);
    try {
      const res = await fetch(`/api/admin?action=send-abandoned-email`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cartId: cart.id,
          email: cart.userEmail,
          firstName: cart.userFirstName,
          items: cart.items
        })
      });
      if (res.ok) {
        showToast(`¡Email de recuperación enviado con éxito a ${cart.userFirstName || 'cliente'}!`, 'success');
      } else {
        const errData = await res.json();
        showToast(errData.error || 'Error al enviar el correo.', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de conexión al enviar el correo.', 'error');
    } finally {
      setSendingEmailId(null);
    }
  };

  const handlePermanentlyDeleteCart = async (cartId: number) => {
    try {
      const res = await fetch(`/api/admin?action=permanently-delete-cart`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ cartId })
      });
      if (res.ok) {
        showToast('¡Carrito eliminado de forma permanente con éxito!', 'success');
        fetchCounters();
      } else {
        showToast('Error al eliminar permanentemente.', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de red al eliminar el carrito.', 'error');
    }
  };

  const handleDeleteProduct = async (productId: number) => {
    try {
      const response = await fetch(`/api/admin?action=delete-product`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId })
      });
      if (response.ok) {
        showToast('¡Producto eliminado con éxito!', 'success');
        fetchProductsList();
      } else {
        const errText = await response.text();
        let errMsg = errText;
        try {
          const errJson = JSON.parse(errText);
          errMsg = errJson.error || errJson.message || errText;
        } catch {}
        showToast(`Fallo: ${errMsg}`, 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error de red al borrar producto', 'error');
    }
  };

  const handleProductSubmit = async (formData: any) => {
    const isEdit = showProductForm === 'edit';
    const action = isEdit ? 'update-product' : 'create-product';
    try {
      const response = await fetch(`/api/admin?action=${action}`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      if (response.ok) {
        setShowProductForm(null);
        setEditingProduct(null);
        fetchProductsList();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Ventana compacta del programa de escritorio (?compacto=1): solo el chat,
  // sin menú ni cabecera; con el ancho de móvil enseña la lista o la conversación.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('compacto') === '1') {
    return (
      <div className="h-screen bg-tech-carbon text-tech-text font-sans p-2 flex flex-col">
        {isAdvisor && <AgentLegalGate adminToken={adminToken} onLogout={onLogout} />}
        <ChatTab adminToken={adminToken} initialConversationId={pendingChatId} onSummaryChange={setChatPending} isAdvisor={isAdvisor} compact />
      </div>
    );
  }

  return (
    <AdminLayout 
      session={session} 
      onLogout={onLogout} 
      activeTab={activeTab} 
      setActiveTab={setActiveTab}
      pendingOrdersCount={counters.pendingOrders}
      activeCartsCount={counters.activeCarts}
      pendingReviewsCount={counters.pendingReviews}
      unreadMailCount={counters.unreadMail}
      unreadNotificationsCount={unreadNotifications}
      chatPendingCount={chatPending}
      onlineUsersCount={onlineUsersCount}
      isAdvisor={isAdvisor}
    >
      {isAdvisor && <AgentLegalGate adminToken={adminToken} onLogout={onLogout} />}
      <div className={`min-w-0 max-w-full ${activeTab === 'chat' ? 'p-4 sm:p-6' : 'p-4 sm:p-6 md:p-10'}`}>
        <ErrorBoundary fallbackTitle="Error al cargar el panel">

        {/* Tab Header */}
        <header className={`flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-tech-border gap-4 ${activeTab === 'chat' ? 'mb-4 pb-4' : 'mb-6 md:mb-10 pb-6'}`}>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tighter">
              {activeTab === 'stats' && 'Panel de Control'}
              {activeTab === 'analytics' && 'Estadísticas Web y Tráfico en Vivo'}
              {activeTab === 'orders' && 'Historial de Pedidos'}
              {activeTab === 'products' && 'Catálogo de Productos'}
              {activeTab === 'users' && 'Usuarios Registrados'}
              {activeTab === 'coupons' && 'Cupones de Descuento'}
              {activeTab === 'reviews' && 'Reseñas de productos'}
              {activeTab === 'mail' && 'Correos de clientes'}
              {activeTab === 'shipping' && 'Zonas y Tarifas de Envío'}
              {activeTab === 'sync' && 'Consola de Sincronización (Bihr)'}
              {activeTab === 'margins' && 'Precios y Márgenes'}
              {activeTab === 'notifications' && 'Avisos del panel'}
              {activeTab === 'settings' && 'Ajustes'}
              {activeTab === 'chat' && 'Chat con clientes'}
              {activeTab === 'accounting' && 'Contabilidad y Facturación'}
              {activeTab === 'account-security' && 'Seguridad de tu cuenta'}
              {activeTab === 'tasks' && 'Tareas pendientes'}
              {activeTab === 'bihr-orders' && 'Pedidos Bihr'}
            </h1>
            <p className="text-tech-muted text-xs mt-1 font-medium">
              {activeTab === 'stats' && 'Informe completo de la tienda: ventas, visitas, carritos y atención, por periodos, con informe de IA y PDF.'}
              {activeTab === 'analytics' && 'Telemetría de visitantes en tiempo real, páginas activas y analítica SEO.'}
              {activeTab === 'orders' && 'Gestiona los estados de los pagos y envíos en PostgreSQL.'}
              {activeTab === 'products' && 'Añade, edita o elimina recambios y su compatibilidad.'}
              {activeTab === 'users' && 'Lista de clientes activos y su rango de fidelización.'}
              {activeTab === 'coupons' && 'Crea, edita o elimina cupones de marketing y campañas.'}
              {activeTab === 'reviews' && 'Lo que opinan los clientes de cada producto: aprueba, rechaza o elimina.'}
              {activeTab === 'mail' && 'Lo que escriben a info@ y lo que se les ha contestado.'}
              {activeTab === 'shipping' && 'Configura los métodos de envío, zonas geográficas y umbrales de envío gratis.'}
              {activeTab === 'sync' && 'Monitorea e inicia la sincronización de catálogos e imágenes del distribuidor.'}
              {activeTab === 'margins' && 'Configura márgenes por marca, categoría o globales y ejecuta el recálculo masivo de precios.'}
              {activeTab === 'notifications' && 'Historial de los avisos del panel.'}
              {activeTab === 'settings' && 'Avisos del panel, informes por correo y estado del servidor.'}
              {activeTab === 'chat' && (isAdvisor ? 'Clientes que el asistente IA te ha pasado. Responde aquí.' : 'Clientes que el asistente IA te ha pasado. Responde aquí y ajusta tu horario de atención.')}
              {activeTab === 'accounting' && 'Analíticas financieras, libro de ventas, IVA repercutido y descarga de facturas PDF.'}
              {activeTab === 'account-security' && 'Verificación en dos pasos: Face ID / huella, Google Authenticator, códigos de recuperación y programas de escritorio recordados.'}
              {activeTab === 'bihr-orders' && 'Lo que hay pedido a Bihr y cómo va, sincronizado con su API.'}
              {activeTab === 'tasks' && 'Lo que hay que hacer: un tablero por estado y un calendario por la fecha de cada tarea.'}
            </p>
          </div>
          {/* Conectado, avisos y ajustes del chat (los coloca ChatTab). */}
          {(isAdvisor || activeTab === 'chat') && (
            <div className="flex flex-wrap items-center gap-2">
              {isAdvisor && <AgentNotifications adminToken={adminToken} onOpenLink={openAdminLink} />}
              {/* «contents»: los botones del chat comparten fila con la campana (en el móvil no quedan sola). */}
              {activeTab === 'chat' && <div id="chat-header-actions" className="contents" />}
            </div>
          )}
          {activeTab === 'products' && (
            <button
              onClick={() => {
                setEditingProduct(null);
                setShowProductForm('create');
              }}
              className="bg-tech-yellow hover:bg-orange-600 text-tech-text px-5 py-3 rounded-xl text-xs font-black uppercase italic tracking-wider transition-all flex items-center gap-2 shadow-lg shadow-orange-950/20"
            >
              <Icons.Plus size={14} /> Añadir Producto
            </button>
          )}
          {activeTab === 'orders' && (
            <button
              onClick={() => setShowOrderCreationModal(true)}
              className="bg-tech-yellow hover:bg-orange-600 text-tech-text px-5 py-3 rounded-xl text-xs font-black uppercase italic tracking-wider transition-all flex items-center gap-2 shadow-lg shadow-orange-950/20"
            >
              <Icons.Plus size={14} /> Crear Pedido Manual
            </button>
          )}
        </header>

        {/* STATS VIEW */}
        {activeTab === 'stats' && (
          <DashboardTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} setSelectedOrder={setSelectedOrder} />
        )}
        {/* TASKS TAB */}
        {activeTab === 'tasks' && (
          <TasksTab adminToken={adminToken} />
        )}
        {/* PEDIDOS BIHR */}
        {activeTab === 'bihr-orders' && (
          <BihrOrdersTab adminToken={adminToken} />
        )}
        {/* ANALYTICS TAB */}
        {activeTab === 'analytics' && (
          <AnalyticsTab adminToken={adminToken} onOnlineCountChange={setOnlineUsersCount} />
        )}
        {/* ORDERS TAB */}
        {activeTab === 'orders' && (
          <OrdersTab
            orders={orders}
            adminToken={adminToken}
            orderSearch={orderSearch}
            orderFilter={orderFilter}
            orderDeletingId={orderDeletingId}
            setOrderSearch={setOrderSearch}
            setOrderFilter={setOrderFilter}
            setOrderDeletingId={setOrderDeletingId}
            setSelectedOrder={setSelectedOrder}
            onOpenOrderById={abrirPedidoPorId}
            handleDeleteOrder={handleDeleteOrder}
            handleBulkUpdate={handleBulkUpdate}
          />
        )}

        {/* PRODUCTS TAB */}
        {activeTab === 'products' && (
          <ProductsTab
            products={products}
            productsLoading={productsLoading}
            hasMoreProducts={hasMoreProducts}
            productSearch={productSearch}
            productPage={productPage}
            productTotal={productTotal}
            productSort={productSort}
            productOrder={productOrder}
            setProductSearch={setProductSearch}
            setProductPage={setProductPage}
            setProductSort={setProductSort}
            setProductOrder={setProductOrder}
            setEditingProduct={setEditingProduct}
            setShowProductForm={setShowProductForm}
            setShowProductDetail={setShowProductDetail}
            setSelectedDetailProductId={setSelectedDetailProductId}
            fetchProductsList={fetchProductsList}
            handleDeleteProduct={handleDeleteProduct}
            userId={adminWpId || ''}
            adminEmail={adminEmail || ''}
            adminToken={adminToken}
            imagesVersion={productImagesVersion}
          />
        )}



        {/* USERS TAB */}
        {activeTab === 'users' && (
          <UsersTab
            users={users}
            adminWpId={adminWpId}
            adminEmail={adminEmail}
            adminToken={adminToken}
            onUserSaved={() => fetchUsers()}
            onSelectOrder={(order) => setSelectedOrder(order)}
            onDeleteOrder={(id) => setOrderDeletingId(id)}
            onCreateOrderForUser={(user) => {
              setInitialUserForOrder(user);
              setShowOrderCreationModal(true);
            }}
          />
        )}

        {/* CARTS TAB */}
        {activeTab === 'carts' && (
          <CartsTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} />
        )}

        {activeTab === 'coupons' && (
          <div className="bg-card border border-card-border p-6 rounded shadow-xl min-h-[400px]">
            <CouponsTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} />
          </div>
        )}

        {activeTab === 'mail' && (
          <CustomerMailTab adminToken={adminToken} onRead={fetchCounters} />
        )}

        {activeTab === 'reviews' && (
          <ProductReviewsPanel adminToken={adminToken} onChanged={fetchCounters} />
        )}

        {activeTab === 'shipping' && (
          <div className="bg-card border border-card-border p-6 rounded shadow-xl min-h-[400px]">
            <ShippingTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} />
          </div>
        )}

        {activeTab === 'sync' && (
          <SyncTab />
        )}

        {activeTab === 'margins' && (
          <MarginsTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} />
        )}

        {activeTab === 'chat' && (
          <ChatTab adminToken={adminToken} initialConversationId={pendingChatId} onSummaryChange={setChatPending} isAdvisor={isAdvisor} />
        )}

        {activeTab === 'notifications' && (
          <div className="py-4">
            <NotificationHistory token={adminToken} onOpenLink={openAdminLink} onUnreadChange={setUnreadNotifications} onOpenSettings={() => setActiveTab('settings')} />
          </div>
        )}

        {activeTab === 'settings' && !isAdvisor && (
          <div className="py-4">
            <SettingsTab adminToken={adminToken} onNotificationsChange={() => getUnreadCount(adminToken).then(setUnreadNotifications)} />
          </div>
        )}

        {activeTab === 'accounting' && (
          <AccountingTab adminWpId={adminWpId} adminEmail={adminEmail} adminToken={adminToken} />
        )}

        {activeTab === 'account-security' && <AccountSecurity adminToken={adminToken} />}

        </ErrorBoundary>
      </div>

      {/* ORDER DETAILS MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-tech-carbon/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-tech-card border border-tech-border rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-8 shadow-2xl">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h3 className="text-xl font-black italic uppercase tracking-wider text-tech-text">Gestionar Pedido #{selectedOrder.id}</h3>
                <p className="text-[10px] text-tech-muted font-mono mt-1">ID Transacción Pasarela: {selectedOrder.paymentId || 'No asignado'}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowModalDeleteConfirm(true)}
                  className="bg-red-950/20 hover:bg-red-950/40 text-red-500 hover:text-red-400 border border-red-950/30 p-2 rounded-xl transition-all flex items-center justify-center"
                  title="Eliminar Pedido Permanentemente"
                >
                  <Icons.Trash2 className="w-4 h-4" />
                </button>
                <button onClick={() => { setSelectedOrder(null); setShowModalDeleteConfirm(false); }} className="text-tech-muted hover:text-tech-text">
                  <Icons.X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {showModalDeleteConfirm && (
              <div className="bg-red-950/30 border border-red-900/40 rounded-xl p-4 mb-6 flex flex-col md:flex-row items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3">
                  <Icons.AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
                  <div className="text-left">
                    <h5 className="text-xs font-black text-red-400 uppercase tracking-wider">¿Eliminar pedido permanentemente?</h5>
                    <p className="text-[10px] text-[#cbd5e1] mt-0.5 font-medium">Esta acción no se puede deshacer y borrará el pedido en PostgreSQL.</p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    onClick={async () => {
                      await handleDeleteOrder(selectedOrder.id);
                      setShowModalDeleteConfirm(false);
                    }}
                    className="bg-red-600 hover:bg-red-500 text-tech-text px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all"
                  >
                    Sí, Eliminar
                  </button>
                  <button
                    onClick={() => setShowModalDeleteConfirm(false)}
                    className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <OrderInsightPanel order={selectedOrder} insight={orderInsight} loading={insightLoading} error={insightError} onReload={reloadInsight} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 text-xs leading-relaxed">
              <div className="bg-[#1a1b1e]/50 p-4 border border-tech-border rounded-xl">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-3">Datos del Cliente</h4>
                <p className="font-bold text-zinc-300">{selectedOrder.shippingData?.firstName} {selectedOrder.shippingData?.lastName}</p>
                <p className="text-[#cbd5e1]">{selectedOrder.shippingData?.email}</p>
                <p className="text-[#cbd5e1] mt-1">Teléfono: {selectedOrder.shippingData?.phone || 'No aportado'}</p>
              </div>

              <div className="bg-[#1a1b1e]/50 p-4 border border-tech-border rounded-xl">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-3">Dirección de Entrega</h4>
                {(() => {
                  const dir = direccionEntrega(selectedOrder.shippingData);
                  if (!dir.calle && !dir.ciudad) {
                    return <p className="text-zinc-500 font-medium italic">Sin datos de envío.</p>;
                  }
                  return (
                    <>
                      <p className="text-zinc-300 font-medium">{dir.calle || <span className="text-red-400 font-bold">FALTA LA CALLE</span>}</p>
                      <p className="text-[#cbd5e1]">{dir.linea2 || '—'}</p>
                      {dir.nif && <p className="text-[#cbd5e1] mt-1">NIF/CIF: {dir.nif}</p>}
                      <p className="text-tech-muted text-[10px] uppercase font-bold mt-1">España (Península / Baleares)</p>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Order Items */}
            <div className="border border-tech-border rounded-xl overflow-hidden mb-8">
              <div className="bg-[#1a1b1e]/30 p-3 border-b border-tech-border flex justify-between items-center text-[10px] uppercase font-black tracking-widest text-tech-muted">
                <span>Productos Comprados</span>
                {!isEditingOrderItems ? (
                  <button
                    onClick={() => {
                      setEditingOrderItems(
                        selectedOrder.items.map(it => ({
                          id: it.id,
                          product_id: it.product_id,
                          product_name: it.product_name || 'Producto N/D',
                          quantity: it.quantity,
                          price: it.price
                        }))
                      );
                      setIsEditingOrderItems(true);
                    }}
                    className="text-tech-yellow hover:text-orange-400 font-bold uppercase tracking-wider flex items-center gap-1 transition-all"
                  >
                    <Icons.Edit3 className="w-3.5 h-3.5" /> Modificar Productos
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setIsEditingOrderItems(false);
                        setEditingOrderItems(
                          selectedOrder.items.map(it => ({
                            id: it.id,
                            product_id: it.product_id,
                            product_name: it.product_name || 'Producto N/D',
                            quantity: it.quantity,
                            price: it.price
                          }))
                        );
                        setOrderProductSearch('');
                        setOrderSearchResults([]);
                      }}
                      className="text-zinc-400 hover:text-zinc-200 font-bold uppercase tracking-wider text-[9px] px-2 py-1 rounded bg-[#1a1b1e] border border-tech-border"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={async () => {
                        if (editingOrderItems.length === 0) {
                          showToast('El pedido debe tener al menos un producto.', 'error');
                          return;
                        }
                        setIsSavingOrderItems(true);
                        try {
                          const res = await fetch(`/api/admin?action=update-order-items`, {
                            method: 'POST',
                            headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              orderId: selectedOrder.id,
                              items: editingOrderItems
                            })
                          });
                          const data = await res.json();
                          if (res.ok && data.success) {
                            showToast('Productos del pedido actualizados con éxito.', 'success');
                            setSelectedOrder({
                              ...selectedOrder,
                              subtotal: data.subtotal,
                              total: data.total,
                              items: data.items
                            });
                            setIsEditingOrderItems(false);
                            fetchOrders();
                            // Si el pedido ya estaba pagado, el cliente no se entera del cambio: se prepara
                            // un aviso para que el administrador lo revise y lo envíe (no se envía solo).
                            if (selectedOrder.paidAt) {
                              const anterior = Number(selectedOrder.total) || 0;
                              const nuevo = Number(data.total) || 0;
                              const importe = anterior === nuevo
                                ? `El importe total sigue siendo el mismo que pagaste (${formatPrice(nuevo)}).`
                                : `El importe total pasa a ser ${formatPrice(nuevo)} (antes ${formatPrice(anterior)}).`;
                              setAvisoCambio(`Te escribimos por un cambio en los productos de tu pedido. ${importe}`);
                            }
                          } else {
                            showToast(data.error || 'Error al actualizar los productos del pedido', 'error');
                          }
                        } catch (e) {
                          console.error(e);
                          showToast('Error de conexión al actualizar productos', 'error');
                        } finally {
                          setIsSavingOrderItems(false);
                        }
                      }}
                      disabled={isSavingOrderItems}
                      className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-50 text-tech-text px-2.5 py-1 rounded text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1"
                    >
                      {isSavingOrderItems ? <Icons.Loader2 className="w-3 h-3 animate-spin" /> : <Icons.Check className="w-3 h-3" />}
                      Guardar Cambios
                    </button>
                  </div>
                )}
              </div>

              {/* Buscador predictivo cuando se está en modo edición */}
              {isEditingOrderItems && (
                <div className="p-3 bg-[#1a1b1e]/60 border-b border-tech-border relative">
                  <div className="relative">
                    <Icons.Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-tech-muted" />
                    <input
                      type="text"
                      value={orderProductSearch}
                      onChange={(e) => setOrderProductSearch(e.target.value)}
                      placeholder="Añadir producto: Buscar por SKU o nombre..."
                      className="w-full bg-tech-card border border-tech-border rounded-lg pl-9 pr-3 py-1.5 text-xs text-tech-text focus:outline-none focus:border-tech-yellow"
                    />
                  </div>
                  {orderSearchResults.length > 0 && (
                    <div className="absolute top-full left-3 right-3 mt-1 bg-[#1a1b1e] border border-tech-border rounded-xl shadow-2xl z-20 max-h-48 overflow-y-auto divide-y divide-zinc-800">
                      {orderSearchResults.map(p => (
                        <div
                          key={p.id}
                          onClick={() => {
                            const existsIndex = editingOrderItems.findIndex(i => i.product_id === p.id);
                            if (existsIndex >= 0) {
                              const updated = [...editingOrderItems];
                              updated[existsIndex].quantity += 1;
                              setEditingOrderItems(updated);
                            } else {
                              setEditingOrderItems([
                                ...editingOrderItems,
                                {
                                  product_id: p.id,
                                  product_name: p.name,
                                  quantity: 1,
                                  price: p.price || 0
                                }
                              ]);
                            }
                            setOrderProductSearch('');
                            setOrderSearchResults([]);
                          }}
                          className="p-2.5 hover:bg-tech-border cursor-pointer flex justify-between items-center text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-zinc-300">{p.name}</span>
                            <span className="text-[10px] font-mono text-zinc-500">({p.sku})</span>
                          </div>
                          <span className="font-black text-tech-yellow">{formatPrice(p.price || 0)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Lista de productos */}
              <div className="divide-y divide-zinc-900/60 bg-tech-card">
                {!isEditingOrderItems ? (
                  selectedOrder.items.map((item: OrderItem) => (
                    <div key={item.id} className="p-4 flex justify-between items-center text-xs">
                      <div className="flex items-center gap-3">
                        <span className="bg-[#1a1b1e] border border-tech-border text-[#cbd5e1] w-6 h-6 flex items-center justify-center rounded text-[10px] font-bold">
                          {item.quantity}x
                        </span>
                        <span className="text-zinc-300 font-medium">{item.product_name || 'Producto N/D'}</span>
                      </div>
                      <span className="font-black text-tech-text italic">{formatPrice(item.price)}</span>
                    </div>
                  ))
                ) : (
                  editingOrderItems.length === 0 ? (
                    <div className="p-4 text-center text-xs text-zinc-500 italic">No hay productos en el pedido. Usa el buscador superior para añadir alguno.</div>
                  ) : (
                    editingOrderItems.map((item, idx) => (
                      <div key={idx} className="p-3 flex justify-between items-center text-xs gap-3">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <span className="text-zinc-300 font-medium truncate">{item.product_name}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {/* Control de cantidad */}
                          <div className="flex items-center border border-tech-border rounded-lg bg-[#1a1b1e] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => {
                                const newQty = Math.max(1, item.quantity - 1);
                                const updated = [...editingOrderItems];
                                updated[idx].quantity = newQty;
                                setEditingOrderItems(updated);
                              }}
                              className="px-2 py-1 text-zinc-400 hover:text-white font-bold hover:bg-tech-border"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value) || 1);
                                const updated = [...editingOrderItems];
                                updated[idx].quantity = val;
                                setEditingOrderItems(updated);
                              }}
                              className="w-10 text-center bg-transparent text-xs font-bold text-tech-text outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...editingOrderItems];
                                updated[idx].quantity += 1;
                                setEditingOrderItems(updated);
                              }}
                              className="px-2 py-1 text-zinc-400 hover:text-white font-bold hover:bg-tech-border"
                            >
                              +
                            </button>
                          </div>
                          {/* Precio unitario */}
                          <span className="font-black text-tech-text italic w-20 text-right">
                            {formatPrice(item.price * item.quantity)}
                          </span>
                          {/* Eliminar ítem */}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrderItems(editingOrderItems.filter((_, i) => i !== idx));
                            }}
                            className="text-red-500 hover:text-red-400 p-1 transition-all"
                            title="Eliminar producto del pedido"
                          >
                            <Icons.Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )
                )}
              </div>
              <div className="bg-[#1a1b1e]/40 p-4 border-t border-tech-border flex justify-between items-center text-sm">
                <span className="font-bold text-[#cbd5e1]">Total Facturado</span>
                <span className="text-xl font-black italic text-tech-yellow">
                  {!isEditingOrderItems 
                    ? formatPrice(selectedOrder.total) 
                    : formatPrice(editingOrderItems.reduce((sum, item) => sum + (item.price * item.quantity), 0))
                  }
                </span>
              </div>
            </div>

            {/* FACTURA PDF */}
            <div className="bg-[#1a1b1e]/50 p-5 border border-tech-border rounded-xl mb-4">
              <div className="flex justify-between items-center mb-3">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Factura PDF</h4>
                {selectedOrder.invoiceNumber && (
                  <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-950/30 text-emerald-400 border border-emerald-900/30">
                    {selectedOrder.invoiceNumber}
                  </span>
                )}
              </div>
              <div className="flex gap-3 flex-wrap">
                {!selectedOrder.invoiceNumber ? (
                  <button
                    onClick={async () => {
                      try {
                        const res = await fetch(`/api/admin?action=generate-invoice`, {
                          method: 'POST',
                          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orderId: selectedOrder.id }),
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Error generando factura');
                        setSelectedOrder({ ...selectedOrder, invoiceNumber: data.invoice.invoice_number });
                        showToast(`Factura generada: ${data.invoice.invoice_number}`);
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="bg-tech-yellow hover:bg-orange-600 text-tech-text px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.FilePlus className="w-3.5 h-3.5" />
                    <span>Generar Factura</span>
                  </button>
                ) : (
                  <button
                    onClick={() => window.open(`/api/admin?action=download-invoice&orderId=${selectedOrder.id}`, '_blank')}
                    className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF</span>
                  </button>
                )}
              </div>
            </div>

            {/* DROPSHIPPING (BIHR) INTEGRATION */}
            <div className="bg-[#1a1b1e]/50 p-5 border border-tech-border rounded-xl mb-8">
              <div className="flex justify-between items-center mb-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted">Integración Dropshipping (Bihr)</h4>
                <div className="flex gap-2">
                  {selectedOrder.dropshippingStatus === 'not_sent' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-tech-border text-[#cbd5e1] border border-zinc-700">No Enviado</span>
                  )}
                  {selectedOrder.dropshippingStatus === 'pending_bihr' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-955/40 text-amber-400 border border-amber-800/40 animate-pulse">Pendiente Distribuidor</span>
                  )}
                  {selectedOrder.dropshippingStatus === 'shipped' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-955/40 text-emerald-400 border border-emerald-800/40">Enviado</span>
                  )}
                  {selectedOrder.dropshippingStatus === 'ordered' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-sky-950/40 text-sky-300 border border-sky-800/40">Pedido en Bihr</span>
                  )}
                  {selectedOrder.dropshippingStatus === 'cancelled' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-red-955/40 text-red-400 border border-red-800/40">Cancelado</span>
                  )}
                  {selectedOrder.dropshippingStatus === 'error' && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-red-955/40 text-red-300 border border-red-800/40">Error en Bihr</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">
                    {selectedOrder.bihrRequestId ? 'Petición Bihr (v3)' : 'Ticket ID de Bihr'}
                  </p>
                  <p className="font-mono text-tech-text text-sm font-bold">
                    {selectedOrder.bihrRequestId || selectedOrder.bihrTicketId || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Código de Seguimiento (Tracking)</p>
                  {selectedOrder.trackingNumber ? (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-tech-yellow text-sm font-bold">{selectedOrder.trackingNumber}</span>
                      {selectedOrder.trackingUrl && (
                        <a
                          href={selectedOrder.trackingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-400 hover:text-blue-300 font-bold hover:underline"
                        >
                          [Ver envío]
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-tech-muted font-medium">No disponible</p>
                  )}
                  {/* Correo al cliente con su número: solo sale al pulsar aquí, y pide confirmación. */}
                  {selectedOrder.trackingNumber && !['cancelled', 'refunded'].includes(selectedOrder.status) && (() => {
                    const sentAt = selectedOrder.trackingEmailNumber === selectedOrder.trackingNumber && selectedOrder.trackingEmailSentAt
                      ? new Date(selectedOrder.trackingEmailSentAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
                      : null;
                    const email = selectedOrder.shippingData?.email;
                    return (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={sendingTracking}
                          onClick={async () => {
                            const question = sentAt
                              ? `Ya se le envió el ${sentAt}. ¿Volver a enviar el seguimiento ${selectedOrder.trackingNumber} a ${email || 'el cliente'}?`
                              : `Se enviará a ${email || 'el cliente'} un correo con el seguimiento ${selectedOrder.trackingNumber}. ¿Enviar?`;
                            if (!window.confirm(question)) return;
                            setSendingTracking(true);
                            try {
                              const res = await fetch('/api/admin?action=send-tracking', {
                                method: 'POST',
                                headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                                body: JSON.stringify({ orderId: selectedOrder.id, reenviar: Boolean(sentAt) })
                              });
                              const data = await res.json();
                              if (!res.ok) throw new Error(data.error || 'No se pudo enviar el correo');
                              showToast(`Seguimiento enviado a ${data.email}`);
                              setSelectedOrder({
                                ...selectedOrder,
                                trackingEmailSentAt: data.enviadoEl,
                                trackingEmailNumber: data.seguimiento
                              });
                              fetchOrders();
                            } catch (err) {
                              showToast((err as Error).message, 'error');
                            } finally {
                              setSendingTracking(false);
                            }
                          }}
                          className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-50 text-tech-text px-3 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider cursor-pointer"
                        >
                          {sendingTracking ? 'Enviando…' : sentAt ? 'Reenviar al cliente' : 'Enviar al cliente'}
                        </button>
                        {sentAt && <span className="text-[10px] font-bold text-emerald-400">Enviado el {sentAt}</span>}
                      </div>
                    );
                  })()}
                  {/* Pedir opinión: a mano desde aquí, o solo al entregar DHL si está activado. */}
                  {['shipped', 'completed', 'delivered'].includes(selectedOrder.status) && (() => {
                    const fecha = (d?: string | null) => d ? new Date(d).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : null;
                    const delivered = fecha(selectedOrder.deliveredAt);
                    const asked = fecha(selectedOrder.reviewEmailSentAt);
                    const email = selectedOrder.shippingData?.email;
                    return (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={askingReview}
                          onClick={async () => {
                            const question = asked
                              ? `Ya se le pidió la opinión el ${asked}. ¿Volver a enviar el correo a ${email || 'el cliente'}?`
                              : `Se enviará a ${email || 'el cliente'} un correo preguntando qué tal la compra. ¿Enviar?`;
                            if (!window.confirm(question)) return;
                            setAskingReview(true);
                            try {
                              const res = await fetch('/api/admin?action=send-review-request', {
                                method: 'POST',
                                headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                                body: JSON.stringify({ orderId: selectedOrder.id, reenviar: Boolean(asked) })
                              });
                              const data = await res.json();
                              if (!res.ok) throw new Error(data.error || 'No se pudo enviar el correo');
                              showToast(`Opinión pedida a ${data.email}`);
                              setSelectedOrder({ ...selectedOrder, reviewEmailSentAt: data.enviadoEl });
                              fetchOrders();
                            } catch (err) {
                              showToast((err as Error).message, 'error');
                            } finally {
                              setAskingReview(false);
                            }
                          }}
                          className="border border-tech-yellow hover:bg-tech-yellow hover:text-tech-text disabled:opacity-50 text-tech-yellow px-3 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider cursor-pointer"
                        >
                          {askingReview ? 'Enviando…' : asked ? 'Volver a pedir opinión' : 'Pedir opinión'}
                        </button>
                        {delivered && <span className="text-[10px] font-bold text-emerald-400">Entregado el {delivered}</span>}
                        {asked && <span className="text-[10px] font-bold text-emerald-400">Opinión pedida el {asked}</span>}
                      </div>
                    );
                  })()}
                  {/* La API de Bihr no siempre publica la salida: el número se puede pegar de mybihr.com. */}
                  <form
                    key={selectedOrder.id}
                    className="mt-2 flex flex-wrap gap-2"
                    onSubmit={async (ev) => {
                      ev.preventDefault();
                      const formulario = ev.currentTarget;
                      const tracking = String(new FormData(formulario).get('tracking') || '').trim();
                      if (!tracking) return;
                      try {
                        const res = await fetch('/api/admin?action=set-tracking', {
                          method: 'POST',
                          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orderId: selectedOrder.id, tracking })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'No se pudo guardar el seguimiento');
                        showToast('Seguimiento guardado: el pedido queda como enviado. Para avisar al cliente, pulsa «Enviar al cliente».');
                        setSelectedOrder({
                          ...selectedOrder,
                          status: data.status,
                          dropshippingStatus: data.dropshippingStatus,
                          trackingNumber: data.trackingNumber,
                          trackingUrl: data.trackingUrl
                        });
                        formulario.reset();
                        fetchOrders();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                  >
                    <input
                      name="tracking"
                      aria-label="Número o enlace de seguimiento"
                      placeholder="Pega el número JJD… o el enlace"
                      className="flex-1 min-w-[12rem] bg-[#111214] border border-tech-border rounded-lg px-3 py-2 text-xs font-mono text-tech-text"
                    />
                    <button type="submit" className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-3 py-2 rounded-lg text-[10px] font-black uppercase italic tracking-wider cursor-pointer">
                      Guardar
                    </button>
                  </form>
                </div>
              </div>

              {/* Estado del carrito en Bihr (API v3): lo que nos cobra y si admite entrega directa. */}
              {(selectedOrder.bihrRequestId || selectedOrder.bihrOrderId) && (
                <div className="mt-4 border-t border-tech-border/60 pt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Carrito Bihr</p>
                    <p className="font-mono text-tech-text">{selectedOrder.bihrCartId || '—'}</p>
                    {selectedOrder.bihrCartStatus && (
                      <p className="text-[10px] text-zinc-500 uppercase">{selectedOrder.bihrCartStatus}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Envío Bihr</p>
                    <p className="font-mono text-tech-text">
                      {typeof selectedOrder.bihrDeliveryCost === 'number'
                        ? `${(selectedOrder.bihrDeliveryCost / 100).toFixed(2).replace('.', ',')} €`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Total Bihr</p>
                    <p className="font-mono text-tech-text">
                      {typeof selectedOrder.bihrTotal === 'number'
                        ? `${(selectedOrder.bihrTotal / 100).toFixed(2).replace('.', ',')} €`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Entrega directa</p>
                    {selectedOrder.bihrDropshippingOk === true ? (
                      <p className="font-bold text-emerald-400">Sí · Bihr envía al cliente</p>
                    ) : selectedOrder.bihrDropshippingOk === false ? (
                      <p className="font-bold text-amber-400">No · hay que enviarlo nosotros</p>
                    ) : (
                      <p className="text-zinc-500">—</p>
                    )}
                  </div>
                  {selectedOrder.bihrRequestId && !selectedOrder.bihrOrderId && selectedOrder.bihrDeliveryModeOk !== true && (
                    <div className="col-span-2 md:col-span-4 bg-amber-950/30 border border-amber-900/40 rounded-xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-widest text-amber-400 mb-1">No se puede confirmar todavía</p>
                      <p className="text-amber-200">
                        {selectedOrder.bihrCartStatus === 'borrado'
                          ? 'El carrito ya no existe en Bihr: vuelve a enviarlo.'
                          : 'El carrito no tiene modo de entrega: Bihr no ha calculado el envío. Confirmarlo sería comprar sin envío.'}
                      </p>
                    </div>
                  )}
                  {selectedOrder.bihrMessage && (
                    <div className="col-span-2 md:col-span-4 bg-red-950/30 border border-red-900/40 rounded-xl p-3">
                      <p className="text-[10px] font-black uppercase tracking-widest text-red-400 mb-1">Aviso de Bihr</p>
                      <p className="text-red-200 break-words">{selectedOrder.bihrMessage}</p>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3 border-t border-tech-border/60 pt-4">
                {/* El botón sale siempre que no haya carrito en Bihr: hay pedidos
                    que quedaron «pendientes» por un intento antiguo en la v2.1. */}
                {(selectedOrder.dropshippingStatus === 'not_sent' ||
                  !selectedOrder.bihrCartId ||
                  selectedOrder.bihrCartStatus === 'borrado' ||
                  /cancel|error|fail/i.test(selectedOrder.bihrCartStatus || '')) && (
                  <button
                    disabled={enviandoBihr}
                    onClick={async () => {
                      setEnviandoBihr(true);
                      try {
                        // El servidor crea el carrito, espera a Bihr y lee el envío: una sola llamada.
                        const res = await fetch('/api/admin?action=send-dropshipping-order', {
                          method: 'POST',
                          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orderId: selectedOrder.id })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Error desconocido');

                        if (data.listo) {
                          showToast(
                            data.dropshippingAllowed === false
                              ? `${data.resumen}. Ojo: esta referencia NO admite entrega directa al cliente.`
                              : `${data.resumen}. Confirma el pedido para comprarlo.`
                          );
                        } else if (data.enCurso) {
                          showToast('Bihr aún no ha terminado de preparar el carrito. Pulsa «Verificar carrito» en un minuto.', 'error');
                        } else {
                          showToast(`Bihr no ha dejado el carrito listo: ${data.resumen}`, 'error');
                        }
                        setSelectedOrder({
                          ...selectedOrder,
                          dropshippingStatus: data.dropshippingStatus || 'pending_bihr',
                          bihrRequestId: data.requestId,
                          bihrCartId: data.cartId,
                          bihrCartStatus: data.cartStatus || data.status,
                          bihrDropshippingOk: data.dropshippingAllowed,
                          bihrDeliveryCost: data.deliveryCost,
                          bihrTotal: data.total,
                          bihrDeliveryModeOk: Boolean(data.listo),
                          bihrMessage: data.message
                        });
                        fetchOrders();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      } finally {
                        setEnviandoBihr(false);
                      }
                    }}
                    className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-60 disabled:cursor-wait text-tech-text px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.Navigation className={`w-3.5 h-3.5 ${enviandoBihr ? 'animate-pulse' : ''}`} />
                    <span>
                      {enviandoBihr
                        ? 'Preparando carrito en Bihr… (hasta 1 min)'
                        : selectedOrder.bihrRequestId ? 'Reenviar a Bihr (carrito nuevo)' : 'Enviar a Bihr (Dropshipping)'}
                    </span>
                  </button>
                )}

                {/* Verificar el carrito en Bihr: si existe, lo que cuesta el envío y qué le falta. */}
                {(selectedOrder.bihrRequestId || selectedOrder.bihrCartId) && (
                  <button
                    onClick={async () => {
                      try {
                        const res = await fetch(`/api/admin?action=check-bihr-cart&orderId=${selectedOrder.id}`, { headers: authHeaders() });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Error de conexión');
                        showToast(data.resumen || (data.existe ? 'Carrito verificado' : 'El carrito no existe en Bihr'), data.existe ? 'success' : 'error');
                        setSelectedOrder({
                          ...selectedOrder,
                          bihrCartId: data.cartId,
                          bihrCartStatus: data.existe ? (data.status || data.estado) : 'borrado',
                          bihrDeliveryCost: data.deliveryCost,
                          bihrTotal: data.total,
                          bihrMessage: data.mensaje,
                          // Sin esto el botón «Confirmar» no aparecía hasta reabrir el pedido.
                          bihrDeliveryModeOk: Boolean(data.existe && data.modoEntregaOk),
                          ...(data.dropshippingStatus ? { dropshippingStatus: data.dropshippingStatus } : {})
                        });
                        fetchOrders();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.Search className="w-3.5 h-3.5" />
                    <span>Verificar carrito en Bihr</span>
                  </button>
                )}

                {/* Carrito en Bihr: coste de envío y total, y el botón de confirmar (eso ya es la compra). */}
                {selectedOrder.bihrRequestId && !selectedOrder.bihrOrderId && selectedOrder.bihrDeliveryModeOk === true && (
                  <button
                    onClick={async () => {
                      const cancelada = /cancel|fail/i.test(selectedOrder.bihrCartStatus || '');
                      if (!window.confirm(cancelada
                        ? 'OJO: Bihr tiene esta petición como CANCELADA. Puede que el pedido no se cree, o que no cuadre con el carrito. ¿Confirmarlo igualmente? Bihr cobra y envía: esto ya es una compra.'
                        : '¿Confirmar el pedido en Bihr? Bihr cobra y envía: esta acción ya es una compra.')) return;
                      try {
                        const res = await fetch('/api/admin?action=confirm-bihr-order', {
                          method: 'POST',
                          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orderId: selectedOrder.id })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Error desconocido');
                        showToast(`Pedido confirmado en Bihr: ${data.orderId || data.status}`);
                        fetchOrders();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="bg-emerald-900/60 hover:bg-emerald-800 border border-emerald-700 text-emerald-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmar pedido en Bihr (cobra)</span>
                  </button>
                )}

                {(selectedOrder.bihrTicketId || selectedOrder.bihrRequestId) && (
                  <button
                    onClick={async () => {
                      try {
                        const res = await fetch(`/api/admin?action=query-dropshipping-status&orderId=${selectedOrder.id}`, { headers: authHeaders() });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Error de conexión');

                        const envioBihr = typeof data.deliveryCost === 'number'
                          ? ` | Envío Bihr: ${(data.deliveryCost / 100).toFixed(2).replace('.', ',')} €`
                          : '';
                        showToast(`Estado Bihr: ${data.dropshippingStatus.toUpperCase()}${envioBihr}${data.trackingNumber ? ` | Tracking: ${data.trackingNumber}` : ''}`);

                        setSelectedOrder({
                          ...selectedOrder,
                          dropshippingStatus: data.dropshippingStatus,
                          trackingNumber: data.trackingNumber,
                          trackingUrl: data.trackingUrl
                        });
                        fetchOrders();
                      } catch (err) {
                        showToast((err as Error).message, 'error');
                      }
                    }}
                    className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all flex items-center gap-2"
                  >
                    <Icons.RefreshCw className="w-3.5 h-3.5" />
                    <span>Sincronizar Tracking</span>
                  </button>
                )}
              </div>
            </div>

            {/* MARGEN DEL PEDIDO Y DISPONIBILIDAD DE DROPSHIPPING */}
            <div className="bg-[#1a1b1e]/50 p-5 border border-tech-border rounded-xl mb-8">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-4">Margen del pedido y entrega directa</h4>
              {marginLoading ? (
                <p className="text-xs text-zinc-600 font-medium italic">Calculando…</p>
              ) : !orderMargin ? (
                <p className="text-xs text-zinc-600 font-medium italic">Sin datos de margen.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs mb-4">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Ingresos sin IVA</p>
                      <p className="font-mono text-tech-text font-bold">{formatPrice(orderMargin.baseImponible)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Coste productos</p>
                      <p className="font-mono text-tech-text">−{formatPrice(orderMargin.costeProductos)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Comisión Stripe</p>
                      <p className="font-mono text-tech-text">−{formatPrice(orderMargin.comisionStripe)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Envío (Bihr)</p>
                      <p className="font-mono text-tech-text">
                        {orderMargin.costeEnvio != null ? `−${formatPrice(orderMargin.costeEnvio)}` : 'sin dato'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600 mb-1">Margen</p>
                      <p className={`font-mono font-black ${orderMargin.margen >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {formatPrice(orderMargin.margen)}
                        {orderMargin.margenPct != null && <span className="text-[10px] font-normal"> ({orderMargin.margenPct} %)</span>}
                      </p>
                    </div>
                  </div>
                  {orderMargin.costeEnvio == null && (
                    <p className="text-[10px] text-zinc-500 mb-4">
                      El margen no descuenta el coste real del envío: solo aparece cuando Bihr lo calcula en el carrito.
                    </p>
                  )}
                  <div className="space-y-2">
                    {orderMargin.lineas.map((l: any) => (
                      <div key={l.productId} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-background/40 border border-tech-border/60 rounded-lg text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-zinc-300 truncate">{l.nombre}</p>
                          <p className="text-[10px] text-zinc-500 font-mono">
                            ref. {l.partNumber || l.sku || '—'} · {l.cantidad} ud. · coste {formatPrice(l.costeUnitario)}/ud.
                            {l.planta ? ` · ${l.planta}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {l.entregaDirecta === true ? (
                            <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-950/40 text-emerald-400 border border-emerald-800/40">
                              Bihr entrega al cliente
                            </span>
                          ) : l.entregaDirecta === false ? (
                            <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-red-950/40 text-red-300 border border-red-800/40">
                              Sin entrega directa
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-tech-border text-zinc-400">
                              Sin comprobar
                            </span>
                          )}
                          <p className="text-[10px] text-zinc-500 mt-1">stock {l.stock}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* NOTAS DEL PEDIDO */}
            <div className="bg-[#1a1b1e]/50 p-5 border border-tech-border rounded-xl mb-8">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-tech-muted mb-4">Notas del Pedido</h4>
              <div className="space-y-3 mb-4 max-h-48 overflow-y-auto pr-2">
                {orderNotes.length === 0 ? (
                  <p className="text-xs text-zinc-600 font-medium italic">No hay notas en este pedido.</p>
                ) : (
                  orderNotes.map(note => (
                    <div key={note.id} className={`p-3 rounded-xl border text-xs ${note.from_customer ? 'bg-emerald-950/20 border-emerald-900/40' : note.is_customer_note ? 'bg-blue-950/20 border-blue-900/30' : 'bg-tech-card border-tech-border'}`}>
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="font-black text-tech-muted text-[10px] uppercase tracking-wider">{note.created_by}</span>
                        <span className="text-[9px] text-zinc-600 font-mono">{new Date(note.created_at).toLocaleString('es-ES')}</span>
                      </div>
                      <p className="text-zinc-300 whitespace-pre-wrap">{note.note}</p>
                      {note.from_customer ? (
                        <span className="mt-2 inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-900/40 text-emerald-400">Respuesta del cliente (desde su cuenta)</span>
                      ) : note.is_customer_note && (
                        <span className="mt-2 inline-block px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-blue-900/40 text-blue-400">Enviada al cliente (correo y su cuenta)</span>
                      )}
                    </div>
                  ))
                )}
              </div>
              {avisoCambio && (
                <div className="bg-amber-950/20 border border-amber-900/40 rounded-xl p-3 mb-3 flex flex-col gap-2">
                  <span className="text-[11px] font-bold text-amber-300">
                    Has cambiado los productos de un pedido que ya estaba pagado, y el cliente no se ha enterado. ¿Le avisamos?
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => { setNewNote(avisoCambio); setIsCustomerNote(true); setAvisoCambio(null); }}
                      className="bg-amber-900/40 hover:bg-amber-900/60 border border-amber-700/50 text-amber-200 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer"
                    >
                      Preparar el aviso
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvisoCambio(null)}
                      className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-400 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                    >
                      Ahora no
                    </button>
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-3">
                {/* Mensajes predefinidos: al elegirlos se rellena el recuadro con el nombre del cliente. */}
                {noteTemplates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Mensajes:</span>
                    {noteTemplates.map((t) => (
                      <span key={t.id} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => insertarPlantilla(t.body)}
                          title={t.body}
                          className="bg-[#1a1b1e] hover:bg-tech-border border border-tech-border text-zinc-300 px-2.5 py-1.5 rounded-l-lg text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          {t.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => borrarPlantilla(t.id, t.title)}
                          title="Borrar este mensaje predefinido"
                          className="bg-[#1a1b1e] hover:bg-red-950/60 border border-l-0 border-tech-border text-zinc-500 hover:text-red-300 px-1.5 py-1.5 rounded-r-lg text-[10px] transition-colors cursor-pointer"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Escribe una nota interna o un mensaje para el cliente... (puedes usar {{nombre}} y {{pedido}})"
                  className="w-full bg-tech-card border border-tech-border rounded-xl p-3 text-xs text-tech-text placeholder-zinc-600 focus:outline-none focus:border-tech-yellow min-h-[80px]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={guardarPlantilla}
                    disabled={!newNote.trim() || savingTemplate}
                    className="text-[10px] font-bold text-zinc-500 hover:text-tech-yellow disabled:opacity-40 cursor-pointer"
                  >
                    Guardar este texto como mensaje predefinido
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-zinc-300">
                    <input
                      type="checkbox"
                      checked={isCustomerNote}
                      onChange={(e) => setIsCustomerNote(e.target.checked)}
                      className="w-4 h-4 rounded border-tech-border bg-[#1a1b1e] text-tech-yellow focus:ring-tech-yellow"
                    />
                    Enviar al cliente (por correo y en su cuenta, donde puede responder)
                  </label>
                  <button
                    onClick={async () => {
                      if (!newNote.trim()) return;
                      try {
                        const res = await fetch(`/api/admin?action=add-order-note`, {
                          method: 'POST',
                          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
                          body: JSON.stringify({ orderId: selectedOrder.id, note: newNote, isCustomerNote })
                        });
                        const data = await res.json();
                        if (res.ok) {
                          setOrderNotes([data, ...orderNotes]);
                          setNewNote('');
                          setIsCustomerNote(false);
                          showToast('Nota añadida correctamente.');
                        } else {
                          showToast(data.error || 'Error al añadir nota', 'error');
                        }
                      } catch (err) {
                        showToast('Error de red', 'error');
                      }
                    }}
                    disabled={!newNote.trim()}
                    className="bg-tech-yellow hover:bg-orange-600 disabled:opacity-50 text-tech-text px-4 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all"
                  >
                    Añadir Nota
                  </button>
                </div>
              </div>
            </div>

            {/* SOLICITUDES DE REEMBOLSO DEL CLIENTE */}
            <RefundRequestsSection
              requests={selectedOrder.refundRequests || []}
              authHeaders={authHeaders}
              showToast={showToast}
              onResolved={async () => {
                const id = selectedOrder.id;
                const r = await fetch(`/api/admin?action=orders-list`, { headers: authHeaders() });
                if (r.ok) {
                  const d = await r.json();
                  const list: Order[] = Array.isArray(d) ? d : (d.orders || []);
                  setOrders(list);
                  const fresh = list.find((o) => o.id === id);
                  if (fresh) setSelectedOrder(fresh);
                }
              }}
            />

            {/* REEMBOLSOS (STRIPE) */}
            {(selectedOrder.stripe_charge_id || selectedOrder.paymentId) && (
              <div className="bg-[#1a1b1e]/50 p-5 border border-red-900/30 rounded-xl mb-8">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-red-500">Reembolsos (Stripe)</h4>
                  {(selectedOrder.refunded_amount ?? 0) > 0 && (
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-red-955/40 text-red-400 border border-red-800/40">
                      Reembolsado: {formatEuros((selectedOrder.refunded_amount || 0) / 100)}
                    </span>
                  )}
                </div>
                <div className="flex flex-col md:flex-row gap-4 items-end">
                  <div className="w-full">
                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Cantidad a Reembolsar (€)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={(selectedOrder.total - (selectedOrder.refunded_amount || 0)) / 100}
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      placeholder={`Max: ${((selectedOrder.total - (selectedOrder.refunded_amount || 0)) / 100).toFixed(2)}`}
                      className="w-full bg-tech-card border border-tech-border rounded-xl px-4 py-2 text-xs text-tech-text focus:border-red-500 outline-none"
                    />
                  </div>
                  <div className="w-full">
                    <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Motivo (Opcional)</label>
                    <select
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      className="w-full bg-tech-card border border-tech-border rounded-xl px-4 py-2 text-xs text-tech-text focus:border-red-500 outline-none"
                    >
                      <option value="">Selecciona un motivo</option>
                      <option value="requested_by_customer">Solicitado por el cliente</option>
                      <option value="fraudulent">Sospecha de fraude</option>
                      <option value="duplicate">Duplicado</option>
                    </select>
                  </div>
                  <button
                    onClick={async () => {
                      if (!refundAmount || parseFloat(refundAmount) <= 0) return;
                      setShowRefundConfirm(true);
                    }}
                    disabled={!refundAmount || parseFloat(refundAmount) <= 0}
                    className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all whitespace-nowrap h-[38px] flex items-center justify-center shrink-0"
                  >
                    Procesar Reembolso
                  </button>
                </div>
              </div>
            )}


            {/* Update Status Dropdown */}
            <div className="flex items-center gap-4 border-t border-tech-border pt-6">
              <span className="text-[10px] uppercase font-black tracking-widest text-tech-muted">Cambiar Estado</span>
              <div className="flex gap-2">
                {['pending', 'processing', 'completed', 'cancelled'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setPendingStatus({ orderId: selectedOrder.id, status: st, confirm: singleChangeConfirm(selectedOrder, orderInsight, st) })}
                    className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase italic tracking-wider transition-all border ${
                      selectedOrder.status === st
                        ? 'bg-tech-yellow text-tech-text border-tech-yellow'
                        : 'bg-[#1a1b1e] hover:bg-tech-border border-tech-border text-tech-muted'
                    }`}
                  >
                    {st === 'pending' && 'Pendiente'}
                    {st === 'processing' && 'Procesando'}
                    {st === 'completed' && 'Completado'}
                    {st === 'cancelled' && 'Cancelado'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ORDER CREATION MODAL */}
      {showOrderCreationModal && (
        <OrderCreationModal
          adminWpId={adminWpId}
          adminEmail={adminEmail}
          adminToken={adminToken}
          initialUser={initialUserForOrder}
          onClose={() => {
            setShowOrderCreationModal(false);
            setInitialUserForOrder(null);
          }}
          onSuccess={() => {
            setShowOrderCreationModal(false);
            setInitialUserForOrder(null);
            fetchOrders();
            fetchCounters();
          }}
          showToast={showToast}
        />
      )}

      {/* PRODUCT FORM MODAL */}
      {showProductForm && (
        <ProductFormModal
          session={session}
          mode={showProductForm}
          product={editingProduct}
          onClose={() => setShowProductForm(null)}
          onSubmit={handleProductSubmit}
        />
      )}

      {/* PRODUCT DETAIL MODAL */}
      {showProductDetail && selectedDetailProductId && (
        <ProductDetailModal
          session={session}
          productId={selectedDetailProductId}
          onImagesChanged={(id, images) => {
            setProducts(prev => prev.map(p => (p.id === id ? { ...p, images } : p)));
            setProductImagesVersion(v => v + 1);
          }}
          onClose={() => { setShowProductDetail(false); setSelectedDetailProductId(null); }}
        />
      )}

      {/* CONFIRM MODAL para cambiar el estado de un pedido a mano */}
      <ConfirmModal
        open={!!pendingStatus}
        title={pendingStatus?.confirm.title || ''}
        message={pendingStatus?.confirm.message || ''}
        confirmLabel={pendingStatus?.confirm.confirmLabel}
        variant={pendingStatus?.confirm.level === 'danger' ? 'danger' : pendingStatus?.confirm.level === 'warning' ? 'warning' : 'default'}
        onConfirm={() => {
          const p = pendingStatus;
          setPendingStatus(null);
          if (p) handleUpdateOrderStatus(p.orderId, p.status);
        }}
        onCancel={() => setPendingStatus(null)}
      />

      {/* CONFIRM MODAL for refund */}
      <ConfirmModal
        open={showRefundConfirm}
        title="Confirmar reembolso Stripe"
        message={`Vas a reembolsar ${refundAmount}€ directamente a la tarjeta del cliente a través de Stripe. ¿Estás seguro?`}
        confirmLabel="Sí, reembolsar"
        variant="danger"
        onConfirm={async () => {
          setShowRefundConfirm(false);
          if (!refundAmount || parseFloat(refundAmount) <= 0) return;
          try {
          if (!selectedOrder) return;
            const res = await fetch(`/api/admin?action=refund-order`, {
              method: 'POST',
              headers: { ...authHeaders(), 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: selectedOrder.id, amount: parseFloat(refundAmount), reason: refundReason })
            });
            const data = await res.json();
            if (res.ok) {
              showToast('Reembolso procesado correctamente.');
              setSelectedOrder({ ...selectedOrder, refunded_amount: (selectedOrder.refunded_amount || 0) + Math.round(parseFloat(refundAmount) * 100) });
              setRefundAmount('');
              fetchOrders();
            } else {
              showToast(`Error Stripe: ${data.error}`, 'error');
            }
          } catch(e) {
            showToast('Error de red al reembolsar', 'error');
          }
        }}
        onCancel={() => setShowRefundConfirm(false)}
      />
    </AdminLayout>
  );
};

// StatCard, OrderStatusBadge, DropshippingStatusBadge inlined from Badges.tsx — use imports instead
// ProductFormModal extracted to ./modals/ProductFormModal.tsx
// CouponsTab, SeoTab, MarginsTab extracted to ./tabs/
