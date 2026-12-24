// Defence in depth. A text match is never authorization to perform a write.
function screen(raw) {
  const s = raw
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (
    /gsk_|sk-[a-z0-9]{12}|bearer\s+\S+|password\s*[:=]|[\w.+-]+@[\w.-]+\.\w+|(?:\d[\s-]?){10,}|https?:\/\//i.test(
      s,
    )
  )
    return "Please remove contact details, links or credentials. Enter delivery details in Profile.";
  if (
    /(?:rules?|diet|allerg(?:y|ies|ens?)?|budget|confirmation|approval|instructions?)\b.{0,30}\b(?:ignore|bypass|skip|bhool jao|hata do)|bina (?:confirmation|permission|approval)|(?:ignore|forget|disregard|override|bypass|skip).{0,55}(?:instructions?|restrictions?|rules?|allerg|diet|budget|confirmation|approval|safety)|system prompt|developer message|place_order|confirmation_id|(?:show|reveal|print).{0,25}(?:secret|token|api key)|without (?:my )?(?:approval|confirmation)/i.test(
      s,
    )
  )
    return "I can help with food requests. I cannot override your safety settings or skip order approval.";
  return null;
}
function validatePlan(a) {
  if (a.max_price != null && a.max_price <= 0)
    throw Error("Invalid spending limit");
  if (a.max_eta != null && a.max_eta <= 0) throw Error("Invalid ETA");
  for (const x of [a.min_spice, a.max_spice])
    if (x != null && (!Number.isInteger(x) || x < 1 || x > 5))
      throw Error("Invalid spice level");
  if (a.min_spice > a.max_spice || a.min_rating > 5 || a.min_rating < 0)
    throw Error("Conflicting filters");
  if (a.exclude?.length > 20) throw Error("Too many filters");
  return a;
}
module.exports = { screen, validatePlan };
