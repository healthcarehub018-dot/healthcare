/**
 * Shop demo seed — Meals & Pharmacy storefront.
 *
 * Creates clearly-labelled demo catalogue rows so the storefront, cart,
 * checkout, prescription and payment flows can be exercised end to end.
 * Every row is upserted by its unique key, so re-running is safe.
 *
 * All demo imagery lives in `public/shop/` (free Unsplash stock photos).
 * Replace catalogue data from Admin → Shop once real products exist.
 *
 * Run against a DEVELOPMENT database only:
 *   DATABASE_URL=... npx tsx prisma/seed-shop.ts
 *   (or `npm run seed:shop` with the intended env loaded)
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function json(value: unknown): string {
  return JSON.stringify(value);
}

/** Monday 00:00 of the current week (local time). */
function currentWeekStart(): Date {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday
  const diff = day === 0 ? 6 : day - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - diff);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function addDays(date: Date, days: number): Date {
  const out = new Date(date);
  out.setDate(out.getDate() + days);
  return out;
}

function isoWeekSlug(start: Date): string {
  const date = new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((date.getTime() - firstThursday.getTime()) / 86400000 - 3 + 7) / 7
    );
  return `${date.getUTCFullYear()}-w${String(week).padStart(2, "0")}`;
}

const mealCategories = [
  { slug: "breakfast", name: "Breakfast", description: "Start the day right", sortOrder: 1 },
  { slug: "lunch", name: "Lunch", description: "Balanced midday plates", sortOrder: 2 },
  { slug: "dinner", name: "Dinner", description: "Light evening meals", sortOrder: 3 },
  { slug: "snacks", name: "Snacks", description: "Fresh between-meal bites", sortOrder: 4 },
];

interface MealSeed {
  slug: string;
  name: string;
  category: string;
  description: string;
  image: string;
  pricePaise: number;
  servingSize: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  dietaryLabels: string[];
  ingredients: string[];
  allergens: string[];
  storageInfo: string;
  heatingInfo: string;
  featured?: boolean;
}

