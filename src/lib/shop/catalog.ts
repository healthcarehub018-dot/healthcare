/**
 * Catalogue queries — meals, products, weekly menu, search.
 *
 * All listing queries are database-side: filters, sorting and pagination run
 * in Postgres (Prisma `where` + `orderBy` + `skip/take`), so the full
 * catalogue is never shipped to the serverless function.
 */
import { prisma } from "@/lib/db";
import type { Meal, Prisma, Product } from "@prisma/client";

export type MealSort = "featured" | "price-asc" | "price-desc" | "newest" | "name";
export type ProductSort = "featured" | "price-asc" | "price-desc" | "newest" | "name";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface MealQuery {
  category?: string;
  q?: string; // free-text search
  diet?: string; // dietary label e.g. "Vegan"
  minPricePaise?: number;
  maxPricePaise?: number;
  availability?: string;
  featured?: boolean;
  sort?: MealSort;
  page?: number;
  pageSize?: number;
}

export interface ProductQuery {
  category?: string;
  q?: string; // alias for search
  rxRequired?: boolean;
  minPricePaise?: number;
  maxPricePaise?: number;
  availability?: string;
  featured?: boolean;
  search?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
}

const DEFAULT_PAGE_SIZE = 12;

function pagination(page?: number, pageSize?: number) {
  const size = Math.min(Math.max(pageSize ?? DEFAULT_PAGE_SIZE, 1), 48);
  const current = Math.max(page ?? 1, 1);
  return { size, current, skip: (current - 1) * size };
}

function orderBySort(
  sort: string | undefined
): Prisma.MealOrderByWithRelationInput[] | Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case "price-asc":
      return [{ pricePaise: "asc" }];
    case "price-desc":
      return [{ pricePaise: "desc" }];
    case "newest":
      return [{ createdAt: "desc" }];
    case "name":
      return [{ name: "asc" }];
    case "featured":
    default:
      return [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }];
  }
}

/** JSON array fields are stored as text; parse defensively. */
export function parseJsonArray(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mealShape<
  T extends { dietaryLabels?: string; ingredients?: string; allergens?: string },
>(row: T): T & { dietaryLabels: string[]; ingredients: string[]; allergens: string[] } {
  return {
    ...row,
    dietaryLabels: parseJsonArray(row.dietaryLabels),
    ingredients: parseJsonArray(row.ingredients),
    allergens: parseJsonArray(row.allergens),
  };
}

export type MealShape = Omit<Meal, "dietaryLabels" | "ingredients" | "allergens"> & {
  dietaryLabels: string[];
  ingredients: string[];
  allergens: string[];
  category?: { name: string; slug: string } | null;
};

export async function listMeals(query: MealQuery = {}): Promise<Page<MealShape>> {
  const { size, current, skip } = pagination(query.page, query.pageSize);

  const where: Prisma.MealWhereInput = {
    active: true,
    availability: query.availability ?? { not: "DRAFT" },
  };
  if (query.category) where.category = { slug: query.category };
  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: "insensitive" } },
      { description: { contains: query.q, mode: "insensitive" } },
      { ingredients: { contains: query.q, mode: "insensitive" } },
    ];
  }
  if (query.diet) where.dietaryLabels = { contains: `"${query.diet}"` };
  if (query.featured !== undefined) where.featured = query.featured;
  if (query.minPricePaise !== undefined || query.maxPricePaise !== undefined) {
    where.pricePaise = {
      ...(query.minPricePaise !== undefined ? { gte: query.minPricePaise } : {}),
      ...(query.maxPricePaise !== undefined ? { lte: query.maxPricePaise } : {}),
    };
  }

  const [rows, total] = await Promise.all([
    prisma.meal.findMany({
      where,
      include: { category: { select: { name: true, slug: true } } },
      orderBy: orderBySort(query.sort) as Prisma.MealOrderByWithRelationInput[],
      skip,
      take: size,
    }),
    prisma.meal.count({ where }),
  ]);

  return {
    items: rows.map(mealShape),
    total,
    page: current,
    pageSize: size,
    totalPages: Math.max(1, Math.ceil(total / size)),
  };
}

export type ProductShape = Product & {
  category?: { name: string; slug: string } | null;
};

export async function listProducts(query: ProductQuery = {}): Promise<Page<ProductShape>> {
  const { size, current, skip } = pagination(query.page, query.pageSize);

  const where: Prisma.ProductWhereInput = {
    active: true,
    availability: query.availability ?? { not: "DRAFT" },
  };
  if (query.category) where.category = { slug: query.category };
  if (query.rxRequired !== undefined) where.rxRequired = query.rxRequired;
  if (query.featured !== undefined) where.featured = query.featured;
  const search = query.search ?? query.q;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { brand: { contains: search, mode: "insensitive" } },
      { genericName: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }
  if (query.minPricePaise !== undefined || query.maxPricePaise !== undefined) {
    where.pricePaise = {
      ...(query.minPricePaise !== undefined ? { gte: query.minPricePaise } : {}),
      ...(query.maxPricePaise !== undefined ? { lte: query.maxPricePaise } : {}),
    };
  }

  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { category: { select: { name: true, slug: true } } },
      orderBy: orderBySort(query.sort) as Prisma.ProductOrderByWithRelationInput[],
      skip,
      take: size,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    items: rows,
    total,
    page: current,
    pageSize: size,
    totalPages: Math.max(1, Math.ceil(total / size)),
  };
}

