const { z } = require("zod");

// null means "not linked". No defaults here, so a partial update never overwrites fields that were not sent.
const link = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid selection").nullable().optional();
const shape = {
  title: z.string().trim().min(1, "Title is required").max(200),
  content: z.string().max(30000, "The text is too long (30,000 characters at most)").optional(),
  country: link,
  visaCategory: link,
};

const createDocumentSchema = z.object({ body: z.object(shape) });
const updateDocumentSchema = z.object({ body: z.object(shape).partial() });

module.exports = { createDocumentSchema, updateDocumentSchema };
