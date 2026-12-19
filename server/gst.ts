// GST state codes, as the GST system numbers them: the first two digits of every GSTIN.
// Place of supply decides the tax: the same state as ours is CGST + SGST, another state is IGST.
export const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar",
  "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep",
  "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
const OTHER: Record<string, string> = { orissa: "21", pondicherry: "34", "new delhi": "07", "nct of delhi": "07", "daman and diu": "26", "dadra and nagar haveli": "26", "j and k": "01", "jammu kashmir": "01", "andaman and nicobar": "35" };
const key = (s: string) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const BY_NAME = Object.fromEntries([...Object.entries(STATES).map(([c, n]) => [key(n), c]), ...Object.entries(OTHER)]);
/** 15 characters: state code, PAN, entity number, Z, check character. */
export const GSTIN = /^(\d{2})[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const cleanGstin = (g: any) => String(g || "").toUpperCase().replace(/\s+/g, "");
/** The state code from a GSTIN when there is one, otherwise from the state's name; null when neither says. */
export function stateCode(gstin: any, state: any): string | null { const g = cleanGstin(gstin).match(GSTIN); if (g && STATES[g[1]]) return g[1]; return BY_NAME[key(state)] || null; }
/** A reason the GSTIN and the state don't fit together, or null. */
export function gstinProblem(gstin: any, state: any): string | null {
  const g = cleanGstin(gstin); if (!g) return null; const m = g.match(GSTIN); if (!m || !STATES[m[1]]) return "That GSTIN isn't in the usual form: 15 characters, starting with the two-digit state code.";
  const named = BY_NAME[key(state)]; return named && named !== m[1] ? `The GSTIN starts with ${m[1]} (${STATES[m[1]]}), but the state is ${String(state).trim()}.` : null;
}