export async function getMealBySlug(slug: string) {
  const row = await prisma.meal.findFirst({
    where: { slug, active: true },
    include: { category: true },
  });
  return row ? mealShape(row) : null;
}

export async function getProductBySlug(slug: string) {
  const row = await prisma.product.findFirst({
    where: { slug, active: true },
    include: { category: true },
  });
  return row;
}

/**
 * All active slugs — used by `generateStaticParams` so detail pages are
 * prerendered and ISR-cached instead of rendered per request. Returns []
 * on any failure so a transient DB error never breaks the build; unknown
 * slugs still render on demand (`dynamicParams` stays enabled).
 */
export async function listMealSlugs(): Promise<string[]> {
  try {
    const rows = await prisma.meal.findMany({
      where: { active: true },
      select: { slug: true },
    });
    return rows.map((r) => r.slug);
  } catch (error) {
    console.error("Failed to list meal slugs:", error);
    return [];
  }
}

export async function listProductSlugs(): Promise<string[]> {
  try {
    const rows = await prisma.product.findMany({
      where: { active: true },
      select: { slug: true },
    });
    return rows.map((r) => r.slug);
  } catch (error) {
    console.error("Failed to list product slugs:", error);
    return [];
  }
}

/** Resolve a line item for cart operations. Accepts id or slug. Returns null when not sellable. */
export async function resolveLineItem(itemType: "MEAL" | "PRODUCT", itemId: string) {
  if (itemType === "MEAL") {
    const meal = await prisma.meal.findFirst({
      where: { OR: [{ id: itemId }, { slug: itemId }], active: true },
      select: {
        id: true,
        slug: true,
        name: true,
        image: true,
        pricePaise: true,
        availability: true,
        featured: true,
      },
    });
    if (!meal) return null;
    return {
      itemType: "MEAL" as const,
      id: meal.id,
      slug: meal.slug,
      name: meal.name,
      image: meal.image,
      pricePaise: meal.pricePaise,
      available: meal.availability === "AVAILABLE",
      unavailableReason: meal.availability === "SOLD_OUT" ? "Sold out" : "Not available",
      stock: null as number | null,
      stockLimited: false,
      rxRequired: false,
      restricted: false,
    };
  }
  const product = await prisma.product.findFirst({
    where: { OR: [{ id: itemId }, { slug: itemId }], active: true },
    select: {
      id: true,
      slug: true,
      name: true,
      image: true,
      pricePaise: true,
      availability: true,
      manageStock: true,
      stock: true,
      rxRequired: true,
      restricted: true,
    },
  });
  if (!product) return null;
  const outOfStock =
    product.availability === "OUT_OF_STOCK" ||
    (product.manageStock && product.stock <= 0);
  return {
    itemType: "PRODUCT" as const,
    id: product.id,
    slug: product.slug,
    name: product.name,
    image: product.image,
    pricePaise: product.pricePaise,
    available: !outOfStock && !product.restricted,
    unavailableReason: product.restricted
      ? "Restricted product — not available online"
      : outOfStock
        ? "Out of stock"
        : "Not available",
    stock: product.manageStock ? product.stock : null,
    stockLimited: product.manageStock,
    rxRequired: product.rxRequired,
    restricted: product.restricted,
  };
}

/** Categories with published item counts (for filter sidebars + tabs). */
export async function getMealCategories() {
  const categories = await prisma.mealCategory.findMany({
    where: { visible: true },
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { meals: { where: { active: true, availability: { not: "DRAFT" } } } } } },
  });
  return categories.map((c) => ({ slug: c.slug, name: c.name, count: c._count.meals }));
}

export async function getProductCategories() {
  const categories = await prisma.productCategory.findMany({
    where: { visible: true },
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { products: { where: { active: true, availability: { not: "DRAFT" } } } } } },
  });
  return categories.map((c) => ({ slug: c.slug, name: c.name, count: c._count.products }));
}

/** Current published weekly menu with its meals. */
export async function getCurrentWeeklyMenu(now = new Date()) {
  const menu = await prisma.weeklyMenu.findFirst({
    where: {
      status: "PUBLISHED",
      weekStart: { lte: now },
      weekEnd: { gte: now },
    },
    orderBy: { weekStart: "desc" },
    include: {
      items: {
        orderBy: [{ sortOrder: "asc" }],
        include: { meal: { include: { category: true } } },
      },
    },
  });
  if (!menu) return null;
  return {
    ...menu,
    items: menu.items.map((item) => ({ day: item.day, sortOrder: item.sortOrder, meal: mealShape(item.meal) })),
  };
}

