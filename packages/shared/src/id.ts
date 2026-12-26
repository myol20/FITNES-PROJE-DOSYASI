import { z } from "zod";

/** UUID biçimindeki kimlikler; demo tohum kimlikleri RFC varyant bitini taşımaz. */
export const idSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Kimlik geçersiz.",
  );