const meals: MealSeed[] = [
  {
    slug: "berry-avocado-toast",
    name: "Berry Avocado Toast",
    category: "breakfast",
    description:
      "Toasted whole-grain bread topped with smashed avocado, fresh berries and a light seed sprinkle.",
    image: "/shop/meals/avocado-toast.webp",
    pricePaise: 16900,
    servingSize: "1 serving (220 g)",
    calories: 320,
    proteinG: 9,
    carbsG: 34,
    fatG: 17,
    dietaryLabels: ["Vegetarian"],
    ingredients: ["Whole-grain bread", "Avocado", "Mixed berries", "Pumpkin seeds", "Lemon", "Salt"],
    allergens: ["Gluten"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours of delivery.",
    heatingInfo: "Serve chilled or toast the bread for 60 seconds before topping.",
    featured: true,
  },
  {
    slug: "wholegrain-pancakes",
    name: "Whole Grain Pancakes",
    category: "breakfast",
    description:
      "Soft whole-grain pancakes served with a light drizzle of honey and seasonal fruit.",
    image: "/shop/meals/pancakes.webp",
    pricePaise: 18900,
    servingSize: "1 serving (250 g)",
    calories: 380,
    proteinG: 12,
    carbsG: 58,
    fatG: 11,
    dietaryLabels: ["Vegetarian"],
    ingredients: ["Whole-grain flour", "Milk", "Egg", "Honey", "Seasonal fruit", "Baking powder"],
    allergens: ["Gluten", "Milk", "Egg"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Microwave 40–60 seconds or toast on a dry pan for 1 minute per side.",
  },
  {
    slug: "berry-yogurt-parfait",
    name: "Berry Yogurt Parfait",
    category: "breakfast",
    description:
      "Layered low-fat yogurt with rolled oats, granola and a compote of mixed berries.",
    image: "/shop/meals/fruit-parfait.webp",
    pricePaise: 15900,
    servingSize: "1 serving (200 g)",
    calories: 260,
    proteinG: 14,
    carbsG: 40,
    fatG: 6,
    dietaryLabels: ["Vegetarian", "Gluten Free"],
    ingredients: ["Low-fat yogurt", "Rolled oats", "Granola", "Mixed berries", "Honey"],
    allergens: ["Milk", "Oats"],
    storageInfo: "Keep refrigerated at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Do not heat. Serve chilled.",
  },
  {
    slug: "garden-salad-bowl",
    name: "Garden Salad Bowl",
    category: "lunch",
    description:
      "Crisp lettuce, cucumber, cherry tomato, carrot and sprouts with a herbed dressing on the side.",
    image: "/shop/meals/veg-salad-bowl.webp",
    pricePaise: 21900,
    servingSize: "1 serving (320 g)",
    calories: 340,
    proteinG: 11,
    carbsG: 30,
    fatG: 19,
    dietaryLabels: ["Vegetarian", "Gluten Free", "Dairy Free"],
    ingredients: ["Lettuce", "Cucumber", "Cherry tomato", "Carrot", "Sprouts", "Olive oil", "Lemon", "Herbs"],
    allergens: [],
    storageInfo: "Refrigerate at 2–4 °C. Best consumed within 12 hours of delivery.",
    heatingInfo: "Serve chilled. Add dressing just before eating.",
    featured: true,
  },
  {
    slug: "grilled-salmon-plate",
    name: "Grilled Salmon Plate",
    category: "lunch",
    description:
      "Grilled salmon fillet with roasted vegetables and a wedge of lemon.",
    image: "/shop/meals/grilled-salmon.webp",
    pricePaise: 34900,
    servingSize: "1 serving (380 g)",
    calories: 480,
    proteinG: 42,
    carbsG: 24,
    fatG: 24,
    dietaryLabels: ["Gluten Free", "Dairy Free"],
    ingredients: ["Salmon fillet", "Broccoli", "Carrot", "Olive oil", "Lemon", "Black pepper", "Salt"],
    allergens: ["Fish"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Reheat in a covered pan for 3–4 minutes, or microwave 60–90 seconds.",
    featured: true,
  },
  {
    slug: "paneer-salad-plate",
    name: "Paneer Salad Plate",
    category: "lunch",
    description:
      "Grilled paneer cubes over a bed of fresh greens, corn and cherry tomato.",
    image: "/shop/meals/paneer-salad.webp",
    pricePaise: 27900,
    servingSize: "1 serving (340 g)",
    calories: 420,
    proteinG: 24,
    carbsG: 26,
    fatG: 25,
    dietaryLabels: ["Vegetarian", "Gluten Free", "High Protein"],
    ingredients: ["Paneer", "Lettuce", "Corn", "Cherry tomato", "Olive oil", "Lemon", "Pepper"],
    allergens: ["Milk"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Serve chilled or lightly warm the paneer for 30 seconds.",
  },
  {
    slug: "tomato-basil-pasta",
    name: "Tomato Basil Pasta",
    category: "dinner",
    description:
      "Penne tossed in a slow-cooked tomato and basil sauce with a finish of herbs.",
    image: "/shop/meals/pasta.webp",
    pricePaise: 24900,
    servingSize: "1 serving (350 g)",
    calories: 450,
    proteinG: 15,
    carbsG: 72,
    fatG: 11,
    dietaryLabels: ["Vegetarian"],
    ingredients: ["Penne pasta", "Tomato", "Basil", "Garlic", "Olive oil", "Onion", "Herbs"],
    allergens: ["Gluten"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Microwave 90 seconds, stirring halfway.",
  },
  {
    slug: "grilled-chicken-platter",
    name: "Grilled Chicken Platter",
    category: "dinner",
    description:
      "Herb-marinated grilled chicken breast served with a side of roasted vegetables.",
    image: "/shop/meals/grilled-chicken.webp",
    pricePaise: 32900,
    servingSize: "1 serving (400 g)",
    calories: 460,
    proteinG: 48,
    carbsG: 22,
    fatG: 19,
    dietaryLabels: ["Gluten Free", "High Protein", "Dairy Free"],
    ingredients: ["Chicken breast", "Zucchini", "Capsicum", "Olive oil", "Lemon", "Mixed herbs", "Salt"],
    allergens: [],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Reheat in a covered pan for 3–4 minutes, or microwave 60–90 seconds.",
    featured: true,
  },
  {
    slug: "vegetable-stirfry-bowl",
    name: "Vegetable Stir-Fry Bowl",
    category: "dinner",
    description:
      "Seasonal vegetables stir-fried in a light soy-ginger sauce with steamed rice.",
    image: "/shop/meals/stirfry.webp",
    pricePaise: 23900,
    servingSize: "1 serving (360 g)",
    calories: 390,
    proteinG: 12,
    carbsG: 66,
    fatG: 9,
    dietaryLabels: ["Vegan", "Dairy Free"],
    ingredients: ["Rice", "Broccoli", "Carrot", "Capsicum", "Soy sauce", "Ginger", "Garlic", "Sesame oil"],
    allergens: ["Soy", "Sesame"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Microwave 90 seconds, stirring halfway.",
  },
  {
    slug: "buddha-bowl",
    name: "Buddha Bowl",
    category: "lunch",
    description:
      "Roasted chickpeas, quinoa, avocado and greens with a tahini dressing.",
    image: "/shop/meals/buddha-bowl.webp",
    pricePaise: 25900,
    servingSize: "1 serving (350 g)",
    calories: 430,
    proteinG: 17,
    carbsG: 54,
    fatG: 17,
    dietaryLabels: ["Vegan", "Gluten Free", "Dairy Free"],
    ingredients: ["Quinoa", "Chickpeas", "Avocado", "Mixed greens", "Tahini", "Lemon", "Cumin"],
    allergens: ["Sesame"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Serve chilled or warm the bowl for 45 seconds.",
  },
  {
    slug: "fresh-berry-cup",
    name: "Fresh Berry Cup",
    category: "snacks",
    description:
      "A cup of freshly washed seasonal berries, ready to eat.",
    image: "/shop/meals/berries.webp",
    pricePaise: 12900,
    servingSize: "1 serving (150 g)",
    calories: 90,
    proteinG: 2,
    carbsG: 20,
    fatG: 1,
    dietaryLabels: ["Vegan", "Gluten Free", "Dairy Free", "Low Calorie"],
    ingredients: ["Strawberry", "Blueberry", "Raspberry"],
    allergens: [],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 12 hours.",
    heatingInfo: "Do not heat. Serve chilled.",
  },
  {
    slug: "mixed-veg-platter",
    name: "Mixed Vegetable Platter",
    category: "dinner",
    description:
      "A generous platter of seasonal vegetables, lightly seasoned and roasted.",
    image: "/shop/meals/veg-platter.webp",
    pricePaise: 22900,
    servingSize: "1 serving (330 g)",
    calories: 310,
    proteinG: 10,
    carbsG: 42,
    fatG: 12,
    dietaryLabels: ["Vegan", "Gluten Free", "Dairy Free"],
    ingredients: ["Sweet potato", "Broccoli", "Carrot", "Beetroot", "Olive oil", "Rosemary", "Salt"],
    allergens: [],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Reheat in an oven or air fryer for 3 minutes, or microwave 60 seconds.",
  },
  {
    slug: "grilled-protein-sandwich",
    name: "Grilled Protein Sandwich",
    category: "lunch",
    description:
      "Grilled whole-grain sandwich with a protein filling and fresh vegetables.",
    image: "/shop/meals/sandwich.webp",
    pricePaise: 19900,
    servingSize: "1 serving (240 g)",
    calories: 370,
    proteinG: 22,
    carbsG: 44,
    fatG: 12,
    dietaryLabels: ["Vegetarian", "High Protein"],
    ingredients: ["Whole-grain bread", "Cheese", "Lettuce", "Tomato", "Cucumber", "Mustard"],
    allergens: ["Gluten", "Milk"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Toast for 60–90 seconds for best texture.",
  },
  {
    slug: "wholewheat-margherita",
    name: "Whole Wheat Margherita",
    category: "dinner",
    description:
      "Whole-wheat base with tomato, mozzarella and fresh basil.",
    image: "/shop/meals/burger.webp",
    pricePaise: 26900,
    servingSize: "1 serving (300 g)",
    calories: 470,
    proteinG: 20,
    carbsG: 58,
    fatG: 18,
    dietaryLabels: ["Vegetarian"],
    ingredients: ["Whole-wheat flour", "Tomato", "Mozzarella", "Basil", "Olive oil", "Yeast"],
    allergens: ["Gluten", "Milk"],
    storageInfo: "Refrigerate at 2–4 °C. Consume within 24 hours.",
    heatingInfo: "Bake at 180 °C for 4 minutes, or microwave 60 seconds.",
  },
];

const mealPlans = [
  {
    slug: "starter-3-meals",
    name: "Starter Pack — 3 Meals",
    description: "Try the kitchen with three single meals of your choice.",
    mealsCount: 3,
    pricePaise: 54900,
    schedule: "ONE_TIME",
    sortOrder: 1,
  },
  {
    slug: "weekly-7-meals",
    name: "Weekly Wellness Plan — 7 Meals",
    description: "One week of balanced meals delivered on a fixed schedule.",
    mealsCount: 7,
    pricePaise: 159900,
    schedule: "WEEKLY",
    sortOrder: 2,
    featured: true,
  },
  {
    slug: "weekly-14-meals",
    name: "Weekly Wellness Plan — 14 Meals",
    description: "Two weeks of meals with a per-meal saving over single orders.",
    mealsCount: 14,
    pricePaise: 309900,
    schedule: "WEEKLY",
    sortOrder: 3,
  },
];

const productCategories = [
  { slug: "prescription-medicines", name: "Prescription Medicines", sortOrder: 1 },
  { slug: "otc-medicines", name: "OTC Medicines", sortOrder: 2 },
  { slug: "healthcare-essentials", name: "Healthcare Essentials", sortOrder: 3 },
  { slug: "personal-care", name: "Personal Care", sortOrder: 4 },
  { slug: "skincare", name: "Skincare", sortOrder: 5 },
  { slug: "hair-care", name: "Hair Care", sortOrder: 6 },
  { slug: "wellness", name: "Wellness", sortOrder: 7 },
];

interface ProductSeed {
  slug: string;
  name: string;
  category: string;
  description: string;
  image: string;
  pricePaise: number;
  mrpPaise?: number;
  brand?: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
  packSize?: string;
  composition?: string;
  rxRequired?: boolean;
  restricted?: boolean;
  stock: number;
  storageInfo?: string;
  safetyInfo?: string;
  featured?: boolean;
}

const products: ProductSeed[] = [
  {
    slug: "azithromycin-500-mg-tablets",
    name: "Azithromycin 500 mg Tablets",
    category: "prescription-medicines",
    description:
      "Prescription medicine. A valid prescription must be uploaded and verified by our pharmacist before this order can be dispatched.",
    image: "/shop/products/tablets.webp",
    pricePaise: 11800,
    genericName: "Azithromycin",
    strength: "500 mg",
    dosageForm: "Tablet",
    packSize: "Strip of 5",
    composition: "Azithromycin (as dihydrate) 500 mg",
    rxRequired: true,
    stock: 120,
    storageInfo: "Store below 25 °C in a dry place, protected from light.",
    safetyInfo: "Prescription only. Use strictly as directed by a registered medical practitioner.",
    featured: true,
  },
  {
    slug: "metformin-500-mg-tablets",
    name: "Metformin 500 mg Tablets",
    category: "prescription-medicines",
    description:
      "Prescription medicine. Requires prescription upload and pharmacist verification before dispatch.",
    image: "/shop/products/pills.webp",
    pricePaise: 8900,
    genericName: "Metformin",
    strength: "500 mg",
    dosageForm: "Tablet",
    packSize: "Strip of 15",
    composition: "Metformin hydrochloride 500 mg",
    rxRequired: true,
    stock: 200,
    storageInfo: "Store below 25 °C in a dry place.",
    safetyInfo: "Prescription only. Use strictly as directed by a registered medical practitioner.",
  },
  {
    slug: "atorvastatin-10-mg-tablets",
    name: "Atorvastatin 10 mg Tablets",
    category: "prescription-medicines",
    description:
      "Prescription medicine. Requires prescription upload and pharmacist verification before dispatch.",
    image: "/shop/products/capsules.webp",
    pricePaise: 15600,
    genericName: "Atorvastatin",
    strength: "10 mg",
    dosageForm: "Tablet",
    packSize: "Strip of 10",
    composition: "Atorvastatin (as calcium trihydrate) 10 mg",
    rxRequired: true,
    stock: 90,
    storageInfo: "Store below 25 °C, protected from moisture.",
    safetyInfo: "Prescription only. Use strictly as directed by a registered medical practitioner.",
  },
  {
    slug: "tramadol-50-mg-tablets-restricted",
    name: "Tramadol 50 mg Tablets (Restricted)",
    category: "prescription-medicines",
    description:
      "Restricted medicine — not eligible for online sale. Enquiry only; contact the pharmacy for guidance.",
    image: "/shop/products/medicine-bottles.webp",
    pricePaise: 13200,
    genericName: "Tramadol",
    strength: "50 mg",
    dosageForm: "Tablet",
    packSize: "Strip of 10",
    composition: "Tramadol hydrochloride 50 mg",
    rxRequired: true,
    restricted: true,
    stock: 0,
    safetyInfo: "Restricted product. Not available for online purchase.",
  },
  {
    slug: "paracetamol-500-mg-tablets",
    name: "Paracetamol 500 mg Tablets",
    category: "otc-medicines",
    description:
      "Over-the-counter tablet strip. Read the pack label before use.",
    image: "/shop/products/pills.webp",
    pricePaise: 3200,
    genericName: "Paracetamol",
    strength: "500 mg",
    dosageForm: "Tablet",
    packSize: "Strip of 15",
    composition: "Paracetamol 500 mg",
    stock: 500,
    storageInfo: "Store below 25 °C in a dry place.",
    safetyInfo: "Do not exceed the dose stated on the pack label.",
  },
  {
    slug: "ors-rehydration-sachets",
    name: "ORS Rehydration Sachets",
    category: "otc-medicines",
    description:
      "Oral rehydration salt sachets for preparing a drinking solution as directed on the pack.",
    image: "/shop/products/medicine-bottles.webp",
    pricePaise: 8500,
    packSize: "Pack of 6",
    composition: "WHO-formulated oral rehydration salts",
    stock: 300,
    storageInfo: "Store in a dry place below 30 °C.",
    safetyInfo: "Prepare exactly as directed on the pack.",
  },
  {
    slug: "crepe-bandage-10-cm",
    name: "Crepe Bandage 10 cm",
    category: "healthcare-essentials",
    description: "Reusable crepe bandage for general support and firm wrapping.",
    image: "/shop/products/pharmacy-shelf.webp",
    pricePaise: 9900,
    packSize: "1 roll (10 cm × 4 m)",
    stock: 150,
    storageInfo: "Store in a clean, dry place.",
    safetyInfo: "For external use only. Do not wrap too tightly.",
  },
  {
    slug: "digital-thermometer",
    name: "Digital Thermometer",
    category: "healthcare-essentials",
    description: "Fast-read digital thermometer with fever alert and memory.",
    image: "/shop/products/pharmacy-shelf.webp",
    pricePaise: 34900,
    packSize: "1 unit",
    stock: 60,
    storageInfo: "Store with the cap on, away from direct sunlight.",
    safetyInfo: "For personal use only. Clean before and after each use.",
    featured: true,
  },
  {
    slug: "antiseptic-liquid-200-ml",
    name: "Antiseptic Liquid 200 ml",
    category: "healthcare-essentials",
    description: "Topical antiseptic liquid for cleaning minor cuts and grazes.",
    image: "/shop/products/medicine-bottles.webp",
    pricePaise: 12900,
    packSize: "200 ml",
    composition: "Povidone iodine 5% w/v",
    stock: 180,
    storageInfo: "Store below 30 °C, away from direct sunlight.",
    safetyInfo: "For external use only. Avoid contact with eyes.",
  },
  {
    slug: "nourishing-body-lotion",
    name: "Nourishing Body Lotion",
    category: "personal-care",
    description: "Everyday body lotion for dry skin, with a light non-greasy finish.",
    image: "/shop/products/cosmetics.webp",
    pricePaise: 27900,
    brand: "Suzzmed Care",
    packSize: "400 ml",
    stock: 120,
    storageInfo: "Store below 30 °C.",
    safetyInfo: "For external use only. Discontinue if irritation occurs.",
  },
  {
    slug: "hand-sanitiser-500-ml",
    name: "Hand Sanitiser 500 ml",
    category: "personal-care",
    description: "Alcohol-based hand sanitising gel for on-the-go hygiene.",
    image: "/shop/products/supplements.webp",
    pricePaise: 14900,
    brand: "Suzzmed Care",
    packSize: "500 ml",
    stock: 220,
    storageInfo: "Store below 30 °C, away from flame.",
    safetyInfo: "Flammable. Keep away from fire. For external use only.",
  },
  {
    slug: "moisturising-face-cream",
    name: "Moisturising Face Cream",
    category: "skincare",
    description: "Daily facial moisturiser for normal to dry skin.",
    image: "/shop/products/skincare-cream.webp",
    pricePaise: 29900,
    brand: "Suzzmed Care",
    packSize: "50 g",
    stock: 90,
    storageInfo: "Store below 30 °C with the lid closed.",
    safetyInfo: "For external use only. Avoid contact with eyes.",
    featured: true,
  },
  {
    slug: "vitamin-c-face-serum",
    name: "Vitamin C Face Serum",
    category: "skincare",
    description: "Lightweight facial serum for a bright, even-looking complexion.",
    image: "/shop/products/skincare-serum.webp",
    pricePaise: 49900,
    brand: "Suzzmed Care",
    packSize: "30 ml",
    stock: 70,
    storageInfo: "Store below 30 °C, away from direct sunlight.",
    safetyInfo: "For external use only. Patch test before first use.",
  },
  {
    slug: "daily-care-shampoo",
    name: "Daily Care Shampoo",
    category: "hair-care",
    description: "Gentle everyday shampoo suitable for all hair types.",
    image: "/shop/products/cosmetics.webp",
    pricePaise: 24900,
    brand: "Suzzmed Care",
    packSize: "200 ml",
    stock: 140,
    storageInfo: "Store below 30 °C.",
    safetyInfo: "Avoid contact with eyes. Rinse thoroughly if contact occurs.",
  },
  {
    slug: "daily-multivitamin-30-tablets",
    name: "Daily Multivitamin — 30 Tablets",
    category: "wellness",
    description:
      "Daily multivitamin supplement. Nutraceutical product — not a medicine.",
    image: "/shop/products/supplements.webp",
    pricePaise: 39900,
    brand: "Suzzmed Care",
    packSize: "30 tablets",
    composition:
      "Vitamins A, C, D, E, B-complex; Zinc; Magnesium (per serving as labelled)",
    stock: 110,
    storageInfo: "Store below 30 °C in a dry place.",
    safetyInfo: "Food supplement. Not a substitute for a varied diet.",
    featured: true,
  },
  {
    slug: "omega-3-capsules-30",
    name: "Omega-3 Capsules — 30",
    category: "wellness",
    description: "Omega-3 fatty acid supplement in easy-to-swallow capsules.",
    image: "/shop/products/capsules.webp",
    pricePaise: 44900,
    brand: "Suzzmed Care",
    packSize: "30 capsules",
    composition: "Fish oil concentrate providing EPA & DHA (per capsule as labelled)",
    stock: 85,
    storageInfo: "Store below 30 °C, protected from light.",
    safetyInfo: "Food supplement. Not a substitute for a varied diet.",
  },
];

const deliveryZones = [
  {
    pincode: "110001",
    area: "New Delhi — Connaught Place",
    deliveryFeePaise: 4900,
    freeDeliveryThresholdPaise: 99900,
    minOrderPaise: 19900,
    etaDays: 2,
  },
  {
    pincode: "400001",
    area: "Mumbai — Fort",
    deliveryFeePaise: 5900,
    freeDeliveryThresholdPaise: 129900,
    minOrderPaise: 19900,
    etaDays: 3,
  },
  {
    pincode: "560001",
    area: "Bengaluru — Central",
    deliveryFeePaise: 4900,
    freeDeliveryThresholdPaise: 99900,
    minOrderPaise: 19900,
    etaDays: 2,
  },
];

const discounts = [
  {
    code: "WELCOME10",
    description: "10% off your first order over ₹499",
    type: "PERCENT",
    value: 10,
    minOrderPaise: 49900,
  },
  {
    code: "FLAT100",
    description: "₹100 off orders over ₹1,499",
    type: "FLAT",
    value: 10000,
    minOrderPaise: 149900,
  },
];

const storeSettings: Array<{ key: string; value: string }> = [
  { key: "store_enabled", value: "true" },
  { key: "store_currency", value: "INR" },
  { key: "store_delivery_days", value: "Mon–Sat" },
  { key: "store_cutoff_time", value: "18:00" },
  { key: "store_min_order_paise", value: "19900" },
  { key: "store_payment_upi_id", value: "suzzmed-demo@ybl" },
  { key: "store_payment_bank_name", value: "Demo Bank (replace in Admin)" },
  { key: "store_payment_account", value: "000000000000 (replace in Admin)" },
  { key: "store_payment_ifsc", value: "DEMO0000123 (replace in Admin)" },
  { key: "store_support_phone", value: "" },
  { key: "store_whatsapp_number", value: "916386520232" },
];

async function seedMealCategories() {
  for (let index = 0; index < mealCategories.length; index++) {
    const category = mealCategories[index];
    await prisma.mealCategory.upsert({
      where: { slug: category.slug },
      create: {
        slug: category.slug,
        name: category.name,
        description: category.description,
        sortOrder: category.sortOrder,
        visible: true,
      },
      update: {
        name: category.name,
        description: category.description,
        sortOrder: category.sortOrder,
      },
    });
    if (process.env.SHOP_SEED_DEBUG) console.log(`  meal category ${index + 1}: ${category.slug}`);
  }
}

async function seedMeals() {
  for (const meal of meals) {
    await prisma.meal.upsert({
      where: { slug: meal.slug },
      create: {
        slug: meal.slug,
        name: meal.name,
        description: meal.description,
        image: meal.image,
        pricePaise: meal.pricePaise,
        servingSize: meal.servingSize,
        calories: meal.calories,
        proteinG: meal.proteinG,
        carbsG: meal.carbsG,
        fatG: meal.fatG,
        dietaryLabels: json(meal.dietaryLabels),
        ingredients: json(meal.ingredients),
        allergens: json(meal.allergens),
        storageInfo: meal.storageInfo,
        heatingInfo: meal.heatingInfo,
        availability: "AVAILABLE",
        featured: Boolean(meal.featured),
        active: true,
        sortOrder: 0,
        category: { connect: { slug: meal.category } },
      },
      update: {
        name: meal.name,
        description: meal.description,
        image: meal.image,
        pricePaise: meal.pricePaise,
        servingSize: meal.servingSize,
        calories: meal.calories,
        proteinG: meal.proteinG,
        carbsG: meal.carbsG,
        fatG: meal.fatG,
        dietaryLabels: json(meal.dietaryLabels),
        ingredients: json(meal.ingredients),
        allergens: json(meal.allergens),
        storageInfo: meal.storageInfo,
        heatingInfo: meal.heatingInfo,
        featured: Boolean(meal.featured),
        active: true,
        category: { connect: { slug: meal.category } },
      },
    });
  }
  console.log(`  meals: ${meals.length}`);
}

async function seedMealPlans() {
  for (let index = 0; index < mealPlans.length; index++) {
    const plan = mealPlans[index];
    await prisma.mealPlan.upsert({
      where: { slug: plan.slug },
      create: {
        slug: plan.slug,
        name: plan.name,
        description: plan.description,
        mealsCount: plan.mealsCount,
        pricePaise: plan.pricePaise,
        schedule: plan.schedule,
        subscriptionEnabled: false, // stays off until a recurring-payment flow exists
        availability: "AVAILABLE",
        featured: Boolean((plan as { featured?: boolean }).featured),
        active: true,
        sortOrder: plan.sortOrder,
      },
      update: {
        name: plan.name,
        description: plan.description,
        mealsCount: plan.mealsCount,
        pricePaise: plan.pricePaise,
        schedule: plan.schedule,
        subscriptionEnabled: false,
        featured: Boolean((plan as { featured?: boolean }).featured),
        sortOrder: plan.sortOrder,
        active: true,
      },
    });
    if (process.env.SHOP_SEED_DEBUG) console.log(`  meal plan ${index + 1}: ${plan.slug}`);
  }
  console.log(`  meal plans: ${mealPlans.length}`);
}

async function seedWeeklyMenu() {
  const weekStart = currentWeekStart();
  const weekEnd = addDays(weekStart, 6);
  const slug = isoWeekSlug(weekStart);
  const cutoff = new Date(weekStart);
  cutoff.setDate(cutoff.getDate() + 5); // Saturday
  cutoff.setHours(18, 0, 0, 0);

  const menu = await prisma.weeklyMenu.upsert({
    where: { slug },
    create: {
      slug,
      title: `Week of ${weekStart.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`,
      weekStart,
      weekEnd,
      orderCutoffAt: cutoff,
      deliveryFrom: addDays(weekStart, 1),
      deliveryTo: addDays(weekStart, 3),
      status: "PUBLISHED",
    },
    update: {
      weekStart,
      weekEnd,
      orderCutoffAt: cutoff,
      deliveryFrom: addDays(weekStart, 1),
      deliveryTo: addDays(weekStart, 3),
      status: "PUBLISHED",
    },
  });

  const menuPlan = meals.slice(0, 10);
  const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];
  for (let index = 0; index < menuPlan.length; index++) {
    const meal = menuPlan[index];
    const mealRow = await prisma.meal.findUnique({ where: { slug: meal.slug } });
    if (!mealRow) continue;
    const existing = await prisma.weeklyMenuItem.findUnique({
      where: { menuId_mealId: { menuId: menu.id, mealId: mealRow.id } },
    });
    if (!existing) {
      await prisma.weeklyMenuItem.create({
        data: {
          menuId: menu.id,
          mealId: mealRow.id,
          day: days[index % days.length],
          sortOrder: index,
        },
      });
    }
  }
  console.log(`  weekly menu: ${slug} (${menuPlan.length} items)`);
}

async function seedProductCategories() {
  for (const category of productCategories) {
    await prisma.productCategory.upsert({
      where: { slug: category.slug },
      create: {
        slug: category.slug,
        name: category.name,
        sortOrder: category.sortOrder,
        visible: true,
      },
      update: { name: category.name, sortOrder: category.sortOrder },
    });
  }
  console.log(`  product categories: ${productCategories.length}`);
}

async function seedProducts() {
  for (const product of products) {
    const data = {
      name: product.name,
      description: product.description,
      image: product.image,
      pricePaise: product.pricePaise,
      mrpPaise: product.mrpPaise ?? null,
      brand: product.brand ?? null,
      genericName: product.genericName ?? null,
      strength: product.strength ?? null,
      dosageForm: product.dosageForm ?? null,
      packSize: product.packSize ?? null,
      manufacturer: null, // demo rows carry no manufacturer; filled in by admin
      composition: product.composition ?? null,
      rxRequired: Boolean(product.rxRequired),
      restricted: Boolean(product.restricted),
      manageStock: true,
      stock: product.stock,
      storageInfo: product.storageInfo ?? null,
      safetyInfo: product.safetyInfo ?? null,
      availability: product.restricted ? "OUT_OF_STOCK" : "IN_STOCK",
      featured: Boolean(product.featured),
      active: true,
      sortOrder: 0,
      category: { connect: { slug: product.category } },
    };
    await prisma.product.upsert({
      where: { slug: product.slug },
      create: { slug: product.slug, ...data },
      update: data,
    });
  }
  console.log(`  products: ${products.length}`);
}

async function seedDeliveryZones() {
  for (const zone of deliveryZones) {
    await prisma.deliveryZone.upsert({
      where: { pincode: zone.pincode },
      create: { ...zone, active: true },
      update: {
        area: zone.area,
        deliveryFeePaise: zone.deliveryFeePaise,
        freeDeliveryThresholdPaise: zone.freeDeliveryThresholdPaise,
        minOrderPaise: zone.minOrderPaise,
        etaDays: zone.etaDays,
        active: true,
      },
    });
  }
  console.log(`  delivery zones: ${deliveryZones.length}`);
}

async function seedDiscounts() {
  for (const discount of discounts) {
    await prisma.discount.upsert({
      where: { code: discount.code },
      create: {
        code: discount.code,
        description: discount.description,
        type: discount.type,
        value: discount.value,
        minOrderPaise: discount.minOrderPaise,
        active: true,
      },
      update: {
        description: discount.description,
        type: discount.type,
        value: discount.value,
        minOrderPaise: discount.minOrderPaise,
        active: true,
      },
    });
  }
  console.log(`  discounts: ${discounts.length}`);
}

async function seedStoreSettings() {
  for (const setting of storeSettings) {
    await prisma.siteSetting.upsert({
      where: { key: setting.key },
      create: { key: setting.key, value: setting.value },
      update: {}, // never overwrite an admin-edited value on re-seed
    });
  }
  console.log(`  store settings: ${storeSettings.length}`);
}

async function seedNavigation() {
  // One global header entry so the shop is reachable from every marketing
  // page. The homepage header uses its own hardcoded menu (unchanged).
  const targets = [
    { label: "Shop", href: "/shop", location: "HEADER", sortOrder: 8 },
    { label: "Meals", href: "/shop/meals", location: "FOOTER", sortOrder: 11 },
    { label: "Medicines", href: "/shop/medicines", location: "FOOTER", sortOrder: 12 },
  ];
  for (const target of targets) {
    const existing = await prisma.navigationItem.findFirst({
      where: { href: target.href, location: target.location },
    });
    if (existing) {
      await prisma.navigationItem.update({
        where: { id: existing.id },
        data: { label: target.label, visible: true },
      });
    } else {
      await prisma.navigationItem.create({
        data: { ...target, visible: true, sortOrder: target.sortOrder },
      });
    }
  }
  console.log(`  navigation items: ${targets.length}`);
}

async function main() {
  console.log("Seeding Suzzmed shop demo catalogue...");
  await seedMealCategories();
  await seedMeals();
  await seedMealPlans();
  await seedWeeklyMenu();
  await seedProductCategories();
  await seedProducts();
  await seedDeliveryZones();
  await seedDiscounts();
  await seedStoreSettings();
  await seedNavigation();
  console.log("Shop seed complete.");
}

main()
  .catch((error) => {
    console.error("Shop seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
