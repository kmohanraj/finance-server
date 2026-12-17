export const listBatchSize = 100;

export const listOffset = (value: unknown) =>
  typeof value === "string" && /^\d+$/.test(value) &&
  Number.isSafeInteger(Number(value)) && Number(value) <= 2_147_483_647
    ? Number(value)
    : undefined;

export const listFilter = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 120) : "";
