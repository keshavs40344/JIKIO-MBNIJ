import { z } from "zod";

const days=z.number().int().min(0).max(90);
const range=z.tuple([days,days]).refine(([min,max])=>min<=max);
const zones=z.record(z.string().regex(/^[1-9]\d{5}$/),range);
const config=z.record(z.string().min(1),zones);

// Public calendar-day estimates. Only send the current seller's zones.
export function transitZones(raw=process.env.IKIO_PUBLIC_TRANSIT_JSON){
  if(!raw)return new Map<string,z.infer<typeof zones>>();
  try {
    return new Map(Object.entries(config.parse(JSON.parse(raw))));
  } catch {
    console.warn("Invalid IKIO_PUBLIC_TRANSIT_JSON. PIN estimates disabled.");
    return new Map<string,z.infer<typeof zones>>();
  }
}
