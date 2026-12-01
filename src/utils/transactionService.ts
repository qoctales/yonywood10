import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { UserPurchaseOrder, UserProjectContribution, OrderStatus, ContributionStatus } from '../types';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

export const TRANSACTIONS_UPDATED_EVENT = 'yonywood:transactions-updated';

const ORDERS_STORAGE_KEY = 'yonywood_user_orders';
const CONTRIBUTIONS_STORAGE_KEY = 'yonywood_user_contributions';

export const INITIAL_MOCK_ORDERS: UserPurchaseOrder[] = [
  {
    id: 'cmd-2026-001',
    itemTitle: 'Étoffe traditionnelle tissée au métier artisanal (Kanvô)',
    itemType: 'produit',
    categoryLabel: 'Artisanat & Textile béninois',
    sellerId: 'koffi-tisserand',
    sellerName: 'Koffi Mensah',
    sellerPhoto: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=80',
    orderDate: '2026-03-28',
    amount: 140,
    currency: '€',
    quantity: 1,
    status: 'EXPEDIEE',
    statusHistory: [
      { status: 'COMMANDE_PASSEE', date: '2026-03-28 10:14', note: 'Commande passée et paiement sécurisé consigné en séquestre' },
      { status: 'COMMANDE_CONFIRMEE', date: '2026-03-28 14:30', note: 'Commande acceptée par le maître artisan Koffi' },
      { status: 'EN_PREPARATION', date: '2026-03-29 09:00', note: 'Tissage et finition des lisières en cours à l’atelier de Cotonou' },
      { status: 'EXPEDIEE', date: '2026-04-02 11:20', note: 'Colis expédié via transport express certifié' }
    ],
    deliveryInfo: 'Colis suivi #BJ-TX-849201 en cours d’acheminement (délai estimé : 3 jours)',
    trackingNumber: 'BJ-TX-849201',
    buyerNotes: 'Livraison en relais ou à domicile'
  },
  {
    id: 'cmd-2026-002',
    itemTitle: 'Masterclass privée : L’Art de la forge sacrée et transmission du fer',
    itemType: 'service',
    categoryLabel: 'Savoir-faire & Pédagogie initiatique',
    sellerId: 'koffi-mensah-forgeron',
    sellerName: 'Koffi Mensah',
    sellerPhoto: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=80',
    orderDate: '2026-04-05',
    amount: 95,
    currency: '€',
    quantity: 1,
    status: 'EN_PREPARATION',
    statusHistory: [
      { status: 'COMMANDE_PASSEE', date: '2026-04-05 16:45', note: 'Réservation de la session en ligne' },
      { status: 'COMMANDE_CONFIRMEE', date: '2026-04-06 08:30', note: 'Créneau validé par le formateur' },
      { status: 'EN_PREPARATION', date: '2026-04-08 10:00', note: 'Supports vidéo et livret pédagogique en cours de préparation' }
    ],
    deliveryInfo: 'Session en direct le 24 Avril 2026 à 18h CET (Lien d’accès sécurisé envoyé par email)',
    buyerNotes: 'Session interactive 2h avec support numérique'
  },
  {
    id: 'cmd-2026-003',
    itemTitle: 'Panier de saveurs et condiments sacrés de Ganvié',
    itemType: 'produit',
    categoryLabel: 'Gastronomie & Épicerie du vivant',
    sellerId: 'amina-cook',
    sellerName: 'Amina Traoré',
    sellerPhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
    orderDate: '2026-02-14',
    amount: 65,
    currency: '€',
    quantity: 2,
    status: 'TERMINEE',
    statusHistory: [
      { status: 'COMMANDE_PASSEE', date: '2026-02-14 11:00', note: 'Commande validée' },
      { status: 'COMMANDE_CONFIRMEE', date: '2026-02-14 15:00', note: 'Préparation des produits frais' },
      { status: 'EXPEDIEE', date: '2026-02-16 09:30', note: 'Expédition soignée' },
      { status: 'RECUE', date: '2026-02-19 14:20', note: 'Réception confirmée par l’acheteur' },
      { status: 'TERMINEE', date: '2026-02-19 14:22', note: 'Fonds libérés avec succès à la créatrice' }
    ],
    deliveryInfo: 'Colis livré et vérifié conforme',
    trackingNumber: 'BJ-GV-110294'
  }
];

