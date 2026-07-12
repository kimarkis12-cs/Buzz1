/**
 * BuzzNa D74 - Enterprise Operating System (POS/BOS)
 * Global TypeScript Types
 */

export type UserRole = 'owner' | 'manager' | 'cashier';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  businessName: string;
  avatarUrl?: string;
}

export type InventoryEventType = 'STOCK_ADD' | 'SALE_DISPATCH' | 'REFUND_RETURN' | 'SPOILAGE_DEDUCT';

export interface InventoryEvent {
  id?: string;
  productId: string;
  type: InventoryEventType;
  quantity: number;
  unitPrice: number;
  timestamp: string;
  notes?: string;
  tenantId: string;
  supplierId?: string;
  supplierName?: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  baseCost: number;
  presetPrice: number;
  tenantId: string;
  createdAt: string;
  imageUrl?: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  sellingPrice: number;
  baseCost: number;
}

export interface Sale {
  id?: string;
  invoiceNumber: string;
  items: SaleItem[];
  totalAmount: number;
  amountReceived: number;
  changeAmount: number;
  paymentMethod: 'CASH' | 'M_PESA' | 'DEBT';
  customerId?: string;
  customerName?: string;
  isDebtCleared: boolean;
  debtClearedAt?: string;
  timestamp: string;
  cashierId: string;
  cashierName: string;
  tenantId: string;
  tillId: string;
  isSynced?: boolean;
}

export interface Debt {
  id?: string;
  saleId: string;
  customerId: string;
  customerName: string;
  amount: number;
  amountPaid: number;
  isCleared: boolean;
  createdAt: string;
  clearedAt?: string;
  tenantId: string;
}

export interface Expense {
  id?: string;
  category: string;
  amount: number;
  description: string;
  timestamp: string;
  fundedFrom: 'PROFITS' | 'CAPITAL_FLOAT';
  isAccountingNetLoss: boolean;
  tenantId: string;
  recordedBy: string;
}

export interface TillSession {
  id: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expectedCash?: number;
  actualCash?: number;
  status: 'OPEN' | 'CLOSED';
  tenantId: string;
  summary?: {
    totalSales: number;
    cashSales: number;
    mpesaSales: number;
    debtSales: number;
    clearedDebtAmount: number;
    totalExpenses: number;
    netProfit: number;
    topItems: { name: string; quantity: number }[];
    lowStockAlerts: { name: string; currentStock: number }[];
  };
}

export interface Tenant {
  id: string;
  businessName: string;
  businessType: string;
  ownerEmail: string;
  themeId: string;
  primaryColor?: string;
  accentColor?: string;
  darkMode?: boolean;
  logoUrl?: string;
  createdAt: string;
  subscriptionStatus: 'TRIAL' | 'ACTIVE' | 'EXPIRED';
  trialEndsAt: string;
  subscriptionEndsAt?: string;
  activationKey?: string;
  apiKeys: {
    darajaConsumerKey: string;
    darajaConsumerSecret: string;
    darajaShortCode: string;
    cloudinaryCloudName: string;
    cloudinaryApiKey: string;
    brevoApiKey: string;
  };
}

export interface ThemeConfig {
  id: string;
  name: string;
  primaryClass: string;
  secondaryClass: string;
  bgGradient: string;
  accentColor: string;
  cssVariables: {
    '--color-primary': string;
    '--color-primary-hover': string;
    '--color-accent': string;
  };
}

export interface Contact {
  id: string;
  type: 'customer' | 'wholesaler';
  name: string;
  email: string;
  phone: string;
  address?: string;
  creditLimit: number;
  tenantId: string;
  createdAt: string;
}
