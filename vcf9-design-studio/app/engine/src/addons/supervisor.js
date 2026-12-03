// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// vSphere Supervisor: three control plane VMs on each cluster that turns it on.
import { SUPERVISOR } from "../knowledge.js";
                                        

export const supervisor        = {
  id: "supervisor", name: "vSphere Supervisor",
  cluster: ({ item, p: x }) => { if (x.c.supOn) item(x.c, `Supervisor control plane (${x.c.supSize}) on ${x.c.name}`, SUPERVISOR[x.c.supSize] || SUPERVISOR.small, 3, "addon"); },
};