export const INITIAL_MOCK_CONTRIBUTIONS: UserProjectContribution[] = [
  {
    id: 'ctb-2026-001',
    projectId: 'init-forge-solaire',
    projectTitle: 'Forge Solaire et Éco-Fonderie d’Allada',
    projectOwnerId: 'koffi-mensah',
    projectOwnerName: 'Koffi Mensah',
    projectOwnerPhoto: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=80',
    date: '2026-03-10',
    amount: 150,
    nature: 'Contribution financière participative au prototype de concentrateur solaire',
    counterpart: {
      id: 'cp-01',
      title: 'Plaque nominative au mémorial des bâtisseurs + Couteau de cérémonie forgé au soleil',
      description: 'Votre nom gravé sur le socle de la forge solaire et un couteau d’artisan numéroté forgé lors de l’inauguration.',
      estimatedDelivery: 'Juin 2026',
      isDelivered: false
    },
    status: 'CONTREPARTIE_EN_COURS',
    statusHistory: [
      { status: 'CONTRIBUTION_EFFECTUEE', date: '2026-03-10 18:20', note: 'Contribution de 150 € enregistrée pour le projet' },
      { status: 'CONTREPARTIE_A_VENIR', date: '2026-03-15 10:00', note: 'Objectif de financement atteint (114%)' },
      { status: 'CONTREPARTIE_EN_COURS', date: '2026-04-01 14:00', note: 'Gravure de la plaque et forge des 50 couteaux numérotés en cours' }
    ]
  },
  {
    id: 'ctb-2026-002',
    projectId: 'init-tissage-indigo',
    projectTitle: 'Sauvegarde de la Teinture Indigo Naturelle à Ouidah',
    projectOwnerId: 'amina-traore',
    projectOwnerName: 'Amina Traoré',
    projectOwnerPhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
    date: '2026-02-18',
    amount: 50,
    nature: 'Don de soutien participatif à la réhabilitation des cuves d’indigo',
    counterpart: {
      id: 'cp-02',
      title: 'Foulard de soie indigo personnalisé + Accès exclusif au journal de bord vidéo',
      description: 'Un foulard teint selon la formule végétale ancestrale et accès aux 4 épisodes coulisses du projet.',
      estimatedDelivery: 'Mars 2026',
      isDelivered: true
    },
    status: 'CONTREPARTIE_ATTRIBUEE',
    statusHistory: [
      { status: 'CONTRIBUTION_EFFECTUEE', date: '2026-02-18 09:15', note: 'Contribution de 50 €' },
      { status: 'CONTREPARTIE_EN_COURS', date: '2026-03-01 11:30', note: 'Teinture et confection des foulards' },
      { status: 'CONTREPARTIE_ATTRIBUEE', date: '2026-03-22 16:45', note: 'Foulard remis en main propre & accès vidéo débloqué' }
    ]
  },
  {
    id: 'ctb-2026-003',
    projectId: 'init-pirogues-solaires',
    projectTitle: 'Pirogues solaires silencieuses pour la cité lacustre de Ganvié',
    projectOwnerId: 'tobi-ganvie',
    projectOwnerName: 'Tobi Houndégla',
    projectOwnerPhoto: '/assets/duos/tobi-ganvie.jpg',
    date: '2026-04-02',
    amount: 30,
    nature: 'Soutien direct aux pêcheurs et aux enfants des écoles sur l’eau',
    counterpart: {
      id: 'cp-03',
      title: 'Remerciement au générique + Photo dédicacée de la première traversée',
      description: 'Mention de votre nom dans les crédits officiels du documentaire et tirage photo numéroté.',
      estimatedDelivery: 'Mai 2026',
      isDelivered: false
    },
    status: 'CONTREPARTIE_A_VENIR',
    statusHistory: [
      { status: 'CONTRIBUTION_EFFECTUEE', date: '2026-04-02 20:10', note: 'Contribution enregistrée' },
      { status: 'CONTREPARTIE_A_VENIR', date: '2026-04-04 12:00', note: 'Installation des premiers moteurs électriques en cours' }
    ]
  }
];

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `tx-${Date.now().toString(36)}`;
}

