"use client";
import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import {
  Receipt,
  Plus,
  Search,
  Printer,
  Trash2,
  Eye,
  X,
  TrendingUp,
  Calendar,
  AlertCircle,
  Percent,
  ShoppingBag,
  Loader2,
  DollarSign,
  User,
  CreditCard,
  Download,
  Wallet,
  ArrowDownRight,
  Filter,
  Pencil,
} from "lucide-react";
import type { Owner, InventoryItem } from "@/lib/db/schema";
import * as XLSX from "xlsx";
import { calculateDiscountAmount, getSaleDiscountGroup } from "@/lib/sales-discounts";

export interface ExpenseRecord {
  id: number;
  date: string;
  category: string;
  description: string | null;
  amount: string;
  paidTo: string | null;
  notes: string | null;
  isDeleted: boolean;
  createdAt: string;
}

const EXPENSE_CATEGORIES = [
  "Rent",
  "Utilities",
  "Salaries",
  "Supplies",
  "Medicine Purchase",
  "Equipment",
  "Maintenance",
  "Other",
];

interface SaleItemInput {
  itemType: "product" | "service";
  inventoryId?: number;
  name: string;
  unitPrice: number;
  quantity: number;
  discountPercentage: number;
}

interface SaleRecord {
  id: number;
  invoiceNumber: string;
  ownerId?: number | null;
  customerName: string;
  customerPhone: string | null;
  petName: string | null;
  subtotal: string;
  discountType: string;
  discountValue: string;
  medicalDiscountType: string;
  medicalDiscountValue: string;
  medicalDiscountAmount: string;
  retailDiscountType: string;
  retailDiscountValue: string;
  retailDiscountAmount: string;
  medicalDiscountTotal?: number;
  retailDiscountTotal?: number;
  medicalNetRevenue?: number;
  retailNetRevenue?: number;
  overallDiscountAmount: string;
  itemDiscountAmount: string;
  discountAmount: string;
  totalAmount: string;
  paidAmount: string;
  changeAmount: string;
  paymentMethod: string;
  paymentReference: string | null;
  paymentStatus: string;
  doctorOrStaff: string | null;
  notes: string | null;
  createdAt: string;
}

interface SaleDetails extends SaleRecord {
  items?: Array<{
    id: number;
    inventoryId?: number | null;
    name: string;
    unitPrice: string;
    quantity: number;
    discountPercentage: string;
    discountAmount: string;
    totalPrice: string;
    itemType: string;
  }>;
}

type ClinicService = { id: number; name: string; fee: string };

const DOCTORS = ["Dr. Zahidul Islam Munna", "Dr. Ali Md. Mahedi Hasan Nadel"];

