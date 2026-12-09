/**
 * Fixed settings of the document checklists (admin side).
 */

// Only these countries may be PUBLISHED. The wording and the funds settings for other countries do not exist yet
// (PR 7 and PR 8 of the dynamic documents plan): without them another country's applicant would read UK wording.
// Lift this when both are done.
const PUBLISHABLE_COUNTRY_CODES = Object.freeze(["GB"]);

const CHECKLIST_LIMITS = Object.freeze({
  label: 150,
  help: 600,
  expiryText: 300,
  groupLabel: 80,
  visaTypeLabel: 60,
  keyLength: 30,
  activeItems: 40,
  totalItems: 100, // active and archived together
  groups: 10,
  maxFiles: 10,
  visaTypes: 20,
  history: 200,
});

// Checklist number one, made by the seed endpoint from the form as it is today.
const UK_SEED = Object.freeze({ countryCode: "GB", visaTypeKey: "tourist", visaTypeLabel: "Tourist" });

module.exports = { PUBLISHABLE_COUNTRY_CODES, CHECKLIST_LIMITS, UK_SEED };
