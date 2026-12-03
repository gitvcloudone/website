// Data Services Manager: the provider appliance, once, in the first instance's management cluster.
import { ADDON } from "../knowledge.ts";
import type { AddOn } from "./types.ts";

export const dsm: AddOn = {
  id: "dsm", name: "Data Services Manager",
  instance: ({ s, item, cl, ii }) => { if (s.dsmOn && ii === 0) item(cl, "Data Services Manager provider", ADDON.dsm, 1, "addon"); },
};