function nowFormatted(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

function notifyTransactionsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(TRANSACTIONS_UPDATED_EVENT));
  }
}

function mapFirestoreOrder(id: string, raw: Record<string, unknown>): UserPurchaseOrder {
  const createdMs = raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
  return {
    id,
    itemTitle: typeof raw.itemTitle === 'string' ? raw.itemTitle : 'Création Gbadoo',
    itemType: raw.itemType === 'service' ? 'service' : 'produit',
    categoryLabel: typeof raw.categoryLabel === 'string' ? raw.categoryLabel : 'Marketplace',
    sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : 'unknown',
    sellerName: typeof raw.sellerName === 'string' ? raw.sellerName : 'Artisan Gbadoo',
    sellerPhoto: typeof raw.sellerPhoto === 'string' ? raw.sellerPhoto : undefined,
    orderDate:
      typeof raw.orderDate === 'string'
        ? raw.orderDate
        : new Date(createdMs).toISOString().split('T')[0],
    amount: typeof raw.amount === 'number' ? raw.amount : 0,
    currency: typeof raw.currency === 'string' ? raw.currency : '€',
    quantity: typeof raw.quantity === 'number' ? raw.quantity : 1,
    status: (typeof raw.status === 'string' ? raw.status : 'COMMANDE_PASSEE') as OrderStatus,
    statusHistory: Array.isArray(raw.statusHistory)
      ? (raw.statusHistory as UserPurchaseOrder['statusHistory'])
      : [],
    deliveryInfo: typeof raw.deliveryInfo === 'string' ? raw.deliveryInfo : undefined,
    trackingNumber: typeof raw.trackingNumber === 'string' ? raw.trackingNumber : undefined,
    buyerNotes: typeof raw.buyerNotes === 'string' ? raw.buyerNotes : undefined,
    issueReported:
      raw.issueReported && typeof raw.issueReported === 'object'
        ? (raw.issueReported as UserPurchaseOrder['issueReported'])
        : undefined
  };
}

function mapFirestoreContribution(id: string, raw: Record<string, unknown>): UserProjectContribution {
  const createdMs = raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
  return {
    id,
    projectId: typeof raw.projectId === 'string' ? raw.projectId : 'project',
    projectTitle: typeof raw.projectTitle === 'string' ? raw.projectTitle : 'Projet Gbadoo',
    projectOwnerId: typeof raw.projectOwnerId === 'string' ? raw.projectOwnerId : 'owner',
    projectOwnerName: typeof raw.projectOwnerName === 'string' ? raw.projectOwnerName : 'Porteur',
    projectOwnerPhoto: typeof raw.projectOwnerPhoto === 'string' ? raw.projectOwnerPhoto : undefined,
    date:
      typeof raw.date === 'string'
        ? raw.date
        : new Date(createdMs).toISOString().split('T')[0],
    amount: typeof raw.amount === 'number' ? raw.amount : 0,
    nature: typeof raw.nature === 'string' ? raw.nature : 'Soutien participatif',
    status: (typeof raw.status === 'string'
      ? raw.status
      : 'CONTRIBUTION_EFFECTUEE') as ContributionStatus,
    counterpart:
      raw.counterpart && typeof raw.counterpart === 'object'
        ? (raw.counterpart as UserProjectContribution['counterpart'])
        : undefined,
    statusHistory: Array.isArray(raw.statusHistory)
      ? (raw.statusHistory as UserProjectContribution['statusHistory'])
      : [],
    issueReported:
      raw.issueReported && typeof raw.issueReported === 'object'
        ? (raw.issueReported as UserProjectContribution['issueReported'])
        : undefined
  };
}

