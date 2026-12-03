export const ORACLE_DEMO_MEDIA = {
  meal: {
    key: "food-meal",
    label: "Prepared meal trays",
    fallbackPath: "/demo-images/food-meal.jpg",
  },
  mealTrays: {
    key: "food-trays",
    label: "Shared kitchen trays",
    fallbackPath: "/demo-images/food-trays.jpg",
  },
  bread: {
    key: "food-bread",
    label: "Fresh bread",
    fallbackPath: "/demo-images/food-bread.jpg",
  },
  loaf: {
    key: "food-loaf",
    label: "Bakery loaves",
    fallbackPath: "/demo-images/food-loaf.jpg",
  },
  harvest: {
    key: "food-harvest",
    label: "Harvest crate",
    fallbackPath: "/demo-images/food-harvest.jpg",
  },
  vegetables: {
    key: "food-vegetables",
    label: "Fresh vegetables",
    fallbackPath: "/demo-images/food-vegetables.jpg",
  },
  yogurt: {
    key: "food-yogurt",
    label: "Yoghurt pots",
    fallbackPath: "/demo-images/food-yogurt.jpg",
  },
  kitchen: {
    key: "profile-kitchen",
    label: "Kitchen workspace",
    fallbackPath: "/demo-images/profile-kitchen.jpg",
  },
} as const;

export type OracleDemoImageKey =
  (typeof ORACLE_DEMO_MEDIA)[keyof typeof ORACLE_DEMO_MEDIA]["key"];
export type OracleUploadedImageKey =
  | `profile-upload-${string}`
  | `food-upload-${string}`;

const oracleDemoImages = Object.values(ORACLE_DEMO_MEDIA);
const ORACLE_UPLOADED_PROFILE_KEY = /^profile-upload-[a-f0-9]{32}$/;
const ORACLE_UPLOADED_FOOD_KEY = /^food-upload-[a-f0-9]{32}$/;

export function oracleMediaUrl(imageKey: OracleDemoImageKey): string {
  return `/api/oracle-media/${imageKey}`;
}

export function isOracleDemoImageKey(
  value: string
): value is OracleDemoImageKey | OracleUploadedImageKey {
  return (
    oracleDemoImages.some((image) => image.key === value) ||
    ORACLE_UPLOADED_PROFILE_KEY.test(value) ||
    ORACLE_UPLOADED_FOOD_KEY.test(value)
  );
}

export function isOracleDemoImageUrl(value: string): boolean {
  const prefix = "/api/oracle-media/";
  return value.startsWith(prefix) && isOracleDemoImageKey(value.slice(prefix.length));
}
