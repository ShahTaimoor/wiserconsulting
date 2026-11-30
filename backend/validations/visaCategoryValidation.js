const { z } = require("zod");

// No defaults here: the model supplies them, so a partial update never overwrites fields that were not sent.
const shape = {
  country: z.string().regex(/^[0-9a-fA-F]{24}$/, "Choose a country"),
  name: z.string().trim().min(1, "Category name is required").max(150),
  description: z.string().trim().max(2000).optional(),
  processingTime: z.string().trim().max(100).optional(),
  fee: z.string().trim().max(100).optional(),
  requirements: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
  displayOrder: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
};

const createVisaCategorySchema = z.object({ body: z.object(shape) });
const updateVisaCategorySchema = z.object({ body: z.object(shape).partial() });

module.exports = { createVisaCategorySchema, updateVisaCategorySchema };