let activeUid: string | null = null;
let buyerOrdersMap = new Map<string, UserPurchaseOrder>();
let sellerOrdersMap = new Map<string, UserPurchaseOrder>();
let contributorMap = new Map<string, UserProjectContribution>();
let ownerContribMap = new Map<string, UserProjectContribution>();
let syncedOrders: UserPurchaseOrder[] = [];
let syncedContributions: UserProjectContribution[] = [];
let unsubs: Unsubscribe[] = [];

function rebuildSyncedLists(): void {
  const mergedOrders = new Map<string, UserPurchaseOrder>([
    ...buyerOrdersMap.entries(),
    ...sellerOrdersMap.entries()
  ]);
  syncedOrders = Array.from(mergedOrders.values()).sort((a, b) =>
    b.orderDate.localeCompare(a.orderDate)
  );

  const mergedContribs = new Map<string, UserProjectContribution>([
    ...contributorMap.entries(),
    ...ownerContribMap.entries()
  ]);
  syncedContributions = Array.from(mergedContribs.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  notifyTransactionsUpdated();
}

export function stopTransactionsSync(): void {
  unsubs.forEach((fn) => fn());
  unsubs = [];
  activeUid = null;
  buyerOrdersMap = new Map();
  sellerOrdersMap = new Map();
  contributorMap = new Map();
  ownerContribMap = new Map();
  syncedOrders = [];
  syncedContributions = [];
  notifyTransactionsUpdated();
}

export function startTransactionsSync(uid: string | null): void {
  if (!uid) {
    stopTransactionsSync();
    return;
  }
  if (activeUid === uid && unsubs.length > 0) {
    return;
  }
  stopTransactionsSync();
  activeUid = uid;

  unsubs.push(
    onSnapshot(
      query(collection(db, 'marketplace_orders'), where('buyerId', '==', uid)),
      (snap) => {
        const next = new Map<string, UserPurchaseOrder>();
        snap.forEach((docSnap) => {
          next.set(docSnap.id, mapFirestoreOrder(docSnap.id, docSnap.data() as Record<string, unknown>));
        });
        buyerOrdersMap = next;
        rebuildSyncedLists();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'marketplace_orders?buyerId');
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'marketplace_orders'), where('sellerId', '==', uid)),
      (snap) => {
        const next = new Map<string, UserPurchaseOrder>();
        snap.forEach((docSnap) => {
          next.set(docSnap.id, mapFirestoreOrder(docSnap.id, docSnap.data() as Record<string, unknown>));
        });
        sellerOrdersMap = next;
        rebuildSyncedLists();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'marketplace_orders?sellerId');
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'project_contributions'), where('contributorId', '==', uid)),
      (snap) => {
        const next = new Map<string, UserProjectContribution>();
        snap.forEach((docSnap) => {
          next.set(
            docSnap.id,
            mapFirestoreContribution(docSnap.id, docSnap.data() as Record<string, unknown>)
          );
        });
        contributorMap = next;
        rebuildSyncedLists();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'project_contributions?contributorId');
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'project_contributions'), where('projectOwnerId', '==', uid)),
      (snap) => {
        const next = new Map<string, UserProjectContribution>();
        snap.forEach((docSnap) => {
          next.set(
            docSnap.id,
            mapFirestoreContribution(docSnap.id, docSnap.data() as Record<string, unknown>)
          );
        });
        ownerContribMap = next;
        rebuildSyncedLists();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'project_contributions?projectOwnerId');
      }
    )
  );
}

class TransactionService {
  // ==========================================
  // ACHATS (PRODUITS & SERVICES)
  // ==========================================

  getOrders(): UserPurchaseOrder[] {
    if (auth.currentUser?.uid) {
      return syncedOrders;
    }
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_MOCK_ORDERS;
  }

