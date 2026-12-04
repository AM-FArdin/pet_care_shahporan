import { db, isDbConfigured } from "@/lib/db";
import { ensureTablesExist } from "@/lib/db/init";
import { sales, saleItems, inventory } from "@/lib/db/schema";
import { desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { calculateDiscountAmount, getSaleDiscountGroup } from "@/lib/sales-discounts";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isDbConfigured || !db) {
    return NextResponse.json(
      { error: "Database not configured.", notConfigured: true },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");

  try {
    const fetchSales = async () => {
      let queryBuilder = db.select().from(sales);
      if (q) {
        queryBuilder = db
          .select()
          .from(sales)
          .where(
            or(
              like(sales.invoiceNumber, `%${q}%`),
              like(sales.customerName, `%${q}%`),
              like(sales.customerPhone, `%${q}%`),
              like(sales.petName, `%${q}%`)
            )
          ) as typeof queryBuilder;
      }
      return await queryBuilder.orderBy(desc(sales.createdAt));
    };

    let allSales;
    try {
      allSales = await fetchSales();
    } catch {
      await ensureTablesExist();
      allSales = await fetchSales();
    }

    // Calculate revenue metrics
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let totalRevenue = 0;
    let totalDiscounts = 0;
    let todayRevenue = 0;
    let monthRevenue = 0;

    for (const s of allSales) {
      const amount = Number(s.totalAmount) || 0;
      const discount = Number(s.discountAmount) || 0;
      const saleTime = new Date(s.createdAt).getTime();

      totalRevenue += amount;
      totalDiscounts += discount;

      if (saleTime >= startOfToday) todayRevenue += amount;
      if (saleTime >= startOfMonth) monthRevenue += amount;
    }

    const lineItems = await db
      .select({
        saleId: saleItems.saleId,
        itemType: saleItems.itemType,
        inventoryCategory: inventory.category,
        totalPrice: saleItems.totalPrice,
        discountAmount: saleItems.discountAmount,
      })
      .from(saleItems)
      .leftJoin(inventory, eq(saleItems.inventoryId, inventory.id));

    let petFoodAccessoriesRevenue = 0;
    let medicalServicesDrugsRevenue = 0;
    const categoryTotalsBySale = new Map<number, {
      medical: { subtotal: number; itemDiscount: number };
      retail: { subtotal: number; itemDiscount: number };
    }>();
    for (const line of lineItems) {
      const amount = Number(line.totalPrice) || 0;
      const group = getSaleDiscountGroup(line.itemType, line.inventoryCategory);
      if (group === "retail") {
        petFoodAccessoriesRevenue += amount;
      } else {
        medicalServicesDrugsRevenue += amount;
      }
      const saleTotals = categoryTotalsBySale.get(line.saleId) || {
        medical: { subtotal: 0, itemDiscount: 0 },
        retail: { subtotal: 0, itemDiscount: 0 },
      };
      saleTotals[group].subtotal += amount;
      saleTotals[group].itemDiscount += Number(line.discountAmount) || 0;
      categoryTotalsBySale.set(line.saleId, saleTotals);
    }
    const salesWithDiscountBreakdown = allSales.map((sale) => {
      const categoryTotals = categoryTotalsBySale.get(sale.id) || {
        medical: { subtotal: 0, itemDiscount: 0 },
        retail: { subtotal: 0, itemDiscount: 0 },
      };
      const medicalCategoryDiscount = Number(sale.medicalDiscountAmount) || 0;
      const retailCategoryDiscount = Number(sale.retailDiscountAmount) || 0;
      const medicalAfterCategoryDiscount = Math.max(0, categoryTotals.medical.subtotal - medicalCategoryDiscount);
      const retailAfterCategoryDiscount = Math.max(0, categoryTotals.retail.subtotal - retailCategoryDiscount);
      const remainingOverallDiscount = Math.min(
        Math.max(
          0,
          (Number(sale.discountAmount) || 0)
            - categoryTotals.medical.itemDiscount
            - categoryTotals.retail.itemDiscount
            - medicalCategoryDiscount
            - retailCategoryDiscount
        ),
        medicalAfterCategoryDiscount + retailAfterCategoryDiscount
      );
      const remainingSubtotal = medicalAfterCategoryDiscount + retailAfterCategoryDiscount;
      const medicalOverallShare = remainingSubtotal > 0
        ? remainingOverallDiscount * medicalAfterCategoryDiscount / remainingSubtotal
        : 0;
      const retailOverallShare = remainingOverallDiscount - medicalOverallShare;
      return {
        ...sale,
        medicalDiscountTotal: categoryTotals.medical.itemDiscount + medicalCategoryDiscount + medicalOverallShare,
        retailDiscountTotal: categoryTotals.retail.itemDiscount + retailCategoryDiscount + retailOverallShare,
        medicalNetRevenue: Math.max(0, medicalAfterCategoryDiscount - medicalOverallShare),
        retailNetRevenue: Math.max(0, retailAfterCategoryDiscount - retailOverallShare),
      };
    });

    return NextResponse.json({
      sales: salesWithDiscountBreakdown,
      summary: {
        totalRevenue: totalRevenue.toFixed(2),
        petFoodAccessoriesRevenue: petFoodAccessoriesRevenue.toFixed(2),
        medicalServicesDrugsRevenue: medicalServicesDrugsRevenue.toFixed(2),
        totalSalesCount: allSales.length,
        totalDiscounts: totalDiscounts.toFixed(2),
        todayRevenue: todayRevenue.toFixed(2),
        monthRevenue: monthRevenue.toFixed(2),
      },
    });
  } catch (error: unknown) {
    console.error("Error in GET /api/sales:", error);
    const message = error instanceof Error ? error.message : "Failed to fetch sales";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isDbConfigured || !db) {
    return NextResponse.json(
      { error: "Database not configured.", notConfigured: true },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const {
      customerName,
      customerPhone,
      ownerId,
      petId,
      petName,
      items,
      discountType = "none",
      discountValue = 0,
      medicalDiscountType = "none",
      medicalDiscountValue = 0,
      retailDiscountType = "none",
      retailDiscountValue = 0,
      paymentReference,
      paidAmount = 0,
      paymentMethod = "Cash",
      paymentStatus = "Paid",
      doctorOrStaff,
      notes,
    } = body;

    if (!customerName || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Customer name and at least one item are required." },
        { status: 400 }
      );
    }

    try {
      await ensureTablesExist();
    } catch (e) {
      console.warn("ensureTablesExist warning:", e);
    }

    const inventoryIds = [...new Set(items
      .map((item) => Number(item.inventoryId))
      .filter((id) => Number.isInteger(id) && id > 0))];
    const inventoryCategories = inventoryIds.length
      ? await db
        .select({ id: inventory.id, category: inventory.category })
        .from(inventory)
        .where(inArray(inventory.id, inventoryIds))
      : [];
    const categoryByInventoryId = new Map(inventoryCategories.map((item) => [item.id, item.category]));

    // Calculate subtotal and per-item discounts.
    let subtotal = 0;
    let itemDiscountAmount = 0;
    let medicalSubtotal = 0;
    let retailSubtotal = 0;
    for (const item of items) {
      const itemTotal = Number(item.unitPrice) * Number(item.quantity);
      const itemDiscountPercentage = Math.min(100, Math.max(0, Number(item.discountPercentage) || 0));
      subtotal += itemTotal;
      itemDiscountAmount += itemTotal * itemDiscountPercentage / 100;
      const afterItemDiscount = itemTotal * (1 - itemDiscountPercentage / 100);
      if (getSaleDiscountGroup(item.itemType || "product", categoryByInventoryId.get(Number(item.inventoryId))) === "retail") {
        retailSubtotal += afterItemDiscount;
      } else {
        medicalSubtotal += afterItemDiscount;
      }
    }

    const normalizeDiscountType = (type: string) =>
      type === "percentage" || type === "fixed" ? type : "none";
    const normalizedMedicalDiscountType = normalizeDiscountType(medicalDiscountType);
    const normalizedRetailDiscountType = normalizeDiscountType(retailDiscountType);
    const numMedicalDiscountValue = normalizedMedicalDiscountType === "percentage"
      ? Math.min(100, Math.max(0, Number(medicalDiscountValue) || 0))
      : Math.max(0, Number(medicalDiscountValue) || 0);
    const numRetailDiscountValue = normalizedRetailDiscountType === "percentage"
      ? Math.min(100, Math.max(0, Number(retailDiscountValue) || 0))
      : Math.max(0, Number(retailDiscountValue) || 0);
    const medicalDiscountAmount = calculateDiscountAmount(
      normalizedMedicalDiscountType,
      numMedicalDiscountValue,
      medicalSubtotal
    );
    const retailDiscountAmount = calculateDiscountAmount(
      normalizedRetailDiscountType,
      numRetailDiscountValue,
      retailSubtotal
    );

    // Apply the invoice-level discount after individual and category discounts.
    const afterItemDiscounts = Math.max(0, subtotal - itemDiscountAmount);
    const afterCategoryDiscounts = Math.max(0, afterItemDiscounts - medicalDiscountAmount - retailDiscountAmount);
    let overallDiscountAmount = 0;
    const normalizedDiscountType = normalizeDiscountType(discountType);
    const numDiscountValue = normalizedDiscountType === "percentage"
      ? Math.min(100, Math.max(0, Number(discountValue) || 0))
      : Math.max(0, Number(discountValue) || 0);
    if (normalizedDiscountType === "percentage") {
      overallDiscountAmount = (afterCategoryDiscounts * numDiscountValue) / 100;
    } else if (normalizedDiscountType === "fixed") {
      overallDiscountAmount = numDiscountValue;
    }
    overallDiscountAmount = Math.min(overallDiscountAmount, afterCategoryDiscounts);
    const discountAmount = itemDiscountAmount + medicalDiscountAmount + retailDiscountAmount + overallDiscountAmount;
    const totalAmount = Math.max(0, afterCategoryDiscounts - overallDiscountAmount);

    const numPaid = Number(paidAmount) || totalAmount;
    const changeAmount = Math.max(0, numPaid - totalAmount);

    // Generate unique invoice number
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const invoiceNumber = `INV-${dateStr}-${randomSuffix}`;

    const requestedByInventory = new Map<number, number>();
    for (const item of items) {
      if (item.inventoryId) {
        const inventoryId = parseInt(item.inventoryId);
        const quantity = parseInt(item.quantity) || 1;
        requestedByInventory.set(inventoryId, (requestedByInventory.get(inventoryId) || 0) + quantity);
      }
    }
    for (const [inventoryId, requestedQuantity] of requestedByInventory) {
      const [stockItem] = await db
        .select({ name: inventory.name, quantity: inventory.quantity, isActive: inventory.isActive })
        .from(inventory)
        .where(eq(inventory.id, inventoryId));
      if (!stockItem || !stockItem.isActive) {
        return NextResponse.json({ error: "One of the selected inventory items is no longer available." }, { status: 409 });
      }
      if (stockItem.quantity < requestedQuantity) {
        return NextResponse.json(
          { error: `Insufficient stock for ${stockItem.name}. Available: ${stockItem.quantity}, requested: ${requestedQuantity}.` },
          { status: 409 }
        );
      }
    }

    // Insert sale and get back the new row
    const [newSale] = await db
      .insert(sales)
      .values({
        invoiceNumber,
        ownerId: ownerId ? parseInt(ownerId) : null,
        customerName,
        customerPhone: customerPhone || null,
        petId: petId ? parseInt(petId) : null,
        petName: petName || null,
        subtotal: subtotal.toFixed(2),
        discountType: normalizedDiscountType,
        discountValue: numDiscountValue.toFixed(2),
        medicalDiscountType: normalizedMedicalDiscountType,
        medicalDiscountValue: numMedicalDiscountValue.toFixed(2),
        medicalDiscountAmount: medicalDiscountAmount.toFixed(2),
        retailDiscountType: normalizedRetailDiscountType,
        retailDiscountValue: numRetailDiscountValue.toFixed(2),
        retailDiscountAmount: retailDiscountAmount.toFixed(2),
        overallDiscountAmount: overallDiscountAmount.toFixed(2),
        itemDiscountAmount: itemDiscountAmount.toFixed(2),
        discountAmount: discountAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        paidAmount: numPaid.toFixed(2),
        changeAmount: changeAmount.toFixed(2),
        paymentMethod,
        paymentReference: paymentReference?.trim() || null,
        paymentStatus,
        doctorOrStaff: doctorOrStaff || null,
        notes: notes || null,
      })
      .returning();

    const saleId = newSale.id;

    // Insert line items and auto-update inventory stock
    for (const item of items) {
      const itemTotal = Number(item.unitPrice) * Number(item.quantity);
      const itemDiscountPercentage = Math.min(100, Math.max(0, Number(item.discountPercentage) || 0));
      const itemDiscount = itemTotal * itemDiscountPercentage / 100;
      await db.insert(saleItems).values({
        saleId,
        itemType: item.itemType || "product",
        inventoryId: item.inventoryId ? parseInt(item.inventoryId) : null,
        name: item.name,
        unitPrice: Number(item.unitPrice).toFixed(2),
        quantity: parseInt(item.quantity) || 1,
        discountPercentage: itemDiscountPercentage.toFixed(2),
        discountAmount: itemDiscount.toFixed(2),
        totalPrice: (itemTotal - itemDiscount).toFixed(2),
      });

      // Deduct inventory using Drizzle (PostgreSQL GREATEST)
      if (item.inventoryId) {
        try {
          const itemQty = parseInt(item.quantity) || 1;
          const invId = parseInt(item.inventoryId);
          await db
            .update(inventory)
            .set({ quantity: sql`GREATEST(0, ${inventory.quantity} - ${itemQty})` })
            .where(eq(inventory.id, invId));
        } catch (invErr) {
          console.warn("Failed to auto-deduct inventory:", invErr);
        }
      }
    }

    const createdItems = await db
      .select()
      .from(saleItems)
      .where(eq(saleItems.saleId, saleId));

    return NextResponse.json({ sale: newSale, items: createdItems }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error in POST /api/sales:", error);
    const message = error instanceof Error ? error.message : "Failed to record sale";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