export async function getMealPlans() {
  const plans = await prisma.mealPlan.findMany({
    where: { active: true, availability: { not: "DRAFT" } },
    orderBy: { sortOrder: "asc" },
  });
  return plans;
}

/** Best sellers from real order data; falls back to featured items when empty. */
export async function getBestSellers(take = 8) {
  const fulfilled = [
    "confirmed",
    "preparing",
    "packed",
    "shipped",
    "out_for_delivery",
    "delivered",
  ];
  try {
    const grouped = await prisma.orderItem.groupBy({
      by: ["itemType", "itemId"],
      where: { order: { status: { in: fulfilled } } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take,
    });
    if (grouped.length === 0) return fallbackFeatured(take);

    const mealIds = grouped.filter((g) => g.itemType === "MEAL").map((g) => g.itemId);
    const productIds = grouped.filter((g) => g.itemType === "PRODUCT").map((g) => g.itemId);
    const [meals, products] = await Promise.all([
      mealIds.length
        ? prisma.meal.findMany({ where: { id: { in: mealIds }, active: true } })
        : Promise.resolve([]),
      productIds.length
        ? prisma.product.findMany({ where: { id: { in: productIds }, active: true } })
        : Promise.resolve([]),
    ]);
    const byId = new Map<string, { itemType: "MEAL" | "PRODUCT"; item: Meal | Product; sold: number }>();
    for (const meal of meals) byId.set(`MEAL:${meal.id}`, { itemType: "MEAL", item: meal, sold: 0 });
    for (const product of products)
      byId.set(`PRODUCT:${product.id}`, { itemType: "PRODUCT", item: product, sold: 0 });

    type BestSeller = (Meal | Product) & { itemType: "MEAL" | "PRODUCT"; sold: number };
    const results: BestSeller[] = [];
    for (const group of grouped) {
      const entry = byId.get(`${group.itemType}:${group.itemId}`);
      if (!entry) continue;
      entry.sold = group._sum.quantity ?? 0;
      results.push({ ...entry.item, itemType: entry.itemType, sold: entry.sold });
    }
    return results.length > 0 ? results : fallbackFeatured(take);
  } catch {
    return fallbackFeatured(take);
  }
}

async function fallbackFeatured(take: number) {
  const [meals, products] = await Promise.all([
    prisma.meal.findMany({
      where: { active: true, featured: true, availability: { not: "DRAFT" } },
      take,
      orderBy: { sortOrder: "asc" },
    }),
    prisma.product.findMany({
      where: { active: true, featured: true, availability: { not: "DRAFT" } },
      take,
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  return [
    ...meals.map((m) => ({ ...m, itemType: "MEAL" as const, sold: 0 })),
    ...products.map((p) => ({ ...p, itemType: "PRODUCT" as const, sold: 0 })),
  ].slice(0, take);
}

export async function getNewArrivals(take = 6) {
  const [meals, products] = await Promise.all([
    prisma.meal.findMany({
      where: { active: true, availability: { not: "DRAFT" } },
      take,
      orderBy: { createdAt: "desc" },
    }),
    prisma.product.findMany({
      where: { active: true, availability: { not: "DRAFT" } },
      take,
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return [
    ...meals.map((m) => ({ ...m, itemType: "MEAL" as const })),
    ...products.map((p) => ({ ...p, itemType: "PRODUCT" as const })),
  ]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, take);
}

export interface SearchSuggestion {
  id: string;
  type: "MEAL" | "PRODUCT";
  name: string;
  slug: string;
  image: string | null;
  pricePaise: number;
}

/** Lightweight type-ahead over meals + products (DB-side, limited). */
export async function searchSuggestions(q: string, limit = 8): Promise<SearchSuggestion[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const whereMeal: Prisma.MealWhereInput = {
    active: true,
    availability: { not: "DRAFT" },
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { dietaryLabels: { contains: term, mode: "insensitive" } },
    ],
  };
  const whereProduct: Prisma.ProductWhereInput = {
    active: true,
    availability: { not: "DRAFT" },
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { brand: { contains: term, mode: "insensitive" } },
      { genericName: { contains: term, mode: "insensitive" } },
    ],
  };
  const [meals, products] = await Promise.all([
    prisma.meal.findMany({
      where: whereMeal,
      take: limit,
      orderBy: { featured: "desc" },
      select: { id: true, name: true, slug: true, image: true, pricePaise: true },
    }),
    prisma.product.findMany({
      where: whereProduct,
      take: limit,
      orderBy: { featured: "desc" },
      select: { id: true, name: true, slug: true, image: true, pricePaise: true },
    }),
  ]);
  return [
    ...meals.map((m) => ({ ...m, type: "MEAL" as const })),
    ...products.map((p) => ({ ...p, type: "PRODUCT" as const })),
  ].slice(0, limit);
}