  saveOrders(orders: UserPurchaseOrder[]): void {
    if (auth.currentUser?.uid) {
      syncedOrders = orders;
      notifyTransactionsUpdated();
      return;
    }
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
      notifyTransactionsUpdated();
    } catch {
      // fallback
    }
  }

  addOrder(order: Omit<UserPurchaseOrder, 'id' | 'statusHistory'>): UserPurchaseOrder {
    const orderId = sanitizeDocId(`cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
    const fullOrder: UserPurchaseOrder = {
      ...order,
      id: orderId,
      status: 'COMMANDE_PASSEE',
      statusHistory: [
        {
          status: 'COMMANDE_PASSEE',
          date: nowFormatted(),
          note: 'Commande enregistrée sur Gbadoo'
        }
      ]
    };

    const uid = auth.currentUser?.uid;
    if (uid) {
      const cleanSellerId = sanitizeDocId(order.sellerId || 'seller-gbadoo');
      const firestorePayload: Record<string, unknown> = {
        buyerId: uid,
        sellerId: cleanSellerId === uid ? `${cleanSellerId}-shop` : cleanSellerId,
        sellerName: (order.sellerName || 'Artisan Gbadoo').trim().slice(0, 120),
        ...(order.sellerPhoto ? { sellerPhoto: order.sellerPhoto.slice(0, 150000) } : {}),
        itemTitle: (order.itemTitle || 'Création Gbadoo').trim().slice(0, 200),
        itemType: order.itemType === 'service' ? 'service' : 'produit',
        categoryLabel: (order.categoryLabel || 'Marketplace').trim().slice(0, 120),
        orderDate: (order.orderDate || new Date().toISOString().split('T')[0]).slice(0, 32),
        amount: Math.max(0, Number(order.amount) || 0),
        currency: (order.currency || '€').slice(0, 12),
        quantity: Math.max(1, Math.min(1000, Math.round(Number(order.quantity) || 1))),
        status: 'COMMANDE_PASSEE',
        ...(order.deliveryInfo ? { deliveryInfo: order.deliveryInfo.slice(0, 300) } : {}),
        ...(order.trackingNumber ? { trackingNumber: order.trackingNumber.slice(0, 100) } : {}),
        ...(order.buyerNotes ? { buyerNotes: order.buyerNotes.slice(0, 500) } : {}),
        statusHistory: fullOrder.statusHistory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      void setDoc(doc(db, 'marketplace_orders', orderId), firestorePayload).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, `marketplace_orders/${orderId}`);
      });
      buyerOrdersMap.set(orderId, fullOrder);
      rebuildSyncedLists();
      return fullOrder;
    }

    const current = this.getOrders();
    this.saveOrders([fullOrder, ...current]);
    return fullOrder;
  }

  updateOrderStatus(orderId: string, newStatus: OrderStatus, note?: string): UserPurchaseOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const existing = orders[index];
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: newStatus,
        date: nowFormatted(),
        note: note || `Statut mis à jour : ${newStatus}`
      }
    ].slice(-30);

    const updatedOrder: UserPurchaseOrder = {
      ...existing,
      status: newStatus,
      statusHistory: updatedHistory
    };

    const uid = auth.currentUser?.uid;
    if (uid) {
      void updateDoc(doc(db, 'marketplace_orders', orderId), {
        status: newStatus,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `marketplace_orders/${orderId}`);
      });
      if (buyerOrdersMap.has(orderId)) buyerOrdersMap.set(orderId, updatedOrder);
      if (sellerOrdersMap.has(orderId)) sellerOrdersMap.set(orderId, updatedOrder);
      rebuildSyncedLists();
      return updatedOrder;
    }

    const next = [...orders];
    next[index] = updatedOrder;
    this.saveOrders(next);
    return updatedOrder;
  }

  confirmOrderReception(orderId: string): UserPurchaseOrder | null {
    return this.updateOrderStatus(
      orderId,
      'RECUE',
      'Réception du produit / réalisation du service confirmée par l’acheteur'
    );
  }

  completeOrder(orderId: string): UserPurchaseOrder | null {
    return this.updateOrderStatus(orderId, 'TERMINEE', 'Commande finalisée et transaction clôturée');
  }

  markOrderShipped(orderId: string, deliveryInfo?: string): UserPurchaseOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const existing = orders[index];
    const nextDelivery = (
      deliveryInfo ||
      existing.deliveryInfo ||
      'Commande expédiée ou prestation démarrée'
    ).slice(0, 300);
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: 'EXPEDIEE' as const,
        date: nowFormatted(),
        note: deliveryInfo || 'Signalé expédié / en cours d’exécution par le vendeur'
      }
    ].slice(-30);

    const updatedOrder: UserPurchaseOrder = {
      ...existing,
      status: 'EXPEDIEE',
      deliveryInfo: nextDelivery,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      void updateDoc(doc(db, 'marketplace_orders', orderId), {
        status: 'EXPEDIEE',
        deliveryInfo: nextDelivery,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `marketplace_orders/${orderId}`);
      });
      if (buyerOrdersMap.has(orderId)) buyerOrdersMap.set(orderId, updatedOrder);
      if (sellerOrdersMap.has(orderId)) sellerOrdersMap.set(orderId, updatedOrder);
      rebuildSyncedLists();
      return updatedOrder;
    }

    const next = [...orders];
    next[index] = updatedOrder;
    this.saveOrders(next);
    return updatedOrder;
  }

  reportOrderIssue(orderId: string, description: string): UserPurchaseOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const existing = orders[index];
    const cleanDesc = description.trim().slice(0, 500);
    const issueReported = {
      date: nowFormatted(),
      description: cleanDesc,
      resolutionStatus: 'EN_ATTENTE' as const
    };
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: 'PROBLEME_SIGNALE' as const,
        date: nowFormatted(),
        note: `Problème signalé : ${cleanDesc}`
      }
    ].slice(-30);

    const updatedOrder: UserPurchaseOrder = {
      ...existing,
      status: 'PROBLEME_SIGNALE',
      issueReported,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      void updateDoc(doc(db, 'marketplace_orders', orderId), {
        status: 'PROBLEME_SIGNALE',
        issueReported,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `marketplace_orders/${orderId}`);
      });
      if (buyerOrdersMap.has(orderId)) buyerOrdersMap.set(orderId, updatedOrder);
      if (sellerOrdersMap.has(orderId)) sellerOrdersMap.set(orderId, updatedOrder);
      rebuildSyncedLists();
      return updatedOrder;
    }

    const next = [...orders];
    next[index] = updatedOrder;
    this.saveOrders(next);
    return updatedOrder;
  }

  resolveOrderIssue(orderId: string, resolutionNote: string): UserPurchaseOrder | null {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const existing = orders[index];
    const resolvedIssue = existing.issueReported
      ? {
          ...existing.issueReported,
          resolutionStatus: 'RESOLU' as const
        }
      : {
          date: nowFormatted(),
          description: resolutionNote.slice(0, 500),
          resolutionStatus: 'RESOLU' as const
        };
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: 'TERMINEE' as const,
        date: nowFormatted(),
        note: `Litige résolu : ${resolutionNote}`
      }
    ].slice(-30);

    const updatedOrder: UserPurchaseOrder = {
      ...existing,
      status: 'TERMINEE',
      issueReported: resolvedIssue,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      void updateDoc(doc(db, 'marketplace_orders', orderId), {
        status: 'TERMINEE',
        issueReported: resolvedIssue,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `marketplace_orders/${orderId}`);
      });
      if (buyerOrdersMap.has(orderId)) buyerOrdersMap.set(orderId, updatedOrder);
      if (sellerOrdersMap.has(orderId)) sellerOrdersMap.set(orderId, updatedOrder);
      rebuildSyncedLists();
      return updatedOrder;
    }

    const next = [...orders];
    next[index] = updatedOrder;
    this.saveOrders(next);
    return updatedOrder;
  }

  // ==========================================
  // CONTRIBUTIONS AUX PROJETS & CONTREPARTIES
  // ==========================================

  getContributions(): UserProjectContribution[] {
    if (auth.currentUser?.uid) {
      return syncedContributions;
    }
    try {
      const saved = localStorage.getItem(CONTRIBUTIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_MOCK_CONTRIBUTIONS;
  }

  saveContributions(contributions: UserProjectContribution[]): void {
    if (auth.currentUser?.uid) {
      syncedContributions = contributions;
      notifyTransactionsUpdated();
      return;
    }
    try {
      localStorage.setItem(CONTRIBUTIONS_STORAGE_KEY, JSON.stringify(contributions));
      notifyTransactionsUpdated();
    } catch {
      // fallback
    }
  }

  addContribution(
    contribution: Omit<UserProjectContribution, 'id' | 'statusHistory'>
  ): UserProjectContribution {
    const contributionId = sanitizeDocId(
      `ctb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    );
    const initialStatus: ContributionStatus =
      contribution.status === 'CONTREPARTIE_SANS' || contribution.status === 'CONTREPARTIE_A_VENIR'
        ? contribution.status
        : 'CONTRIBUTION_EFFECTUEE';
    const fullContribution: UserProjectContribution = {
      ...contribution,
      id: contributionId,
      status: initialStatus,
      statusHistory: [
        {
          status: initialStatus,
          date: nowFormatted(),
          note: `Contribution de ${contribution.amount} € enregistrée pour « ${contribution.projectTitle} »`
        }
      ]
    };

    const uid = auth.currentUser?.uid;
    if (uid) {
      const payload: Record<string, unknown> = {
        contributorId: uid,
        projectId: sanitizeDocId(contribution.projectId || 'project'),
        projectTitle: (contribution.projectTitle || 'Projet Gbadoo').trim().slice(0, 200),
        projectOwnerId: sanitizeDocId(contribution.projectOwnerId || 'owner-gbadoo'),
        projectOwnerName: (contribution.projectOwnerName || 'Porteur de projet').trim().slice(0, 120),
        ...(contribution.projectOwnerPhoto
          ? { projectOwnerPhoto: contribution.projectOwnerPhoto.slice(0, 150000) }
          : {}),
        date: (contribution.date || new Date().toISOString().split('T')[0]).slice(0, 32),
        amount: Math.max(0, Number(contribution.amount) || 0),
        nature: (contribution.nature || 'Soutien participatif').trim().slice(0, 300),
        status: initialStatus,
        ...(contribution.counterpart ? { counterpart: contribution.counterpart } : {}),
        statusHistory: fullContribution.statusHistory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      void setDoc(doc(db, 'project_contributions', contributionId), payload).catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, `project_contributions/${contributionId}`);
      });
      contributorMap.set(contributionId, fullContribution);
      rebuildSyncedLists();
      return fullContribution;
    }

    const current = this.getContributions();
    this.saveContributions([fullContribution, ...current]);
    return fullContribution;
  }

  updateContributionStatus(
    contributionId: string,
    newStatus: ContributionStatus,
    note?: string
  ): UserProjectContribution | null {
    const contributions = this.getContributions();
    const index = contributions.findIndex((c) => c.id === contributionId);
    if (index === -1) return null;

    const existing = contributions[index];
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: newStatus,
        date: nowFormatted(),
        note: note || `Statut mis à jour : ${newStatus}`
      }
    ].slice(-30);

    const updatedCounterpart = existing.counterpart
      ? {
          ...existing.counterpart,
          isDelivered: newStatus === 'CONTREPARTIE_ATTRIBUEE'
        }
      : undefined;

    const updatedContribution: UserProjectContribution = {
      ...existing,
      status: newStatus,
      counterpart: updatedCounterpart,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      const patch: Record<string, unknown> = {
        status: newStatus,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      };
      if (updatedCounterpart) {
        patch.counterpart = updatedCounterpart;
      }
      void updateDoc(doc(db, 'project_contributions', contributionId), patch).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `project_contributions/${contributionId}`);
      });
      if (contributorMap.has(contributionId)) contributorMap.set(contributionId, updatedContribution);
      if (ownerContribMap.has(contributionId)) ownerContribMap.set(contributionId, updatedContribution);
      rebuildSyncedLists();
      return updatedContribution;
    }

    const next = [...contributions];
    next[index] = updatedContribution;
    this.saveContributions(next);
    return updatedContribution;
  }

  confirmCounterpartReceived(contributionId: string): UserProjectContribution | null {
    return this.updateContributionStatus(
      contributionId,
      'CONTREPARTIE_ATTRIBUEE',
      'Réception de la contrepartie confirmée par le contributeur'
    );
  }

  reportContributionIssue(contributionId: string, description: string): UserProjectContribution | null {
    const contributions = this.getContributions();
    const index = contributions.findIndex((c) => c.id === contributionId);
    if (index === -1) return null;

    const existing = contributions[index];
    const cleanDesc = description.trim().slice(0, 500);
    const issueReported = {
      date: nowFormatted(),
      description: cleanDesc,
      resolutionStatus: 'EN_ATTENTE' as const
    };
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: 'PROBLEME_SIGNALE' as const,
        date: nowFormatted(),
        note: `Problème signalé : ${cleanDesc}`
      }
    ].slice(-30);

    const updatedContribution: UserProjectContribution = {
      ...existing,
      status: 'PROBLEME_SIGNALE',
      issueReported,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      void updateDoc(doc(db, 'project_contributions', contributionId), {
        status: 'PROBLEME_SIGNALE',
        issueReported,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `project_contributions/${contributionId}`);
      });
      if (contributorMap.has(contributionId)) contributorMap.set(contributionId, updatedContribution);
      if (ownerContribMap.has(contributionId)) ownerContribMap.set(contributionId, updatedContribution);
      rebuildSyncedLists();
      return updatedContribution;
    }

    const next = [...contributions];
    next[index] = updatedContribution;
    this.saveContributions(next);
    return updatedContribution;
  }

  resolveContributionIssue(contributionId: string, resolutionNote: string): UserProjectContribution | null {
    const contributions = this.getContributions();
    const index = contributions.findIndex((c) => c.id === contributionId);
    if (index === -1) return null;

    const existing = contributions[index];
    const resolvedIssue = existing.issueReported
      ? {
          ...existing.issueReported,
          resolutionStatus: 'RESOLU' as const
        }
      : {
          date: nowFormatted(),
          description: resolutionNote.slice(0, 500),
          resolutionStatus: 'RESOLU' as const
        };
    const updatedHistory = [
      ...existing.statusHistory,
      {
        status: 'CONTREPARTIE_ATTRIBUEE' as const,
        date: nowFormatted(),
        note: `Résolution du litige : ${resolutionNote}`
      }
    ].slice(-30);

    const updatedContribution: UserProjectContribution = {
      ...existing,
      status: 'CONTREPARTIE_ATTRIBUEE',
      issueReported: resolvedIssue,
      statusHistory: updatedHistory
    };

    if (auth.currentUser?.uid) {
      void updateDoc(doc(db, 'project_contributions', contributionId), {
        status: 'CONTREPARTIE_ATTRIBUEE',
        issueReported: resolvedIssue,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp()
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, `project_contributions/${contributionId}`);
      });
      if (contributorMap.has(contributionId)) contributorMap.set(contributionId, updatedContribution);
      if (ownerContribMap.has(contributionId)) ownerContribMap.set(contributionId, updatedContribution);
      rebuildSyncedLists();
      return updatedContribution;
    }

    const next = [...contributions];
    next[index] = updatedContribution;
    this.saveContributions(next);
    return updatedContribution;
  }
}

export const transactionService = new TransactionService();
