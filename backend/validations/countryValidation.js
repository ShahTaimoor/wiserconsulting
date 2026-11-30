const { z } = require("zod");

// No defaults here: the model supplies them, so a partial update never overwrites fields that were not sent.
const shape = {
  name: z.string().trim().min(1, "Country name is required").max(100),
  code: z.string().trim().regex(/^([A-Za-z]{2})?$/, "Code must be two letters").optional(),
  description: z.string().trim().max(1000).optional(),
  displayOrder: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
};

const createCountrySchema = z.object({ body: z.object(shape) });
const updateCountrySchema = z.object({ body: z.object(shape).partial() });

module.exports = { createCountrySchema, updateCountrySchema };