export default function SalesPage() {
  const [salesList, setSalesList] = useState<SaleRecord[]>([]);
  const [summary, setSummary] = useState({
    totalRevenue: "0.00",
    petFoodAccessoriesRevenue: "0.00",
    medicalServicesDrugsRevenue: "0.00",
    totalSalesCount: 0,
    totalDiscounts: "0.00",
    todayRevenue: "0.00",
    monthRevenue: "0.00",
  });
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [dbError, setDbError] = useState<string | null>(null);

  // Tabs & Date Filtering
  const [activeTab, setActiveTab] = useState<"sales" | "expenses">("sales");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");

  // Expenses State
  const [expensesList, setExpensesList] = useState<ExpenseRecord[]>([]);
  const [expensesLoading, setExpensesLoading] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: "Supplies",
    description: "",
    amount: "",
    paidTo: "",
    notes: "",
  });

  // Modal states
  const [showNewSaleModal, setShowNewSaleModal] = useState(false);
  const [viewSale, setViewSale] = useState<SaleDetails | null>(null);
  const [savingSale, setSavingSale] = useState(false);
  const [editingSaleId, setEditingSaleId] = useState<number | null>(null);

  // Available customers and inventory for the new sale form
  const [owners, setOwners] = useState<Owner[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [clinicServices, setClinicServices] = useState<ClinicService[]>([]);

  // New Sale Form State
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [petName, setPetName] = useState("");
  const [saleItemsList, setSaleItemsList] = useState<SaleItemInput[]>([]);
  const [discountType, setDiscountType] = useState<"none" | "percentage" | "fixed">("none");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [medicalDiscountType, setMedicalDiscountType] = useState<"none" | "percentage" | "fixed">("none");
  const [medicalDiscountValue, setMedicalDiscountValue] = useState<number>(0);
  const [retailDiscountType, setRetailDiscountType] = useState<"none" | "percentage" | "fixed">("none");
  const [retailDiscountValue, setRetailDiscountValue] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [doctorOrStaff, setDoctorOrStaff] = useState(DOCTORS[0]);
  const [notes, setNotes] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [inventorySearch, setInventorySearch] = useState("");
  const [serviceSearch, setServiceSearch] = useState("");
  const [inventoryPickerOpen, setInventoryPickerOpen] = useState(false);
  const [servicePickerOpen, setServicePickerOpen] = useState(false);

  const fetchSales = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/sales?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (res.ok && data.sales) {
        setSalesList(data.sales);
        setSummary(data.summary);
        setDbError(null);
      } else {
        setDbError(data.error || "Unable to fetch sales.");
        setSalesList([]);
      }
    } catch {
      setDbError("Network or server error loading sales records.");
      setSalesList([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  const loadAuxiliaryData = async () => {
    try {
      const [ownersRes, invRes, servicesRes] = await Promise.all([
        fetch("/api/owners"),
        fetch("/api/inventory"),
        fetch("/api/clinic-services"),
      ]);
      const ownersData = await ownersRes.json();
      const invData = await invRes.json();
      if (Array.isArray(ownersData)) setOwners(ownersData);
      if (Array.isArray(invData)) setInventoryItems(invData);
      const servicesData = await servicesRes.json();
      if (Array.isArray(servicesData)) setClinicServices(servicesData);
    } catch (err) {
      console.warn("Failed to load auxiliary data:", err);
    }
  };

  const fetchExpenses = useCallback(async () => {
    setExpensesLoading(true);
    try {
      const res = await fetch("/api/expenses");
      const data = await res.json();
      if (Array.isArray(data)) {
        setExpensesList(data);
      } else {
        setExpensesList([]);
      }
    } catch {
      setExpensesList([]);
    } finally {
      setExpensesLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => fetchSales(), 300);
    return () => clearTimeout(timer);
  }, [fetchSales]);

  useEffect(() => {
    const timer = setTimeout(() => fetchExpenses(), 0);
    return () => clearTimeout(timer);
  }, [fetchExpenses]);

  const isInDateRange = (dateStr: string) => {
    if (!dateStr || dateFilter === "all") return true;
    const itemDate = new Date(dateStr);
    const now = new Date();

    if (dateFilter === "today") {
      return (
        itemDate.getFullYear() === now.getFullYear() &&
        itemDate.getMonth() === now.getMonth() &&
        itemDate.getDate() === now.getDate()
      );
    }
    if (dateFilter === "week") {
      const startOfWeek = new Date(now);
      const day = startOfWeek.getDay();
      const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1);
      startOfWeek.setDate(diff);
      startOfWeek.setHours(0, 0, 0, 0);
      return itemDate >= startOfWeek;
    }
    if (dateFilter === "month") {
      return (
        itemDate.getFullYear() === now.getFullYear() &&
        itemDate.getMonth() === now.getMonth()
      );
    }
    if (dateFilter === "custom") {
      const dayStr = dateStr.slice(0, 10);
      if (customFrom && dayStr < customFrom) return false;
      if (customTo && dayStr > customTo) return false;
      return true;
    }
    return true;
  };

  const filteredSales = salesList.filter((s) => isInDateRange(s.createdAt));
  const filteredExpenses = expensesList.filter((e) => isInDateRange(e.date));

  const periodGrossSales = filteredSales.reduce((acc, s) => acc + (Number(s.subtotal) || Number(s.totalAmount) || 0), 0);
  const periodDiscounts = filteredSales.reduce((acc, s) => acc + (Number(s.discountAmount) || 0), 0);
  const periodMedicalDiscounts = filteredSales.reduce(
    (acc, sale) => acc + (Number(sale.medicalDiscountTotal ?? sale.medicalDiscountAmount) || 0),
    0
  );
  const periodRetailDiscounts = filteredSales.reduce(
    (acc, sale) => acc + (Number(sale.retailDiscountTotal ?? sale.retailDiscountAmount) || 0),
    0
  );
  const periodMedicalNetSales = filteredSales.reduce(
    (acc, sale) => acc + (Number(sale.medicalNetRevenue) || 0),
    0
  );
  const periodRetailNetSales = filteredSales.reduce(
    (acc, sale) => acc + (Number(sale.retailNetRevenue) || 0),
    0
  );
  const periodExpenses = filteredExpenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  const periodNetRevenue = (periodGrossSales - periodDiscounts) - periodExpenses;

  const handleExportData = () => {
    if (activeTab === "sales") {
      const data = filteredSales.map((s) => ({
        "Invoice #": s.invoiceNumber,
        Date: new Date(s.createdAt).toLocaleDateString("en-GB"),
        Customer: s.customerName,
        Phone: s.customerPhone ?? "",
        Pet: s.petName ?? "",
        "Gross Subtotal (৳)": s.subtotal,
        "Discount (৳)": s.discountAmount,
        "Net Amount (৳)": s.totalAmount,
        "Paid (৳)": s.paidAmount,
        Status: s.paymentStatus,
        Method: s.paymentMethod,
        "Staff/Doctor": s.doctorOrStaff ?? "",
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Sales Invoices");
      XLSX.writeFile(wb, `sales_${dateFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } else {
      const data = filteredExpenses.map((e) => ({
        Date: e.date,
        Category: e.category,
        Description: e.description ?? "",
        "Amount (৳)": e.amount,
        "Paid To": e.paidTo ?? "",
        Notes: e.notes ?? "",
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Expenses");
      XLSX.writeFile(wb, `expenses_${dateFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExpense(true);
    try {
      const res = await fetch(editingExpenseId ? `/api/expenses/${editingExpenseId}` : "/api/expenses", {
        method: editingExpenseId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(expenseForm),
      });
      if (res.ok) {
        setShowExpenseModal(false);
        setEditingExpenseId(null);
        setExpenseForm({
          date: new Date().toISOString().slice(0, 10),
          category: "Supplies",
          description: "",
          amount: "",
          paidTo: "",
          notes: "",
        });
        fetchExpenses();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to record expense.");
      }
    } catch {
      alert("Error saving expense.");
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: number) => {
    if (!confirm("Soft-delete this expense entry?")) return;
    const scrollY = window.scrollY;
    try {
      const res = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
      if (res.ok) {
        setExpensesList((current) => current.filter((expense) => expense.id !== id));
        requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: "auto" }));
      } else {
        alert("Failed to delete expense.");
      }
    } catch {
      alert("Failed to delete expense.");
    }
  };

  const openNewExpense = () => {
    setEditingExpenseId(null);
    setExpenseForm({ date: new Date().toISOString().slice(0, 10), category: "Supplies", description: "", amount: "", paidTo: "", notes: "" });
    setShowExpenseModal(true);
  };

  const openEditExpense = (expense: ExpenseRecord) => {
    setEditingExpenseId(expense.id);
    setExpenseForm({
      date: expense.date,
      category: expense.category,
      description: expense.description || "",
      amount: expense.amount,
      paidTo: expense.paidTo || "",
      notes: expense.notes || "",
    });
    setShowExpenseModal(true);
  };

  const openNewSale = () => {
    loadAuxiliaryData();
    setSelectedOwnerId("");
    setCustomerName("");
    setCustomerPhone("");
    setPetName("");
    setSaleItemsList([]);
    setDiscountType("none");
    setDiscountValue(0);
    setMedicalDiscountType("none");
    setMedicalDiscountValue(0);
    setRetailDiscountType("none");
    setRetailDiscountValue(0);
    setPaymentMethod("Cash");
    setPaymentReference("");
    setPaidAmount("");
    setDoctorOrStaff(DOCTORS[0]);
    setNotes("");
    setEditingSaleId(null);
    setShowNewSaleModal(true);
  };

  const openEditSale = async (saleId: number) => {
    try {
      loadAuxiliaryData();
      const res = await fetch(`/api/sales/${saleId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const sale = data.sale as SaleRecord;
      setEditingSaleId(saleId);
      setSelectedOwnerId(sale.ownerId ? String(sale.ownerId) : "");
      setCustomerName(sale.customerName);
      setCustomerPhone(sale.customerPhone || "");
      setPetName(sale.petName || "");
      setSaleItemsList((data.items || []).map((item: NonNullable<SaleDetails["items"]>[number]) => ({
        itemType: item.itemType === "product" ? "product" : "service",
        inventoryId: item.inventoryId || undefined,
        name: item.name,
        unitPrice: Number(item.unitPrice),
        quantity: item.quantity,
        discountPercentage: Number(item.discountPercentage) || 0,
      })));
      setDiscountType(sale.discountType as "none" | "percentage" | "fixed");
      setDiscountValue(Number(sale.discountValue) || 0);
      setMedicalDiscountType((sale.medicalDiscountType || "none") as "none" | "percentage" | "fixed");
      setMedicalDiscountValue(Number(sale.medicalDiscountValue) || 0);
      setRetailDiscountType((sale.retailDiscountType || "none") as "none" | "percentage" | "fixed");
      setRetailDiscountValue(Number(sale.retailDiscountValue) || 0);
      setPaymentMethod(sale.paymentMethod);
      setPaymentReference(sale.paymentReference || "");
      setPaidAmount(sale.paidAmount);
      setDoctorOrStaff(sale.doctorOrStaff || DOCTORS[0]);
      setNotes(sale.notes || "");
      setShowNewSaleModal(true);
    } catch {
      alert("Failed to load invoice for editing.");
    }
  };

  const handleSelectCustomer = (ownerIdStr: string) => {
    setSelectedOwnerId(ownerIdStr);
    if (!ownerIdStr) return;
    const found = owners.find((o) => o.id === parseInt(ownerIdStr));
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
    }
  };

  const addInventoryProduct = (invIdStr: string) => {
    if (!invIdStr) return;
    const inv = inventoryItems.find((i) => i.id === parseInt(invIdStr));
    if (!inv) return;
    if (inv.quantity <= 0) {
      alert(`${inv.name} is out of stock.`);
      return;
    }
    setSaleItemsList((prev) => [
      ...prev,
      {
        itemType: "product",
        inventoryId: inv.id,
        name: inv.name,
        unitPrice: Number(inv.sellingPrice) || 0,
        quantity: 1,
        discountPercentage: 0,
      },
    ]);
  };

  const scanBarcode = () => {
    const code = barcodeInput.trim();
    if (!code) return;
    const inv = inventoryItems.find((item) => (item.barcode || "").trim() === code);
    if (!inv) {
      alert(`No inventory item is assigned to barcode "${code}".`);
      setBarcodeInput("");
      return;
    }
    addInventoryProduct(String(inv.id));
    setBarcodeInput("");
  };

  const addService = (serviceName: string) => {
    if (!serviceName) return;
    const s = clinicServices.find((cs) => cs.name === serviceName);
    setSaleItemsList((prev) => [
      ...prev,
      {
        itemType: "service",
        name: s ? s.name : serviceName,
        unitPrice: s ? Number(s.fee) : 0,
        quantity: 1,
        discountPercentage: 0,
      },
    ]);
  };

  const updateItem = (index: number, field: keyof SaleItemInput, value: string | number) => {
    setSaleItemsList((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const removeItem = (index: number) => {
    setSaleItemsList((prev) => prev.filter((_, i) => i !== index));
  };

  // Live calculations
  const subtotal = saleItemsList.reduce(
    (acc, it) => acc + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1),
    0
  );

  const itemDiscountAmount = saleItemsList.reduce(
    (acc, it) => acc + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1) * (Number(it.discountPercentage) || 0) / 100,
    0
  );
  const afterItemDiscounts = Math.max(0, subtotal - itemDiscountAmount);
  const discountGroupSubtotals = saleItemsList.reduce(
    (groups, item) => {
      const itemSubtotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      const discountedSubtotal = itemSubtotal * (1 - (Number(item.discountPercentage) || 0) / 100);
      const category = inventoryItems.find((inventoryItem) => inventoryItem.id === item.inventoryId)?.category;
      groups[getSaleDiscountGroup(item.itemType, category)] += discountedSubtotal;
      return groups;
    },
    { medical: 0, retail: 0 }
  );
  const medicalDiscountAmount = calculateDiscountAmount(
    medicalDiscountType,
    medicalDiscountValue,
    discountGroupSubtotals.medical
  );
  const retailDiscountAmount = calculateDiscountAmount(
    retailDiscountType,
    retailDiscountValue,
    discountGroupSubtotals.retail
  );
  const afterCategoryDiscounts = Math.max(0, afterItemDiscounts - medicalDiscountAmount - retailDiscountAmount);
  let discountAmount = 0;
  if (discountType === "percentage") {
    discountAmount = (afterCategoryDiscounts * (Number(discountValue) || 0)) / 100;
  } else if (discountType === "fixed") {
    discountAmount = Number(discountValue) || 0;
  }
  discountAmount = Math.min(discountAmount, afterCategoryDiscounts);
  const totalDiscountAmount = itemDiscountAmount + medicalDiscountAmount + retailDiscountAmount + discountAmount;
  const totalAmount = Math.max(0, afterCategoryDiscounts - discountAmount);

  const numPaid = paidAmount === "" ? totalAmount : Number(paidAmount) || 0;
  const changeAmount = Math.max(0, numPaid - totalAmount);

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      alert("Please enter customer name.");
      return;
    }
    if (saleItemsList.length === 0) {
      alert("Please add at least one item or service to the invoice.");
      return;
    }

    setSavingSale(true);
    try {
      const payload = {
        customerName,
        customerPhone,
        ownerId: selectedOwnerId ? parseInt(selectedOwnerId) : null,
        petName,
        items: saleItemsList,
        discountType,
        discountValue,
        medicalDiscountType,
        medicalDiscountValue,
        retailDiscountType,
        retailDiscountValue,
        discountAmount: totalDiscountAmount,
        itemDiscountAmount,
        overallDiscountAmount: discountAmount,
        totalAmount,
        paidAmount: numPaid,
        changeAmount,
        paymentMethod,
        paymentReference,
        paymentStatus: numPaid >= totalAmount ? "Paid" : "Due",
        doctorOrStaff,
        notes,
      };

      const res = await fetch(editingSaleId ? `/api/sales/${editingSaleId}` : "/api/sales", {
        method: editingSaleId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok) {
        setShowNewSaleModal(false);
        setEditingSaleId(null);
        fetchSales();
        // Immediately open print receipt view for this newly created sale!
        if (data.sale) {
          setViewSale({ ...data.sale, items: data.items });
        }
      } else {
        alert(data.error || "Failed to create invoice.");
      }
    } catch {
      alert("Error creating sale. Please check database connection.");
    } finally {
      setSavingSale(false);
    }
  };

  const handleViewReceipt = async (saleId: number) => {
    try {
      const res = await fetch(`/api/sales/${saleId}`);
      const data = await res.json();
      if (res.ok) {
        setViewSale({ ...data.sale, items: data.items });
      } else {
        alert("Failed to load invoice details.");
      }
    } catch {
      alert("Network error loading invoice.");
    }
  };

  const handleDeleteSale = async (saleId: number, invoiceNumber: string) => {
    if (!confirm(`Are you sure you want to delete invoice ${invoiceNumber}? Inventory quantities will be restored.`)) {
      return;
    }
    const scrollY = window.scrollY;
    try {
      const res = await fetch(`/api/sales/${saleId}`, { method: "DELETE" });
      if (res.ok) {
        setSalesList((current) => current.filter((sale) => sale.id !== saleId));
        requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: "auto" }));
      } else {
        alert("Failed to delete invoice.");
      }
    } catch {
      alert("Error deleting invoice.");
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1a2f5e]">Sales & Revenue</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Clinic billing, invoicing, operational expenses, and real-time revenue reports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportData}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm"
          >
            <Download size={16} />
            Export (.xlsx)
          </button>
          <button
            onClick={openNewExpense}
            className="flex items-center gap-1.5 bg-[#1a2f5e] hover:bg-blue-900 text-white px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm"
          >
            <Wallet size={16} />
            Record Expense
          </button>
          <button
            onClick={openNewSale}
            className="flex items-center justify-center gap-1.5 bg-[#1a7f7f] text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-teal-700 transition-colors shadow-sm"
          >
            <Plus size={16} />
            New Sale / Bill
          </button>
        </div>
      </div>

      {/* Database Error Banner */}
      {dbError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-amber-900">Database Connection Notice</p>
            <p className="mt-0.5 text-xs text-amber-700">{dbError}</p>
          </div>
        </div>
      )}

      {/* Date Filter Bar */}
      <div className="bg-white p-3 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2 text-gray-700 font-semibold text-xs uppercase tracking-wider">
          <Filter size={15} className="text-[#1a7f7f]" />
          <span>Date Filter:</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "All Time" },
            { id: "today", label: "Today" },
            { id: "week", label: "This Week" },
            { id: "month", label: "This Month" },
            { id: "custom", label: "Custom Range" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setDateFilter(item.id as typeof dateFilter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                dateFilter === item.id
                  ? "bg-[#1a2f5e] text-white shadow-xs"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {dateFilter === "custom" && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="border border-gray-300 rounded-md px-2 py-1 text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
            <span className="text-gray-400">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="border border-gray-300 rounded-md px-2 py-1 text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
          </div>
        )}
      </div>

      {/* Real-Time Revenue Performance Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Net Revenue Hero Card */}
        <div className="bg-gradient-to-br from-[#1a2f5e] to-[#243d78] text-white p-4 sm:p-5 rounded-2xl shadow-sm col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-teal-200 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Revenue</span>
            <DollarSign size={18} />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            ৳{periodNetRevenue.toFixed(2)}
          </p>
          <p className="text-[11px] text-teal-200 mt-1 font-medium">
            (Sales - Discounts) - Expenses
          </p>
        </div>

        {/* Total sales */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-indigo-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Total Sales</span>
            <ShoppingBag size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-800">৳{summary.totalRevenue}</p>
          <p className="text-xs text-gray-400 mt-1">All-time combined sales</p>
        </div>

        {/* Pet food, litter & accessories sales */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Pet Food &amp; Accessories</span>
            <TrendingUp size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-800">৳{summary.petFoodAccessoriesRevenue}</p>
          <p className="text-xs text-gray-400 mt-1">All-time retail sales</p>
        </div>

        {/* Pet food & accessories discounts */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Pet Food &amp; Accessories Discounts</span>
            <Percent size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-amber-600">৳{periodRetailDiscounts.toFixed(2)}</p>
          <p className="text-xs text-gray-400 mt-1">Selected period · retail group only</p>
        </div>

        {/* Pet food & accessories net sales */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="flex items-center justify-between text-emerald-700 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Pet Food &amp; Accessories Net Sales</span>
            <TrendingUp size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-emerald-700">৳{periodRetailNetSales.toFixed(2)}</p>
          <p className="text-xs text-gray-400 mt-1">Selected period · after discounts</p>
        </div>

        {/* Medical services & drugs sales */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-blue-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Medical &amp; Drugs</span>
            <Receipt size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-800">৳{summary.medicalServicesDrugsRevenue}</p>
          <p className="text-xs text-gray-400 mt-1">All-time medical sales</p>
        </div>

        {/* Medical & drugs discounts */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-blue-200 shadow-sm">
          <div className="flex items-center justify-between text-blue-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Medical &amp; Drugs Discounts</span>
            <Percent size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-amber-600">৳{periodMedicalDiscounts.toFixed(2)}</p>
          <p className="text-xs text-gray-400 mt-1">Selected period · medical group only</p>
        </div>

        {/* Medical & drugs net sales */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-blue-200 shadow-sm">
          <div className="flex items-center justify-between text-blue-700 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Medical &amp; Drugs Net Sales</span>
            <Receipt size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-blue-700">৳{periodMedicalNetSales.toFixed(2)}</p>
          <p className="text-xs text-gray-400 mt-1">Selected period · after discounts</p>
        </div>

        {/* Total Expenses */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-rose-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Expenses</span>
            <ArrowDownRight size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-rose-600">৳{periodExpenses.toFixed(2)}</p>
          <p className="text-xs text-gray-400 mt-1">{filteredExpenses.length} Records</p>
        </div>

        {/* Today's Revenue */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-teal-600 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Today&apos;s Revenue</span>
            <Calendar size={18} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-800">৳{summary.todayRevenue}</p>
          <p className="text-xs text-gray-400 mt-1">Today&apos;s collections</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 gap-4">
        <button
          onClick={() => setActiveTab("sales")}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === "sales"
              ? "border-[#1a7f7f] text-[#1a7f7f]"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          <Receipt size={17} />
          <span>Invoices &amp; Billing</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            activeTab === "sales" ? "bg-teal-100 text-teal-800" : "bg-gray-100 text-gray-600"
          }`}>
            {filteredSales.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("expenses")}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${
            activeTab === "expenses"
              ? "border-[#1a7f7f] text-[#1a7f7f]"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          <Wallet size={17} />
          <span>Operational Expenses</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            activeTab === "expenses" ? "bg-teal-100 text-teal-800" : "bg-gray-100 text-gray-600"
          }`}>
            {filteredExpenses.length}
          </span>
        </button>
      </div>

      {activeTab === "sales" ? (
        <>
          {/* Search and Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search by invoice #, customer name, phone, or pet name..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 bg-white shadow-sm"
              />
              {query && (
                <button onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Sales History Table */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 size={30} className="animate-spin text-teal-600" />
              </div>
            ) : filteredSales.length === 0 ? (
              <div className="text-center py-16">
                <ShoppingBag size={40} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-600 font-medium text-sm">No sales or invoices recorded for this period</p>
                <p className="text-gray-400 text-xs mt-1">
                  Click &quot;New Sale / Bill&quot; to create your first invoice
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Invoice</th>
                      <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Customer &amp; Pet</th>
                      <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide hidden md:table-cell">Date</th>
                      <th className="text-right py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Discount</th>
                      <th className="text-right py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Total</th>
                      <th className="text-center py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide hidden sm:table-cell">Status</th>
                      <th className="text-center py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredSales.map((sale) => (
                      <tr key={sale.id} className="hover:bg-gray-50 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-gray-800 text-xs font-mono">{sale.invoiceNumber}</p>
                          <p className="text-xs text-gray-400 mt-0.5">{sale.paymentMethod}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-gray-800">{sale.customerName}</p>
                          <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                            {sale.customerPhone && <span>{sale.customerPhone}</span>}
                            {sale.petName && (
                              <span className="bg-teal-50 text-teal-700 px-1.5 py-0.2 rounded text-[11px] font-medium">
                                🐾 {sale.petName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-gray-500 hidden md:table-cell">
                          {formatDate(sale.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {Number(sale.discountAmount) > 0 ? (
                            <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">
                              -৳{sale.discountAmount}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-xs">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-gray-900">
                          ৳{sale.totalAmount}
                        </td>
                        <td className="py-3.5 px-4 text-center hidden sm:table-cell">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              sale.paymentStatus === "Paid"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {sale.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleViewReceipt(sale.id)}
                              title="View / Print Invoice"
                              className="p-1.5 text-gray-500 hover:text-[#1a7f7f] hover:bg-teal-50 rounded-lg transition-colors"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              onClick={() => openEditSale(sale.id)}
                              title="Edit Invoice"
                              className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              onClick={() => handleDeleteSale(sale.id, sale.invoiceNumber)}
                              title="Delete / Cancel Sale"
                              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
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
            )}
          </div>
        </>
      ) : (
        /* Expenses Table */
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          {expensesLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 size={30} className="animate-spin text-teal-600" />
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="text-center py-16">
              <Wallet size={40} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-600 font-medium text-sm">No operational expenses recorded for this period</p>
              <p className="text-gray-400 text-xs mt-1">
                Click &quot;Record Expense&quot; to log clinic rent, utilities, salaries, or supplies
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Date</th>
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Category</th>
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Description</th>
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide hidden sm:table-cell">Paid To</th>
                    <th className="text-right py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Amount</th>
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide hidden md:table-cell">Notes</th>
                    <th className="text-center py-3.5 px-4 text-xs font-semibold text-gray-600 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredExpenses.map((expense) => (
                    <tr key={expense.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-gray-800 text-xs whitespace-nowrap">
                        {expense.date}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-[#1a2f5e] border border-blue-100">
                          {expense.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-gray-800 font-medium">
                        {expense.description || "—"}
                      </td>
                      <td className="py-3.5 px-4 text-gray-600 text-xs hidden sm:table-cell">
                        {expense.paidTo || "—"}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-rose-600 whitespace-nowrap">
                        -৳{Number(expense.amount).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4 text-gray-500 text-xs hidden md:table-cell max-w-xs truncate">
                        {expense.notes || "—"}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => openEditExpense(expense)}
                          title="Edit Expense"
                          className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteExpense(expense.id)}
                          title="Delete Expense"
                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ───── Modal: Record Expense ───── */}
      {showExpenseModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md my-6 animate-fade-in overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-5 border-b bg-gradient-to-r from-[#1a2f5e] to-rose-700 text-white">
              <div className="flex items-center gap-2.5">
                <Wallet className="w-5 h-5" />
                <h2 className="text-lg font-bold">{editingExpenseId ? "Edit Operational Expense" : "Record Operational Expense"}</h2>
              </div>
              <button
                onClick={() => setShowExpenseModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Category *</label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Amount (৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Paid To / Vendor</label>
                <input
                  type="text"
                  placeholder="e.g. Landlord, Electric Board, Medical Supplier"
                  value={expenseForm.paidTo}
                  onChange={(e) => setExpenseForm({ ...expenseForm, paidTo: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly clinic rent, gauze and cotton, staff tea"
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Notes / Voucher Reference</label>
                <textarea
                  rows={2}
                  placeholder="Optional voucher # or additional details"
                  value={expenseForm.notes}
                  onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
              </div>

              <div className="pt-3 border-t flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-5 py-2 bg-[#1a2f5e] hover:bg-blue-900 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {savingExpense && <Loader2 size={13} className="animate-spin" />}
                  {editingExpenseId ? "Update Expense" : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───── Modal: New Sale / Billing ───── */}
      {showNewSaleModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-6 animate-fade-in overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-5 border-b bg-gradient-to-r from-[#1a2f5e] to-[#1a7f7f] text-white">
              <div className="flex items-center gap-2.5">
                <Receipt className="w-5 h-5" />
                <h2 className="text-lg font-bold">{editingSaleId ? "Edit Sale & Invoice" : "New Sale & Invoice"}</h2>
              </div>
              <button
                onClick={() => setShowNewSaleModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateSale} className="p-5 overflow-y-auto space-y-6 flex-1 text-sm">
              {/* Customer Information */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1a2f5e] mb-3 flex items-center gap-1.5">
                  <User size={14} /> Customer & Patient Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Select Registered Customer</label>
                    <select
                      value={selectedOwnerId}
                      onChange={(e) => handleSelectCustomer(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"
                    >
                      <option value="">-- Walk-in / Unregistered --</option>
                      {owners.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.phone})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Customer Name *</label>
                    <input
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Rahim Ullah"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Phone Number</label>
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 01700000000"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Pet / Animal Name</label>
                    <input
                      value={petName}
                      onChange={(e) => setPetName(e.target.value)}
                      placeholder="e.g. Fluffy (Cat) or Deshi Cow #2"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Attending Doctor</label>
                    <select
                      value={doctorOrStaff}
                      onChange={(e) => setDoctorOrStaff(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"
                    >
                      {DOCTORS.map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Items / Services Selector */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1a2f5e] flex items-center gap-1.5">
                    <ShoppingBag size={14} /> Billed Items & Services
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={barcodeInput}
                      onChange={(event) => setBarcodeInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          scanBarcode();
                        }
                      }}
                      placeholder="Scan barcode"
                      className="w-28 sm:w-36 text-xs border border-gray-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-teal-500"
                      aria-label="Scan barcode"
                    />

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setInventoryPickerOpen((open) => !open);
                          setServicePickerOpen(false);
                          setInventorySearch("");
                        }}
                        className="text-xs border border-teal-300 bg-teal-50 text-teal-800 rounded-lg px-2.5 py-1.5 font-medium hover:bg-teal-100"
                      >
                        + Add From Inventory...
                      </button>
                      {inventoryPickerOpen && (
                        <div className="absolute right-0 z-30 mt-1 w-[280px] max-w-[calc(100vw-2rem)] rounded-xl border border-teal-200 bg-white p-2 shadow-xl">
                          <div className="relative">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-teal-600" />
                            <input
                              autoFocus
                              value={inventorySearch}
                              onChange={(event) => setInventorySearch(event.target.value)}
                              placeholder="Search inventory..."
                              className="w-full rounded-lg border border-gray-300 py-2 pl-8 pr-3 text-xs focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                            />
                          </div>
                          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                            {inventoryItems
                              .filter((inv) => {
                                const query = inventorySearch.trim().toLowerCase();
                                return !query || inv.name.toLowerCase().includes(query) || inv.category.toLowerCase().includes(query) || (inv.barcode || "").toLowerCase().includes(query);
                              })
                              .slice(0, 20)
                              .map((inv) => (
                                <button
                                  type="button"
                                  key={inv.id}
                                  onClick={() => {
                                    addInventoryProduct(String(inv.id));
                                    setInventoryPickerOpen(false);
                                  }}
                                  disabled={inv.quantity <= 0}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <span className="min-w-0 truncate font-medium text-teal-900">{inv.name}</span>
                                  <span className="shrink-0 text-[10px] text-gray-500">{inv.quantity} · ৳{inv.sellingPrice || "0.00"}</span>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setServicePickerOpen((open) => !open);
                          setInventoryPickerOpen(false);
                          setServiceSearch("");
                        }}
                        className="text-xs border border-blue-300 bg-blue-50 text-blue-800 rounded-lg px-2.5 py-1.5 font-medium hover:bg-blue-100"
                      >
                        + Add Clinic Service...
                      </button>
                      {servicePickerOpen && (
                        <div className="absolute right-0 z-30 mt-1 w-[280px] max-w-[calc(100vw-2rem)] rounded-xl border border-blue-200 bg-white p-2 shadow-xl">
                          <div className="relative">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-600" />
                            <input
                              autoFocus
                              value={serviceSearch}
                              onChange={(event) => setServiceSearch(event.target.value)}
                              placeholder="Search clinic services..."
                              className="w-full rounded-lg border border-gray-300 py-2 pl-8 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </div>
                          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                            {clinicServices
                              .filter((service) => {
                                const query = serviceSearch.trim().toLowerCase();
                                return !query || service.name.toLowerCase().includes(query);
                              })
                              .map((service) => (
                                <button
                                  type="button"
                                  key={service.id}
                                  onClick={() => {
                                    addService(service.name);
                                    setServicePickerOpen(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-blue-50"
                                >
                                  <span className="min-w-0 truncate font-medium text-blue-900">{service.name}</span>
                                  <span className="shrink-0 text-[10px] font-semibold text-blue-700">৳{service.fee}</span>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {saleItemsList.length === 0 ? (
                  <div className="border border-dashed border-gray-300 rounded-xl p-6 text-center text-gray-400 text-xs">
                    No items added yet. Click &quot;Add From Inventory&quot; or &quot;Add Clinic Service&quot; above.
                  </div>
                ) : (
                  <div className="space-y-2 border border-gray-200 rounded-xl p-3 bg-gray-50/50">
                    {saleItemsList.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row items-start sm:items-center gap-2 bg-white p-3 rounded-lg border border-gray-200"
                      >
                        <div className="flex-1 w-full sm:w-auto">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateItem(idx, "name", e.target.value)}
                            className="w-full text-xs font-semibold text-gray-800 border-none focus:ring-0 p-0"
                            placeholder="Item or service name"
                          />
                          <span className="text-[10px] text-gray-400 capitalize">
                            Type: {item.itemType} {item.inventoryId ? "(Auto-deducts stock)" : ""}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-gray-400">Qty:</span>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity}
                              onChange={(e) => updateItem(idx, "quantity", Math.max(1, parseInt(e.target.value) || 1))}
                              className="w-14 border border-gray-300 rounded px-2 py-1 text-xs text-center focus:outline-none focus:ring-1 focus:ring-teal-400"
                            />
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="text-xs text-gray-400">Price ৳:</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.unitPrice}
                              onChange={(e) => updateItem(idx, "unitPrice", parseFloat(e.target.value) || 0)}
                              className="w-20 border border-gray-300 rounded px-2 py-1 text-xs text-right focus:outline-none focus:ring-1 focus:ring-teal-400"
                            />
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="text-xs text-gray-400">Disc %:</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={item.discountPercentage}
                              onChange={(e) => updateItem(idx, "discountPercentage", Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                              className="w-16 border border-amber-300 rounded px-2 py-1 text-xs text-right focus:outline-none focus:ring-1 focus:ring-amber-400"
                            />
                          </div>

                          <div className="w-20 text-right font-bold text-xs text-gray-800">
                            ৳{((Number(item.unitPrice) || 0) * (Number(item.quantity) || 1)).toFixed(2)}
                          </div>

                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="text-red-400 hover:text-red-600 p-1"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Discount Calculation Section */}
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 mb-3 flex items-center gap-1.5">
                  <Percent size={14} /> Category Discounts & Concessions
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {
                      key: "medical",
                      label: "Medical & Drugs",
                      type: medicalDiscountType,
                      setType: setMedicalDiscountType,
                      value: medicalDiscountValue,
                      setValue: setMedicalDiscountValue,
                      amount: medicalDiscountAmount,
                      subtotal: discountGroupSubtotals.medical,
                    },
                    {
                      key: "retail",
                      label: "Pet Food, Litter & Accessories",
                      type: retailDiscountType,
                      setType: setRetailDiscountType,
                      value: retailDiscountValue,
                      setValue: setRetailDiscountValue,
                      amount: retailDiscountAmount,
                      subtotal: discountGroupSubtotals.retail,
                    },
                  ].map((group) => (
                    <div key={group.key} className="rounded-lg border border-amber-200 bg-white p-3">
                      <label className="block text-xs font-medium text-gray-700 mb-1">{group.label}</label>
                      <select
                        value={group.type}
                        onChange={(event) => group.setType(event.target.value as "none" | "percentage" | "fixed")}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      >
                        <option value="none">No Discount</option>
                        <option value="percentage">Percentage (%)</option>
                        <option value="fixed">Fixed Amount (৳)</option>
                      </select>
                      {group.type !== "none" && (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          max={group.type === "percentage" ? 100 : group.subtotal}
                          value={group.value || ""}
                          onChange={(event) => group.setValue(
                            group.type === "percentage"
                              ? Math.min(100, Math.max(0, parseFloat(event.target.value) || 0))
                              : Math.max(0, parseFloat(event.target.value) || 0)
                          )}
                          placeholder={group.type === "percentage" ? "Discount %" : "Discount amount"}
                          aria-label={`${group.label} discount`}
                          className="mt-2 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      )}
                      <p className="mt-2 text-xs text-amber-700">
                        Applied: -৳{group.amount.toFixed(2)}
                      </p>
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Additional Overall Discount</label>
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as "none" | "percentage" | "fixed")}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    >
                      <option value="none">No Discount</option>
                      <option value="percentage">Percentage (%) Concession</option>
                      <option value="fixed">Fixed Amount (৳ Concession)</option>
                    </select>
                  </div>

                  {discountType !== "none" && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        {discountType === "percentage" ? "Discount Percentage (%)" : "Discount Amount (৳)"}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        max={discountType === "percentage" ? 100 : subtotal}
                        value={discountValue || ""}
                        onChange={(e) => setDiscountValue(
                          discountType === "percentage"
                            ? Math.min(100, Math.max(0, parseFloat(e.target.value) || 0))
                            : Math.max(0, parseFloat(e.target.value) || 0)
                        )}
                        placeholder="0"
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  )}

                  <div className="flex flex-col justify-center rounded-lg border border-amber-200 bg-white p-3">
                    <span className="text-xs text-gray-500">Overall concession applied:</span>
                    <span className="text-base font-bold text-amber-700">-৳{discountAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Bill Summary & Payment Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t pt-4">
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1a2f5e] flex items-center gap-1.5">
                    <CreditCard size={14} /> Payment Details
                  </h3>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Payment Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"
                    >
                      <option>Cash</option>
                      <option>bKash</option>
                      <option>Nagad</option>
                      <option>Debit / Credit Card</option>
                      <option>Bank Transfer</option>
                      <option>Due / Unpaid</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Amount Given (৳)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder={`৳${totalAmount.toFixed(2)}`}
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Change Return</label>
                      <div className="px-3 py-2 bg-gray-100 rounded-lg font-bold text-sm text-gray-800">
                        ৳{changeAmount.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {(paymentMethod === "bKash" || paymentMethod === "Nagad" || paymentMethod === "Debit / Credit Card" || paymentMethod === "Bank Transfer") && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Transaction ID / Last Digits
                      </label>
                      <input
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="Enter transaction ID or last 4 digits"
                        maxLength={100}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Notes / Instructions</label>
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Next follow-up in 7 days"
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                    />
                  </div>
                </div>

                {/* Final Bill Summary Card */}
                <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 flex flex-col justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-3">Invoice Calculation</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between text-gray-600">
                      <span>Subtotal:</span>
                      <span className="font-semibold">৳{subtotal.toFixed(2)}</span>
                    </div>
                    {itemDiscountAmount > 0 && (
                      <div className="flex justify-between text-amber-600">
                        <span>Item discounts:</span>
                        <span className="font-semibold">-৳{itemDiscountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    {medicalDiscountAmount > 0 && (
                      <div className="flex justify-between text-amber-600">
                        <span>Medical &amp; drugs discount:</span>
                        <span className="font-semibold">-৳{medicalDiscountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    {retailDiscountAmount > 0 && (
                      <div className="flex justify-between text-amber-600">
                        <span>Pet food &amp; accessories discount:</span>
                        <span className="font-semibold">-৳{retailDiscountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-amber-600">
                        <span>Additional overall discount:</span>
                        <span className="font-semibold">-৳{discountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="border-t pt-2 flex justify-between text-base font-extrabold text-[#1a2f5e]">
                      <span>Grand Total:</span>
                      <span className="text-xl text-[#1a7f7f]">৳{totalAmount.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-5">
                    <button
                      type="button"
                      onClick={() => setShowNewSaleModal(false)}
                      className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-100 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingSale}
                      className="flex-1 py-2.5 bg-[#1a7f7f] text-white rounded-xl text-sm font-bold hover:bg-teal-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 shadow"
                    >
                      {savingSale ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}
                      {editingSaleId ? "Save Changes" : "Complete & Print"}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───── Printable Receipt / Invoice Modal ───── */}
      {viewSale && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-4 animate-fade-in overflow-hidden">
            {/* Action Bar (Not printed) */}
            <div className="flex items-center justify-between p-4 bg-gray-100 border-b print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-600">Invoice Preview</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1a7f7f] text-white rounded-lg text-xs font-semibold hover:bg-teal-700 transition-colors"
                >
                  <Printer size={14} /> Print Receipt
                </button>
                <button
                  onClick={() => setViewSale(null)}
                  className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-200"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Printable Receipt Paper */}
            <div id="printable-receipt" className="p-6 bg-white text-gray-800 space-y-4">
              {/* Header with Logo */}
              <div className="flex items-center gap-3 border-b pb-4">
                <Image src="/logo.jpg" alt="Logo" width={56} height={56} className="rounded-full object-cover" />
                <div>
                  <h2 className="text-lg font-bold text-[#1a2f5e]">Shahporan Pet &amp; Vet Care</h2>
                  <p className="text-[11px] text-gray-500">BIDC Point, near Inaya&apos;s Cafe, Shahporan, Sylhet</p>
                  <p className="text-[11px] text-gray-500">📞 01521765716 | Veterinary Healthcare</p>
                </div>
              </div>

              {/* Invoice Meta */}
              <div className="grid grid-cols-2 text-xs border-b pb-3 gap-2">
                <div>
                  <p className="text-gray-400 uppercase text-[10px] font-semibold">Invoice Number</p>
                  <p className="font-mono font-bold text-gray-800">{viewSale.invoiceNumber}</p>
                </div>
                <div className="text-right">
                  <p className="text-gray-400 uppercase text-[10px] font-semibold">Date &amp; Time</p>
                  <p className="text-gray-700">{formatDate(viewSale.createdAt)}</p>
                </div>
                <div>
                  <p className="text-gray-400 uppercase text-[10px] font-semibold">Customer</p>
                  <p className="font-semibold text-gray-800">{viewSale.customerName}</p>
                  {viewSale.customerPhone && <p className="text-gray-500">{viewSale.customerPhone}</p>}
                </div>
                <div className="text-right">
                  <p className="text-gray-400 uppercase text-[10px] font-semibold">Patient / Pet</p>
                  <p className="font-semibold text-teal-700">{viewSale.petName ? `🐾 ${viewSale.petName}` : "—"}</p>
                  {viewSale.doctorOrStaff && <p className="text-[10px] text-gray-500">{viewSale.doctorOrStaff}</p>}
                </div>
              </div>

              {/* Items Table */}
              <div className="py-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-gray-500 text-[10px] uppercase font-semibold">
                      <th className="text-left py-1.5">Item / Service</th>
                      <th className="text-center py-1.5">Qty</th>
                      <th className="text-right py-1.5">Price</th>
                      <th className="text-right py-1.5">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {viewSale.items?.map((it, i) => (
                      <tr key={i}>
                        <td className="py-2 text-gray-800 font-medium">{it.name}</td>
                        <td className="py-2 text-center text-gray-600">{it.quantity}</td>
                        <td className="py-2 text-right text-gray-600">৳{it.unitPrice}</td>
                        <td className="py-2 text-right font-semibold text-gray-800">৳{it.totalPrice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <div className="border-t pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal:</span>
                  <span>৳{viewSale.subtotal}</span>
                </div>
                {Number(viewSale.itemDiscountAmount) > 0 && (
                  <div className="flex justify-between text-amber-600">
                    <span>Item discounts:</span>
                    <span>-৳{viewSale.itemDiscountAmount}</span>
                  </div>
                )}
                {Number(viewSale.medicalDiscountAmount) > 0 && (
                  <div className="flex justify-between text-amber-600">
                    <span>Medical &amp; drugs discount:</span>
                    <span>-৳{viewSale.medicalDiscountAmount}</span>
                  </div>
                )}
                {Number(viewSale.retailDiscountAmount) > 0 && (
                  <div className="flex justify-between text-amber-600">
                    <span>Pet food &amp; accessories discount:</span>
                    <span>-৳{viewSale.retailDiscountAmount}</span>
                  </div>
                )}
                {Number(viewSale.overallDiscountAmount) > 0 && (
                  <div className="flex justify-between text-amber-600">
                    <span>Additional overall discount:</span>
                    <span>-৳{viewSale.overallDiscountAmount}</span>
                  </div>
                )}
                {Number(viewSale.discountAmount) > 0 && (
                  <div className="flex justify-between text-amber-700 font-semibold">
                    <span>Total discount:</span>
                    <span>-৳{viewSale.discountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold text-[#1a2f5e] border-t pt-1.5">
                  <span>Total Paid:</span>
                  <span className="text-teal-700 font-black">৳{viewSale.totalAmount}</span>
                </div>
                <div className="flex justify-between text-[11px] text-gray-500 pt-1">
                  <span>Payment Method: {viewSale.paymentMethod}</span>
                  <span className="font-semibold text-emerald-700">{viewSale.paymentStatus}</span>
                </div>
                {viewSale.paymentReference && (
                  <div className="text-[11px] text-gray-500">
                    Transaction ID / Last Digits: <span className="font-semibold">{viewSale.paymentReference}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="border-t pt-3 text-center text-[10px] text-gray-400 space-y-0.5">
                <p>Healthy Animals, Happier Lives</p>
                <p>Thank you for choosing Shahporan Pet &amp; Vet Care!</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
